import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { PrismaClient } from '@prisma/client';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword, tokenHash } from '../src/account/credentials';
import { AdminAuthService, LoginLimiter, maskEmail, readAdminConfig } from '../src/admin/admin-auth.service';
import { buildDashboard } from '../src/admin/admin-dashboard';
import {
  isStale, parseAuditAction, parseCursor, parseDashboardRange, parseNote, parseSearch, parseWalletAdjustment,
} from '../src/admin/admin-input';
import { AppModule } from '../src/app.module';
import { MultiplayerGateway } from '../src/multiplayer/multiplayer.gateway';
import { summarizeTelemetry } from '../src/telemetry/telemetry-report';
import { Module } from '@nestjs/common';
import { applyTrustProxy, parseTrustProxy } from '../src/trust-proxy';

const status = (run: () => unknown) => {
  try { run(); } catch (error) { return (error as { getStatus?: () => number }).getStatus?.(); }
  return 200;
};

describe('admin input validation (AC-ADM-10, AC-ADM-15, AC-ADM-34)', () => {
  const valid = { requestId: randomUUID(), currency: 'GOLD', amount: 50, note: 'Bồi hoàn sự cố' };

  it('accepts a valid Gold adjustment and rejects every malformed field with 400', () => {
    expect(parseWalletAdjustment(valid)).toMatchObject({ amount: 50, currency: 'GOLD', note: 'Bồi hoàn sự cố' });
    expect(parseWalletAdjustment({ ...valid, amount: -1_000_000 }).amount).toBe(-1_000_000);
    for (const change of [{ note: undefined }, { note: 'abcd' }, { note: ' a  ' }, { note: 'x'.repeat(501) }, { amount: 0 },
      { amount: 1.5 }, { amount: '50' }, { amount: 1_000_001 }, { amount: -1_000_001 }, { currency: 'ENERGY' },
      { currency: 'DICE' }, { requestId: 'not-a-uuid' }, { requestId: undefined }]) {
      expect(status(() => parseWalletAdjustment({ ...valid, ...change }))).toBe(400);
    }
    expect(status(() => parseWalletAdjustment(null))).toBe(400);
  });

  it('requires a search of at least two characters and UUID cursors', () => {
    expect(parseSearch('  a@x ')).toBe('a@x');
    expect(parseSearch('')).toBe('');
    expect(parseSearch('   ')).toBe('');
    expect(status(() => parseSearch('r'))).toBe(400);
    expect(parseSearch(undefined)).toBe('');
    expect(parseCursor(undefined)).toBeUndefined();
    expect(status(() => parseCursor('abc'))).toBe(400);
    expect(parseNote('  Ghi chú dài  ')).toBe('Ghi chú dài');
    expect(parseAuditAction('PLAYER_BAN')).toBe('PLAYER_BAN');
    expect(status(() => parseAuditAction('DELETE_ALL'))).toBe(400);
  });

  it('defaults the dashboard to the last 14 UTC days and rejects bad ranges', () => {
    const now = new Date('2026-12-11T23:30:00Z');
    const range = parseDashboardRange(undefined, undefined, now);
    expect(range).toMatchObject({ days: 14, from: new Date('2026-11-28T00:00:00Z'), end: new Date('2026-12-12T00:00:00Z') });
    expect(parseDashboardRange('2026-01-01', '2026-03-31', now).days).toBe(90);
    for (const [from, to] of [['2026-01-01', '2026-04-01'], ['2026-02-02', '2026-02-01'], ['2026-02-30', '2026-03-01'],
      ['2026/01/01', '2026-01-02'], ['yesterday', undefined]]) {
      expect(status(() => parseDashboardRange(from, to, now))).toBe(400);
    }
  });

  it('flags stale matches 60 seconds after the deadline or after 10 idle minutes (Q4)', () => {
    const now = new Date('2026-12-11T12:00:00Z');
    const ago = (ms: number) => new Date(now.getTime() - ms);
    expect(isStale(ago(59_000), ago(1000), now)).toBe(false);
    expect(isStale(ago(61_000), ago(1000), now)).toBe(true);
    expect(isStale(null, ago(9 * 60_000), now)).toBe(false);
    expect(isStale(null, ago(10 * 60_000 + 1), now)).toBe(true);
  });
});

describe('admin configuration and login limiter (AC-ADM-02, AC-ADM-04)', () => {
  it('disables admin unless both variables are present and the hash is scrypt-formatted', async () => {
    const passwordHash = await hashPassword('admin password 1');
    expect(readAdminConfig({ ADMIN_EMAIL: ' Admin@Example.com ', ADMIN_PASSWORD_HASH: passwordHash })).toEqual({ email: 'admin@example.com', passwordHash });
    expect(readAdminConfig({ ADMIN_PASSWORD_HASH: passwordHash })).toBeNull();
    expect(readAdminConfig({ ADMIN_EMAIL: 'a@b.c' })).toBeNull();
    expect(readAdminConfig({ ADMIN_EMAIL: 'a@b.c', ADMIN_PASSWORD_HASH: 'plain-text' })).toBeNull();
  });

  it('locks an IP after five failures until 15 minutes after the first failure in the window', () => {
    const limiter = new LoginLimiter();
    const start = 1_000_000;
    for (let attempt = 0; attempt < 5; attempt++) {
      expect(limiter.lockedUntil('1.1.1.1', start + attempt * 60_000)).toBeNull();
      limiter.fail('1.1.1.1', start + attempt * 60_000);
    }
    expect(limiter.lockedUntil('1.1.1.1', start + 5 * 60_000)).toBe(start + 15 * 60_000);
    expect(limiter.lockedUntil('2.2.2.2', start + 5 * 60_000)).toBeNull();
    expect(limiter.lockedUntil('1.1.1.1', start + 15 * 60_000 - 1)).toBe(start + 15 * 60_000);
    // The first failure leaves the window; four remain, so the IP may try again.
    expect(limiter.lockedUntil('1.1.1.1', start + 15 * 60_000)).toBeNull();
  });
});

describe('admin authentication service with an in-memory store (AC-ADM-01, 03, 04, 05, 42)', () => {
  const password = 'correct horse battery';
  const saved = { ...process.env };
  afterEach(() => { process.env = { ...saved }; });

  function fakeDb() {
    const sessions: { id: string; tokenHash: string; expiresAt: Date; revokedAt: Date | null; ip: string | null }[] = [];
    const audit: Record<string, unknown>[] = [];
    const db = {
      adminAuditLog: { create: async ({ data }: { data: Record<string, unknown> }) => { audit.push(data); return data; } },
      adminSession: {
        create: async ({ data }: { data: { tokenHash: string; expiresAt: Date; ip: string | null } }) => {
          const row = { id: randomUUID(), revokedAt: null, ...data };
          sessions.push(row);
          return { id: row.id };
        },
        findUnique: async ({ where }: { where: { tokenHash: string } }) => sessions.find((row) => row.tokenHash === where.tokenHash) ?? null,
        updateMany: async ({ where }: { where: { id: string } }) => {
          const row = sessions.find((entry) => entry.id === where.id && !entry.revokedAt);
          if (row) row.revokedAt = new Date();
          return { count: row ? 1 : 0 };
        },
      },
      $transaction: async (work: (tx: unknown) => Promise<unknown>) => work(db),
    };
    return { db: db as unknown as PrismaClient, sessions, audit };
  }

  async function configured() {
    process.env.ADMIN_EMAIL = 'ops@dice.test';
    process.env.ADMIN_PASSWORD_HASH = await hashPassword(password);
    const store = fakeDb();
    return { ...store, service: new AdminAuthService(store.db) };
  }

  it('issues an opaque 8-hour token, stores only its hash and audits the login', async () => {
    const { service, sessions, audit } = await configured();
    const before = Date.now();
    const { token, expiresAt } = await service.login({ email: 'OPS@dice.test', password }, '10.0.0.1');
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Date.parse(expiresAt) - before).toBeGreaterThanOrEqual(8 * 3600_000 - 1000);
    expect(sessions).toHaveLength(1);
    expect(sessions[0].tokenHash).toBe(tokenHash(token));
    expect(audit).toEqual([expect.objectContaining({ action: 'ADMIN_LOGIN', ip: '10.0.0.1' })]);
    await expect(service.requireAdmin(`Bearer ${token}`)).resolves.toMatchObject({ email: 'ops@dice.test' });
    const serialized = JSON.stringify(audit);
    expect(serialized).not.toContain(password);
    expect(serialized).not.toContain(token);
    expect(serialized).not.toContain(tokenHash(token));
  });

  it('answers a wrong email and a wrong password identically and audits both without the password', async () => {
    const { service, audit } = await configured();
    const wrongEmail = await service.login({ email: 'x@dice.test', password }, '10.0.0.2').catch((error) => error);
    const wrongPassword = await service.login({ email: 'ops@dice.test', password: 'nope nope' }, '10.0.0.2').catch((error) => error);
    expect(wrongEmail.getStatus()).toBe(401);
    expect(wrongEmail.getResponse()).toEqual(wrongPassword.getResponse());
    expect(audit.map(({ action, ip }) => [action, ip])).toEqual([['ADMIN_LOGIN_FAILED', '10.0.0.2'], ['ADMIN_LOGIN_FAILED', '10.0.0.2']]);
    expect(audit.map(({ data }) => data)).toEqual([
      { reason: 'INVALID_CREDENTIALS', emailMatches: false, email: 'x***@dice.test' },
      { reason: 'INVALID_CREDENTIALS', emailMatches: true, email: 'op***@dice.test' },
    ]);
    expect(JSON.stringify(audit)).not.toContain('nope nope');
    expect(JSON.stringify(audit)).not.toContain('ops@dice.test');
  });

  it('returns 429 on the sixth attempt from the same IP even with the right password, and audits only the first block', async () => {
    const { service, audit } = await configured();
    for (let attempt = 0; attempt < 5; attempt++) {
      await expect(service.login({ email: 'ops@dice.test', password: 'wrong pass' }, '10.0.0.3')).rejects.toMatchObject({ status: 401 });
    }
    const locked = await service.login({ email: 'ops@dice.test', password }, '10.0.0.3').catch((error) => error);
    expect(locked.getStatus()).toBe(429);
    expect(locked.getResponse()).toMatchObject({ code: 'ADMIN_LOGIN_LOCKED' });
    expect(audit).toHaveLength(6);
    expect(audit[5]).toMatchObject({ action: 'ADMIN_LOGIN_FAILED', data: { reason: 'LOCKED' } });
    // Later blocks inside the same lock window are not audited again.
    await expect(service.login({ email: 'ops@dice.test', password }, '10.0.0.3')).rejects.toMatchObject({ status: 429 });
    expect(audit).toHaveLength(6);
    await expect(service.login({ email: 'ops@dice.test', password }, '10.0.0.4')).resolves.toHaveProperty('token');
  });

  it('does not let parallel wrong attempts exceed the limit, and a correct login refunds its reservation', async () => {
    const { service } = await configured();
    const results = await Promise.allSettled(Array.from({ length: 10 },
      () => service.login({ email: 'ops@dice.test', password: 'parallel wrong' }, '10.0.0.9')));
    const statuses = results.map((result) => result.status === 'rejected' ? (result.reason as { getStatus(): number }).getStatus() : 200);
    expect(statuses.filter((code) => code === 401)).toHaveLength(5);
    expect(statuses.filter((code) => code === 429)).toHaveLength(5);
    await expect(service.login({ email: 'ops@dice.test', password }, '10.0.0.9')).rejects.toMatchObject({ status: 429 });
    for (let attempt = 0; attempt < 6; attempt++) await expect(service.login({ email: 'ops@dice.test', password }, '10.0.0.10')).resolves.toHaveProperty('token');
    expect(service.limiter.lockedUntil('10.0.0.10', Date.now())).toBeNull();
  });

  it('rejects missing, malformed, unknown, expired and logged-out tokens with 401', async () => {
    const { service, sessions } = await configured();
    const { token } = await service.login({ email: 'ops@dice.test', password }, null);
    for (const header of [undefined, 'Bearer', 'Basic abc', `Bearer ${'A'.repeat(43)}`]) {
      await expect(service.requireAdmin(header)).rejects.toMatchObject({ status: 401 });
    }
    sessions[0].expiresAt = new Date(Date.now() - 1);
    await expect(service.requireAdmin(`Bearer ${token}`)).rejects.toMatchObject({ status: 401 });
    const second = await service.login({ email: 'ops@dice.test', password }, null);
    await service.logout(`Bearer ${second.token}`);
    await expect(service.requireAdmin(`Bearer ${second.token}`)).rejects.toMatchObject({ status: 401 });
  });

  it('returns 404 ADMIN_DISABLED for login and every guarded call when the configuration is missing', async () => {
    delete process.env.ADMIN_EMAIL;
    const { service, audit } = fakeDbService();
    await expect(service.login({ email: 'ops@dice.test', password }, null)).rejects.toMatchObject({ status: 404, response: { code: 'ADMIN_DISABLED' } });
    await expect(service.requireAdmin(`Bearer ${'A'.repeat(43)}`)).rejects.toMatchObject({ status: 404 });
    expect(audit).toHaveLength(0);
  });

  function fakeDbService() {
    const store = fakeDb();
    return { ...store, service: new AdminAuthService(store.db) };
  }
});

describe('admin HTTP routes without configuration (AC-ADM-02)', () => {
  let app: INestApplication;
  let base: string;
  const saved = { email: process.env.ADMIN_EMAIL, hash: process.env.ADMIN_PASSWORD_HASH };

  beforeAll(async () => {
    // Empty (not deleted): Prisma loads the root .env into process.env but never overrides existing keys.
    process.env.ADMIN_EMAIL = '';
    process.env.ADMIN_PASSWORD_HASH = '';
    app = await NestFactory.create(AppModule.withDemo({}, { sweepIntervalMs: 0 }, { lobby: { sweepIntervalMs: 0 }, match: { sweepIntervalMs: 0 } }), { logger: false });
    await app.listen(0, '127.0.0.1');
    base = await app.getUrl();
  });

  afterAll(async () => {
    await app?.close();
    if (saved.email !== undefined) process.env.ADMIN_EMAIL = saved.email; else delete process.env.ADMIN_EMAIL;
    if (saved.hash !== undefined) process.env.ADMIN_PASSWORD_HASH = saved.hash; else delete process.env.ADMIN_PASSWORD_HASH;
  });

  it('answers 404 ADMIN_DISABLED for login and protected routes while player routes keep working', async () => {
    const login = await fetch(`${base}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'a@b.c', password: 'whatever1' }) });
    expect(login.status).toBe(404);
    expect(await login.json()).toMatchObject({ code: 'ADMIN_DISABLED' });
    for (const path of ['/api/admin/me', '/api/admin/players?q=ab', '/api/admin/matches', '/api/admin/dashboard', '/api/admin/audit']) {
      const response = await fetch(`${base}${path}`, { headers: { Authorization: `Bearer ${'A'.repeat(43)}` } });
      expect(response.status).toBe(404);
    }
    expect((await fetch(`${base}/api/health`)).status).toBe(200);
  });
});

describe('admin dashboard aggregation (AC-ADM-30..33)', () => {
  const from = new Date('2026-12-01T00:00:00Z');
  const end = new Date('2026-12-03T00:00:00Z');
  const at = (iso: string) => new Date(iso);
  const players = [randomUUID(), randomUUID()];
  const [m1, m2, m3, s1, s2] = Array.from({ length: 5 }, () => randomUUID());
  const events = [
    { name: 'USER_REGISTERED', occurredAt: at('2026-12-01T01:00:00Z'), playerId: players[0] },
    { name: 'USER_LOGIN', occurredAt: at('2026-12-01T02:00:00Z'), playerId: players[0] },
    { name: 'USER_LOGIN', occurredAt: at('2026-12-01T03:00:00Z'), playerId: players[0] },
    { name: 'USER_LOGIN', occurredAt: at('2026-12-01T23:59:59Z'), playerId: players[1] },
    { name: 'MATCH_STARTED', occurredAt: at('2026-12-01T04:00:00Z'), matchId: m1, roomId: m1 },
    { name: 'MATCH_COMPLETED', occurredAt: at('2026-12-01T04:30:00Z'), matchId: m1, roomId: m1 },
    { name: 'MATCH_STARTED', occurredAt: at('2026-12-01T05:00:00Z'), matchId: m2, roomId: m2 },
    { name: 'MATCH_ABANDONED', occurredAt: at('2026-12-01T05:30:00Z'), matchId: m2, roomId: m2 },
    { name: 'MATCH_STARTED', occurredAt: at('2026-12-01T06:00:00Z'), matchId: m3, roomId: m3 },
    { name: 'STAGE_STARTED', occurredAt: at('2026-12-02T01:00:00Z'), matchId: s1, stageId: 'w1-s1', playerId: players[0] },
    { name: 'STAGE_COMPLETED', occurredAt: at('2026-12-02T01:10:00Z'), matchId: s1, stageId: 'w1-s1', playerId: players[0] },
    { name: 'STAGE_STARTED', occurredAt: at('2026-12-02T02:00:00Z'), matchId: s2, stageId: 'w1-s2', playerId: players[0] },
    { name: 'STAGE_FAILED', occurredAt: at('2026-12-02T02:10:00Z'), matchId: s2, stageId: 'w1-s2', playerId: players[0] },
  ];
  const ledger = [
    { day: '2026-12-01', currency: 'GOLD', admin: false, issued: 120, spent: 40, net: 80 },
    { day: '2026-12-01', currency: 'GOLD', admin: true, issued: 50, spent: 20, net: 30 },
    { day: '2026-12-02', currency: 'ENERGY', admin: false, issued: 3, spent: 2, net: 1 },
  ];

  it('counts per UTC day exactly like summarizeTelemetry and keeps ADMIN_ADJUST separate', () => {
    const report = buildDashboard(events, ledger, from, end);
    expect(report.days.map(({ date }) => date)).toEqual(['2026-12-01', '2026-12-02']);
    const [first, second] = report.days;
    expect(first).toMatchObject({ registered: 1, loggedIn: 2, matchesStarted: 3, matchesCompleted: 1, matchesAbandoned: 1,
      completionRate: 1 / 3, stagesStarted: 0, stagePassRate: null, goldIssued: 120, goldSpent: 40, adminAdjust: 30 });
    expect(second).toMatchObject({ registered: 0, loggedIn: 0, matchesStarted: 0, completionRate: null, stagesStarted: 2,
      stagesCompleted: 1, stagePassRate: 0.5, goldIssued: 0, economy: { ENERGY: { issued: 3, spent: 2, adminAdjust: 0 } } });
    const summary = summarizeTelemetry(events.filter(({ occurredAt }) => occurredAt < at('2026-12-02T00:00:00Z')), at('2026-12-02T00:00:00Z'));
    expect(first.matchesStarted).toBe(summary.multiplayer.started);
    expect(report.stages).toEqual([
      { stageId: 'w1-s1', started: 1, completed: 1, passRate: 1 },
      { stageId: 'w1-s2', started: 1, completed: 0, passRate: 0 },
    ]);
    for (const day of report.days) {
      for (const value of [day.goldIssued, day.goldSpent, day.adminAdjust]) expect(Number.isInteger(value)).toBe(true);
    }
  });
});

describe('multiplayer gateway admin hooks (AC-ADM-16, AC-ADM-23)', () => {
  function fakeSocket(id: string, playerId: string, roomId?: string) {
    const emitted: [string, unknown][] = [];
    return { id, emitted, disconnected: false, data: { playerId, subscription: roomId ? { roomId } : undefined },
      emit(name: string, payload?: unknown) { emitted.push([name, payload]); },
      disconnect() { this.disconnected = true; } };
  }

  function attach(gateway: MultiplayerGateway, local: ReturnType<typeof fakeSocket>[], fetchSockets: () => Promise<unknown[]>) {
    const channelEmits: [string, string, unknown][] = [];
    const left: string[] = [];
    (gateway as unknown as { io: unknown }).io = {
      sockets: { sockets: new Map(local.map((socket) => [socket.id, socket])) },
      in: (name: string) => ({ emit: (event: string, payload: unknown) => channelEmits.push([name, event, payload]), socketsLeave: (room: string) => left.push(room) }),
      fetchSockets,
    };
    return { channelEmits, left };
  }

  it('broadcasts room:closed to the room channel and expires local then remote sockets of a banned player once', async () => {
    const gateway = new MultiplayerGateway({} as never, {} as never, {} as never);
    const inRoom = fakeSocket('a', 'p1', 'room-1');
    const other = fakeSocket('b', 'p2', 'room-2');
    const banned = [fakeSocket('c', 'p3', 'room-1'), fakeSocket('d', 'p3')];
    const remote = fakeSocket('remote', 'p3');
    const local = [inRoom, other, ...banned];
    const { channelEmits, left } = attach(gateway, local, async () => [...local, remote]);
    await gateway.closeRoom('room-1');
    expect(channelEmits).toEqual([['multiplayer:room-1', 'room:closed', { roomId: 'room-1' }]]);
    expect(left).toEqual(['multiplayer:room-1']);
    expect(inRoom.data.subscription).toBeUndefined();
    expect(other.data.subscription).toEqual({ roomId: 'room-2' });

    await expect(gateway.disconnectPlayer('p3')).resolves.toBe(true);
    for (const socket of [...banned, remote]) {
      expect(socket.emitted).toEqual([['auth:expired', undefined]]);
      expect(socket.disconnected).toBe(true);
    }
    expect(inRoom.disconnected).toBe(false);
  });

  it('still disconnects local sockets and reports false when the cross-instance lookup fails', async () => {
    const gateway = new MultiplayerGateway({} as never, {} as never, {} as never);
    const local = fakeSocket('a', 'p9');
    attach(gateway, [local], async () => { throw new Error('adapter timeout'); });
    await expect(gateway.disconnectPlayer('p9')).resolves.toBe(false);
    expect(local.disconnected).toBe(true);
  });
});

describe('admin audit email masking and TRUST_PROXY (AC-ADM-42)', () => {
  it('masks submitted emails and never keeps a string without @', () => {
    expect(maskEmail('ops@dice.test')).toBe('op***@dice.test');
    expect(maskEmail('a@x.com')).toBe('a***@x.com');
    expect(maskEmail('my secret password')).toBeNull();
    expect(maskEmail('@x.com')).toBeNull();
    expect(maskEmail('abc@')).toBeNull();
  });

  it('ignores X-Forwarded-For unless TRUST_PROXY sets a positive hop count', async () => {
    expect([undefined, '', '0', 'true', '-1', 'abc'].map(parseTrustProxy)).toEqual([null, null, null, null, null, null]);
    expect(parseTrustProxy('1')).toBe(1);
    @Module({}) class EmptyModule {}
    for (const [setting, expected] of [[undefined, '127.0.0.1'], ['1', '203.0.113.7']] as const) {
      const app = await NestFactory.create(EmptyModule, { logger: false });
      applyTrustProxy(app, setting);
      (app.getHttpAdapter().getInstance() as { get(path: string, handler: (req: { ip: string }, res: { json(body: unknown): void }) => void): void })
        .get('/ip', (req, res) => res.json({ ip: req.ip }));
      await app.listen(0, '127.0.0.1');
      try {
        const response = await fetch(`${await app.getUrl()}/ip`, { headers: { 'X-Forwarded-For': '203.0.113.7' } });
        expect((await response.json()).ip.replace(/^::ffff:/, '')).toBe(expected);
      } finally {
        await app.close();
      }
    }
  });
});
