import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withPlayerLock } from '../src/database';
import { ProgressionService } from '../src/progression/progression.service';

const datasourceUrl = process.env.DICE_RUSH_TEST_DATABASE_URL;

describe.skipIf(!datasourceUrl)('achievement history on PostgreSQL', () => {
  let db: PrismaClient;
  const users: string[] = [];
  const rooms: string[] = [];

  beforeAll(() => { db = new PrismaClient({ datasourceUrl }); });
  afterAll(async () => {
    if (!db) return;
    await db.multiplayerRoom.deleteMany({ where: { id: { in: rooms } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.$disconnect();
  });

  function roll(matchId: string, roomId: string, diceType: 'DOUBLE' | 'SHIELD' | 'NORMAL') {
    const requestId = randomUUID();
    return { requestId, fingerprint: JSON.stringify({ protocolVersion: 1, matchId, roomId, requestId,
      expectedVersion: 1, turnNumber: 1, type: 'ROLL_DICE', diceType }) };
  }

  it('reconciles pre-upgrade Journey history on the next progression event without the deploy command (ACH-07)', async () => {
    const { id: playerId } = await db.user.create({ data: { email: `${randomUUID()}@achievement.test`, passwordHash: 'fixture' } });
    users.push(playerId);
    const id = randomUUID();
    await db.adventureJourney.create({ data: { id, playerId, batches: [], receipts: [],
      game: { match: { progress: { state: { phase: 'FINISHED', journey: { completedMaps: 2 } } } } } } });
    const service = new ProgressionService(db);
    expect((await service.listAchievements(playerId)).achievements.find((entry) => entry.id === 'journey-completed')).toMatchObject({
      progress: 0, status: 'LOCKED',
    });
    const win = { playerId, matchId: randomUUID(), at: new Date() };
    await expect(withPlayerLock(db, playerId, (tx) => service.recordWin(tx, win))).resolves.toEqual([
      expect.objectContaining({ id: 'journey-completed' }),
    ]);
    await expect(withPlayerLock(db, playerId, (tx) => service.recordWin(tx, win))).resolves.toEqual([]);
    expect(await db.walletTransaction.count({ where: { playerId, reason: 'ACHIEVEMENT', referenceId: 'journey-completed' } })).toBe(1);
  });

  it('credits retained server history once and skips bot takeover wins and non-skill commands (ACH-07)', async () => {
    const { backfillPlayerAchievements } = await import('../src/progression/achievement-backfill');
    const { id: playerId } = await db.user.create({ data: { email: `${randomUUID()}@achievement.test`, passwordHash: 'fixture' } });
    users.push(playerId);
    const journeyId = randomUUID();
    const adventureId = randomUUID();
    const journeySkill = roll(journeyId, journeyId, 'DOUBLE');
    const room = await db.multiplayerRoom.create({ data: { code: randomUUID(), mode: 'PRIVATE', status: 'CLOSED' } });
    rooms.push(room.id);
    const member = await db.multiplayerMember.create({ data: { roomId: room.id, playerId, displayName: 'QA', slot: 0, active: false } });
    const matchId = randomUUID();
    const matchSkill = roll(matchId, room.id, 'SHIELD');
    const finishedAt = new Date('2026-12-01T00:00:00.000Z');
    await db.$transaction([
      db.adventureProgress.create({ data: { playerId, stageId: 'green-1', wins: 1, bestStars: 2 } }),
      db.playerAchievement.create({ data: { playerId, achievementId: 'first-finish', unlockedAt: finishedAt, rewardedAt: finishedAt } }),
      db.adventureJourney.create({ data: { id: journeyId, playerId, batches: [], receipts: [journeySkill, journeySkill],
        game: { match: { progress: { state: { phase: 'FINISHED', journey: { completedMaps: 2 } } } } } } }),
      db.adventureMatch.create({ data: { id: adventureId, playerId, stageId: 'green-1', status: 'LOST', startRequestId: randomUUID(),
        game: {}, batches: [], receipts: [roll(adventureId, adventureId, 'NORMAL'), { requestId: randomUUID(), fingerprint: 'invalid' }] } }),
      db.multiplayerMatch.create({ data: { id: matchId, roomId: room.id, status: 'FINISHED', result: { winnerId: member.id },
        game: { match: { progress: { state: { players: [{ id: member.id, isBot: true }] } } } }, batches: [],
        receipts: [{ ...matchSkill, memberId: member.id }, { ...roll(matchId, room.id, 'DOUBLE'), memberId: randomUUID() }] } }),
    ]);
    for (let index = 0; index < 4; index++) {
      const official = await db.multiplayerRoom.create({ data: { code: randomUUID(), mode: 'PRIVATE', status: 'CLOSED' } });
      rooms.push(official.id);
      const winner = await db.multiplayerMember.create({ data: { roomId: official.id, playerId, displayName: 'QA', slot: 0, active: false } });
      const officialId = randomUUID();
      const receipts = index < 3 ? [{ ...roll(officialId, official.id, 'NORMAL'), memberId: winner.id }] : [];
      await db.multiplayerMatch.create({ data: { id: officialId, roomId: official.id, status: 'FINISHED', result: { winnerId: winner.id },
        game: { match: { progress: { state: { players: [{ id: winner.id, isBot: false }] } } } }, batches: [], receipts } });
    }

    const first = await backfillPlayerAchievements(db, playerId);
    const retry = await backfillPlayerAchievements(db, playerId);
    expect(first).toEqual({ events: 6, unlocked: 2 });
    expect(retry).toEqual({ events: 0, unlocked: 0 });
    expect(await db.playerStat.findMany({ where: { playerId }, orderBy: { metric: 'asc' }, select: { metric: true, value: true } })).toEqual([
      { metric: 'JOURNEY_COMPLETED', value: 1 }, { metric: 'MULTIPLAYER_WINS', value: 3 }, { metric: 'SKILL_DICE_USED', value: 2 },
    ]);
    expect(await db.playerAchievement.findUnique({ where: { playerId_achievementId: { playerId, achievementId: 'first-finish' } } }))
      .toMatchObject({ unlockedAt: finishedAt, rewardedAt: finishedAt });
    expect(await db.wallet.findUnique({ where: { playerId } })).toMatchObject({ gold: 100 });
    expect(await db.walletTransaction.count({ where: { playerId, reason: 'ACHIEVEMENT' } })).toBe(2);
    expect(await db.telemetryEvent.count({ where: { playerId, name: 'ACHIEVEMENT_UNLOCKED' } })).toBe(2);
  });
});
