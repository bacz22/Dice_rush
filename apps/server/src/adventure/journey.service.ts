import { Inject, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import type { AdventureJourney, Prisma, PrismaClient } from '@prisma/client';
import { randomInt, randomUUID } from 'node:crypto';
import { createJourneyBoard } from '@dice-rush/game-config';
import { createMatch, executeCommand, getSnapshot, restoreMatch, resumeJourneyPath, serializeMatch, validateCommand, type Match, type SerializedMatch } from '@dice-rush/game-rules';
import { parseGameCommand, type Board, type CommandErrorCode, type CosmeticLoadout, type GameEventBatch } from '@dice-rush/shared-types';
import { DB, withPlayerLock } from '../database';
import { reconcileAchievements, recordAchievementMetric } from '../progression/achievements';
import { InventoryService } from '../progression/inventory.service';
import { ProgressionService } from '../progression/progression.service';
import { awardJourneyDice, changeGold, spendJourneyDice } from '../wallet/wallet.service';
import { ADVENTURE_OPTIONS, type AdventureOptions } from './adventure.service';

type Actor = { id: string; displayName: string };
type Reward = { gold: number; xp: number };
type JourneySave = { match: SerializedMatch; cosmetics: CosmeticLoadout; rewards: [Reward, Reward] };
type Receipt = { requestId: string; fingerprint: string; version: number };
type Tx = Prisma.TransactionClient;

const PLAYER_SLOT = 'player';
const BATCH_LIMIT = 64;

function json(value: object): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function savedGame(row: Pick<AdventureJourney, 'game'>) {
  return row.game as unknown as JourneySave;
}

function session(row: Pick<AdventureJourney, 'game'>) {
  const { match, cosmetics } = savedGame(row);
  return { snapshot: { ...getSnapshot(restoreMatch(match)), cosmeticsByPlayer: { [PLAYER_SLOT]: cosmetics } }, cosmetics };
}

@Injectable()
export class JourneyService {
  constructor(
    @Inject(DB) private readonly db: PrismaClient,
    @Inject(InventoryService) private readonly inventory: InventoryService,
    @Inject(ProgressionService) private readonly progression: ProgressionService,
    @Optional() @Inject(ADVENTURE_OPTIONS) private readonly options: AdventureOptions = {},
  ) {}

  async open(actor: Actor) {
    return withPlayerLock(this.db, actor.id, async (tx) => {
      const existing = await tx.adventureJourney.findUnique({ where: { playerId: actor.id } });
      if (existing) return session(await this.resumePendingPath(tx, existing, this.now()));

      const stages = await tx.adventureStage.findMany({ where: { id: { in: ['green-1', 'ice-1'] } } });
      const first = stages.find(({ id }) => id === 'green-1');
      const second = stages.find(({ id }) => id === 'ice-1');
      if (!first || !second) throw new ServiceUnavailableException('Adventure journey maps are unavailable');
      const board = createJourneyBoard(first.board as unknown as Board, second.board as unknown as Board);
      const id = randomUUID();
      const match = createMatch({ matchId: id, roomId: id, board, journey: true, now: this.now().getTime(),
        players: [{ id: PLAYER_SLOT, name: actor.displayName, isBot: false }] });
      const cosmetics = await this.inventory.getEquipped(tx, actor.id);
      const rewards: JourneySave['rewards'] = [{ gold: first.firstWinGold, xp: first.firstWinXp }, { gold: second.firstWinGold, xp: second.firstWinXp }];
      const game: JourneySave = { match: serializeMatch(match), cosmetics, rewards };
      const journey = await tx.adventureJourney.create({ data: { id, playerId: actor.id, game: json(game), batches: [], receipts: [] } });
      return session(journey);
    });
  }

  async snapshot(actor: Actor, id: string) {
    return session(await this.readJourney(actor.id, id)).snapshot;
  }

  async updates(actor: Actor, id: string, afterVersion: number) {
    // One committed revision per poll. Keep board and history on the database side when the cursor is current.
    const [projection] = await this.db.$queryRaw<Array<{
      phase: string; game: Prisma.JsonValue; batches: Prisma.JsonValue;
    }>>`
      SELECT saved.phase,
             CASE WHEN saved.phase = 'WAITING_PATH' OR saved.version = ${afterVersion}::bigint THEN NULL ELSE j.game END AS game,
             CASE WHEN saved.phase = 'WAITING_PATH' OR saved.version = ${afterVersion}::bigint THEN NULL ELSE j.batches END AS batches
      FROM adventure_journeys j
      CROSS JOIN LATERAL (
        SELECT j.game #>> '{match,progress,state,phase}' AS phase,
               (j.game #>> '{match,progress,state,version}')::bigint AS version
      ) saved
      WHERE j.id = ${id} AND j."playerId" = ${actor.id}`;
    if (!projection) throw new NotFoundException('Adventure journey not found');
    const row = projection.phase === 'WAITING_PATH' ? await this.recoverJourney(actor.id, id) : projection;
    if (!row.game) return { batches: [] };

    const version = savedGame(row).match.progress.state.version;
    const batches = row.batches as unknown as GameEventBatch[];
    const firstVersion = batches[0]?.version ?? version + 1;
    if (afterVersion < firstVersion - 1 || afterVersion > version) return { batches: [], snapshot: session(row).snapshot };
    return { batches: batches.filter((batch) => batch.version > afterVersion) };
  }

  async command(actor: Actor, id: string, input: unknown) {
    return withPlayerLock(this.db, actor.id, async (tx) => {
      const now = this.now();
      const row = await this.resumePendingPath(tx, await this.requireJourney(tx, actor.id, id), now);
      const saved = savedGame(row);
      const match = restoreMatch(saved.match);
      const version = match.progress.state.version;
      const parsed = parseGameCommand(input);
      if (!parsed.ok) return { ok: false, requestId: parsed.requestId, version, code: parsed.code };
      const { command } = parsed;
      const reject = (code: CommandErrorCode) => ({ ok: false, requestId: command.requestId, version, code });
      if (command.matchId !== id || command.roomId !== match.roomId) return reject('FORBIDDEN');
      const fingerprint = JSON.stringify(command);
      const receipts = row.receipts as unknown as Receipt[];
      const previous = receipts.find(({ requestId }) => requestId === command.requestId);
      if (previous) {
        if (previous.fingerprint !== fingerprint) return reject('REQUEST_ID_CONFLICT');
        const retained = (row.batches as unknown as GameEventBatch[]).find(({ version }) => version === previous.version);
        return { ok: true, requestId: command.requestId, version: previous.version, batches: retained ? [retained] : [] };
      }

      const error = validateCommand(match, PLAYER_SLOT, command, now.getTime());
      if (error) return reject(error);
      const eventKey = `${id}:${command.requestId}`;
      if (command.type === 'ROLL_DICE' && !await spendJourneyDice(tx, actor.id, eventKey, now)) {
        return reject('INSUFFICIENT_DICE');
      }
      const result = executeCommand(match, PLAYER_SLOT, command, now.getTime(), this.random);
      if (!result.ok) throw new Error(`Validated journey command failed: ${result.code}`);
      if (command.type === 'ROLL_DICE') {
        await this.progression.recordRoll(tx, { playerId: actor.id, eventKey, at: now, automatic: command.automatic });
        if (!command.automatic && command.diceType !== 'NORMAL') await recordAchievementMetric(tx, actor.id, 'SKILL_DICE_USED', eventKey);
      }
      const nextVersion = match.progress.state.version;
      await this.persist(tx, row, saved, match, result.batches, now,
        [...receipts, { requestId: command.requestId, fingerprint, version: nextVersion }], command.type === 'ROLL_DICE' && !command.automatic);
      return { ok: true, requestId: command.requestId, version: nextVersion, batches: result.batches };
    });
  }

  private async readJourney(playerId: string, id: string) {
    const row = await this.requireJourney(this.db, playerId, id);
    if (savedGame(row).match.progress.state.phase !== 'WAITING_PATH') return row;
    return this.recoverJourney(playerId, id);
  }

  private recoverJourney(playerId: string, id: string) {
    return withPlayerLock(this.db, playerId, async (tx) => this.resumePendingPath(tx, await this.requireJourney(tx, playerId, id), this.now()));
  }

  private async resumePendingPath(tx: Tx, row: AdventureJourney, now: Date) {
    const saved = savedGame(row);
    if (saved.match.progress.state.phase !== 'WAITING_PATH') return row;
    const match = restoreMatch(saved.match);
    const batches = resumeJourneyPath(match, now.getTime(), this.random);
    return batches.length ? this.persist(tx, row, saved, match, batches, now) : row;
  }

  private async persist(tx: Tx, row: AdventureJourney, saved: JourneySave, match: Match, added: GameEventBatch[], now: Date,
    receipts?: Receipt[], manualRoll = false) {
    const { id, playerId } = row;
    let progressionChanged = manualRoll;
    for (const batch of added) {
      for (const event of batch.events) {
        if (event.type === 'DICE_PICKED_UP') event.amount = await awardJourneyDice(tx, playerId, `${id}:${event.nodeId}`, now);
        if (event.type === 'JOURNEY_MAP_COMPLETED') {
          const { gold, xp } = saved.rewards[event.map - 1];
          if (gold) await changeGold(tx, playerId, gold, 'JOURNEY_MAP_WIN', `${id}:${event.map}`, now);
          if (xp) await tx.playerProfile.update({ where: { playerId }, data: { xp: { increment: xp } } });
          if (event.map === 2) {
            await this.progression.recordQuestWin(tx, { playerId, matchId: id, at: now });
            await recordAchievementMetric(tx, playerId, 'JOURNEY_COMPLETED', id);
            progressionChanged = true;
          }
        }
      }
    }
    if (progressionChanged) await reconcileAchievements(tx, playerId, now);
    const batches = (row.batches as unknown as GameEventBatch[]).concat(added).slice(-BATCH_LIMIT);
    return tx.adventureJourney.update({ where: { id }, data: {
      game: json({ ...saved, match: serializeMatch(match) }), batches: json(batches),
      ...(receipts ? { receipts: json(receipts) } : {}),
    } });
  }

  private async requireJourney(tx: Tx, playerId: string, id: string) {
    const row = await tx.adventureJourney.findFirst({ where: { id, playerId } });
    if (!row) throw new NotFoundException('Adventure journey not found');
    return row;
  }

  private readonly random = (max: number) => this.options.journeyRandom?.(max) ?? randomInt(max);
  private now() { return this.options.now?.() ?? new Date(); }
}
