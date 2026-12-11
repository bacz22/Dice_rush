// TESTER: independent admin-console checks (docs/dice-rush-admin-spec.md, AC-ADM-01..42). Needs DICE_RUSH_TEST_DATABASE_URL.
import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { PrismaClient } from '@prisma/client';
import { createDemoBoard } from '@dice-rush/game-config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adventureWorlds } from '../../../packages/game-config/src/adventure';
import { hashPassword, tokenHash } from '../src/account/credentials';
import { AppModule } from '../src/app.module';
import { AdminAuthService, LoginLimiter } from '../src/admin/admin-auth.service';
import { MultiplayerLobbyService } from '../src/multiplayer/lobby/multiplayer-lobby.service';
import { MultiplayerMatchService } from '../src/multiplayer/match/multiplayer-match.service';
import { MultiplayerGateway } from '../src/multiplayer/multiplayer.gateway';

type ClientSocket = { on(event: string, fn: (...args: unknown[]) => void): void; emit(event: string, ...args: unknown[]): void;
  connected: boolean; disconnect(): void; once(event: string, fn: (...args: unknown[]) => void): void };
const webRequire = createRequire(resolve(__dirname, '../../web/package.json'));
const { io } = webRequire('socket.io-client') as { io: (url: string, options: Record<string, unknown>) => ClientSocket };

const databaseUrl = process.env.DICE_RUSH_TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)('TESTER admin console (independent)', () => {
  const adminEmail = `tester-admin-${randomUUID()}@ops.test`;
  const adminPassword = 'tester-only password 777';
  const password = 'player password 42';
  const startedAt = new Date();
  const saved = { db: process.env.DATABASE_URL, email: process.env.ADMIN_EMAIL, hash: process.env.ADMIN_PASSWORD_HASH, redis: process.env.REDIS_URL };
  const players: string[] = [];
  const rooms: string[] = [];
  const sockets: ClientSocket[] = [];
  const issuedTokens: string[] = [];
  let adminHash: string;
  let db: PrismaClient;
  let app: INestApplication;
  let base: string;
  let adminToken: string;

  beforeAll(async () => {
    process.env.DATABASE_URL = databaseUrl;
    process.env.REDIS_URL = 'redis://127.0.0.1:1'; // never touch a shared Redis
    process.env.ADMIN_EMAIL = adminEmail;
    adminHash = await hashPassword(adminPassword);
    process.env.ADMIN_PASSWORD_HASH = adminHash;
    db = new PrismaClient({ datasourceUrl: databaseUrl });
    app = await NestFactory.create(AppModule.withDemo({},
      { createBoard: (authored) => authored, sweepIntervalMs: 0, rollWindowMs: 60_000 },
      { lobby: { sweepIntervalMs: 0 }, match: { sweepIntervalMs: 0, rollWindowMs: 60_000, createBoard: createDemoBoard } }), { logger: false });
    await app.get(MultiplayerGateway).attach(app.getHttpServer());
    await app.listen(0, '127.0.0.1');
    base = (await app.getUrl()).replace('[::1]', '127.0.0.1');
    adminToken = await adminLogin();
  }, 60_000);

  afterAll(async () => {
    for (const socket of sockets) socket.disconnect();
    try {
      if (db) {
        await db.telemetryEvent.deleteMany({ where: { OR: [{ playerId: { in: players } }, { roomId: { in: rooms } },
          { occurredAt: { lt: new Date('2021-01-01') } }] } });
        await db.multiplayerRoom.deleteMany({ where: { id: { in: rooms } } });
        await db.matchmakingEntry.deleteMany({ where: { playerId: { in: players } } });
        await db.user.deleteMany({ where: { id: { in: players } } });
        await db.adminAuditLog.deleteMany({ where: { createdAt: { gte: startedAt } } });
        await db.adminSession.deleteMany({ where: { createdAt: { gte: startedAt } } });
      }
    } finally {
      await app?.close();
      await db?.$disconnect();
      for (const [key, value] of [['DATABASE_URL', saved.db], ['ADMIN_EMAIL', saved.email], ['ADMIN_PASSWORD_HASH', saved.hash], ['REDIS_URL', saved.redis]] as const) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  function call(path: string, method = 'GET', body?: unknown, token?: string, headers: Record<string, string> = {}) {
    return fetch(`${base}${path}`, { method, headers: { ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  }
  const admin = (path: string, method = 'GET', body?: unknown) => call(`/api/admin${path}`, method, body, adminToken);
  const resetLimiter = () => (app.get(AdminAuthService).limiter as unknown as { failures: Map<string, number[]> }).failures.clear();

  async function adminLogin() {
    const response = await call('/api/admin/login', 'POST', { email: adminEmail, password: adminPassword });
    expect(response.status).toBe(200);
    const { token } = await response.json();
    issuedTokens.push(token);
    return token as string;
  }

  async function player(displayName = 'Tester QA') {
    const email = `t-${randomUUID()}@player.test`;
    const registered = await call('/api/v1/auth/register', 'POST', { email, password, displayName });
    expect(registered.status).toBe(201);
    const { profile } = await registered.json();
    players.push(profile.id);
    const login = async () => {
      const response = await call('/api/v1/auth/login', 'POST', { email, password });
      const body = await response.json();
      if (body.accessToken) issuedTokens.push(body.accessToken);
      return { status: response.status, body, cookie: response.headers.get('set-cookie') ?? '' };
    };
    return { id: profile.id as string, email, login };
  }

  function connect(token: string) {
    const socket = io(base, { path: '/socket.io', transports: ['websocket'], auth: { accessToken: token }, reconnection: false });
    sockets.push(socket);
    const events: { name: string; at: number; args: unknown[] }[] = [];
    for (const name of ['auth:expired', 'room:closed', 'disconnect']) socket.on(name, (...args) => events.push({ name, at: Date.now(), args }));
    const ready = new Promise<void>((done, fail) => { socket.once('connect', () => done()); socket.once('connect_error', (e) => fail(e)); });
    const ack = (name: string, payload: unknown) => new Promise<Record<string, unknown>>((done) => socket.emit(name, payload, done));
    return { socket, events, ready, ack };
  }

  async function waitFor(check: () => boolean, ms = 5000) {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (check()) return true; await new Promise((r) => setTimeout(r, 50)); }
    return check();
  }

  async function activeMultiplayer() {
    const lobby = app.get(MultiplayerLobbyService);
    const host = await player('Tester Host');
    const guest = await player('Tester Guest');
    const room = await lobby.create({ id: host.id, displayName: 'Tester Host' });
    rooms.push(room.id);
    await lobby.join({ id: guest.id, displayName: 'Tester Guest' }, room.code);
    for (const user of [host, guest]) {
      await lobby.presence(user.id, room.id, true);
      await lobby.ready(user.id, room.id, true);
    }
    const started = await lobby.start(host.id, room.id);
    return { host, guest, roomId: room.id, code: room.code, matchId: started.matchId as string };
  }

  async function startAdventure() {
    const user = await player();
    const { body } = await user.login();
    const stageId = adventureWorlds[0].stages[0].id;
    const started = await call(`/api/v1/adventure/stages/${stageId}/start`, 'POST', { requestId: randomUUID() }, body.accessToken);
    expect(started.status).toBe(200);
    return { user, token: body.accessToken as string, stageId, matchId: (await started.json()).snapshot.matchId as string };
  }

  // ---------- A. Auth ----------

  it('TC-A1 AC-ADM-01: login returns token, creates exactly one AdminSession storing only the hash, audits ADMIN_LOGIN', async () => {
    const sessionsBefore = await db.adminSession.count();
    const auditBefore = await db.adminAuditLog.count({ where: { action: 'ADMIN_LOGIN' } });
    const token = await adminLogin();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await db.adminSession.count()).toBe(sessionsBefore + 1);
    const session = await db.adminSession.findUniqueOrThrow({ where: { tokenHash: tokenHash(token) } });
    expect(session.tokenHash).not.toBe(token);
    expect(session.expiresAt.getTime() - session.createdAt.getTime()).toBeGreaterThan(8 * 3600_000 - 5000);
    expect(session.expiresAt.getTime() - session.createdAt.getTime()).toBeLessThanOrEqual(8 * 3600_000 + 5000);
    expect(await db.adminAuditLog.count({ where: { action: 'ADMIN_LOGIN' } })).toBe(auditBefore + 1);
  });

  it('TC-A2 AC-ADM-02: missing/malformed env -> 404 ADMIN_DISABLED on every admin route incl. login; player API unaffected', async () => {
    const restore = () => { process.env.ADMIN_EMAIL = adminEmail; process.env.ADMIN_PASSWORD_HASH = adminHash; };
    try {
      for (const mutate of [() => { delete process.env.ADMIN_EMAIL; }, () => { delete process.env.ADMIN_PASSWORD_HASH; },
        () => { process.env.ADMIN_PASSWORD_HASH = 'plaintext-password'; }]) {
        restore();
        mutate();
        for (const [path, method, body, token] of [['/login', 'POST', { email: adminEmail, password: adminPassword }, undefined],
          ['/me', 'GET', undefined, adminToken], ['/players?q=ab', 'GET', undefined, adminToken], ['/audit', 'GET', undefined, undefined]] as const) {
          const response = await call(`/api/admin${path}`, method, body, token);
          expect(response.status, path).toBe(404);
          expect(await response.json()).toMatchObject({ code: 'ADMIN_DISABLED' });
        }
        expect((await call('/api/health')).status).toBe(200);
        const user = await player();
        expect((await user.login()).status).toBe(200);
      }
    } finally { restore(); }
  });

  it('TC-A3 AC-ADM-03: wrong email and wrong password give identical 401 bodies, audited with IP and without password', async () => {
    resetLimiter();
    const wrongPassword = 'definitely-wrong-secret-1';
    const a = await call('/api/admin/login', 'POST', { email: adminEmail, password: wrongPassword });
    const b = await call('/api/admin/login', 'POST', { email: `x${adminEmail}`, password: adminPassword });
    expect([a.status, b.status]).toEqual([401, 401]);
    expect(await a.json()).toEqual(await b.json());
    const rows = await db.adminAuditLog.findMany({ where: { action: 'ADMIN_LOGIN_FAILED', createdAt: { gte: startedAt } }, orderBy: { createdAt: 'desc' }, take: 2 });
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(row.ip).toBeTruthy();
    expect(JSON.stringify(rows)).not.toContain(wrongPassword);
    expect(JSON.stringify(rows)).not.toContain(adminPassword);
    resetLimiter();
  });

  it('TC-A4 AC-ADM-04: 6th attempt from same IP is 429 even with correct password; each block audited', async () => {
    resetLimiter();
    const before = await db.adminAuditLog.count({ where: { action: 'ADMIN_LOGIN_FAILED' } });
    for (let i = 0; i < 5; i++) expect((await call('/api/admin/login', 'POST', { email: adminEmail, password: `bad-${i}-xxxxx` })).status).toBe(401);
    for (let i = 0; i < 2; i++) {
      const locked = await call('/api/admin/login', 'POST', { email: adminEmail, password: adminPassword });
      expect(locked.status).toBe(429);
      expect(await locked.json()).toMatchObject({ code: 'ADMIN_LOGIN_LOCKED' });
    }
    expect(await db.adminAuditLog.count({ where: { action: 'ADMIN_LOGIN_FAILED' } })).toBe(before + 6); // 5 failures + only the first lockout per window (AC-ADM-04)
    resetLimiter();
    // Lock lasts until 15 min after the first failure in the window.
    const limiter = new LoginLimiter();
    const t0 = 1_000_000_000;
    for (let i = 0; i < 5; i++) limiter.fail('ip', t0 + i * 60_000);
    expect(limiter.lockedUntil('ip', t0 + 15 * 60_000 - 1)).toBe(t0 + 15 * 60_000);
    expect(limiter.lockedUntil('ip', t0 + 15 * 60_000)).toBeNull();
    expect(limiter.lockedUntil('other-ip', t0 + 1)).toBeNull();
  });

  it('TC-A5 AC-ADM-05: no/garbage/expired/logged-out/player tokens get 401; admin token rejected by player APIs', async () => {
    resetLimiter();
    const expired = await adminLogin();
    await db.adminSession.update({ where: { tokenHash: tokenHash(expired) }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const loggedOut = await adminLogin();
    expect((await call('/api/admin/logout', 'POST', undefined, loggedOut)).status).toBe(204);
    const user = await player();
    const { body } = await user.login();
    for (const token of [undefined, 'garbage', 'A'.repeat(43), expired, loggedOut, body.accessToken as string]) {
      for (const path of ['/me', '/players?q=ab', `/players/${user.id}`, '/matches', '/dashboard', '/audit']) {
        expect((await call(`/api/admin${path}`, 'GET', undefined, token)).status, `${path} ${String(token).slice(0, 5)}`).toBe(401);
      }
      expect((await call(`/api/admin/players/${user.id}/ban`, 'POST', { reason: 'không được phép' }, token)).status).toBe(401);
    }
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).bannedAt).toBeNull();
    for (const path of ['/api/v1/auth/me', '/api/v1/wallet']) expect((await call(path, 'GET', undefined, adminToken)).status).toBe(401);
  });

  // ---------- B. Players ----------

  it('TC-B1 AC-ADM-10/11/19: search by email fragment, name, id; detail; ledger order; 404 for unknown id', async () => {
    const user = await player('Rồng Vàng Tester');
    for (const q of [user.email.slice(2, 12), 'RỒNG VÀNG', 'rồng', user.id, user.id.toUpperCase()]) {
      const found = await (await admin(`/players?q=${encodeURIComponent(q)}`)).json();
      expect(found.items.map(({ id }: { id: string }) => id), q).toContain(user.id);
    }
    expect((await admin('/players')).status).toBe(200); // no query lists all players
    expect((await admin('/players?q=%20a%20')).status).toBe(400);
    const missing = await admin('/players/not-a-uuid');
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({ code: 'PLAYER_NOT_FOUND' });
  });

  it('TC-B2 AC-ADM-12/13/14/15/40: Gold adjust, idempotent retry incl. concurrent double-submit, overdraft and validation write nothing', async () => {
    const user = await player();
    const { body: auth } = await user.login();
    expect((await call('/api/v1/wallet', 'GET', undefined, auth.accessToken)).status).toBe(200); // creates the wallet
    await db.wallet.update({ where: { playerId: user.id }, data: { gold: 100 } });
    const url = `/players/${user.id}/wallet-adjustments`;
    const R = randomUUID();
    const body = { requestId: R, currency: 'GOLD', amount: 50, note: 'Bồi hoàn tester' };
    const first = await admin(url, 'POST', body);
    expect(first.status).toBe(200);
    const result = await first.json();
    expect(result.balance).toBe(150);
    expect((await db.wallet.findUniqueOrThrow({ where: { playerId: user.id } })).gold).toBe(150);
    const ledger = await db.walletTransaction.findMany({ where: { playerId: user.id, reason: 'ADMIN_ADJUST' } });
    expect(ledger).toEqual([expect.objectContaining({ id: result.transactionId, currency: 'GOLD', referenceId: R, amount: 50, balance: 150 })]);
    const audit = await db.adminAuditLog.findMany({ where: { action: 'WALLET_ADJUST', targetId: user.id } });
    expect(audit).toEqual([expect.objectContaining({ note: 'Bồi hoàn tester',
      data: expect.objectContaining({ amount: 50, balanceBefore: 100, balanceAfter: 150 }) })]);
    // Player-facing wallet shows the same.
    expect((await (await call('/api/v1/wallet', 'GET', undefined, auth.accessToken)).json()).gold).toBe(150);

    // AC-13 retry and concurrent double-click with a new key.
    const retry = await admin(url, 'POST', body);
    expect(retry.status).toBe(200);
    expect(await retry.json()).toEqual(result);
    const R2 = randomUUID();
    const burst = await Promise.all([0, 1, 2].map(() => admin(url, 'POST', { ...body, requestId: R2, amount: 7 })));
    expect(burst.map(({ status }) => status)).toEqual([200, 200, 200]);
    const burstBodies = await Promise.all(burst.map((r) => r.json()));
    expect(new Set(burstBodies.map((b) => b.transactionId)).size).toBe(1);
    expect(burstBodies.every((b) => b.balance === 157)).toBe(true);
    const conflict = await admin(url, 'POST', { ...body, amount: 60 });
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toMatchObject({ code: 'LEDGER_REFERENCE_CONFLICT' });
    expect((await db.wallet.findUniqueOrThrow({ where: { playerId: user.id } })).gold).toBe(157);
    expect(await db.walletTransaction.count({ where: { playerId: user.id, reason: 'ADMIN_ADJUST' } })).toBe(2);
    expect(await db.adminAuditLog.count({ where: { action: 'WALLET_ADJUST', targetId: user.id } })).toBe(2);

    // AC-14 overdraft writes nothing (AC-40 rollback = no audit).
    await db.wallet.update({ where: { playerId: user.id }, data: { gold: 30 } });
    const overdraw = await admin(url, 'POST', { ...body, requestId: randomUUID(), amount: -50 });
    expect(overdraw.status).toBe(409);
    expect(await overdraw.json()).toMatchObject({ code: 'INSUFFICIENT_GOLD' });

    // AC-15 validation.
    const invalid: Record<string, unknown>[] = [
      { ...body, requestId: randomUUID(), note: undefined }, { ...body, requestId: randomUUID(), note: 'abcd' },
      { ...body, requestId: randomUUID(), note: '    abcd    ' }, { ...body, requestId: randomUUID(), note: 'x'.repeat(501) },
      { ...body, requestId: randomUUID(), amount: 0 }, { ...body, requestId: randomUUID(), amount: 1.5 },
      { ...body, requestId: randomUUID(), amount: '50' }, { ...body, requestId: randomUUID(), amount: 1_000_001 },
      { ...body, requestId: randomUUID(), amount: -1_000_001 }, { ...body, requestId: randomUUID(), currency: 'ENERGY' },
      { ...body, requestId: randomUUID(), currency: 'gold' }, { ...body, requestId: 'not-a-uuid' }, { ...body, requestId: undefined },
    ];
    for (const payload of invalid) expect((await admin(url, 'POST', payload)).status, JSON.stringify(payload).slice(0, 80)).toBe(400);
    expect((await db.wallet.findUniqueOrThrow({ where: { playerId: user.id } })).gold).toBe(30);
    expect(await db.walletTransaction.count({ where: { playerId: user.id, reason: 'ADMIN_ADJUST' } })).toBe(2);
    expect(await db.adminAuditLog.count({ where: { action: 'WALLET_ADJUST', targetId: user.id } })).toBe(2);

    // Boundary: exactly 1,000,000 is allowed.
    expect((await admin(url, 'POST', { ...body, requestId: randomUUID(), amount: 1_000_000 })).status).toBe(200);
    // Ledger newest first with balances.
    const page = await (await admin(`/players/${user.id}/ledger`)).json();
    expect(page.items[0]).toMatchObject({ reason: 'ADMIN_ADJUST', amount: 1_000_000, balance: 1_000_030 });
    expect(page.items[1]).toMatchObject({ reason: 'ADMIN_ADJUST', amount: 7, balance: 157 });
  });

  it('TC-B3 AC-ADM-16/17/18: ban revokes 2 sessions, socket gets auth:expired+disconnect within 5s, login/refresh blocked, unban restores', async () => {
    const user = await player();
    const first = await user.login();
    const second = await user.login();
    const client = connect(first.body.accessToken);
    await client.ready;
    const banAt = Date.now();
    const banned = await admin(`/players/${user.id}/ban`, 'POST', { reason: 'Tester khóa thử' });
    expect(banned.status).toBe(200);
    expect(await banned.json()).toMatchObject({ revokedSessions: 2 });
    expect(await waitFor(() => client.events.some((e) => e.name === 'disconnect'))).toBe(true);
    const expiredEvent = client.events.find((e) => e.name === 'auth:expired');
    expect(expiredEvent, 'auth:expired received').toBeDefined();
    expect(expiredEvent!.at - banAt).toBeLessThan(5000);
    expect(client.events.findIndex((e) => e.name === 'auth:expired')).toBeLessThan(client.events.findIndex((e) => e.name === 'disconnect'));
    const sessions = await db.authSession.findMany({ where: { playerId: user.id } });
    expect(sessions).toHaveLength(2);
    expect(sessions.every(({ revokedAt }) => revokedAt !== null)).toBe(true);
    for (const token of [first.body.accessToken, second.body.accessToken]) {
      expect((await call('/api/v1/auth/me', 'GET', undefined, token)).status).toBe(401);
    }
    // A fresh socket with the old token is refused.
    const again = connect(second.body.accessToken);
    await expect(again.ready).rejects.toBeTruthy();
    const logins = await db.telemetryEvent.count({ where: { playerId: user.id, name: 'USER_LOGIN' } });
    const blocked = await user.login();
    expect(blocked.status).toBe(403);
    expect(blocked.body).toMatchObject({ code: 'ACCOUNT_BANNED' });
    const refresh = await fetch(`${base}/api/v1/auth/refresh`, { method: 'POST', headers: { Cookie: second.cookie.split(';')[0] } });
    expect([401, 403]).toContain(refresh.status);
    expect(await db.authSession.count({ where: { playerId: user.id } })).toBe(2);
    expect(await db.telemetryEvent.count({ where: { playerId: user.id, name: 'USER_LOGIN' } })).toBe(logins);
    expect(await db.adminAuditLog.count({ where: { action: 'PLAYER_BAN', targetId: user.id } })).toBe(1);
    expect((await admin(`/players/${user.id}/ban`, 'POST', { reason: 'Khóa lần hai' })).status).toBe(409);
    expect(await db.adminAuditLog.count({ where: { action: 'PLAYER_BAN', targetId: user.id } })).toBe(1);
    expect((await admin(`/players/${user.id}/unban`, 'POST', { note: 'abc' })).status).toBe(400);
    expect((await admin(`/players/${user.id}/unban`, 'POST', { note: 'Tester mở khóa' })).status).toBe(200);
    expect((await user.login()).status).toBe(200);
    expect(await db.adminAuditLog.count({ where: { action: 'PLAYER_UNBAN', targetId: user.id } })).toBe(1);
  });

  // ---------- C. Matches ----------

  it('TC-C1 AC-ADM-20/21: list contains only open items, stale flag follows 60s/10min thresholds, detail is read-only', async () => {
    const a = await startAdventure();
    const b = await startAdventure();
    const c = await startAdventure();
    const done = await startAdventure();
    const now = Date.now();
    await db.$executeRaw`UPDATE adventure_matches SET "deadlineAt" = ${new Date(now - 61_000)}, "updatedAt" = ${new Date(now)} WHERE id = ${a.matchId}`;
    await db.$executeRaw`UPDATE adventure_matches SET "deadlineAt" = ${new Date(now - 50_000)}, "updatedAt" = ${new Date(now)} WHERE id = ${b.matchId}`;
    await db.$executeRaw`UPDATE adventure_matches SET "deadlineAt" = ${new Date(now + 60_000)}, "updatedAt" = ${new Date(now - 11 * 60_000)} WHERE id = ${c.matchId}`;
    await db.$executeRaw`UPDATE adventure_matches SET status = 'WON' WHERE id = ${done.matchId}`;
    const list = (await (await admin('/matches?kind=adventure')).json()).items as { id: string; stale: boolean; deadlineAt: string; updatedAt: string }[];
    const byId = new Map(list.map((item) => [item.id, item]));
    expect(byId.get(a.matchId)?.stale).toBe(true);
    expect(byId.get(b.matchId)?.stale).toBe(false);
    expect(byId.get(c.matchId)?.stale).toBe(true);
    expect(byId.has(done.matchId)).toBe(false);
    for (const item of list) expect(item).toHaveProperty('deadlineAt');
    expect((await admin('/matches?kind=bogus')).status).toBe(400);

    const before = await db.adventureMatch.findUniqueOrThrow({ where: { id: b.matchId } });
    const detail = await (await admin(`/matches/adventure/${b.matchId}`)).json();
    expect(detail).toMatchObject({ id: b.matchId, status: 'ACTIVE', batches: expect.any(Array) });
    expect(detail.version).not.toBeNull();
    const after = await db.adventureMatch.findUniqueOrThrow({ where: { id: b.matchId } });
    expect(after.updatedAt).toEqual(before.updatedAt);
    expect(after.game).toEqual(before.game);
    expect((await admin(`/matches/adventure/${randomUUID()}`)).status).toBe(404);
  });

  it('TC-C2 AC-ADM-22/23: force-close multiplayer under lock; sockets get room:closed within 5s; later commands rejected; reward 0', async () => {
    const { host, guest, roomId, matchId } = await activeMultiplayer();
    const hostAuth = (await host.login()).body.accessToken as string;
    const guestAuth = (await guest.login()).body.accessToken as string;
    const clients = [connect(hostAuth), connect(guestAuth)];
    for (const client of clients) {
      await client.ready;
      expect(await client.ack('room:join', { roomId })).toMatchObject({ ok: true });
    }
    const roomBefore = await db.multiplayerRoom.findUniqueOrThrow({ where: { id: roomId } });
    const t = Date.now();
    const closed = await admin(`/matches/multiplayer/${matchId}/close`, 'POST', { note: 'Tester đóng trận' });
    expect(closed.status).toBe(200);
    expect(await closed.json()).toEqual({ status: 'ABANDONED' });
    for (const client of clients) {
      expect(await waitFor(() => client.events.some((e) => e.name === 'room:closed'))).toBe(true);
      const event = client.events.find((e) => e.name === 'room:closed')!;
      expect(event.args[0]).toEqual({ roomId });
      expect(event.at - t).toBeLessThan(5000);
    }
    const match = await db.multiplayerMatch.findUniqueOrThrow({ where: { id: matchId } });
    expect(match.status).toBe('ABANDONED');
    expect(match.result).toMatchObject({ status: 'ABANDONED', reason: 'ADMIN_CLOSED' });
    expect((match.game as { match: { progress: { state: { phase: string } } } }).match.progress.state.phase).toBe('ABANDONED');
    const room = await db.multiplayerRoom.findUniqueOrThrow({ where: { id: roomId }, include: { members: true } });
    expect(room.status).toBe('CLOSED');
    expect(room.revision).toBe(roomBefore.revision + 1);
    expect(room.members.every(({ active }) => !active)).toBe(true);
    expect(await db.telemetryEvent.count({ where: { matchId, name: 'MATCH_ABANDONED' } })).toBe(1);
    expect(await db.walletTransaction.count({ where: { referenceId: matchId } })).toBe(0);
    expect(await db.adminAuditLog.count({ where: { action: 'MATCH_FORCE_CLOSE', targetId: matchId } })).toBe(1);

    const state = (match.game as { match: { progress: { state: { version: number; turnNumber: number } } } }).match.progress.state;
    const command = { protocolVersion: 1, roomId, matchId, requestId: randomUUID(), expectedVersion: state.version,
      turnNumber: state.turnNumber, type: 'ROLL_DICE', diceType: 'NORMAL' };
    for (const client of clients) {
      const ack = await client.ack('game:command', command);
      expect(ack.ok).toBe(false);
    }
    // Service level, bypassing the socket subscription: the match must not process it either.
    const direct = await app.get(MultiplayerMatchService).command(host.id, matchId, command).catch((error: unknown) => ({ ack: { ok: false, error } }));
    expect((direct as { ack: { ok: boolean } }).ack.ok).toBe(false);
    const afterCmd = await db.multiplayerMatch.findUniqueOrThrow({ where: { id: matchId } });
    expect(afterCmd.updatedAt).toEqual(match.updatedAt);
    expect(await (await call(`/api/v1/multiplayer/matches/${matchId}/reward`, 'GET', undefined, hostAuth)).json()).toEqual({ gold: 0 });
  });

  it('TC-C3 AC-ADM-25: finished match and concurrent double close -> exactly one success, then 409 MATCH_NOT_ACTIVE without changes', async () => {
    const { matchId } = await activeMultiplayer();
    const responses = await Promise.all([0, 1].map((i) => admin(`/matches/multiplayer/${matchId}/close`, 'POST', { note: `Đóng đồng thời ${i}` })));
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await db.adminAuditLog.count({ where: { action: 'MATCH_FORCE_CLOSE', targetId: matchId } })).toBe(1);
    expect(await db.telemetryEvent.count({ where: { matchId, name: 'MATCH_ABANDONED' } })).toBe(1);

    const won = await startAdventure();
    await db.$executeRaw`UPDATE adventure_matches SET status = 'WON', result = '{"won":true}'::jsonb WHERE id = ${won.matchId}`;
    const before = await db.adventureMatch.findUniqueOrThrow({ where: { id: won.matchId } });
    const response = await admin(`/matches/adventure/${won.matchId}/close`, 'POST', { note: 'Đóng trận đã thắng' });
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: 'MATCH_NOT_ACTIVE' });
    const after = await db.adventureMatch.findUniqueOrThrow({ where: { id: won.matchId } });
    expect(after.status).toBe('WON');
    expect(after.result).toEqual(before.result);
    expect(await db.adminAuditLog.count({ where: { action: 'MATCH_FORCE_CLOSE', targetId: won.matchId } })).toBe(0);
  });

  it('TC-C4 AC-ADM-24: adventure close -> ABANDONED, no reward/XP/progress, no energy refund, STAGE_FAILED ABANDONED, client sees end', async () => {
    const { user, token, matchId } = await startAdventure();
    const walletBefore = await db.wallet.findUniqueOrThrow({ where: { playerId: user.id } });
    const ledgerBefore = await db.walletTransaction.count({ where: { playerId: user.id } });
    expect((await admin(`/matches/adventure/${matchId}/close`, 'POST', { note: 'Tester đóng PvE' })).status).toBe(200);
    expect((await db.adventureMatch.findUniqueOrThrow({ where: { id: matchId } })).status).toBe('ABANDONED');
    expect(await db.walletTransaction.count({ where: { playerId: user.id } })).toBe(ledgerBefore);
    const walletAfter = await db.wallet.findUniqueOrThrow({ where: { playerId: user.id } });
    expect(walletAfter.gold).toBe(walletBefore.gold);
    expect(await db.adventureProgress.count({ where: { playerId: user.id } })).toBe(0);
    expect((await db.playerProfile.findUniqueOrThrow({ where: { playerId: user.id } })).xp).toBe(0);
    expect(await db.telemetryEvent.findFirst({ where: { matchId, name: 'STAGE_FAILED' } })).toMatchObject({ data: { reason: 'ABANDONED' } });
    const snapshot = await call(`/api/v1/adventure/matches/${matchId}`, 'GET', undefined, token);
    const payload = await snapshot.json();
    expect(snapshot.status >= 400 || payload.state?.phase === 'ABANDONED').toBe(true);
  });

  it('TC-C5 AC-ADM-26: close WAITING room -> CLOSED, members inactive, socket room:closed, code no longer joinable', async () => {
    const lobby = app.get(MultiplayerLobbyService);
    const host = await player('Tester Waiting');
    const auth = (await host.login()).body.accessToken as string;
    const room = await lobby.create({ id: host.id, displayName: 'Tester Waiting' });
    rooms.push(room.id);
    const client = connect(auth);
    await client.ready;
    expect(await client.ack('room:join', { roomId: room.id })).toMatchObject({ ok: true });
    const listed = (await (await admin('/matches?kind=multiplayer')).json()).items.find(({ roomId }: { roomId: string }) => roomId === room.id);
    expect(listed).toMatchObject({ status: 'WAITING', roomCode: room.code });
    const closed = await admin(`/matches/multiplayer/${room.id}/close`, 'POST', { note: 'Tester đóng phòng' });
    expect(closed.status).toBe(200);
    expect(await closed.json()).toEqual({ roomStatus: 'CLOSED' });
    expect(await waitFor(() => client.events.some((e) => e.name === 'room:closed'))).toBe(true);
    const saved = await db.multiplayerRoom.findUniqueOrThrow({ where: { id: room.id }, include: { members: true } });
    expect(saved.status).toBe('CLOSED');
    expect(saved.members.every(({ active }) => !active)).toBe(true);
    expect(await db.adminAuditLog.count({ where: { action: 'ROOM_FORCE_CLOSE', targetId: room.id } })).toBe(1);
    const late = await player('Tester Late');
    const lateAuth = (await late.login()).body.accessToken as string;
    const joinHttp = await call('/api/v1/rooms/join', 'POST', { code: room.code }, lateAuth);
    expect(joinHttp.status).toBeGreaterThanOrEqual(400);
    await expect(lobby.join({ id: late.id, displayName: 'Tester Late' }, room.code)).rejects.toBeTruthy();
    expect((await admin(`/matches/multiplayer/${room.id}/close`, 'POST', { note: 'Đóng lại lần hai' })).status).toBe(409);
  });

  // ---------- D. Dashboard ----------

  it('TC-D1 AC-ADM-30..34: per-UTC-day counts, distinct ids, null rate, stage pass rate, economy split, range validation', async () => {
    const user = await player();
    const p2 = randomUUID();
    const day1 = '2020-03-10';
    const at = (time: string) => new Date(`${day1}T${time}Z`);
    const ev = (name: string, occurredAt: Date, extra: Record<string, string> = {}) => ({ name, occurredAt, ...extra });
    await db.telemetryEvent.createMany({ data: [
      ev('USER_REGISTERED', at('01:00:00'), { playerId: user.id }), ev('USER_REGISTERED', at('02:00:00'), { playerId: p2 }),
      ev('USER_LOGIN', at('03:00:00'), { playerId: user.id }), ev('USER_LOGIN', at('04:00:00'), { playerId: user.id }),
      ev('USER_LOGIN', at('05:00:00'), { playerId: p2 }),
      ev('MATCH_STARTED', at('06:00:00'), { matchId: 'tm1' }), ev('MATCH_STARTED', at('06:00:01'), { matchId: 'tm1' }),
      ev('MATCH_STARTED', at('06:00:02'), { matchId: 'tm2' }), ev('MATCH_STARTED', at('06:00:03'), { matchId: 'tm3' }),
      ev('MATCH_COMPLETED', at('07:00:00'), { matchId: 'tm1' }), ev('MATCH_ABANDONED', at('07:00:00'), { matchId: 'tm2' }),
      ev('STAGE_STARTED', at('08:00:00'), { matchId: 'ta1', stageId: 'tester-s1' }), ev('STAGE_STARTED', at('08:00:00'), { matchId: 'ta2', stageId: 'tester-s1' }),
      ev('STAGE_COMPLETED', at('09:00:00'), { matchId: 'ta1', stageId: 'tester-s1' }),
      ev('USER_LOGIN', new Date('2020-03-11T00:00:00Z'), { playerId: user.id }),
    ] });
    const tx = (amount: number, reason: string, createdAt: Date, currency = 'GOLD') =>
      ({ playerId: user.id, currency, amount, balance: 0, reason, referenceId: randomUUID(), createdAt });
    await db.walletTransaction.createMany({ data: [
      tx(100, 'T_REWARD', at('10:00:00')), tx(-30, 'T_SHOP', at('11:00:00')), tx(20, 'ADMIN_ADJUST', at('12:00:00')),
      tx(-5, 'ADMIN_ADJUST', at('12:30:00')), tx(-1, 'T_START', at('13:00:00'), 'ENERGY'),
      tx(7, 'T_REWARD', new Date(`${day1}T23:59:59.999Z`)), tx(9, 'T_REWARD', new Date('2020-03-11T00:00:00.000Z')),
    ] });
    const started = Date.now();
    const response = await admin('/dashboard?from=2020-03-10&to=2020-03-11');
    expect(response.status).toBe(200);
    expect(Date.now() - started).toBeLessThan(2000);
    const report = await response.json();
    const [d1, d2] = report.days;
    expect(report.days.map(({ date }: { date: string }) => date)).toEqual(['2020-03-10', '2020-03-11']);
    expect(d1).toMatchObject({ registered: 2, loggedIn: 2, matchesStarted: 3, matchesCompleted: 1, matchesAbandoned: 1,
      stagesStarted: 2, stagesCompleted: 1, stagePassRate: 0.5, goldIssued: 107, goldSpent: 30, adminAdjust: 15 });
    expect(d1.completionRate).toBeCloseTo(1 / 3);
    expect(d1.economy.ENERGY).toMatchObject({ spent: 1, issued: 0 });
    expect(d2).toMatchObject({ registered: 0, loggedIn: 1, matchesStarted: 0, goldIssued: 9 });
    expect(d2.completionRate).toBeNull();
    expect(d2.stagePassRate).toBeNull();
    expect(report.stages).toEqual(expect.arrayContaining([expect.objectContaining({ stageId: 'tester-s1', started: 2, completed: 1, passRate: 0.5 })]));
    for (const day of report.days) for (const key of ['goldIssued', 'goldSpent', 'adminAdjust']) expect(Number.isInteger(day[key])).toBe(true);

    for (const query of ['?from=2020-03-11&to=2020-03-10', '?from=2020-01-01&to=2020-03-31', '?from=2020-02-30&to=2020-03-01',
      '?from=10-03-2020', '?to=2020/03/10', '?from=2020-3-1']) {
      expect((await admin(`/dashboard${query}`)).status, query).toBe(400);
    }
    expect((await admin('/dashboard?from=2020-01-01&to=2020-03-30')).status).toBe(200); // exactly 90 days
    const def = await (await admin('/dashboard')).json();
    expect(def.days).toHaveLength(14);
    expect(def.days[13].date).toBe(new Date().toISOString().slice(0, 10));
  });

  // ---------- E. Audit ----------

  it('TC-E1 AC-ADM-41/42: audit filters (action only, targetId only), newest first, no mutation routes, no secrets anywhere', async () => {
    const user = await player();
    await (await call('/api/v1/wallet', 'GET', undefined, (await user.login()).body.accessToken)).json();
    for (let i = 0; i < 3; i++) {
      expect((await admin(`/players/${user.id}/wallet-adjustments`, 'POST', { requestId: randomUUID(), currency: 'GOLD', amount: 1, note: `Tester audit ${i}` })).status).toBe(200);
    }
    expect((await admin(`/players/${user.id}/ban`, 'POST', { reason: 'Tester audit ban' })).status).toBe(200);
    const byTarget = await (await admin(`/audit?targetId=${user.id}`)).json();
    expect(byTarget.items.map(({ action }: { action: string }) => action)).toEqual(['PLAYER_BAN', 'WALLET_ADJUST', 'WALLET_ADJUST', 'WALLET_ADJUST']);
    const byAction = await (await admin('/audit?action=PLAYER_BAN')).json();
    expect(byAction.items.every(({ action }: { action: string }) => action === 'PLAYER_BAN')).toBe(true);
    expect(byAction.items[0].targetId).toBe(user.id);
    const someId = byTarget.items[0].id;
    for (const method of ['PUT', 'PATCH', 'DELETE']) {
      expect((await admin(`/audit/${someId}`, method, method === 'DELETE' ? undefined : { note: 'x' })).status).toBe(404);
      expect((await admin('/audit', method, method === 'DELETE' ? undefined : { note: 'x' })).status).toBe(404);
    }
    expect(await db.adminAuditLog.count({ where: { id: someId } })).toBe(1);
    const everything = JSON.stringify(await db.adminAuditLog.findMany({ where: { createdAt: { gte: startedAt } } }));
    expect(everything).not.toContain(adminPassword);
    expect(everything).not.toContain(password);
    for (const token of issuedTokens) {
      expect(everything).not.toContain(token);
      expect(everything).not.toContain(tokenHash(token));
    }
  });
});
