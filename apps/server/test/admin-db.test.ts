import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { PrismaClient } from '@prisma/client';
import { createDemoBoard } from '@dice-rush/game-config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adventureWorlds } from '../../../packages/game-config/src/adventure';
import { hashPassword } from '../src/account/credentials';
import { AppModule } from '../src/app.module';
import { MultiplayerLobbyService } from '../src/multiplayer/lobby/multiplayer-lobby.service';

const databaseUrl = process.env.DICE_RUSH_TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)('admin console API with PostgreSQL', () => {
  const adminEmail = `admin-${randomUUID()}@ops.test`;
  const adminPassword = 'admin password 2026';
  const password = 'player password 42';
  const startedAt = new Date();
  const saved = { db: process.env.DATABASE_URL, email: process.env.ADMIN_EMAIL, hash: process.env.ADMIN_PASSWORD_HASH };
  const players: string[] = [];
  const rooms: string[] = [];
  let db: PrismaClient;
  let app: INestApplication;
  let base: string;
  let adminToken: string;

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    process.env.ADMIN_EMAIL = adminEmail;
    process.env.ADMIN_PASSWORD_HASH = await hashPassword(adminPassword);
    db = new PrismaClient({ datasourceUrl: databaseUrl });
    app = await NestFactory.create(AppModule.withDemo({},
      { createBoard: (authored) => authored, sweepIntervalMs: 0, rollWindowMs: 60_000 },
      { lobby: { sweepIntervalMs: 0 }, match: { sweepIntervalMs: 0, rollWindowMs: 60_000, createBoard: createDemoBoard } }), { logger: false });
    await app.listen(0, '127.0.0.1');
    base = await app.getUrl();
    const login = await call('/api/admin/login', 'POST', { email: adminEmail, password: adminPassword });
    expect(login.status).toBe(200);
    adminToken = (await login.json()).token;
  });

  afterAll(async () => {
    try {
      if (db) {
        await db.telemetryEvent.deleteMany({ where: { OR: [{ playerId: { in: players } }, { roomId: { in: rooms } }] } });
        await db.multiplayerRoom.deleteMany({ where: { id: { in: rooms } } });
        await db.matchmakingEntry.deleteMany({ where: { playerId: { in: players } } });
        await db.user.deleteMany({ where: { id: { in: players } } });
        await db.adminAuditLog.deleteMany({ where: { createdAt: { gte: startedAt } } });
        await db.adminSession.deleteMany({ where: { createdAt: { gte: startedAt } } });
      }
    } finally {
      await app?.close();
      await db?.$disconnect();
      for (const [key, value] of [['DATABASE_URL', saved.db], ['ADMIN_EMAIL', saved.email], ['ADMIN_PASSWORD_HASH', saved.hash]] as const) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  function call(path: string, method = 'GET', body?: unknown, token?: string) {
    return fetch(`${base}${path}`, { method, headers: { ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }) }, body: body === undefined ? undefined : JSON.stringify(body) });
  }
  const admin = (path: string, method = 'GET', body?: unknown) => call(`/api/admin${path}`, method, body, adminToken);

  async function player(displayName = 'Người chơi QA') {
    const email = `p-${randomUUID()}@player.test`;
    const registered = await call('/api/v1/auth/register', 'POST', { email, password, displayName });
    expect(registered.status).toBe(201);
    const { profile } = await registered.json();
    players.push(profile.id);
    return { id: profile.id as string, email, login: async () => {
      const response = await call('/api/v1/auth/login', 'POST', { email, password });
      return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie') ?? '' };
    } };
  }

  async function auditCount(action: string, targetId: string) {
    return db.adminAuditLog.count({ where: { action, targetId } });
  }

  it('separates admin and player sessions (AC-ADM-01, AC-ADM-05)', async () => {
    expect(await (await admin('/me')).json()).toMatchObject({ email: adminEmail });
    expect(await db.adminAuditLog.count({ where: { action: 'ADMIN_LOGIN', createdAt: { gte: startedAt } } })).toBeGreaterThanOrEqual(1);
    const user = await player();
    const { body } = await user.login();
    expect((await call('/api/admin/me', 'GET', undefined, body.accessToken)).status).toBe(401);
    expect((await call('/api/v1/auth/me', 'GET', undefined, adminToken)).status).toBe(401);
    expect((await call('/api/admin/players?q=ab')).status).toBe(401);
  });

  it('finds a player by partial email, case-insensitive Vietnamese name and exact id (AC-ADM-10)', async () => {
    const user = await player('Rồng Vàng');
    const fragment = user.email.slice(0, 10);
    for (const q of [fragment, 'rồng', user.id]) {
      const response = await admin(`/players?q=${encodeURIComponent(q)}`);
      expect(response.status).toBe(200);
      expect((await response.json()).items.map(({ id }: { id: string }) => id)).toContain(user.id);
    }
    const all = await admin('/players?q=');
    expect(all.status).toBe(200);
    expect((await all.json()).items.map(({ id }: { id: string }) => id)).toContain(user.id);
    expect((await admin('/players')).status).toBe(200);
    expect((await admin('/players?q=a')).status).toBe(400);
  });

  it('shows the same wallet as the player sees and 404s unknown players (AC-ADM-11, AC-ADM-19)', async () => {
    const user = await player();
    const { body } = await user.login();
    const own = await (await call('/api/v1/wallet', 'GET', undefined, body.accessToken)).json();
    const detail = await (await admin(`/players/${user.id}`)).json();
    expect(detail.wallet).toMatchObject({ gold: own.gold, energy: own.energy, dice: own.dice, vip: own.vip });
    expect(detail).toMatchObject({ email: user.email, profile: { displayName: 'Người chơi QA' }, bannedAt: null, activeSessions: 1 });
    expect(Array.isArray(detail.progress) && Array.isArray(detail.achievements) && Array.isArray(detail.cosmetics)).toBe(true);
    const unknown = randomUUID();
    for (const [path, method, payload] of [
      [`/players/${unknown}`, 'GET', undefined], [`/players/${unknown}/ledger`, 'GET', undefined],
      [`/players/${unknown}/wallet-adjustments`, 'POST', { requestId: randomUUID(), currency: 'GOLD', amount: 5, note: 'không tồn tại' }],
      [`/players/${unknown}/ban`, 'POST', { reason: 'không tồn tại' }], [`/players/${unknown}/unban`, 'POST', { note: 'không tồn tại' }],
    ] as const) {
      const response = await admin(path, method, payload);
      expect(response.status).toBe(404);
      expect(await response.json()).toMatchObject({ code: 'PLAYER_NOT_FOUND' });
    }
  });

  it('adjusts Gold once per requestId, never below zero, with ledger and audit (AC-ADM-12..15, AC-ADM-40)', async () => {
    const user = await player();
    // Registration does not create the wallet; the admin detail view initializes it like GET /api/v1/wallet.
    expect((await admin(`/players/${user.id}`)).status).toBe(200);
    await db.wallet.update({ where: { playerId: user.id }, data: { gold: 100 } });
    const requestId = randomUUID();
    const body = { requestId, currency: 'GOLD', amount: 50, note: 'Bồi hoàn lỗi mạng' };
    const first = await admin(`/players/${user.id}/wallet-adjustments`, 'POST', body);
    expect(first.status).toBe(200);
    const result = await first.json();
    expect(result.balance).toBe(150);
    const entries = await db.walletTransaction.findMany({ where: { playerId: user.id, reason: 'ADMIN_ADJUST' } });
    expect(entries).toEqual([expect.objectContaining({ id: result.transactionId, currency: 'GOLD', referenceId: requestId, amount: 50, balance: 150 })]);
    const audit = await db.adminAuditLog.findMany({ where: { action: 'WALLET_ADJUST', targetId: user.id } });
    expect(audit).toEqual([expect.objectContaining({ note: 'Bồi hoàn lỗi mạng',
      data: expect.objectContaining({ amount: 50, balanceBefore: 100, balanceAfter: 150 }) })]);

    const retry = await admin(`/players/${user.id}/wallet-adjustments`, 'POST', body);
    expect(retry.status).toBe(200);
    expect(await retry.json()).toEqual(result);
    const conflict = await admin(`/players/${user.id}/wallet-adjustments`, 'POST', { ...body, amount: 60 });
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toMatchObject({ code: 'LEDGER_REFERENCE_CONFLICT' });
    expect(await db.walletTransaction.count({ where: { playerId: user.id, reason: 'ADMIN_ADJUST' } })).toBe(1);
    expect(await auditCount('WALLET_ADJUST', user.id)).toBe(1);

    await db.wallet.update({ where: { playerId: user.id }, data: { gold: 30 } });
    const overdraw = await admin(`/players/${user.id}/wallet-adjustments`, 'POST', { ...body, requestId: randomUUID(), amount: -50 });
    expect(overdraw.status).toBe(409);
    expect(await overdraw.json()).toMatchObject({ code: 'INSUFFICIENT_GOLD' });
    for (const invalid of [{ ...body, requestId: randomUUID(), note: 'abc' }, { ...body, requestId: randomUUID(), amount: 0 },
      { ...body, requestId: randomUUID(), currency: 'ENERGY' }, { ...body, requestId: 'R' }]) {
      expect((await admin(`/players/${user.id}/wallet-adjustments`, 'POST', invalid)).status).toBe(400);
    }
    expect((await db.wallet.findUniqueOrThrow({ where: { playerId: user.id } })).gold).toBe(30);
    expect(await db.walletTransaction.count({ where: { playerId: user.id, reason: 'ADMIN_ADJUST' } })).toBe(1);
    expect(await auditCount('WALLET_ADJUST', user.id)).toBe(1);

    const ledger = await (await admin(`/players/${user.id}/ledger`)).json();
    expect(ledger.items[0]).toMatchObject({ reason: 'ADMIN_ADJUST', balance: 150 });
  });

  it('resets a player password to the default, revoking sessions and keeping the password out of the audit', async () => {
    const user = await player();
    const session = await user.login();
    const reset = await admin(`/players/${user.id}/password-reset`, 'POST', {});
    expect(reset.status).toBe(200);
    expect(await reset.json()).toMatchObject({ password: '123456a@', revokedSessions: 1, socketsDisconnected: true });
    expect((await call('/api/v1/wallet', 'GET', undefined, session.body.accessToken)).status).toBe(401);
    expect((await user.login()).status).toBe(401);
    const relogin = await call('/api/v1/auth/login', 'POST', { email: user.email, password: '123456a@' });
    expect(relogin.status).toBe(200);
    expect(await auditCount('PLAYER_PASSWORD_RESET', user.id)).toBe(1);
    const audit = await db.adminAuditLog.findFirstOrThrow({ where: { action: 'PLAYER_PASSWORD_RESET', targetId: user.id } });
    expect(JSON.stringify(audit)).not.toContain('123456a@');
    expect((await admin(`/players/${randomUUID()}/password-reset`, 'POST', {})).status).toBe(404);
  });

  it('bans and unbans a player, revoking sessions and blocking login and refresh (AC-ADM-16..18)', async () => {
    const user = await player();
    const first = await user.login();
    const second = await user.login();
    expect((await admin(`/players/${user.id}/ban`, 'POST', { reason: 'abc' })).status).toBe(400);
    const banned = await admin(`/players/${user.id}/ban`, 'POST', { reason: 'Gian lận vàng' });
    expect(banned.status).toBe(200);
    expect(await banned.json()).toMatchObject({ revokedSessions: 2, socketsDisconnected: true });
    expect(await db.authSession.count({ where: { playerId: user.id, revokedAt: null } })).toBe(0);
    for (const token of [first.body.accessToken, second.body.accessToken]) {
      expect((await call('/api/v1/wallet', 'GET', undefined, token)).status).toBe(401);
    }
    const loginsBefore = await db.telemetryEvent.count({ where: { playerId: user.id, name: 'USER_LOGIN' } });
    const blocked = await user.login();
    expect(blocked.status).toBe(403);
    expect(blocked.body).toMatchObject({ code: 'ACCOUNT_BANNED' });
    expect(await db.authSession.count({ where: { playerId: user.id } })).toBe(2);
    expect(await db.telemetryEvent.count({ where: { playerId: user.id, name: 'USER_LOGIN' } })).toBe(loginsBefore);
    const refreshCookie = first.cookie.split(';')[0];
    const refresh = await fetch(`${base}/api/v1/auth/refresh`, { method: 'POST', headers: { Cookie: refreshCookie } });
    expect([401, 403]).toContain(refresh.status);
    expect((await admin(`/players/${user.id}/ban`, 'POST', { reason: 'Khóa lần hai' })).status).toBe(409);
    expect(await auditCount('PLAYER_BAN', user.id)).toBe(1);

    expect((await admin(`/players/${user.id}/unban`, 'POST', { note: 'Đã xác minh' })).status).toBe(200);
    expect(await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { bannedAt: true, banReason: true } }))
      .toEqual({ bannedAt: null, banReason: null });
    expect((await user.login()).status).toBe(200);
    expect((await admin(`/players/${user.id}/unban`, 'POST', { note: 'Mở khóa lần hai' })).status).toBe(409);
    expect(await auditCount('PLAYER_UNBAN', user.id)).toBe(1);
  });

  async function activeMultiplayer() {
    const lobby = app.get(MultiplayerLobbyService);
    const host = await player('Chủ phòng');
    const guest = await player('Khách');
    const room = await lobby.create({ id: host.id, displayName: 'Chủ phòng' });
    rooms.push(room.id);
    await lobby.join({ id: guest.id, displayName: 'Khách' }, room.code);
    for (const user of [host, guest]) {
      await lobby.presence(user.id, room.id, true);
      await lobby.ready(user.id, room.id, true);
    }
    const started = await lobby.start(host.id, room.id);
    return { host, guest, roomId: room.id, matchId: started.matchId as string };
  }

  it('lists open rooms and matches, shows details read-only and force-closes a multiplayer match (AC-ADM-20..23, 25)', async () => {
    const lobby = app.get(MultiplayerLobbyService);
    const waitingHost = await player('Phòng chờ');
    const waiting = await lobby.create({ id: waitingHost.id, displayName: 'Phòng chờ' });
    rooms.push(waiting.id);
    const { host, roomId, matchId } = await activeMultiplayer();

    const list = await (await admin('/matches')).json();
    const ids = list.items.map(({ id }: { id: string }) => id);
    expect(ids).toEqual(expect.arrayContaining([waiting.id, matchId]));
    expect(list.items.find(({ id }: { id: string }) => id === matchId)).toMatchObject({ kind: 'multiplayer', status: 'ACTIVE', stale: false,
      roomId, revision: expect.any(Number) });

    const before = await db.multiplayerMatch.findUniqueOrThrow({ where: { id: matchId } });
    const detail = await (await admin(`/matches/multiplayer/${matchId}`)).json();
    expect(detail).toMatchObject({ matchId, roomId, phase: 'WAITING_ROLL', members: expect.any(Array), batches: expect.any(Array) });
    expect(detail.members.map(({ isBot }: { isBot: boolean }) => isBot)).toEqual([false, false]);
    expect((await db.multiplayerMatch.findUniqueOrThrow({ where: { id: matchId } })).updatedAt).toEqual(before.updatedAt);

    expect((await admin(`/matches/multiplayer/${matchId}/close`, 'POST', { note: 'x' })).status).toBe(400);
    const closed = await admin(`/matches/multiplayer/${matchId}/close`, 'POST', { note: 'Trận bị kẹt' });
    expect(closed.status).toBe(200);
    expect(await closed.json()).toEqual({ status: 'ABANDONED' });
    const match = await db.multiplayerMatch.findUniqueOrThrow({ where: { id: matchId } });
    expect(match.status).toBe('ABANDONED');
    expect(match.result).toMatchObject({ status: 'ABANDONED', reason: 'ADMIN_CLOSED' });
    const room = await db.multiplayerRoom.findUniqueOrThrow({ where: { id: roomId }, include: { members: true } });
    expect(room.status).toBe('CLOSED');
    expect(room.members.every(({ active }) => !active)).toBe(true);
    expect(await db.telemetryEvent.count({ where: { matchId, name: 'MATCH_ABANDONED' } })).toBe(1);
    expect(await db.walletTransaction.count({ where: { referenceId: matchId, reason: 'MULTIPLAYER_RACE_REWARD' } })).toBe(0);
    expect(await auditCount('MATCH_FORCE_CLOSE', matchId)).toBe(1);

    const { body } = await host.login();
    expect(await (await call(`/api/v1/multiplayer/matches/${matchId}/reward`, 'GET', undefined, body.accessToken)).json()).toEqual({ gold: 0 });
    const again = await admin(`/matches/multiplayer/${matchId}/close`, 'POST', { note: 'Đóng lại lần nữa' });
    expect(again.status).toBe(409);
    expect(await again.json()).toMatchObject({ code: 'MATCH_NOT_ACTIVE' });
    expect(await auditCount('MATCH_FORCE_CLOSE', matchId)).toBe(1);
    expect((await (await admin('/matches')).json()).items.map(({ id }: { id: string }) => id)).not.toContain(matchId);

    const roomClose = await admin(`/matches/multiplayer/${waiting.id}/close`, 'POST', { note: 'Phòng bỏ trống' });
    expect(roomClose.status).toBe(200);
    expect(await roomClose.json()).toEqual({ roomStatus: 'CLOSED' });
    expect(await auditCount('ROOM_FORCE_CLOSE', waiting.id)).toBe(1);
    const late = await player('Đến muộn');
    await expect(lobby.join({ id: late.id, displayName: 'Đến muộn' }, waiting.code)).rejects.toMatchObject({ status: 409 });
  });

  it('force-closes an Adventure match without rewards or progress (AC-ADM-24)', async () => {
    const user = await player();
    const { body } = await user.login();
    const stageId = adventureWorlds[0].stages[0].id;
    const started = await call(`/api/v1/adventure/stages/${stageId}/start`, 'POST', { requestId: randomUUID() }, body.accessToken);
    expect(started.status).toBe(200);
    const matchId = (await started.json()).snapshot.matchId as string;
    const listed = await (await admin('/matches?kind=adventure')).json();
    expect(listed.items.find(({ id }: { id: string }) => id === matchId)).toMatchObject({ kind: 'adventure', playerId: user.id, stale: false });

    const closed = await admin(`/matches/adventure/${matchId}/close`, 'POST', { note: 'Kẹt deadline' });
    expect(closed.status).toBe(200);
    expect((await db.adventureMatch.findUniqueOrThrow({ where: { id: matchId } })).status).toBe('ABANDONED');
    expect(await db.walletTransaction.count({ where: { playerId: user.id, reason: { in: ['ADVENTURE_WIN', 'ADVENTURE_PARTICIPATION'] } } })).toBe(0);
    expect(await db.adventureProgress.count({ where: { playerId: user.id } })).toBe(0);
    expect((await db.playerProfile.findUniqueOrThrow({ where: { playerId: user.id } })).xp).toBe(0);
    expect(await db.telemetryEvent.findFirst({ where: { matchId, name: 'STAGE_FAILED' } })).toMatchObject({ data: { reason: 'ABANDONED' } });
    expect(await auditCount('MATCH_FORCE_CLOSE', matchId)).toBe(1);
    expect((await admin(`/matches/adventure/${matchId}/close`, 'POST', { note: 'Đóng lại lần nữa' })).status).toBe(409);
    const snapshot = await (await call(`/api/v1/adventure/matches/${matchId}`, 'GET', undefined, body.accessToken)).json();
    expect(snapshot.state.phase).toBe('ABANDONED');
  });

  it('validates dashboard ranges and returns integer economy totals (AC-ADM-30..34)', async () => {
    for (const query of ['?from=2026-02-02&to=2026-02-01', '?from=2026-01-01&to=2026-04-01', '?from=2026-13-01']) {
      expect((await admin(`/dashboard${query}`)).status).toBe(400);
    }
    const started = Date.now();
    const response = await admin('/dashboard?from=2026-01-01&to=2026-03-31');
    expect(response.status).toBe(200);
    expect(Date.now() - started).toBeLessThan(2000);
    const report = await (await admin('/dashboard')).json();
    expect(report.days).toHaveLength(14);
    const today = report.days[report.days.length - 1];
    expect(today.registered).toBeGreaterThan(0);
    expect(Number.isInteger(today.goldIssued) && Number.isInteger(today.goldSpent) && Number.isInteger(today.adminAdjust)).toBe(true);
  });

  it('lists audit entries newest first with filters and pagination, without secrets (AC-ADM-41, AC-ADM-42)', async () => {
    const user = await player();
    for (let index = 0; index < 22; index++) {
      await admin(`/players/${user.id}/wallet-adjustments`, 'POST', { requestId: randomUUID(), currency: 'GOLD', amount: 1, note: `Bồi hoàn ${index}` });
    }
    const first = await (await admin(`/audit?action=WALLET_ADJUST&targetId=${user.id}`)).json();
    expect(first.items).toHaveLength(20);
    const second = await (await admin(`/audit?action=WALLET_ADJUST&targetId=${user.id}&cursor=${first.nextCursor}`)).json();
    expect(second.items).toHaveLength(2);
    expect(second.nextCursor).toBeNull();
    const all = [...first.items, ...second.items] as { note: string; createdAt: string; action: string }[];
    expect(new Set(all.map(({ note }) => note)).size).toBe(22);
    expect(all.every(({ action }) => action === 'WALLET_ADJUST')).toBe(true);
    const times = all.map(({ createdAt }) => Date.parse(createdAt));
    expect(times).toEqual([...times].sort((left, right) => right - left));
    expect((await admin('/audit?action=DROP')).status).toBe(400);
    expect((await admin('/audit/x', 'DELETE')).status).toBe(404);
    const everything = JSON.stringify(await db.adminAuditLog.findMany({ where: { createdAt: { gte: startedAt } } }));
    expect(everything).not.toContain(adminPassword);
    expect(everything).not.toContain(adminToken);
  });
});
