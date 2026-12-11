import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type PrismaClient } from '@prisma/client';
import { DB, withPlayerLock } from '../database';
import { AdventureService } from '../adventure/adventure.service';
import { MultiplayerLobbyService } from '../multiplayer/lobby/multiplayer-lobby.service';
import { MultiplayerMatchService } from '../multiplayer/match/multiplayer-match.service';
import { MultiplayerGateway } from '../multiplayer/multiplayer.gateway';
import { changeGold, ensureWallet, readWallet } from '../wallet/wallet.service';
import { hashPassword } from '../account/credentials';
import { recordAudit } from './admin-auth.service';
import { buildDashboard, type LedgerSum } from './admin-dashboard';
import {
  DEFAULT_RESET_PASSWORD, isStale, isUuid, parseAuditAction, parseBodyNote, parseCursor, parseDashboardRange, parseMatchKind, parseReason,
  parseSearch, parseWalletAdjustment,
} from './admin-input';

type Tx = Prisma.TransactionClient;
const PAGE = 20;
const RECENT_BATCHES = 20;
const ADMIN_ADJUST = 'ADMIN_ADJUST';

type GameState = { phase?: string; turnNumber?: number; version?: number; currentPlayerId?: string | null;
  players?: { id: string; name?: string; isBot?: boolean; nodeId?: string; runCoins?: number }[] };

function gameState(game: Prisma.JsonValue | null | undefined): GameState {
  const state = (game as { match?: { progress?: { state?: GameState } } } | null)?.match?.progress?.state;
  return state ?? {};
}

function recent(batches: Prisma.JsonValue) {
  return Array.isArray(batches) ? batches.slice(-RECENT_BATCHES) : [];
}

function page<T extends { id: string }>(rows: T[]) {
  const items = rows.slice(0, PAGE);
  return { items, nextCursor: rows.length > PAGE ? items[items.length - 1].id : null };
}

function playerNotFound() {
  return new NotFoundException({ code: 'PLAYER_NOT_FOUND', message: 'Không tìm thấy người chơi.' });
}

function matchNotFound() {
  return new NotFoundException({ code: 'MATCH_NOT_FOUND', message: 'Không tìm thấy trận.' });
}

async function lockExistingPlayer(tx: Tx, playerId: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM users WHERE id = ${playerId} FOR UPDATE`;
  if (!rows.length) throw playerNotFound();
}

@Injectable()
export class AdminService {
  constructor(
    @Inject(DB) private readonly db: PrismaClient,
    @Inject(MultiplayerMatchService) private readonly matches: MultiplayerMatchService,
    @Inject(MultiplayerLobbyService) private readonly lobby: MultiplayerLobbyService,
    @Inject(AdventureService) private readonly adventure: AdventureService,
    @Inject(MultiplayerGateway) private readonly gateway: MultiplayerGateway,
  ) {}

  // ---- Players ----

  async searchPlayers(q: unknown, cursorInput: unknown) {
    const query = parseSearch(q);
    const cursor = parseCursor(cursorInput);
    const where: Prisma.UserWhereInput = !query ? {} : { OR: [
      { email: { contains: query.toLowerCase(), mode: 'insensitive' } },
      { profile: { displayName: { contains: query, mode: 'insensitive' } } },
      ...(isUuid(query) ? [{ id: query.toLowerCase() }] : []),
    ] };
    const rows = await this.db.user.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: PAGE + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: { id: true, email: true, createdAt: true, bannedAt: true, profile: { select: { displayName: true } } } });
    const result = page(rows);
    return { ...result, items: result.items.map(({ profile, ...user }) => ({ ...user, displayName: profile?.displayName ?? null })) };
  }

  async player(id: string) {
    const now = new Date();
    const user = await this.db.user.findUnique({ where: { id }, select: {
      id: true, email: true, createdAt: true, bannedAt: true, banReason: true,
      profile: { select: { displayName: true, xp: true, avatarId: true, frameId: true } },
    } });
    if (!user) throw playerNotFound();
    const [wallet, progress, achievements, cosmetics, equipment, activeSessions] = await Promise.all([
      withPlayerLock(this.db, id, (tx) => readWallet(tx, id, now)),
      this.db.adventureProgress.findMany({ where: { playerId: id }, orderBy: { stageId: 'asc' },
        select: { stageId: true, bestStars: true, bestTurns: true, wins: true } }),
      this.db.playerAchievement.findMany({ where: { playerId: id }, orderBy: { unlockedAt: 'asc' },
        select: { achievementId: true, unlockedAt: true, rewardedAt: true } }),
      this.db.playerCosmetic.findMany({ where: { playerId: id }, orderBy: { cosmeticId: 'asc' }, select: { cosmeticId: true } }),
      this.db.playerEquipment.findMany({ where: { playerId: id }, orderBy: { slot: 'asc' }, select: { slot: true, cosmeticId: true } }),
      this.db.authSession.count({ where: { playerId: id, revokedAt: null, refreshExpiresAt: { gt: now } } }),
    ]);
    return {
      id: user.id, email: user.email, createdAt: user.createdAt, profile: user.profile, wallet, progress, achievements,
      cosmetics: cosmetics.map(({ cosmeticId }) => cosmeticId), equipment,
      bannedAt: user.bannedAt, banReason: user.banReason, activeSessions,
    };
  }

  async ledger(id: string, cursorInput: unknown) {
    const cursor = parseCursor(cursorInput);
    if (!await this.db.user.findUnique({ where: { id }, select: { id: true } })) throw playerNotFound();
    const rows = await this.db.walletTransaction.findMany({ where: { playerId: id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: PAGE + 1, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: { id: true, currency: true, amount: true, balance: true, reason: true, referenceId: true, createdAt: true } });
    return page(rows);
  }

  async adjustWallet(id: string, input: unknown, ip: string | null) {
    const adjustment = parseWalletAdjustment(input);
    return this.db.$transaction(async (tx) => {
      await lockExistingPlayer(tx, id);
      const key = { playerId: id, currency: adjustment.currency, reason: ADMIN_ADJUST, referenceId: adjustment.requestId };
      const prior = await tx.walletTransaction.findUnique({ where: { playerId_currency_reason_referenceId: key } });
      if (prior) {
        if (prior.amount !== adjustment.amount) {
          throw new ConflictException({ code: 'LEDGER_REFERENCE_CONFLICT', message: 'requestId đã dùng cho một điều chỉnh khác.' });
        }
        return { balance: prior.balance, transactionId: prior.id };
      }
      const before = (await ensureWallet(tx, id)).gold;
      const balance = await changeGold(tx, id, adjustment.amount, ADMIN_ADJUST, adjustment.requestId);
      const entry = await tx.walletTransaction.findUniqueOrThrow({ where: { playerId_currency_reason_referenceId: key }, select: { id: true } });
      await recordAudit(tx, { action: 'WALLET_ADJUST', targetType: 'PLAYER', targetId: id, note: adjustment.note, ip,
        data: { currency: adjustment.currency, amount: adjustment.amount, balanceBefore: before, balanceAfter: balance,
          requestId: adjustment.requestId, transactionId: entry.id } });
      return { balance, transactionId: entry.id };
    });
  }

  async ban(id: string, input: unknown, ip: string | null) {
    const reason = parseReason(input);
    const result = await this.db.$transaction(async (tx) => {
      await lockExistingPlayer(tx, id);
      const user = await tx.user.findUniqueOrThrow({ where: { id }, select: { bannedAt: true } });
      if (user.bannedAt) throw new ConflictException({ code: 'PLAYER_ALREADY_BANNED', message: 'Tài khoản đang bị khóa.' });
      const bannedAt = new Date();
      await tx.user.update({ where: { id }, data: { bannedAt, banReason: reason } });
      const revoked = await tx.authSession.updateMany({ where: { playerId: id, revokedAt: null }, data: { revokedAt: bannedAt } });
      await recordAudit(tx, { action: 'PLAYER_BAN', targetType: 'PLAYER', targetId: id, note: reason, ip,
        data: { revokedSessions: revoked.count } });
      return { bannedAt, revokedSessions: revoked.count };
    });
    const socketsDisconnected = await this.gateway.disconnectPlayer(id).catch(() => false);
    return { ...result, socketsDisconnected };
  }

  async unban(id: string, input: unknown, ip: string | null) {
    const note = parseBodyNote(input);
    return this.db.$transaction(async (tx) => {
      await lockExistingPlayer(tx, id);
      const user = await tx.user.findUniqueOrThrow({ where: { id }, select: { bannedAt: true, banReason: true } });
      if (!user.bannedAt) throw new ConflictException({ code: 'PLAYER_NOT_BANNED', message: 'Tài khoản không bị khóa.' });
      await tx.user.update({ where: { id }, data: { bannedAt: null, banReason: null } });
      await recordAudit(tx, { action: 'PLAYER_UNBAN', targetType: 'PLAYER', targetId: id, note, ip,
        data: { bannedAt: user.bannedAt.toISOString(), banReason: user.banReason } });
      return { bannedAt: null };
    });
  }

  /** Resets the player's password to DEFAULT_RESET_PASSWORD, revokes every session and disconnects sockets. */
  async resetPassword(id: string, ip: string | null) {
    const passwordHash = await hashPassword(DEFAULT_RESET_PASSWORD);
    const result = await this.db.$transaction(async (tx) => {
      await lockExistingPlayer(tx, id);
      const resetAt = new Date();
      await tx.user.update({ where: { id }, data: { passwordHash } });
      const revoked = await tx.authSession.updateMany({ where: { playerId: id, revokedAt: null }, data: { revokedAt: resetAt } });
      await recordAudit(tx, { action: 'PLAYER_PASSWORD_RESET', targetType: 'PLAYER', targetId: id, ip,
        data: { revokedSessions: revoked.count } });
      return { resetAt, revokedSessions: revoked.count };
    });
    const socketsDisconnected = await this.gateway.disconnectPlayer(id).catch(() => false);
    return { ...result, password: DEFAULT_RESET_PASSWORD, socketsDisconnected };
  }

  // ---- Matches ----

  async listMatches(kindInput: unknown, now: Date = new Date()) {
    const kind = kindInput === undefined || kindInput === '' ? undefined : parseMatchKind(kindInput);
    const [rooms, adventures] = await Promise.all([
      kind === 'adventure' ? [] : this.db.multiplayerRoom.findMany({ where: { status: { not: 'CLOSED' } },
        orderBy: { updatedAt: 'desc' }, take: 200, include: { members: { orderBy: { slot: 'asc' } }, match: true } }),
      kind === 'multiplayer' ? [] : this.db.adventureMatch.findMany({ where: { status: 'ACTIVE' }, orderBy: { updatedAt: 'desc' }, take: 200,
        select: { id: true, playerId: true, stageId: true, status: true, game: true, deadlineAt: true, updatedAt: true } }),
    ]);
    const multiplayer = rooms.filter((room) => !room.match || room.match.status === 'ACTIVE').map((room) => {
      const match = room.match;
      const updatedAt = match && match.updatedAt > room.updatedAt ? match.updatedAt : room.updatedAt;
      const deadlineAt = match?.deadlineAt ?? null;
      return {
        kind: 'multiplayer' as const, id: match?.id ?? room.id, roomId: room.id, roomCode: room.code, status: match?.status ?? room.status,
        roomStatus: room.status, mode: room.mode,
        players: room.members.map(({ id, playerId, displayName, isBot, connected, active }) => ({ id, playerId, displayName, isBot, connected, active })),
        turnNumber: match ? gameState(match.game).turnNumber ?? null : null, revision: room.revision, deadlineAt, updatedAt,
        stale: isStale(deadlineAt, updatedAt, now),
      };
    });
    const adventure = adventures.map((row) => ({
      kind: 'adventure' as const, id: row.id, playerId: row.playerId, stageId: row.stageId, status: row.status,
      turnNumber: gameState(row.game).turnNumber ?? null, deadlineAt: row.deadlineAt, updatedAt: row.updatedAt,
      stale: isStale(row.deadlineAt, row.updatedAt, now),
    }));
    return { items: [...multiplayer, ...adventure] };
  }

  async matchDetail(kindInput: unknown, id: string, now: Date = new Date()) {
    const kind = parseMatchKind(kindInput);
    if (kind === 'adventure') {
      const row = await this.db.adventureMatch.findUnique({ where: { id }, include: {
        user: { select: { email: true, profile: { select: { displayName: true } } } } } });
      if (!row) throw matchNotFound();
      const state = gameState(row.game);
      return {
        kind, id: row.id, playerId: row.playerId, email: row.user.email, displayName: row.user.profile?.displayName ?? null,
        stageId: row.stageId, status: row.status, phase: state.phase ?? null, turnNumber: state.turnNumber ?? null,
        version: state.version ?? null, currentPlayerId: state.currentPlayerId ?? null, players: state.players ?? [],
        result: row.result, deadlineAt: row.deadlineAt, createdAt: row.createdAt, updatedAt: row.updatedAt,
        stale: row.status === 'ACTIVE' && isStale(row.deadlineAt, row.updatedAt, now), batches: recent(row.batches),
      };
    }
    const room = await this.db.multiplayerRoom.findFirst({ where: { OR: [{ id }, { matchId: id }] },
      include: { members: { orderBy: { slot: 'asc' } }, match: true } });
    if (!room) throw matchNotFound();
    const match = room.match;
    const state = gameState(match?.game);
    const updatedAt = match && match.updatedAt > room.updatedAt ? match.updatedAt : room.updatedAt;
    const open = room.status !== 'CLOSED' && (!match || match.status === 'ACTIVE');
    return {
      kind, id: match?.id ?? room.id, matchId: match?.id ?? null, roomId: room.id, roomCode: room.code, roomStatus: room.status,
      status: match?.status ?? room.status, mode: room.mode, revision: room.revision, hostId: room.hostId,
      members: room.members.map(({ id: memberId, playerId, displayName, slot, isBot, ready, connected, active, disconnectUntil }) =>
        ({ id: memberId, playerId, displayName, slot, isBot, ready, connected, active, disconnectUntil })),
      phase: state.phase ?? null, turnNumber: state.turnNumber ?? null, version: state.version ?? null,
      currentPlayerId: state.currentPlayerId ?? null, players: state.players ?? [], result: match?.result ?? null,
      deadlineAt: match?.deadlineAt ?? null, createdAt: room.createdAt, updatedAt,
      stale: open && isStale(match?.deadlineAt ?? null, updatedAt, now), batches: match ? recent(match.batches) : [],
    };
  }

  async closeMatch(kindInput: unknown, id: string, input: unknown, ip: string | null) {
    const kind = parseMatchKind(kindInput);
    const note = parseBodyNote(input);
    if (kind === 'adventure') {
      await this.adventure.adminClose(id, (tx, info) => recordAudit(tx, { action: 'MATCH_FORCE_CLOSE', targetType: 'ADVENTURE_MATCH',
        targetId: id, note, ip, data: info }).then(() => undefined));
      return { status: 'ABANDONED' as const };
    }
    const room = await this.db.multiplayerRoom.findFirst({ where: { OR: [{ id }, { matchId: id }] }, select: { id: true, matchId: true } });
    if (!room) throw matchNotFound();
    if (room.matchId) {
      const matchId = room.matchId;
      await this.matches.adminClose(matchId, (tx, info) => recordAudit(tx, { action: 'MATCH_FORCE_CLOSE', targetType: 'MULTIPLAYER_MATCH',
        targetId: matchId, note, ip, data: info }).then(() => undefined));
      await this.gateway.closeRoom(room.id).catch(() => undefined);
      return { status: 'ABANDONED' as const };
    }
    const result = await this.lobby.adminCloseRoom(room.id, (tx, info) => recordAudit(tx, { action: 'ROOM_FORCE_CLOSE',
      targetType: 'MULTIPLAYER_ROOM', targetId: room.id, note, ip, data: { code: info.code, previousStatus: info.status } }).then(() => undefined));
    await this.gateway.closeRoom(room.id).catch(() => undefined);
    return result;
  }

  // ---- Dashboard & audit ----

  async dashboard(fromInput: unknown, toInput: unknown) {
    const { from, end } = parseDashboardRange(fromInput, toInput);
    const [events, ledger] = await Promise.all([
      this.db.telemetryEvent.findMany({ where: { occurredAt: { gte: from, lt: end } },
        select: { name: true, occurredAt: true, playerId: true, matchId: true, stageId: true, roomId: true } }),
      this.db.$queryRaw<{ day: string; currency: string; admin: boolean; issued: bigint; spent: bigint; net: bigint }[]>`
        SELECT to_char(date_trunc('day', "createdAt"), 'YYYY-MM-DD') AS day, currency, (reason = ${ADMIN_ADJUST}) AS admin,
               COALESCE(SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END), 0)::bigint AS issued,
               COALESCE(SUM(CASE WHEN amount < 0 THEN -amount ELSE 0 END), 0)::bigint AS spent,
               COALESCE(SUM(amount), 0)::bigint AS net
        FROM wallet_transactions
        WHERE "createdAt" >= (${from.toISOString()}::timestamptz AT TIME ZONE 'UTC')
          AND "createdAt" < (${end.toISOString()}::timestamptz AT TIME ZONE 'UTC')
        GROUP BY 1, 2, 3`,
    ]);
    const sums: LedgerSum[] = ledger.map((row) => ({ day: row.day, currency: row.currency, admin: row.admin,
      issued: Number(row.issued), spent: Number(row.spent), net: Number(row.net) }));
    return buildDashboard(events, sums, from, end);
  }

  async audit(actionInput: unknown, targetIdInput: unknown, cursorInput: unknown) {
    const action = parseAuditAction(actionInput);
    const cursor = parseCursor(cursorInput);
    const targetId = typeof targetIdInput === 'string' && targetIdInput.trim() ? targetIdInput.trim().slice(0, 128) : undefined;
    const rows = await this.db.adminAuditLog.findMany({ where: { ...(action ? { action } : {}), ...(targetId ? { targetId } : {}) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: PAGE + 1, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) });
    return page(rows);
  }
}
