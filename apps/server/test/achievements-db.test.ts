import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withPlayerLock } from '../src/database';
import { backfillPlayerAchievements } from '../src/progression/achievement-backfill';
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

  const wins = (count: number, prefix = 'w') => Array.from({ length: count }, (_, index) => `${prefix}-${index}`);
  const competitorGold = { 'competitor-wins-3': 50, 'competitor-wins-10': 100, 'competitor-wins-25': 150, 'competitor-wins-50': 250 };

  it('grants the Diamond tier frame once under concurrent reconciles and unlocks every lower tier (ACH-10, ACH-11)', async () => {
    const playerId = await createPlayer();
    const advance = (eventKeys: string[]) => withPlayerLock(db, playerId, async (tx) => {
      await recordAchievementMetrics(tx, playerId, 'MULTIPLAYER_WINS', eventKeys);
      return reconcileAchievements(tx, playerId, at);
    });
    expect((await advance(wins(12))).map(({ id }) => id)).toEqual(['competitor-wins-3', 'competitor-wins-10']);
    const results = await Promise.all([advance(wins(50)), advance(wins(50)), advance(wins(50))]);
    const unlocked = results.flat();
    expect(unlocked.map(({ id }) => id)).toEqual(['competitor-wins-25', 'competitor-wins-50']);
    expect(unlocked[1]).toEqual({
      id: 'competitor-wins-50', name: 'Nhà vô địch', reward: { gold: 250, frameId: 'champion' },
      frame: { frameId: 'champion', outcome: 'GRANTED' },
    });
    expect(await db.playerFrame.findMany({ where: { playerId } })).toMatchObject([
      { frameId: 'champion', source: 'ACHIEVEMENT', referenceId: 'competitor-wins-50', acquiredAt: at },
    ]);
    const ledger = await db.walletTransaction.findMany({ where: { playerId }, orderBy: { amount: 'asc' } });
    expect(ledger.map(({ reason, referenceId, amount }) => ({ reason, referenceId, amount }))).toEqual(
      Object.entries(competitorGold).map(([referenceId, amount]) => ({ reason: 'ACHIEVEMENT', referenceId, amount })),
    );
    expect(await db.playerAchievement.findUnique({
      where: { playerId_achievementId: { playerId, achievementId: 'competitor-wins-50' } },
    })).toMatchObject({ reward: { gold: 250, frameId: 'champion', frame: { frameId: 'champion', outcome: 'GRANTED' } } });
    const listed = (await listPlayerAchievements(db, playerId)).achievements.filter(({ groupId }) => groupId === 'competitor-wins');
    expect(listed.map(({ id, tier, status }) => ({ id, tier, status }))).toEqual([
      { id: 'competitor-wins-3', tier: 'BRONZE', status: 'CLAIMED' }, { id: 'competitor-wins-10', tier: 'SILVER', status: 'CLAIMED' },
      { id: 'competitor-wins-25', tier: 'GOLD', status: 'CLAIMED' }, { id: 'competitor-wins-50', tier: 'DIAMOND', status: 'CLAIMED' },
    ]);
  });

  it('pays the configured duplicate Gold once when the reward frame is already owned', async () => {
    const playerId = await createPlayer();
    await db.playerFrame.create({ data: { playerId, frameId: 'champion', source: 'FIXTURE', referenceId: 'earlier', acquiredAt: at } });
    const advance = () => withPlayerLock(db, playerId, async (tx) => {
      await recordAchievementMetrics(tx, playerId, 'MULTIPLAYER_WINS', wins(50));
      return reconcileAchievements(tx, playerId, at);
    });
    const [first, retry] = await Promise.all([advance(), advance()]);
    expect([...first, ...retry].find(({ id }) => id === 'competitor-wins-50')).toMatchObject({
      reward: { gold: 250, frameId: 'champion' }, frame: { frameId: 'champion', outcome: 'CONVERTED', gold: 200 },
    });
    expect(await db.walletTransaction.findMany({ where: { playerId, reason: 'ACHIEVEMENT_FRAME_DUPLICATE' } }))
      .toMatchObject([{ referenceId: 'competitor-wins-50', amount: 200 }]);
    expect(await db.walletTransaction.findMany({ where: { playerId, reason: 'ACHIEVEMENT', referenceId: 'competitor-wins-50' } }))
      .toMatchObject([{ amount: 250 }]);
    expect(await db.playerFrame.findMany({ where: { playerId } })).toMatchObject([{ source: 'FIXTURE', referenceId: 'earlier' }]);
    expect(await db.wallet.findUnique({ where: { playerId } })).toMatchObject({ gold: 50 + 100 + 150 + 250 + 200 });
    expect((await listPlayerAchievements(db, playerId)).achievements.find(({ id }) => id === 'competitor-wins-50')).toMatchObject({
      rewardGold: 450, reward: { gold: 250, frameId: 'champion', frame: { frameId: 'champion', outcome: 'CONVERTED', gold: 200 } },
    });
  });

  it('rolls back the frame grant with the unlock and ledger when the source transaction fails', async () => {
    const playerId = await createPlayer();
    await expect(withPlayerLock(db, playerId, async (tx) => {
      await recordAchievementMetrics(tx, playerId, 'MULTIPLAYER_WINS', wins(50));
      expect(await reconcileAchievements(tx, playerId, at)).toContainEqual(expect.objectContaining({
        id: 'competitor-wins-50', frame: { frameId: 'champion', outcome: 'GRANTED' },
      }));
      throw new Error('Fixture source failed');
    })).rejects.toThrow('Fixture source failed');
    expect(await db.playerFrame.count({ where: { playerId } })).toBe(0);
    expect(await db.playerAchievement.count({ where: { playerId } })).toBe(0);
    expect(await db.walletTransaction.count({ where: { playerId } })).toBe(0);
  });

  it('adds new tiers to a player who already holds the legacy Bronze unlock without repaying it', async () => {
    const playerId = await createPlayer();
    await withPlayerLock(db, playerId, async (tx) => {
      await tx.playerAchievement.create({ data: { playerId, achievementId: 'competitor-wins-3', unlockedAt: at, rewardedAt: at } });
      await changeGold(tx, playerId, 50, 'ACHIEVEMENT', 'competitor-wins-3', at);
      await recordAchievementMetrics(tx, playerId, 'MULTIPLAYER_WINS', wins(10));
    });
    expect(await backfillPlayerAchievements(db, playerId, at)).toMatchObject({ unlocked: 1 });
    expect(await backfillPlayerAchievements(db, playerId, at)).toMatchObject({ unlocked: 0 });
    await expect(withPlayerLock(db, playerId, (tx) => reconcileAchievements(tx, playerId, at))).resolves.toEqual([]);
    const ledger = await db.walletTransaction.findMany({ where: { playerId, reason: 'ACHIEVEMENT' }, orderBy: { amount: 'asc' } });
    expect(ledger.map(({ referenceId, amount }) => ({ referenceId, amount }))).toEqual([
      { referenceId: 'competitor-wins-3', amount: 50 }, { referenceId: 'competitor-wins-10', amount: 100 },
    ]);
    expect(await db.playerFrame.count({ where: { playerId } })).toBe(0);
  });
});
