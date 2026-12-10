import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withPlayerLock } from '../src/database';
import { listPlayerAchievements, reconcileAchievements, recordAchievementMetric, recordAchievementMetrics } from '../src/progression/achievements';
import { changeGold } from '../src/wallet/wallet.service';

const datasourceUrl = process.env.DICE_RUSH_TEST_DATABASE_URL;
const at = new Date('2030-01-02T03:04:05.000Z');

describe.skipIf(!datasourceUrl)('achievement storage', () => {
  let db: PrismaClient;
  const players: string[] = [];

  beforeAll(() => { db = new PrismaClient({ datasourceUrl }); });
  afterAll(async () => {
    if (!db) return;
    await db.telemetryEvent.deleteMany({ where: { playerId: { in: players } } });
    await db.user.deleteMany({ where: { id: { in: players } } });
    await db.$disconnect();
  });

  async function createPlayer() {
    const { id } = await db.user.create({ data: { email: `achievement-${randomUUID()}@example.test`, passwordHash: 'fixture' } });
    players.push(id);
    return id;
  }

  it('deduplicates batched and concurrent eligible events before paying the Competitor reward', async () => {
    const playerId = await createPlayer();
    const advance = (eventKeys: string[]) => withPlayerLock(db, playerId, async (tx) => {
      const recorded = await recordAchievementMetrics(tx, playerId, 'MULTIPLAYER_WINS', eventKeys);
      return { recorded, unlocked: await reconcileAchievements(tx, playerId, at) };
    });
    await expect(advance(['won-a', 'won-b', 'won-b'])).resolves.toEqual({ recorded: 2, unlocked: [] });
    const [first, retry] = await Promise.all([advance(['won-c']), advance(['won-c'])]);
    expect(first.recorded + retry.recorded).toBe(1);
    expect([...first.unlocked, ...retry.unlocked]).toEqual([
      { id: 'competitor-wins-3', name: 'Tay đua tranh tài', reward: { gold: 50 } },
    ]);
    await expect(advance(['won-d'])).resolves.toEqual({ recorded: 1, unlocked: [] });
    expect(await db.playerStat.findUnique({
      where: { playerId_metric: { playerId, metric: 'MULTIPLAYER_WINS' } },
    })).toMatchObject({ value: 4 });
    expect(await db.playerStatEvent.count({ where: { playerId, metric: 'MULTIPLAYER_WINS' } })).toBe(4);
    expect(await db.walletTransaction.findMany({ where: { playerId, reason: 'ACHIEVEMENT' } }))
      .toMatchObject([{ referenceId: 'competitor-wins-3', amount: 50 }]);
    expect((await listPlayerAchievements(db, playerId)).achievements.find(({ id }) => id === 'competitor-wins-3'))
      .toMatchObject({ progress: 3, target: 3, status: 'CLAIMED', rewardGold: 50 });
  });

  it('rolls back the occurrence, achievement, wallet and telemetry with a failed source transaction', async () => {
    const playerId = await createPlayer();
    const complete = async (rollback: boolean) => withPlayerLock(db, playerId, async (tx) => {
      const recorded = await recordAchievementMetric(tx, playerId, 'JOURNEY_COMPLETED', 'journey-a');
      expect(recorded).toBe(true);
      expect(await reconcileAchievements(tx, playerId, at)).toContainEqual(
        expect.objectContaining({ id: 'journey-completed', reward: { gold: 50 } }),
      );
      if (rollback) throw new Error('Fixture source failed');
    });
    await expect(complete(true)).rejects.toThrow('Fixture source failed');
    expect(await db.playerStat.count({ where: { playerId } })).toBe(0);
    expect(await db.playerStatEvent.count({ where: { playerId } })).toBe(0);
    expect(await db.playerAchievement.count({ where: { playerId } })).toBe(0);
    expect(await db.walletTransaction.count({ where: { playerId } })).toBe(0);
    expect(await db.telemetryEvent.count({ where: { playerId, name: 'ACHIEVEMENT_UNLOCKED' } })).toBe(0);
    await complete(false);
    expect(await db.playerAchievement.findMany({ where: { playerId } })).toMatchObject([
      { achievementId: 'journey-completed', definitionVersion: 1, reward: { gold: 50 }, unlockedAt: at, rewardedAt: at },
    ]);
  });

  it('counts only catalog ownership and does not repay legacy unlocks', async () => {
    const playerId = await createPlayer();
    const catalog = ['pawn-classic', 'dice-classic', 'board-classic', 'pawn-jade', 'pawn-comet', 'dice-midnight',
      'dice-emerald', 'dice-royal', 'board-sandstone', 'board-frost'];
    await withPlayerLock(db, playerId, async (tx) => {
      await tx.playerAchievement.create({
        data: { playerId, achievementId: 'first-finish', unlockedAt: at, rewardedAt: at },
      });
      await changeGold(tx, playerId, 50, 'ACHIEVEMENT', 'first-finish', at);
      await tx.adventureProgress.create({ data: { playerId, stageId: 'green-1', wins: 1, bestStars: 2 } });
      await tx.playerCosmetic.createMany({ data: [...catalog.slice(0, -1), 'retired-unknown-id'].map((cosmeticId) => ({ playerId, cosmeticId })) });
      await expect(reconcileAchievements(tx, playerId, at)).resolves.toEqual([]);
      await tx.playerCosmetic.create({ data: { playerId, cosmeticId: catalog[9] } });
      await expect(reconcileAchievements(tx, playerId, at)).resolves.toEqual([
        { id: 'collector-10', name: 'Nhà sưu tập', reward: { gold: 50 } },
      ]);
    });
    expect(await db.walletTransaction.count({ where: { playerId, reason: 'ACHIEVEMENT' } })).toBe(2);
    expect(await db.telemetryEvent.count({ where: { playerId, name: 'ACHIEVEMENT_UNLOCKED' } })).toBe(1);
    expect((await listPlayerAchievements(db, playerId)).achievements.find(({ id }) => id === 'first-finish'))
      .toMatchObject({ reward: { gold: 50 }, rewardedAt: at });
  });
});
