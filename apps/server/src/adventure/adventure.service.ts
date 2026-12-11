import {
  BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, Logger, NotFoundException, Optional,
  type OnModuleDestroy, type OnModuleInit,
} from '@nestjs/common';
import type { AdventureMatch, AdventureStage, Prisma, PrismaClient } from '@prisma/client';
import { randomInt, randomUUID } from 'node:crypto';
import { createStageBoard, layoutMapVersion, legacyStageLayout, type StageLayout, type StoredStageDefinition } from '@dice-rush/game-config/adventure';
import { abandonMatch, advanceMatch, createMatch, executeCommand, getSnapshot, restoreMatch, serializeMatch } from '@dice-rush/game-rules';
import type { Match, SerializedMatch } from '@dice-rush/game-rules';
import { parseGameCommand } from '@dice-rush/shared-types';
import type { AchievementUnlock, Board, CommandErrorCode, GameEventBatch } from '@dice-rush/shared-types';
import { DB } from '../database';
import { reconcileAchievements, recordAchievementMetric } from '../progression/achievements';
import { InventoryService } from '../progression/inventory.service';
import { ProgressionService } from '../progression/progression.service';
import { changeGold, spendEnergy } from '../wallet/wallet.service';
import { raceGold, recentlyRolled } from '../progression/race-gold';
import { recordTelemetry } from '../telemetry/telemetry';
import { grantNewAdventureAccess, readAdventureAccess, rulesFromAdventureRows } from './adventure-access';
import { lockAdventureContentForRead, withAdventurePlayerLock } from './adventure-content-lock';
import { calculateStageOutcome, updatedBest } from './adventure-domain';
import type { OutcomeStatus, Progress } from './adventure-domain';

export const ADVENTURE_OPTIONS = Symbol('ADVENTURE_OPTIONS');

export type AdventureOptions = {
  now?: () => Date;
  random?: (maxExclusive: number) => number;
  journeyRandom?: (maxExclusive: number) => number;
  createSeed?: () => number;
  createBoard?: (authored: Board) => Board;
  rollWindowMs?: number;
  sweepIntervalMs?: number;
};

type Actor = { id: string; displayName: string };
type StageRow = Omit<AdventureStage, 'board' | 'definition'> & { board: Board; definition: StoredStageDefinition | null };
/** Stage snapshot stored with a match and sent to clients: the row without its internal definition. */
type Stage = Omit<StageRow, 'definition'>;
type Cosmetics = { pawn: string; dice: string; board: string };
type PersistedGame = { match: SerializedMatch; stage: Stage; cosmetics: Cosmetics; achievementUnlocks?: AchievementUnlock[] };
type Receipt = { requestId: string; fingerprint: string; version: number; rollTurn?: number };
type Tx = Prisma.TransactionClient;

export type AdventureResult = {
  matchId: string; stageId: string; status: OutcomeStatus; stars: number;
  turns: number; runCoins: number; gold: number; xp: number; firstWin: boolean;
  unlockedAchievements: AchievementUnlock[];
};

const BATCH_LIMIT = 64;
const PLAYER_SLOT = 'player';
const REQUEST_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function json(value: object): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

/** Layout the server builds boards from; rows that predate content sync fall back to the world-based generator. */
function stageLayout(stage: Pick<StageRow, 'definition' | 'worldId'>): StageLayout {
  return stage.definition?.layout ?? legacyStageLayout(stage.worldId);
}

/** `mapVersion` is the version of the board the player gets: the match board when known, otherwise the layout's version. */
function stageDto(stage: Stage, progress: Progress | null, unlocked: boolean, mapVersion = stage.mapVersion) {
  const { board, ...record } = stage;
  return { ...record, mapVersion, mapId: board.id, unlocked, bestStars: progress?.bestStars ?? 0, bestTurns: progress?.bestTurns ?? null };
}

function listedStage(row: AdventureStage): Stage {
  const { definition, ...stage } = row as unknown as StageRow;
  return { ...stage, mapVersion: layoutMapVersion(stageLayout({ definition, worldId: stage.worldId })) };
}

function game(row: AdventureMatch): PersistedGame {
  return row.game as unknown as PersistedGame;
}

function storedResult(value: Prisma.JsonValue): AdventureResult {
  const result = value as unknown as Omit<AdventureResult, 'unlockedAchievements'> & { unlockedAchievements?: AchievementUnlock[] };
  return { ...result, unlockedAchievements: result.unlockedAchievements ?? [] };
}

function session(row: AdventureMatch) {
  const { match, stage, cosmetics } = game(row);
  const snapshot = getSnapshot(restoreMatch(match));
  return { snapshot, stage: stageDto(stage, null, true, snapshot.board.version), cosmetics };
}

@Injectable()
export class AdventureService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AdventureService.name);
  private timer?: NodeJS.Timeout;
  private sweeping = false;
  private warnedAboutSweep = false;

  constructor(
    @Inject(DB) private readonly db: PrismaClient,
    @Inject(ProgressionService) private readonly progression: ProgressionService,
    @Inject(InventoryService) private readonly inventory: InventoryService,
    @Optional() @Inject(ADVENTURE_OPTIONS) private readonly options: AdventureOptions = {},
  ) {}

  onModuleInit() {
    const interval = this.options.sweepIntervalMs ?? 1000;
    if (interval > 0) {
      this.timer = setInterval(() => void this.processDeadlines(), interval);
      this.timer.unref();
    }
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async worlds(actor: Actor) {
    return this.db.$transaction(async (tx) => {
      await lockAdventureContentForRead(tx);
      const worlds = await tx.adventureWorld.findMany({
        where: { enabled: true },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        include: { stages: { where: { enabled: true }, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] } },
      });
      const rules = rulesFromAdventureRows(worlds, worlds.flatMap(({ stages }) => stages));
      const access = await readAdventureAccess(tx, actor.id, rules);
      return worlds.map(({ stages, unlock: _unlock, ...world }) => ({ ...world, stages: stages.map((stage) =>
        stageDto(listedStage(stage), access.progress.get(stage.id) ?? null, access.isUnlocked(stage.id))) }));
    });
  }

  async stage(actor: Actor, id: string) {
    const worlds = await this.worlds(actor);
    const found = worlds.flatMap(({ stages }) => stages).find((stage) => stage.id === id);
    if (!found) throw new NotFoundException('Stage not found');
    return found;
  }

  async start(actor: Actor, stageId: string, input: unknown) {
    const id = input && typeof input === 'object' && 'requestId' in input ? input.requestId : null;
    if (typeof id !== 'string' || !REQUEST_ID.test(id)) throw new BadRequestException({ code: 'INVALID_REQUEST_ID' });
    const now = this.now();
    return withAdventurePlayerLock(this.db, actor.id, async (tx) => {
      const existing = await tx.adventureMatch.findUnique({ where: { playerId_startRequestId: { playerId: actor.id, startRequestId: id } } });
      if (existing) {
        if (existing.stageId !== stageId) throw new ConflictException({ code: 'REQUEST_ID_CONFLICT' });
        return session(await this.advanceDue(tx, existing, now));
      }

      // A retained grant never allows a new match on retired content (ADV-LB-18).
      const playable = { enabled: true, world: { enabled: true } } satisfies Prisma.AdventureStageWhereInput;
      const stageRow = await tx.adventureStage.findFirst({ where: { id: stageId, ...playable } });
      if (!stageRow) throw new NotFoundException('Stage not found');

      const active = await tx.adventureMatch.findFirst({ where: { playerId: actor.id, status: 'ACTIVE' } });
      const currentMatch = active && await this.advanceDue(tx, active, now);
      const access = await readAdventureAccess(tx, actor.id);
      if (!access.isUnlocked(stageId)) {
        throw new ForbiddenException({ code: 'STAGE_LOCKED' });
      }
      if (currentMatch?.status === 'ACTIVE') {
        throw new ConflictException({ code: 'ACTIVE_MATCH', matchId: currentMatch.id });
      }

      const { definition, ...row } = stageRow as unknown as StageRow;
      const matchId = randomUUID();
      const board = this.options.createBoard?.(row.board)
        ?? createStageBoard({ board: row.board, layout: stageLayout({ definition, worldId: row.worldId }) },
          this.options.createSeed?.() ?? randomInt(2 ** 32));
      // The match keeps its own copy of the rules, so later content versions do not change it.
      const stage: Stage = { ...row, mapVersion: board.version };
      const match = createMatch({ roomId: matchId, matchId, board, maxTurns: stage.maxTurns,
        players: [{ id: PLAYER_SLOT, name: actor.displayName, isBot: false }], now: now.getTime(), rollWindowMs: this.options.rollWindowMs });
      const cosmetics = await this.inventory.getEquipped(tx, actor.id);
      await spendEnergy(tx, actor.id, matchId, now);
      const created = await tx.adventureMatch.create({ data: {
        id: matchId, playerId: actor.id, stageId, startRequestId: id, status: 'ACTIVE',
        stageVersion: row.contentVersion, mapVersion: board.version, mapSeed: BigInt(board.seed),
        game: json({ match: serializeMatch(match), stage, cosmetics }), batches: [], receipts: [], deadlineAt: this.deadline(match),
      } });
      await tx.adventureStageUnlock.createMany({ data: [{ playerId: actor.id, stageId }], skipDuplicates: true });
      await recordTelemetry(tx, { name: 'STAGE_STARTED', playerId: actor.id, stageId, matchId, occurredAt: now });
      return session(created);
    });
  }

  async active(actor: Actor) {
    const now = this.now();
    return withAdventurePlayerLock(this.db, actor.id, async (tx) => {
      const found = await tx.adventureMatch.findFirst({ where: { playerId: actor.id, status: 'ACTIVE' } });
      if (!found) return null;
      const latest = await this.advanceDue(tx, found, now);
      return latest.status === 'ACTIVE' ? session(latest) : null;
    });
  }

  async snapshot(actor: Actor, matchId: string) {
    const row = await this.read(actor, matchId);
    return session(row).snapshot;
  }

  async updates(actor: Actor, matchId: string, afterVersion: number) {
    const row = await this.read(actor, matchId);
    const snapshot = session(row).snapshot;
    const batches = row.batches as unknown as GameEventBatch[];
    const firstVersion = batches[0]?.version ?? snapshot.version + 1;
    if (afterVersion < firstVersion - 1 || afterVersion > snapshot.version) return { batches: [], snapshot };
    return { batches: batches.filter((batch) => batch.version > afterVersion) };
  }

  async command(actor: Actor, matchId: string, input: unknown) {
    const now = this.now();
    return withAdventurePlayerLock(this.db, actor.id, async (tx) => {
      const row = await this.requireMatch(tx, actor.id, matchId);
      const saved = game(row);
      const match = restoreMatch(saved.match);
      const state = match.progress.state;
      const parsed = parseGameCommand(input);
      if (!parsed.ok) return { ok: false, requestId: parsed.requestId, version: state.version, code: parsed.code };
      const { command } = parsed;
      const reject = (code: CommandErrorCode, version = state.version) => ({ ok: false, requestId: command.requestId, code, version });
      if (command.matchId !== matchId || command.roomId !== match.roomId) return reject('FORBIDDEN');
      const fingerprint = JSON.stringify(command);
      const receipts = row.receipts as unknown as Receipt[];
      const receipt = receipts.find(({ requestId }) => requestId === command.requestId);
      if (receipt) {
        if (receipt.fingerprint !== fingerprint) return reject('REQUEST_ID_CONFLICT');
        return { ok: true, requestId: command.requestId, version: receipt.version };
      }

      const result = executeCommand(match, PLAYER_SLOT, command, now.getTime(), this.random);
      if (!result.ok) {
        if (state.deadlineAt !== null && state.deadlineAt <= now.getTime()) {
          const latest = await this.advanceDue(tx, row, now);
          return reject(result.code, game(latest).match.progress.state.version);
        }
        return reject(result.code);
      }
      const version = match.progress.state.version;
      if (command.type === 'ROLL_DICE' && !command.automatic) {
        await this.progression.recordRoll(tx, { playerId: actor.id, eventKey: `${matchId}:${version}`, at: now });
        if (command.diceType !== 'NORMAL') await recordAchievementMetric(tx, actor.id, 'SKILL_DICE_USED', `${matchId}:${command.requestId}`);
        const unlocked = await reconcileAchievements(tx, actor.id, now);
        if (unlocked.length) saved.achievementUnlocks = [...(saved.achievementUnlocks ?? []), ...unlocked];
      }
      await this.persist(tx, row, saved, match, result.batches, now, [...receipts, { requestId: command.requestId, fingerprint, version,
        ...(command.type === 'ROLL_DICE' ? { rollTurn: command.turnNumber } : {}) }]);
      return { ok: true, requestId: command.requestId, version };
    });
  }

  async finish(actor: Actor, matchId: string) {
    const row = await this.read(actor, matchId);
    if (!row.result) throw new ConflictException({ code: 'MATCH_IN_PROGRESS' });
    return storedResult(row.result);
  }

  async abandon(actor: Actor, matchId: string) {
    const now = this.now();
    return withAdventurePlayerLock(this.db, actor.id, async (tx) => {
      const row = await this.advanceDue(tx, await this.requireMatch(tx, actor.id, matchId), now);
      if (row.result) return storedResult(row.result);
      const saved = game(row);
      const match = restoreMatch(saved.match);
      const batch = abandonMatch(match);
      if (!batch) throw new Error('Terminal Adventure match has no stored result');
      const latest = await this.persist(tx, row, saved, match, [batch], now);
      return storedResult(latest.result);
    });
  }

  /**
   * Admin force-close under the player lock. ABANDONED grants no reward, XP or progress and refunds no Energy (Q6).
   * Returns closed=false (after committing any overdue natural ending) when the match is no longer active.
   */
  async adminClose(matchId: string, audit: (tx: Tx, info: { playerId: string; stageId: string; turnNumber: number }) => Promise<void>) {
    const reference = await this.db.adventureMatch.findUnique({ where: { id: matchId }, select: { playerId: true } });
    if (!reference) throw new NotFoundException({ code: 'MATCH_NOT_FOUND', message: 'Không tìm thấy trận.' });
    const now = this.now();
    const closed = await withAdventurePlayerLock(this.db, reference.playerId, async (tx) => {
      const current = await tx.adventureMatch.findUniqueOrThrow({ where: { id: matchId } });
      if (current.status !== 'ACTIVE') return false;
      const row = await this.advanceDue(tx, current, now);
      if (row.status !== 'ACTIVE') return false;
      const saved = game(row);
      const match = restoreMatch(saved.match);
      const batch = abandonMatch(match);
      if (!batch) return false;
      await this.persist(tx, row, saved, match, [batch], now);
      await audit(tx, { playerId: row.playerId, stageId: row.stageId, turnNumber: match.progress.state.turnNumber });
      return true;
    });
    if (!closed) throw new ConflictException({ code: 'MATCH_NOT_ACTIVE', message: 'Trận đã kết thúc.' });
    return { playerId: reference.playerId };
  }

  /** One deadline worker is sufficient for local play; row locking also coordinates multiple server processes. */
  async processDeadlines() {
    if (this.sweeping) return;
    this.sweeping = true;
    try {
      const now = this.now();
      const due = await this.db.adventureMatch.findMany({ where: { status: 'ACTIVE', deadlineAt: { lte: now } },
        select: { id: true, playerId: true }, orderBy: { deadlineAt: 'asc' }, take: 32 });
      for (const { playerId, id } of due) {
        await withAdventurePlayerLock(this.db, playerId, async (tx) => {
          const row = await tx.adventureMatch.findFirst({ where: { id, playerId, status: 'ACTIVE' } });
          if (row) await this.advanceDue(tx, row, now);
        });
      }
      this.warnedAboutSweep = false;
    } catch {
      if (!this.warnedAboutSweep) this.logger.warn('Adventure deadline worker could not access or advance persisted matches');
      this.warnedAboutSweep = true;
    } finally {
      this.sweeping = false;
    }
  }

  private async read(actor: Actor, matchId: string) {
    const now = this.now();
    return withAdventurePlayerLock(this.db, actor.id, async (tx) => this.advanceDue(tx, await this.requireMatch(tx, actor.id, matchId), now));
  }

  private async requireMatch(tx: Tx, playerId: string, id: string) {
    const row = await tx.adventureMatch.findFirst({ where: { id, playerId } });
    if (!row) throw new NotFoundException('Adventure match not found');
    return row;
  }

  private async advanceDue(tx: Tx, row: AdventureMatch, now: Date) {
    if (row.status !== 'ACTIVE' || !row.deadlineAt || row.deadlineAt > now) return row;
    const saved = game(row);
    const match = restoreMatch(saved.match);
    const batches: GameEventBatch[] = [];
    let lastAction = now;
    // Use each saved deadline as the action's time, so process downtime does not extend earlier turns.
    while (batches.length < 64) {
      const deadline = this.deadline(match);
      if (!deadline || deadline > now) break;
      const advanced = advanceMatch(match, deadline.getTime(), this.random);
      if (!advanced.length) break;
      lastAction = deadline;
      batches.push(...advanced);
    }
    return batches.length ? this.persist(tx, row, saved, match, batches, lastAction) : row;
  }

  private async persist(tx: Tx, row: AdventureMatch, saved: PersistedGame, match: Match,
    newBatches: GameEventBatch[], now: Date, receipts?: Receipt[]) {
    const batches = (row.batches as unknown as GameEventBatch[]).concat(newBatches).slice(-BATCH_LIMIT);
    const state = match.progress.state;
    let result: AdventureResult | undefined;
    if (state.phase === 'FINISHED' || state.phase === 'ABANDONED') {
      const status: OutcomeStatus = state.phase === 'ABANDONED' ? 'ABANDONED' : state.result?.reason === 'EXACT_FINISH' ? 'WON' : 'LOST';
      const previous = await tx.adventureProgress.findUnique({ where: { playerId_stageId: { playerId: row.playerId, stageId: row.stageId } } });
      const runCoins = state.players[0].runCoins;
      const rewards = calculateStageOutcome(saved.stage, status, state.turnNumber, runCoins, (previous?.wins ?? 0) > 0);
      result = { matchId: row.id, stageId: row.stageId, status, turns: state.turnNumber, runCoins, ...rewards,
        unlockedAchievements: [...(saved.achievementUnlocks ?? [])] };
      if (status === 'LOST') {
        const last = [...(receipts ?? row.receipts as unknown as Receipt[])].reverse().find((receipt) => receipt.rollTurn !== undefined);
        result.gold = raceGold('adventure', false, runCoins, recentlyRolled(last?.rollTurn, state.turnNumber, 1));
        if (result.gold) await changeGold(tx, row.playerId, result.gold, 'ADVENTURE_PARTICIPATION', row.id, now);
      }
      if (status === 'WON') {
        const best = updatedBest(previous, result.stars, result.turns);
        await tx.adventureProgress.upsert({ where: { playerId_stageId: { playerId: row.playerId, stageId: row.stageId } },
          create: { playerId: row.playerId, stageId: row.stageId, ...best }, update: best });
        await grantNewAdventureAccess(tx, row.playerId);
        if (result.gold) await changeGold(tx, row.playerId, result.gold, 'ADVENTURE_WIN', row.id, now);
        if (result.xp) await tx.playerProfile.update({ where: { playerId: row.playerId }, data: { xp: { increment: result.xp } } });
        result.unlockedAchievements.push(...await this.progression.recordWin(tx, { playerId: row.playerId, matchId: row.id, at: now }));
      }
    }
    const { achievementUnlocks, ...gameState } = saved;
    const updated = await tx.adventureMatch.update({ where: { id: row.id }, data: {
      game: json({ ...gameState, match: serializeMatch(match), ...(!result && achievementUnlocks?.length ? { achievementUnlocks } : {}) }),
      batches: json(batches), deadlineAt: this.deadline(match),
      ...(receipts ? { receipts: json(receipts) } : {}), ...(result ? { result: json(result), status: result.status } : {}),
    } });
    if (result) {
      const won = result.status === 'WON';
      await recordTelemetry(tx, { name: won ? 'STAGE_COMPLETED' : 'STAGE_FAILED', playerId: row.playerId,
        matchId: row.id, stageId: row.stageId, turns: result.turns, stars: result.stars, reason: result.status, occurredAt: now });
    }
    return updated;
  }

  private readonly random = (max: number) => this.options.random?.(max) ?? randomInt(max);
  private now() { return this.options.now?.() ?? new Date(); }
  private deadline(match: Match) {
    const deadline = match.progress.state.deadlineAt;
    return deadline === null ? null : new Date(deadline);
  }
}
