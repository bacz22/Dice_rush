import { Inject, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import type { AdventureJourney, Prisma, PrismaClient } from '@prisma/client';
import { randomInt, randomUUID } from 'node:crypto';
import { createJourneyBoard } from '@dice-rush/game-config';
import { createMatch, executeCommand, getSnapshot, restoreMatch, serializeMatch, validateCommand, type SerializedMatch } from '@dice-rush/game-rules';
import { parseGameCommand, type Board, type CommandErrorCode, type CosmeticLoadout, type GameEventBatch } from '@dice-rush/shared-types';
import { DB, withPlayerLock } from '../database';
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

function savedGame(row: AdventureJourney) {
  return row.game as unknown as JourneySave;
}

function session(row: AdventureJourney) {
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
      if (existing) return session(existing);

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
    return session(await this.requireJourney(this.db, actor.id, id)).snapshot;
  }

  async updates(actor: Actor, id: string, afterVersion: number) {
    const row = await this.requireJourney(this.db, actor.id, id);
    const snapshot = session(row).snapshot;
    const batches = row.batches as unknown as GameEventBatch[];
    const firstVersion = batches[0]?.version ?? snapshot.version + 1;
    if (afterVersion < firstVersion - 1 || afterVersion > snapshot.version) return { batches: [], snapshot };
    return { batches: batches.filter(({ version }) => version > afterVersion) };
  }

  async command(actor: Actor, id: string, input: unknown) {
    return withPlayerLock(this.db, actor.id, async (tx) => {
      const row = await this.requireJourney(tx, actor.id, id);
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
      if (previous) return previous.fingerprint === fingerprint
        ? { ok: true, requestId: command.requestId, version: previous.version } : reject('REQUEST_ID_CONFLICT');

      const now = this.now();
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
      }
      for (const batch of result.batches) {
        for (const event of batch.events) {
          if (event.type === 'DICE_PICKED_UP') event.amount = await awardJourneyDice(tx, actor.id, `${id}:${event.nodeId}`, now);
          if (event.type === 'JOURNEY_MAP_COMPLETED') {
            const { gold, xp } = saved.rewards[event.map - 1];
            if (gold) await changeGold(tx, actor.id, gold, 'JOURNEY_MAP_WIN', `${id}:${event.map}`, now);
            if (xp) await tx.playerProfile.update({ where: { playerId: actor.id }, data: { xp: { increment: xp } } });
            if (event.map === 2) await this.progression.recordQuestWin(tx, { playerId: actor.id, matchId: id, at: now });
          }
        }
      }

      const nextVersion = match.progress.state.version;
      const batches = (row.batches as unknown as GameEventBatch[]).concat(result.batches).slice(-BATCH_LIMIT);
      await tx.adventureJourney.update({ where: { id }, data: {
        game: json({ ...saved, match: serializeMatch(match) }), batches: json(batches),
        receipts: json([...receipts, { requestId: command.requestId, fingerprint, version: nextVersion }]),
      } });
      return { ok: true, requestId: command.requestId, version: nextVersion };
    });
  }

  private async requireJourney(tx: Tx, playerId: string, id: string) {
    const row = await tx.adventureJourney.findFirst({ where: { id, playerId } });
    if (!row) throw new NotFoundException('Adventure journey not found');
    return row;
  }

  private readonly random = (max: number) => this.options.journeyRandom?.(max) ?? randomInt(max);
  private now() { return this.options.now?.() ?? new Date(); }
}
