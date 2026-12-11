import { ConflictException, Inject, Injectable, Logger, NotFoundException, Optional, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { MultiplayerMatch, MultiplayerMember, Prisma, PrismaClient } from '@prisma/client';
import { randomInt, randomUUID } from 'node:crypto';
import {
  abandonMatch, advanceMatch, createMatch, executeCommand, getSnapshot, restoreMatch, serializeMatch, setPlayerControl,
  type Match, type SerializedMatch,
} from '@dice-rush/game-rules';
import { createProceduralRaceBoard } from '@dice-rush/game-config';
import { parseGameCommand, type Board, type CommandErrorCode, type GameEventBatch, type GameSnapshot } from '@dice-rush/shared-types';
import { DB, lockPlayer } from '../../database';
import type { CosmeticLoadout } from '@dice-rush/shared-types';
import { hasManualMultiplayerRoll } from '../../progression/achievement-history';
import { reconcileAchievements, recordAchievementMetric } from '../../progression/achievements';
import { defaultEquipment, getEquipped } from '../../progression/inventory.service';
import { MULTIPLAYER_RACE_REWARD, raceGold, recentlyRolled } from '../../progression/race-gold';
import { changeGold } from '../../wallet/wallet.service';
import { matchCommandTrace, recordTelemetry } from '../../telemetry/telemetry';

export const MULTIPLAYER_MATCH_OPTIONS = Symbol('Multiplayer match options');
const RECONNECT_WINDOW_MS = 45_000;
const BATCH_LIMIT = 64;

export type MultiplayerMatchOptions = {
  now?: () => Date;
  random?: (maxExclusive: number) => number;
  createSeed?: () => number;
  createBoard?: (seed: number) => Board;
  rollWindowMs?: number;
  botDelayMs?: number;
  sweepIntervalMs?: number;
  reconnectWindowMs?: number;
  publish?: (roomId: string, batches: readonly GameEventBatch[]) => void | Promise<void>;
};

type Tx = Prisma.TransactionClient;
type StartMember = Pick<MultiplayerMember, 'id' | 'playerId' | 'displayName' | 'slot' | 'isBot' | 'active' | 'connected' | 'disconnectUntil'>;
type Saved = { match: SerializedMatch; botActionAt: number | null; cosmeticsByPlayer?: Record<string, CosmeticLoadout> };
type Receipt = { memberId: string; requestId: string; fingerprint: string; version: number; rollTurn?: number };
type SkillUse = { playerId: string; requestId: string };
type Runtime = { row: MultiplayerMatch; match: Match; members: MultiplayerMember[]; botActionAt: number | null; cosmeticsByPlayer?: Saved['cosmeticsByPlayer']; batches: GameEventBatch[] };
export type MultiplayerCommandAck = { ok: true; requestId: string; version: number }
  | { ok: false; requestId: string | null; version: number; code: CommandErrorCode };

const json = (value: object) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

function potentiallyHuman(member: StartMember) {
  return member.active && !member.isBot && (member.connected || member.disconnectUntil !== null);
}

function collectPresenceDeadline(members: readonly StartMember[]) {
  return Math.min(Infinity, ...members.filter((member) => member.active && !member.isBot && !member.connected && member.disconnectUntil)
    .map((member) => member.disconnectUntil!.getTime()));
}

function nextWake(match: Match, members: readonly StartMember[], botActionAt: number | null) {
  const deadline = match.progress.state.deadlineAt;
  return deadline === null ? null : new Date(Math.min(deadline, botActionAt ?? Infinity, collectPresenceDeadline(members)));
}

export async function lockMultiplayerRoom(tx: Tx, roomId: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM multiplayer_rooms WHERE id = ${roomId} FOR UPDATE`;
  if (rows.length !== 1) throw new NotFoundException('Không tìm thấy phòng.');
}

@Injectable()
export class MultiplayerMatchService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MultiplayerMatchService.name);
  private timer?: NodeJS.Timeout;
  private sweeping = false;
  private warned = false;

  constructor(@Inject(DB) private readonly db: PrismaClient,
    @Optional() @Inject(MULTIPLAYER_MATCH_OPTIONS) private readonly options: MultiplayerMatchOptions = {}) {}

  onModuleInit() {
    const interval = this.options.sweepIntervalMs ?? 250;
    if (interval > 0) {
      this.timer = setInterval(() => void this.processDeadlines(), interval);
      this.timer.unref();
    }
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** The lobby holds the room row lock across roster validation, creation and lobby update. */
  async createMatchRecord(tx: Tx, room: { id: string }, members: readonly StartMember[], now: Date = this.now()) {
    const id = randomUUID();
    const roster = [...members].sort((left, right) => left.slot - right.slot);
    if (roster.length < 2 || roster.length > 4 || !roster.some((member) => member.playerId && !member.isBot)) {
      throw new Error('Multiplayer requires 2–4 slots with at least one human');
    }
    const seed = this.options.createSeed?.() ?? randomInt(2 ** 32);
    const match = createMatch({ roomId: room.id, matchId: id, board: this.options.createBoard?.(seed) ?? createProceduralRaceBoard('forest', 'standard', seed), now: now.getTime(),
      rollWindowMs: this.options.rollWindowMs, shieldEnabled: true, maxTurns: roster.length * 12,
      players: roster.map(({ id, displayName, isBot }) => ({ id, name: displayName, isBot })) });
    const cosmeticsByPlayer = Object.fromEntries(await Promise.all(roster.map(async (member) => [member.id,
      member.playerId && !member.isBot ? await getEquipped(tx, member.playerId) : defaultEquipment] as const)));
    const botActionAt = this.nextBotTime(match, now.getTime());
    await tx.multiplayerMatch.create({ data: { id, roomId: room.id, status: 'ACTIVE',
      game: json({ match: serializeMatch(match), botActionAt, cosmeticsByPlayer }), receipts: [], batches: [],
      deadlineAt: nextWake(match, roster, botActionAt) } });
    await recordTelemetry(tx, { name: 'MATCH_STARTED', roomId: room.id, matchId: id,
      seats: roster.length, humans: roster.filter((member) => !member.isBot).length, occurredAt: now });
    return { id, snapshot: { ...getSnapshot(match), cosmeticsByPlayer } };
  }

  async command(playerId: string, matchId: string, input: unknown) {
    const receivedAt = this.now();
    const result = await this.withMatch(matchId, playerId, async (tx, runtime, member) => {
      const version = () => runtime.match.progress.state.version;
      const respond = (ack: MultiplayerCommandAck) => {
        if (!ack.ok) this.logger.debug(matchCommandTrace({ roomId: runtime.row.roomId, matchId, requestId: ack.requestId, code: ack.code }));
        return { ack, batches: runtime.batches };
      };
      const parsed = parseGameCommand(input);
      if (!parsed.ok) return respond({ ok: false, requestId: parsed.requestId, code: parsed.code, version: version() });
      const { command } = parsed;
      const reject = (code: CommandErrorCode): MultiplayerCommandAck => ({ ok: false, requestId: command.requestId, code, version: version() });
      if (command.matchId !== matchId || command.roomId !== runtime.row.roomId) return respond(reject('FORBIDDEN'));
      const receipts = runtime.row.receipts as unknown as Receipt[];
      const fingerprint = JSON.stringify(command);
      const previous = receipts.find((entry) => entry.memberId === member.id && entry.requestId === command.requestId);
      if (previous) {
        const ack: MultiplayerCommandAck = previous.fingerprint === fingerprint
          ? { ok: true, requestId: previous.requestId, version: previous.version } : reject('REQUEST_ID_CONFLICT');
        return respond(ack);
      }
      const stateAtReceipt = runtime.match.progress.state;
      const phase = command.type === 'ROLL_DICE' ? 'WAITING_ROLL' : 'WAITING_PATH';
      const tooLate = stateAtReceipt.currentPlayerId === member.id && stateAtReceipt.phase === phase &&
        stateAtReceipt.version === command.expectedVersion && stateAtReceipt.turnNumber === command.turnNumber &&
        stateAtReceipt.deadlineAt !== null && stateAtReceipt.deadlineAt <= receivedAt.getTime();
      await this.advanceDue(tx, runtime, receivedAt);
      const outcome = !member.connected || !member.active
        ? { ok: false as const, code: 'FORBIDDEN' as const }
        : tooLate ? { ok: false as const, code: 'DEADLINE_PASSED' as const }
          : executeCommand(runtime.match, member.id, command, receivedAt.getTime(), this.random);
      if (!outcome.ok) {
        if (runtime.batches.length) await this.persist(tx, runtime);
        return respond(reject(outcome.code));
      }
      runtime.batches.push(...outcome.batches);
      runtime.botActionAt = this.nextBotTime(runtime.match, receivedAt.getTime());
      const ack: MultiplayerCommandAck = { ok: true, requestId: command.requestId, version: version() };
      const skillUse = command.type === 'ROLL_DICE' && !command.automatic && command.diceType !== 'NORMAL'
        ? { playerId, requestId: command.requestId } : undefined;
      await this.persist(tx, runtime, [...receipts, { memberId: member.id, fingerprint, requestId: command.requestId, version: ack.version,
        ...(command.type === 'ROLL_DICE' ? { rollTurn: command.turnNumber } : {}) }], skillUse);
      return respond(ack);
    });
    await this.publish(matchId, result.batches);
    return result;
  }

  async getSnapshot(playerId: string, matchId: string): Promise<GameSnapshot> {
    const row = await this.readUpdateProjection(playerId, matchId, null);
    return this.projectSnapshot(row.game);
  }

  async reward(playerId: string, matchId: string): Promise<{ gold: number }> {
    const snapshot = await this.getSnapshot(playerId, matchId);
    if (snapshot.state.phase !== 'FINISHED' && snapshot.state.phase !== 'ABANDONED') {
      throw new ConflictException({ code: 'MATCH_IN_PROGRESS' });
    }
    const record = await this.db.walletTransaction.findUnique({
      where: { playerId_currency_reason_referenceId: { playerId, currency: 'GOLD', reason: MULTIPLAYER_RACE_REWARD, referenceId: matchId } },
      select: { amount: true },
    });
    return { gold: record?.amount ?? 0 };
  }

  async updates(playerId: string, matchId: string, afterVersion: number) {
    const row = await this.readUpdateProjection(playerId, matchId, afterVersion);
    if (!row.game) return { batches: [] };
    const snapshot = this.projectSnapshot(row.game);
    const batches = row.batches as unknown as GameEventBatch[];
    const firstVersion = batches[0]?.version ?? snapshot.version + 1;
    return afterVersion < firstVersion - 1 || afterVersion > snapshot.version
      ? { snapshot, batches: [] } : { batches: batches.filter((batch) => batch.version > afterVersion) };
  }

  private async readUpdateProjection(playerId: string, matchId: string, cursor: number | null) {
    // Polling deliberately bypasses room locks. Each SELECT returns a single committed game + history revision.
    const [row] = await this.db.$queryRaw<{ game: Prisma.JsonValue | null; batches: Prisma.JsonValue | null }[]>`
      SELECT CASE WHEN ${cursor}::bigint = v.version THEN NULL ELSE m.game END AS game,
             CASE WHEN ${cursor}::bigint = v.version THEN NULL ELSE m.batches END AS batches
      FROM multiplayer_matches m
      JOIN multiplayer_members mm ON mm."roomId" = m."roomId"
      CROSS JOIN LATERAL (SELECT (m.game #>> '{match,progress,state,version}')::bigint AS version) v
      WHERE m.id = ${matchId} AND mm."playerId" = ${playerId} AND NOT mm."isBot"
        AND EXISTS (
          SELECT 1 FROM jsonb_array_elements(m.game #> '{match,progress,state,players}') AS pawn
          WHERE pawn ->> 'id' = mm.id
        )`;
    if (!row) throw new NotFoundException('Không tìm thấy trận.');
    return row;
  }

  private projectSnapshot(game: Prisma.JsonValue | null): GameSnapshot {
    const { match, cosmeticsByPlayer } = game as unknown as Saved;
    const { roomId, matchId, board, progress: { state } } = match;
    return { protocolVersion: 1, roomId, matchId, board, state, version: state.version, cosmeticsByPlayer };
  }

  async reconnect(playerId: string, matchId: string) {
    return this.presence(playerId, matchId, 'RECONNECT');
  }

  async disconnect(playerId: string, matchId: string) {
    return this.presence(playerId, matchId, 'DISCONNECT');
  }

  async abandon(playerId: string, matchId: string) {
    return this.presence(playerId, matchId, 'ABANDON');
  }

  private async presence(playerId: string, matchId: string, action: 'RECONNECT' | 'DISCONNECT' | 'ABANDON') {
    const now = this.now();
    const result = await this.withMatch(matchId, playerId, async (tx, runtime, member) => {
      await this.advanceDue(tx, runtime, now);
      let changed = false;
      if (runtime.match.progress.state.deadlineAt !== null && member.active) {
        if (action === 'RECONNECT' && !member.connected) {
          await this.updateMember(tx, member, { connected: true, disconnectUntil: null });
          changed = true;
        } else if (action === 'DISCONNECT' && member.connected) {
          await this.updateMember(tx, member, { connected: false,
            disconnectUntil: new Date(now.getTime() + (this.options.reconnectWindowMs ?? RECONNECT_WINDOW_MS)) });
          await recordTelemetry(tx, { name: 'MATCH_DISCONNECTED', roomId: runtime.row.roomId, matchId, playerId, occurredAt: now });
          changed = true;
        } else if (action === 'ABANDON') {
          await this.forfeit(tx, runtime, [member], now.getTime());
          changed = true;
        }
      }
      if (changed || runtime.batches.length) await this.persist(tx, runtime);
      const snapshot = { ...getSnapshot(runtime.match), cosmeticsByPlayer: runtime.cosmeticsByPlayer };
      return { playerId: member.id, canPlay: member.active && member.connected && snapshot.state.deadlineAt !== null,
        snapshot, batches: runtime.batches };
    });
    await this.publish(matchId, result.batches);
    return result;
  }

  /**
   * Admin force-close. Runs under the same room row lock and persist path as gameplay, so no race reward is granted.
   * Returns closed=false when the match had already ended, including when an overdue deadline ends it now.
   */
  async adminClose(matchId: string, audit: (tx: Tx, info: { roomId: string; turnNumber: number; version: number }) => Promise<void>) {
    const reference = await this.db.multiplayerMatch.findUnique({ where: { id: matchId }, select: { roomId: true } });
    if (!reference) throw new NotFoundException({ code: 'MATCH_NOT_FOUND', message: 'Không tìm thấy trận.' });
    const now = this.now();
    const outcome = await this.db.$transaction(async (tx) => {
      await lockMultiplayerRoom(tx, reference.roomId);
      const runtime = await this.load(tx, matchId, reference.roomId);
      if (runtime.row.status !== 'ACTIVE') return { closed: false, batches: runtime.batches };
      await this.advanceDue(tx, runtime, now);
      const phase = runtime.match.progress.state.phase;
      if (phase === 'FINISHED' || phase === 'ABANDONED') {
        await this.persist(tx, runtime);
        return { closed: false, batches: runtime.batches };
      }
      const batch = abandonMatch(runtime.match);
      if (batch) runtime.batches.push(batch);
      runtime.botActionAt = null;
      await this.persist(tx, runtime, undefined, undefined, 'ADMIN_CLOSED');
      const { turnNumber, version } = runtime.match.progress.state;
      await audit(tx, { roomId: reference.roomId, turnNumber, version });
      return { closed: true, batches: runtime.batches };
    });
    await this.publish(matchId, outcome.batches);
    if (!outcome.closed) throw new ConflictException({ code: 'MATCH_NOT_ACTIVE', message: 'Trận đã kết thúc.' });
    return { roomId: reference.roomId };
  }

  async processDeadlines() {
    if (this.sweeping) return;
    this.sweeping = true;
    try {
      const now = this.now();
      const due = await this.db.multiplayerMatch.findMany({ where: { status: 'ACTIVE', deadlineAt: { lte: now } },
        select: { id: true, roomId: true }, orderBy: [{ deadlineAt: 'asc' }, { id: 'asc' }], take: 32 });
      for (const { id, roomId } of due) {
        const batches = await this.db.$transaction(async (tx) => {
          await lockMultiplayerRoom(tx, roomId);
          const runtime = await this.load(tx, id, roomId);
          await this.advanceDue(tx, runtime, now);
          if (runtime.batches.length) await this.persist(tx, runtime);
          return runtime.batches;
        });
        await this.publish(id, batches);
      }
      this.warned = false;
    } catch (error) {
      if (!this.warned) this.logger.warn(`Multiplayer deadline worker could not advance a persisted match (${error instanceof Error ? error.name : 'unknown'})`);
      this.warned = true;
    } finally {
      this.sweeping = false;
    }
  }

  private async withMatch<T>(matchId: string, playerId: string, run: (tx: Tx, runtime: Runtime, member: MultiplayerMember) => Promise<T>) {
    const reference = await this.db.multiplayerMatch.findUnique({ where: { id: matchId }, select: { roomId: true } });
    if (!reference) throw new NotFoundException('Không tìm thấy trận.');
    return this.db.$transaction(async (tx) => {
      await lockMultiplayerRoom(tx, reference.roomId);
      const runtime = await this.load(tx, matchId, reference.roomId);
      const member = runtime.members.find((entry) => entry.playerId === playerId && !entry.isBot);
      if (!member) throw new NotFoundException('Không tìm thấy trận.');
      return run(tx, runtime, member);
    });
  }

  private async load(tx: Tx, id: string, roomId: string): Promise<Runtime> {
    const [row, members] = await Promise.all([tx.multiplayerMatch.findUniqueOrThrow({ where: { id } }),
      tx.multiplayerMember.findMany({ where: { roomId }, orderBy: { slot: 'asc' } })]);
    const saved = row.game as unknown as Saved;
    const match = restoreMatch(saved.match);
    const participants = new Set(match.progress.state.players.map(({ id: playerId }) => playerId));
    return { row, match, members: members.filter((member) => participants.has(member.id)), botActionAt: saved.botActionAt, cosmeticsByPlayer: saved.cosmeticsByPlayer, batches: [] };
  }

  private async advanceDue(tx: Tx, runtime: Runtime, now: Date) {
    if (runtime.row.status !== 'ACTIVE') return;
    const wallTime = now.getTime();
    // Process each saved deadline in order, so downtime never grants extra turn time.
    for (let count = 0; count < 64; count++) {
      const { deadlineAt } = runtime.match.progress.state;
      if (deadlineAt === null) break;
      const expirationAt = collectPresenceDeadline(runtime.members);
      const actionAt = Math.min(deadlineAt, runtime.botActionAt ?? Infinity);
      const nextAt = Math.min(expirationAt, actionAt);
      if (nextAt > wallTime) break;
      if (expirationAt <= actionAt) {
        const affected = runtime.members.filter((member) => !member.isBot && !member.connected && member.active
          && member.disconnectUntil && member.disconnectUntil.getTime() <= expirationAt);
        await this.forfeit(tx, runtime, affected, expirationAt);
      } else {
        const events = advanceMatch(runtime.match, actionAt, this.random);
        if (!events.length) break;
        runtime.batches.push(...events);
        runtime.botActionAt = this.nextBotTime(runtime.match, actionAt);
      }
    }
  }

  private async updateMember(tx: Tx, member: MultiplayerMember, change: Partial<Pick<MultiplayerMember, 'active' | 'connected' | 'disconnectUntil'>>) {
    await tx.multiplayerMember.update({ where: { id: member.id }, data: change });
    Object.assign(member, change);
  }

  private async forfeit(tx: Tx, runtime: Runtime, members: MultiplayerMember[], at: number) {
    for (const member of members) await this.updateMember(tx, member, { active: false, connected: false, disconnectUntil: null });
    if (!runtime.members.some(potentiallyHuman)) {
      const abandoned = abandonMatch(runtime.match);
      if (abandoned) runtime.batches.push(abandoned);
      runtime.botActionAt = null;
      return;
    }
    for (const member of members) {
      const batch = setPlayerControl(runtime.match, member.id, true);
      if (batch) runtime.batches.push(batch);
      if (runtime.match.progress.state.currentPlayerId === member.id) runtime.botActionAt = this.nextBotTime(runtime.match, at);
    }
  }

  private async persist(tx: Tx, runtime: Runtime, receipts?: Receipt[], skillUse?: SkillUse, closeReason?: 'ADMIN_CLOSED') {
    const { match, row } = runtime;
    const { state } = match.progress;
    const status = state.phase === 'ABANDONED' ? 'ABANDONED' : state.phase === 'FINISHED' ? 'FINISHED' : 'ACTIVE';
    const batches = (row.batches as unknown as GameEventBatch[]).concat(runtime.batches).slice(-BATCH_LIMIT);
    await tx.multiplayerMatch.update({ where: { id: row.id }, data: {
      status, batches: json(batches), game: json({ match: serializeMatch(match), botActionAt: runtime.botActionAt, cosmeticsByPlayer: runtime.cosmeticsByPlayer }),
      deadlineAt: nextWake(match, runtime.members, runtime.botActionAt), ...(receipts ? { receipts: json(receipts) } : {}),
      ...(status !== 'ACTIVE' ? { result: json({ status, ...(state.result ?? {}), ...(closeReason ? { reason: closeReason } : {}) }) } : {}),
    } });
    if (status === 'FINISHED' && row.status === 'ACTIVE') {
      await this.settleFinish(tx, runtime, receipts ?? row.receipts as unknown as Receipt[], skillUse);
    } else if (skillUse) {
      await lockPlayer(tx, skillUse.playerId);
      await recordAchievementMetric(tx, skillUse.playerId, 'SKILL_DICE_USED', `${row.id}:${skillUse.requestId}`);
      await reconcileAchievements(tx, skillUse.playerId, this.now());
    }
    if (status !== 'ACTIVE') {
      await recordTelemetry(tx, { name: status === 'FINISHED' ? 'MATCH_COMPLETED' : 'MATCH_ABANDONED',
        roomId: row.roomId, matchId: row.id, turns: state.turnNumber,
        reason: status === 'ABANDONED' ? 'ABANDONED' : state.result?.reason, occurredAt: this.now() });
      await tx.multiplayerRoom.update({ where: { id: row.roomId }, data: { status: 'CLOSED', revision: { increment: 1 } } });
      await tx.multiplayerMember.updateMany({ where: { roomId: row.roomId, active: true },
        data: { active: false, connected: false, disconnectUntil: null } });
    }
  }

  private async settleFinish(tx: Tx, runtime: Runtime, receipts: readonly Receipt[], skillUse?: SkillUse) {
    const { state } = runtime.match.progress;
    const recent = new Map<string, number>();
    for (const { memberId, rollTurn } of receipts) {
      if (rollTurn !== undefined) recent.set(memberId, Math.max(rollTurn, recent.get(memberId) ?? 0));
    }
    // Gold, winning and a skill that finished the race take the same sorted player locks.
    const humans = runtime.members.filter((member) => member.active && !member.isBot && member.playerId)
      .sort((a, b) => a.playerId!.localeCompare(b.playerId!));
    const now = this.now();
    for (const member of humans) {
      const pawn = state.players.find(({ id }) => id === member.id);
      const gold = raceGold('multiplayer', state.result?.winnerId === member.id, pawn?.runCoins ?? 0,
        recentlyRolled(recent.get(member.id), state.turnNumber, state.players.length));
      const playerId = member.playerId!;
      const winner = pawn?.isBot === false && state.result?.winnerId === member.id
        && hasManualMultiplayerRoll(receipts, runtime.row.id, runtime.row.roomId, member.id);
      const skill = skillUse?.playerId === playerId ? skillUse : undefined;
      if (!gold && !winner && !skill) continue;
      await lockPlayer(tx, playerId);
      if (gold) await changeGold(tx, playerId, gold, MULTIPLAYER_RACE_REWARD, runtime.row.id, now);
      if (winner) await recordAchievementMetric(tx, playerId, 'MULTIPLAYER_WINS', runtime.row.id);
      if (skill) await recordAchievementMetric(tx, playerId, 'SKILL_DICE_USED', `${runtime.row.id}:${skill.requestId}`);
      if (winner || skill) await reconcileAchievements(tx, playerId, now);
    }
  }

  private async publish(matchId: string, batches: GameEventBatch[]) {
    const roomId = batches[0]?.roomId;
    if (!roomId || !this.options.publish) return;
    try { await this.options.publish(roomId, batches); }
    catch { this.logger.warn(`Multiplayer notification deferred to resync (match=${matchId})`); }
  }

  private nextBotTime(match: Match, at: number) {
    const state = match.progress.state;
    return state.players.some(({ id, isBot }) => id === state.currentPlayerId && isBot)
      ? at + (this.options.botDelayMs ?? 600) : null;
  }

  private now() { return this.options.now?.() ?? new Date(); }
  private readonly random = (maxExclusive: number) => this.options.random?.(maxExclusive) ?? randomInt(maxExclusive);
}
