import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import { PROFILE_NAME_CHANGE_COST, type Profile } from '@dice-rush/shared-types';
import { Module, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthController, PlayersController } from '../src/account/account.controller';
import { AuthService } from '../src/account/auth.service';
import { DB, withPlayerLock } from '../src/database';
import { lockAdventureContentForPublish } from '../src/adventure/adventure-content-lock';
import { InventoryService } from '../src/progression/inventory.service';
import { ProgressionController } from '../src/progression/progression.controller';
import { ProgressionService } from '../src/progression/progression.service';

const databaseUrl = process.env.DICE_RUSH_TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)('account and progression API with PostgreSQL', () => {
  const emails: string[] = [];
  const worldId = `account-test-${randomUUID()}`;
  const stageId = `${worldId}-stage`;
  const password = 'test password 42';
  let db: PrismaClient;
  let app: INestApplication;
  let base: string;

  beforeAll(async () => {
    db = new PrismaClient({ datasourceUrl: databaseUrl });
    @Module({
      providers: [{ provide: DB, useValue: db }, AuthService, ProgressionService, InventoryService],
      controllers: [AuthController, PlayersController, ProgressionController],
    }) class TestAccountModule {}
    app = await NestFactory.create(TestAccountModule, { logger: false });
    await app.listen(0, '127.0.0.1');
    base = `${await app.getUrl()}/api/v1`;
    await db.adventureWorld.create({ data: { id: worldId, title: 'Test world', description: '', sortOrder: randomInt(1_000_000, 2_000_000) } });
    await db.adventureStage.create({ data: {
      id: stageId, worldId, title: 'Test stage', description: '', sortOrder: 0, board: {}, mapVersion: 1,
      maxTurns: 24, twoStarTurnLimit: 14, threeStarMinRunCoins: 2,
      firstWinGold: 30, firstWinXp: 20, repeatWinGold: 10, repeatWinXp: 10,
    } });
  });

  afterAll(async () => {
    if (!db) return;
    try {
      await db.$transaction(async (tx) => {
        await lockAdventureContentForPublish(tx);
        await tx.user.deleteMany({ where: { email: { in: emails } } });
        await tx.adventureStageUnlock.deleteMany({ where: { stageId } });
        await tx.adventureStage.deleteMany({ where: { id: stageId } });
        await tx.adventureWorld.deleteMany({ where: { id: worldId } });
      });
    } finally {
      await app?.close();
      await db.$disconnect();
    }
  });

  function request(path: string, method = 'GET', body?: object, headers?: Record<string, string>) {
    return fetch(`${base}${path}`, { method, headers: { ...headers, ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body) });
  }

  async function account() {
    const email = `test+${randomUUID()}@dice-rush.local`;
    emails.push(email);
    const created = await request('/auth/register', 'POST', { email: email.toUpperCase(), password, displayName: 'Rail Racer' });
    expect(created.status).toBe(201);
    const { profile } = await created.json() as { profile: Profile };
    expect(profile).toMatchObject({ email, avatarId: 'initials', frameId: 'plain' });
    const login = await request('/auth/login', 'POST', { email, password });
    expect(login.status).toBe(200);
    const body = await login.json() as { accessToken: string };
    expect(body).not.toHaveProperty('refreshToken');
    const cookie = login.headers.get('set-cookie') ?? '';
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    return { playerId: profile.id, email, cookie: cookie.split(';')[0], auth: { Authorization: `Bearer ${body.accessToken}` } };
  }

  it('rotates refresh credentials, updates only public profile fields and rejects revoked sessions', async () => {
    const { email, playerId, auth, cookie } = await account();
    const duplicate = await request('/auth/register', 'POST', { email, password, displayName: 'Second user' });
    expect(duplicate.status).toBe(409);
    expect(await duplicate.json()).toMatchObject({ code: 'EMAIL_TAKEN' });
    expect((await request('/auth/login', 'POST', { email, password: 'incorrect password' })).status).toBe(401);
    expect(await (await request('/auth/me', 'GET', undefined, auth)).json()).toMatchObject({ id: playerId, xp: 0, level: 1 });
    await db.wallet.create({ data: { playerId, gold: PROFILE_NAME_CHANGE_COST } });
    const updated = await request('/players/me', 'PATCH', { displayName: '  Rail Two  ', xp: 500 }, auth);
    expect(updated.status).toBe(200);
    expect(await updated.json()).toMatchObject({ id: playerId, displayName: 'Rail Two', xp: 0 });
    expect(await db.wallet.findUnique({ where: { playerId } })).toMatchObject({ gold: 0 });

    const refresh = await request('/auth/refresh', 'POST', undefined, { Cookie: cookie });
    expect(refresh.status).toBe(200);
    expect((await request('/auth/refresh', 'POST', undefined, { Cookie: cookie })).status).toBe(401);
    expect((await request('/auth/me', 'GET', undefined, auth)).status).toBe(401);
    const { accessToken } = await refresh.json() as { accessToken: string };
    const nextAuth = { Authorization: `Bearer ${accessToken}` };
    const nextCookie = (refresh.headers.get('set-cookie') ?? '').split(';')[0];
    expect((await request('/auth/logout', 'POST', undefined, { Cookie: nextCookie, ...nextAuth })).status).toBe(204);
    expect((await request('/auth/me', 'GET', undefined, nextAuth)).status).toBe(401);
    expect((await request('/auth/refresh', 'POST', undefined, { Cookie: nextCookie })).status).toBe(401);
  });

  it('keeps a normalized name no-op free when retried after a later rename', async () => {
    const { playerId, auth } = await account();
    await db.playerProfile.update({ where: { playerId }, data: { displayName: 'Dũng' } });
    const nameUnchanged = { displayName: ` ${'Dũng'.normalize('NFD')} `, requestId: randomUUID() };
    const noOp = await request('/players/me', 'PATCH', nameUnchanged, auth);
    expect(noOp.status).toBe(200);
    expect(await noOp.json()).toMatchObject({ displayName: 'Dũng' });
    expect(await db.wallet.findUnique({ where: { playerId } })).toBeNull();

    await db.wallet.create({ data: { playerId, gold: PROFILE_NAME_CHANGE_COST } });
    const changed = await request('/players/me', 'PATCH', { displayName: 'Rail Two', requestId: randomUUID() }, auth);
    expect(changed.status).toBe(200);
    const replay = await request('/players/me', 'PATCH', nameUnchanged, auth);
    expect(replay.status).toBe(200);
    expect(await replay.json()).toMatchObject({ displayName: 'Rail Two' });
    expect(await db.walletTransaction.count({ where: { playerId, reason: 'PROFILE_NAME_CHANGE' } })).toBe(1);
  });

  it('leaves the name, balance and request ID unchanged after invalid or unaffordable updates', async () => {
    const { playerId, auth } = await account();
    const requestId = randomUUID();
    await db.wallet.create({ data: { playerId, gold: PROFILE_NAME_CHANGE_COST - 1 } });
    const invalidName = await request('/players/me', 'PATCH', { displayName: 'A', requestId }, auth);
    expect(invalidName.status).toBe(400);
    const invalidId = await request('/players/me', 'PATCH', { displayName: 'Rail Two', requestId: 'bad-id' }, auth);
    expect(invalidId.status).toBe(400);
    const rename = { displayName: 'Rail Two', requestId };
    const unaffordable = await request('/players/me', 'PATCH', rename, auth);
    expect(unaffordable.status).toBe(409);
    expect(await unaffordable.json()).toMatchObject({ code: 'INSUFFICIENT_GOLD' });
    expect(await db.playerProfile.findUnique({ where: { playerId } })).toMatchObject({ displayName: 'Rail Racer' });
    expect(await db.wallet.findUnique({ where: { playerId } })).toMatchObject({ gold: PROFILE_NAME_CHANGE_COST - 1 });
    expect(await db.walletTransaction.count({ where: { playerId } })).toBe(0);
    expect(await db.playerProfileNameRequest.count({ where: { playerId } })).toBe(0);

    await db.wallet.update({ where: { playerId }, data: { gold: PROFILE_NAME_CHANGE_COST } });
    expect((await request('/players/me', 'PATCH', rename, auth)).status).toBe(200);
  });

  it('replays a paid rename by normalized name and UUID without reverting a newer name', async () => {
    const { playerId, auth } = await account();
    const requestId = randomUUID();
    await db.wallet.create({ data: { playerId, gold: PROFILE_NAME_CHANGE_COST * 2 } });
    const first = await request('/players/me', 'PATCH', { displayName: 'Dũng', requestId }, auth);
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ displayName: 'Dũng' });
    const second = await request('/players/me', 'PATCH', { displayName: 'Rail Two', requestId: randomUUID() }, auth);
    expect(second.status).toBe(200);

    const replay = await request('/players/me', 'PATCH', { displayName: ` ${'Dũng'.normalize('NFD')} `, requestId: requestId.toUpperCase() }, auth);
    expect(replay.status).toBe(200);
    expect(await replay.json()).toMatchObject({ displayName: 'Rail Two' });
    const conflict = await request('/players/me', 'PATCH', { displayName: 'Rail Two', requestId }, auth);
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toMatchObject({ code: 'REQUEST_ID_CONFLICT' });
    expect(await db.wallet.findUnique({ where: { playerId } })).toMatchObject({ gold: 0 });
    const charges = await db.walletTransaction.findMany({ where: { playerId, reason: 'PROFILE_NAME_CHANGE' }, orderBy: { balance: 'desc' } });
    expect(charges).toMatchObject([
      { amount: -PROFILE_NAME_CHANGE_COST, balance: PROFILE_NAME_CHANGE_COST, referenceId: requestId },
      { amount: -PROFILE_NAME_CHANGE_COST, balance: 0 },
    ]);
  });

  it.each([true, false])('serializes two simultaneous renames (same request ID: %s)', async (retry) => {
    const { playerId, auth } = await account();
    const first = { displayName: 'Rail Two', requestId: randomUUID() };
    const second = retry ? first : { displayName: 'Rail Three', requestId: randomUUID() };
    await db.wallet.create({ data: { playerId, gold: PROFILE_NAME_CHANGE_COST } });
    const results = await Promise.all([first, second].map((body) => request('/players/me', 'PATCH', body, auth)));
    expect(results.map(({ status }) => status).sort()).toEqual([200, retry ? 200 : 409]);
    const successful = await results.find((result) => result.ok)!.json() as Profile;
    expect(await db.playerProfile.findUnique({ where: { playerId } })).toMatchObject({ displayName: successful.displayName });
    expect(await db.wallet.findUnique({ where: { playerId } })).toMatchObject({ gold: 0 });
    expect(await db.walletTransaction.count({ where: { playerId, reason: 'PROFILE_NAME_CHANGE' } })).toBe(1);
  });

  it('persists only supported avatar and frame presets for free without affecting equipment', async () => {
    const { playerId, auth, cookie } = await account();
    const equipment = await db.playerEquipment.findMany({ where: { playerId }, orderBy: { slot: 'asc' } });
    for (const body of [{ avatarId: 'custom' }, { frameId: 'vip' }, { avatarId: 'mage', frameId: 'gold' }]) {
      expect((await request('/players/me', 'PATCH', body, auth)).status).toBe(400);
    }
    const avatar = await request('/players/me', 'PATCH', { avatarId: 'knight' }, auth);
    expect(avatar.status).toBe(200);
    expect(await avatar.json()).toMatchObject({ avatarId: 'knight', frameId: 'plain', xp: 0 });
    const frame = await request('/players/me', 'PATCH', { frameId: 'jade' }, auth);
    expect(frame.status).toBe(200);
    expect(await frame.json()).toMatchObject({ avatarId: 'knight', frameId: 'jade', xp: 0 });
    expect(await (await request('/players/me', 'GET', undefined, auth)).json()).toMatchObject({ avatarId: 'knight', frameId: 'jade' });
    const refresh = await request('/auth/refresh', 'POST', undefined, { Cookie: cookie });
    expect(refresh.status).toBe(200);
    expect(await refresh.json()).toMatchObject({ profile: { avatarId: 'knight', frameId: 'jade' } });
    expect(await db.wallet.findUnique({ where: { playerId } })).toBeNull();
    expect(await db.playerEquipment.findMany({ where: { playerId }, orderBy: { slot: 'asc' } })).toEqual(equipment);
  });

  it('lists achievement frames as locked and rejects selecting them until owned (ACH-10)', async () => {
    const { playerId, auth } = await account();
    const frames = async () => (await (await request('/players/me/frames', 'GET', undefined, auth)).json()) as { frames: unknown[] };
    expect((await request('/players/me/frames', 'GET')).status).toBe(401);
    expect((await frames()).frames).toEqual([
      ...['plain', 'gold', 'jade', 'ice'].map((id) => ({ id, owned: true, unlock: null })),
      { id: 'champion', owned: false, unlock: { achievementId: 'competitor-wins-50', name: 'Nhà vô địch' } },
      { id: 'starlight', owned: false, unlock: { achievementId: 'explorer-stars-30', name: 'Bầu trời đầy sao' } },
    ]);
    const denied = await request('/players/me', 'PATCH', { frameId: 'champion' }, auth);
    expect(denied.status).toBe(403);
    expect(await denied.json()).toMatchObject({ code: 'FRAME_NOT_OWNED' });
    expect(await db.playerProfile.findUnique({ where: { playerId } })).toMatchObject({ frameId: 'plain' });

    await db.playerFrame.create({ data: { playerId, frameId: 'champion', source: 'ACHIEVEMENT', referenceId: 'competitor-wins-50', acquiredAt: new Date() } });
    expect((await frames()).frames).toContainEqual({ id: 'champion', owned: true, unlock: null });
    const saved = await request('/players/me', 'PATCH', { frameId: 'champion' }, auth);
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({ frameId: 'champion' });
    expect((await request('/players/me', 'PATCH', { frameId: 'starlight' }, auth)).status).toBe(403);
  });

  it('rejects refresh credentials once the stored expiry has passed', async () => {
    const { playerId, cookie } = await account();
    await db.authSession.updateMany({ where: { playerId }, data: { refreshExpiresAt: new Date(0) } });
    const refresh = await request('/auth/refresh', 'POST', undefined, { Cookie: cookie });
    expect(refresh.status).toBe(401);
    expect(refresh.headers.get('set-cookie')).toBeNull();
  });

  it.each(['cookie', 'bearer'] as const)('revokes the rotated session when an overlapping logout sends the old %s', async (credential) => {
    const { auth, cookie } = await account();
    const logoutHeaders = credential === 'cookie' ? { Cookie: cookie } : auth;
    // Force the refresh-first interleaving with the credentials a logout
    // request can have captured before the replacement arrived.
    const refreshed = await request('/auth/refresh', 'POST', undefined, { Cookie: cookie });
    expect(refreshed.status).toBe(200);
    const { accessToken } = await refreshed.json() as { accessToken: string };
    const replacementCookie = (refreshed.headers.get('set-cookie') ?? '').split(';')[0];
    expect((await request('/auth/logout', 'POST', undefined, logoutHeaders)).status).toBe(204);
    expect((await request('/auth/me', 'GET', undefined, { Authorization: `Bearer ${accessToken}` })).status).toBe(401);
    expect((await request('/auth/refresh', 'POST', undefined, { Cookie: replacementCookie })).status).toBe(401);
  });

  it('leaves no usable session after concurrent refresh and logout requests', async () => {
    const { auth, cookie } = await account();
    const [refresh, logout] = await Promise.all([
      request('/auth/refresh', 'POST', undefined, { Cookie: cookie }),
      request('/auth/logout', 'POST', undefined, { Cookie: cookie, ...auth }),
    ]);
    expect(logout.status).toBe(204);
    expect([200, 401]).toContain(refresh.status);
    expect((await request('/auth/me', 'GET', undefined, auth)).status).toBe(401);
    expect((await request('/auth/refresh', 'POST', undefined, { Cookie: cookie })).status).toBe(401);
    if (refresh.ok) {
      const { accessToken } = await refresh.json() as { accessToken: string };
      expect((await request('/auth/me', 'GET', undefined, { Authorization: `Bearer ${accessToken}` })).status).toBe(401);
    }
  });

  it('does not let superseded credentials revoke a session past the overlap window', async () => {
    const { playerId, auth, cookie } = await account();
    const refreshed = await request('/auth/refresh', 'POST', undefined, { Cookie: cookie });
    expect(refreshed.status).toBe(200);
    const { accessToken } = await refreshed.json() as { accessToken: string };
    await db.authSession.updateMany({ where: { playerId }, data: { previousLogoutExpiresAt: new Date(0) } });
    expect((await request('/auth/logout', 'POST', undefined, { Cookie: cookie, ...auth })).status).toBe(204);
    expect((await request('/auth/me', 'GET', undefined, { Authorization: `Bearer ${accessToken}` })).status).toBe(200);
  });

  it('deduplicates UTC quest progress and allows a paid receipt to be retrieved after rollover', async () => {
    const { playerId } = await account();
    const service = app.get(ProgressionService);
    const before = new Date('2026-12-04T23:59:59.900Z');
    const after = new Date('2026-12-05T00:00:00.000Z');
    await withPlayerLock(db, playerId, async (tx) => {
      for (let index = 0; index < 20; index++) {
        await service.recordRoll(tx, { playerId, eventKey: `roll-${index}`, at: before });
      }
      await service.recordRoll(tx, { playerId, eventKey: 'roll-19', at: after });
      await service.recordRoll(tx, { playerId, eventKey: 'new-day', at: after });
    });
    expect((await service.listQuests(playerId, before)).quests[0]).toMatchObject({ progress: 20, canClaim: true });
    expect((await service.listQuests(playerId, after)).quests[0]).toMatchObject({ progress: 1, canClaim: false });
    const claims = await Promise.all([
      service.claim(playerId, 'roll-20', '2026-12-04', before),
      service.claim(playerId, 'roll-20', '2026-12-04', before),
    ]);
    expect(claims[0]).toEqual(claims[1]);
    expect(await service.claim(playerId, 'roll-20', '2026-12-04', after)).toEqual(claims[0]);
    await expect(service.claim(playerId, 'win-2', '2026-12-04', after)).rejects.toMatchObject({ status: 409 });
    expect(await db.wallet.findUnique({ where: { playerId } })).toMatchObject({ gold: 25 });
    expect(await db.walletTransaction.count({ where: { playerId, reason: 'DAILY_QUEST' } })).toBe(1);
  });

  it('lists weekly Adventure quests and pays one weekly claim across the Monday UTC reset', async () => {
    const { playerId, auth } = await account();
    const service = app.get(ProgressionService);
    const daily = await request('/quests', 'GET', undefined, auth);
    const weekly = await request('/quests?period=weekly', 'GET', undefined, auth);
    expect(daily.status).toBe(200);
    expect(weekly.status).toBe(200);
    expect(await daily.json()).toMatchObject({ quests: [{ id: 'roll-20' }, { id: 'win-2' }] });
    expect(await weekly.json()).toMatchObject({ quests: [{ id: 'weekly-roll-60', target: 60, rewardGold: 75, progress: 0 }] });
    expect((await request('/quests?period=weekly', 'GET')).status).toBe(401);
    expect((await request('/quests?period=monthly', 'GET', undefined, auth)).status).toBe(400);

    const sunday = new Date('2026-12-06T23:59:59.999Z');
    const monday = new Date('2026-12-07T00:00:00.000Z');
    await withPlayerLock(db, playerId, async (tx) => {
      for (let index = 0; index < 59; index++) await service.recordRoll(tx, { playerId, eventKey: `weekly-${index}`, at: sunday });
      await service.recordRoll(tx, { playerId, eventKey: 'automatic', at: sunday, automatic: true });
    });
    expect((await service.listQuests(playerId, sunday, 'weekly')).quests[0]).toMatchObject({ progress: 59, canClaim: false });
    await withPlayerLock(db, playerId, async (tx) => {
      await service.recordRoll(tx, { playerId, eventKey: 'weekly-59', at: sunday });
      await service.recordRoll(tx, { playerId, eventKey: 'weekly-59', at: monday });
      await service.recordRoll(tx, { playerId, eventKey: 'monday', at: monday });
    });
    expect((await service.listQuests(playerId, sunday, 'weekly')).quests[0]).toMatchObject({ progress: 60, canClaim: true });
    expect((await service.listQuests(playerId, monday, 'weekly')).quests[0]).toMatchObject({ progress: 1, canClaim: false });

    const claim = (at: Date) => service.claim(playerId, 'weekly-roll-60', '2026-11-30', at);
    const [first, replay] = await Promise.all([claim(sunday), claim(sunday)]);
    expect(replay).toEqual(first);
    expect(await claim(monday)).toEqual(first);
    expect(await db.walletTransaction.findMany({ where: { playerId, reason: 'WEEKLY_QUEST' } })).toMatchObject([{ amount: 75, balance: 75 }]);
  });

  it('pays an achievement once without granting a Shop skin', async () => {
    const { playerId, auth } = await account();
    const service = app.get(ProgressionService);
    expect((await request('/inventory/equip', 'PATCH', { itemId: 'pawn-ember' }, auth)).status).toBe(403);
    expect((await request('/inventory/equip', 'PATCH', { itemId: 'pawn-classic', slot: 'dice' }, auth)).status).toBe(400);
    await withPlayerLock(db, playerId, async (tx) => {
      await tx.adventureProgress.create({ data: { playerId, stageId, bestStars: 3, bestTurns: 12, wins: 1 } });
      await service.recordWin(tx, { playerId, matchId: 'test-win', at: new Date() });
      await service.recordWin(tx, { playerId, matchId: 'test-win', at: new Date() });
    });
    expect(await db.walletTransaction.count({ where: { playerId, reason: 'ACHIEVEMENT', referenceId: 'first-finish' } })).toBe(1);
    const data = await (await request('/achievements', 'GET', undefined, auth)).json() as { achievements: { id: string }[] };
    expect(data).toMatchObject({ summary: { unlocked: 2, total: 17 } });
    expect(data.achievements).toHaveLength(17);
    expect(data.achievements.find(({ id }) => id === 'competitor-wins-50')).toMatchObject({
      groupId: 'competitor-wins', tier: 'DIAMOND', target: 50, reward: { gold: 250, frameId: 'champion' }, status: 'LOCKED',
    });
    expect(data.achievements.find(({ id }) => id === 'first-finish')).toMatchObject({
      category: 'EXPLORER', version: 1, progress: 1, target: 1, reward: { gold: 50 },
      status: 'CLAIMED', rewardedAt: expect.any(String),
    });
    expect(data.achievements.find(({ id }) => id === 'collector-10')).toMatchObject({
      category: 'COLLECTOR', progress: 3, target: 10, status: 'LOCKED', unlockedAt: null,
    });
    expect((await request('/achievements', 'GET')).status).toBe(401);
    expect((await service.listQuests(playerId)).quests[1]).toMatchObject({ progress: 1 });
    expect((await request('/inventory/equip', 'PATCH', { itemId: 'pawn-ember' }, auth)).status).toBe(403);
    expect(await (await request('/inventory', 'GET', undefined, auth)).json()).toMatchObject({
      equipped: { pawn: 'pawn-classic', dice: 'dice-classic', board: 'board-classic' },
      items: expect.arrayContaining([expect.objectContaining({ id: 'pawn-ember', owned: false, price: 130 })]),
    });
  });

  it('keeps achievements GET read-only and reconciles existing stage progress once on a later event', async () => {
    const { playerId, auth } = await account();
    const service = app.get(ProgressionService);
    const at = new Date('2030-01-02T03:04:05.000Z');
    await db.adventureProgress.create({ data: { playerId, stageId, bestStars: 2, bestTurns: 12, wins: 1 } });

    const data = await (await request('/achievements', 'GET', undefined, auth)).json() as { achievements: { id: string }[] };
    expect(data.achievements.find(({ id }) => id === 'first-finish')).toMatchObject({
      progress: 1, target: 1, status: 'LOCKED', unlockedAt: null, rewardedAt: null,
    });
    expect(await db.playerAchievement.count({ where: { playerId } })).toBe(0);
    expect(await db.walletTransaction.count({ where: { playerId } })).toBe(0);
    expect(await db.telemetryEvent.count({ where: { playerId, name: 'ACHIEVEMENT_UNLOCKED' } })).toBe(0);

    const win = { playerId, matchId: randomUUID(), at };
    const reconcile = () => withPlayerLock(db, playerId, (tx) => service.recordWin(tx, win));
    const results = await Promise.all([reconcile(), reconcile()]);
    expect(results.flat()).toEqual([{ id: 'first-finish', name: 'Về đích lần đầu', reward: { gold: 50 } }]);
    expect(await db.walletTransaction.findMany({ where: { playerId, reason: 'ACHIEVEMENT' } }))
      .toMatchObject([{ amount: 50, referenceId: 'first-finish' }]);
    expect(await db.telemetryEvent.findMany({ where: { playerId, name: 'ACHIEVEMENT_UNLOCKED' } }))
      .toMatchObject([{ occurredAt: at, data: { achievementId: 'first-finish', definitionVersion: 1 } }]);
  });
});
