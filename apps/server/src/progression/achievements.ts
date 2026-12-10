import {
  achievementDefinitions, countedAchievementMetrics, legacyAchievementGold,
  type AchievementDefinition, type CountedAchievementMetric,
} from '@dice-rush/game-config/achievements';
import type { AchievementUnlock } from '@dice-rush/shared-types';
import type { Prisma } from '@prisma/client';
import { recordTelemetry } from '../telemetry/telemetry';
import { changeGold } from '../wallet/wallet.service';
import { readAchievementHistory } from './achievement-history';
import { cosmetics } from './inventory.service';
import { adventureAchievementFacts } from './policy';

export type { AchievementUnlock } from '@dice-rush/shared-types';

type Tx = Prisma.TransactionClient;
const enabledDefinitions = achievementDefinitions.filter(({ enabled }) => enabled).sort((a, b) => a.sortOrder - b.sortOrder);
const cosmeticIds = cosmetics.map(({ id }) => id);

async function readAchievementProgress(db: Tx, playerId: string, definitions: readonly AchievementDefinition[]) {
  const worldIds = definitions.flatMap(({ metric }) => typeof metric === 'string' ? [] : [metric.worldId]);
  const [stages, progress, stats, ownedCosmetics] = await Promise.all([
    worldIds.length ? db.adventureStage.findMany({
      where: { enabled: true, worldId: { in: worldIds }, world: { enabled: true } },
      select: { id: true, worldId: true },
    }) : [],
    db.adventureProgress.findMany({ where: { playerId }, select: { stageId: true, wins: true, bestStars: true } }),
    db.playerStat.findMany({
      where: { playerId, metric: { in: [...countedAchievementMetrics] } },
      select: { metric: true, value: true },
    }),
    db.playerCosmetic.count({ where: { playerId, cosmeticId: { in: cosmeticIds } } }),
  ]);
  const { wonStageIds, values } = adventureAchievementFacts(progress);
  const counters = new Map(stats.map(({ metric, value }) => [metric, value]));
  const amounts = {
    ...values,
    COSMETICS_OWNED: ownedCosmetics,
    JOURNEY_COMPLETED: counters.get('JOURNEY_COMPLETED') ?? 0,
    MULTIPLAYER_WINS: counters.get('MULTIPLAYER_WINS') ?? 0,
    SKILL_DICE_USED: counters.get('SKILL_DICE_USED') ?? 0,
  };
  return definitions.map((definition) => {
    if (typeof definition.metric === 'string') return {
      definition, target: definition.target, progress: amounts[definition.metric],
    };
    const { worldId } = definition.metric;
    const worldStages = stages.filter((stage) => stage.worldId === worldId);
    return { definition, target: worldStages.length || 1, progress: worldStages.filter(({ id }) => wonStageIds.has(id)).length };
  });
}

function paidReward(reward: Prisma.JsonValue): AchievementUnlock['reward'] {
  return reward && typeof reward === 'object' && 'gold' in reward && typeof reward.gold === 'number'
    ? { gold: reward.gold } : { gold: legacyAchievementGold };
}

/** Reads already credited achievements and current progress without creating awards or incrementing counters. */
export async function listPlayerAchievements(db: Tx, playerId: string) {
  const [progress, earned] = await Promise.all([
    readAchievementProgress(db, playerId, enabledDefinitions),
    db.playerAchievement.findMany({ where: { playerId } }),
  ]);
  const earnedById = new Map(earned.map((row) => [row.achievementId, row]));
  const achievements = progress.map(({ definition, target, progress }) => {
    const { id, name, description, category, version, groupId, tier, hidden } = definition;
    const recorded = earnedById.get(id);
    const reward = recorded ? paidReward(recorded.reward) : definition.reward;
    return {
      id, name, description, category, version, groupId, tier, hidden, target, reward, rewardGold: reward.gold,
      progress: recorded ? target : Math.min(progress, target), status: recorded ? 'CLAIMED' as const : 'LOCKED' as const,
      unlockedAt: recorded?.unlockedAt ?? null, rewardedAt: recorded?.rewardedAt ?? null,
    };
  });
  return {
    achievements,
    summary: { unlocked: achievements.filter(({ unlockedAt }) => unlockedAt !== null).length, total: achievements.length },
  };
}

/** Records server-confirmed occurrences. Caller holds the player lock and commits the source event in this transaction. */
export async function recordAchievementMetrics(
  tx: Tx, playerId: string, metric: CountedAchievementMetric, eventKeys: readonly string[],
): Promise<number> {
  if (!eventKeys.length) return 0;
  const { count } = await tx.playerStatEvent.createMany({
    data: [...new Set(eventKeys)].map((eventKey) => ({ playerId, metric, eventKey })), skipDuplicates: true,
  });
  if (count) await tx.playerStat.upsert({
    where: { playerId_metric: { playerId, metric } },
    create: { playerId, metric, value: count }, update: { value: { increment: count } },
  });
  return count;
}

export async function recordAchievementMetric(
  tx: Tx, playerId: string, metric: CountedAchievementMetric, eventKey: string,
): Promise<boolean> {
  return (await recordAchievementMetrics(tx, playerId, metric, [eventKey])) > 0;
}

/** Caller holds the player lock. Reconcile imports old receipts once, while deploy backfill can rescan. */
export async function importAchievementHistory(tx: Tx, playerId: string, { rescan = false } = {}) {
  const marker = { playerId, metric: 'ACHIEVEMENT_HISTORY_IMPORTED', eventKey: 'v1' };
  if (!rescan && await tx.playerStatEvent.findUnique({ where: { playerId_metric_eventKey: marker } })) return 0;
  const history = await readAchievementHistory(tx, playerId);
  let events = 0;
  for (const metric of countedAchievementMetrics) {
    events += await recordAchievementMetrics(tx, playerId, metric, history[metric]);
  }
  await tx.playerStatEvent.createMany({ data: [marker], skipDuplicates: true });
  return events;
}

/** Caller holds the player lock. The unlock, Gold ledger entry and telemetry are committed together. */
export async function reconcileAchievements(tx: Tx, playerId: string, at: Date): Promise<AchievementUnlock[]> {
  const earned = await tx.playerAchievement.findMany({ where: { playerId }, select: { achievementId: true } });
  const earnedIds = new Set(earned.map(({ achievementId }) => achievementId));
  const candidates = enabledDefinitions.filter(({ id }) => !earnedIds.has(id));
  if (!candidates.length) return [];

  await importAchievementHistory(tx, playerId);
  const unlocked: AchievementUnlock[] = [];
  for (const { definition, target, progress } of await readAchievementProgress(tx, playerId, candidates)) {
    if (progress < target) continue;
    const { id, name, reward, version } = definition;
    const { count } = await tx.playerAchievement.createMany({
      data: [{ playerId, achievementId: id, unlockedAt: at, rewardedAt: at, definitionVersion: version, reward }],
      skipDuplicates: true,
    });
    if (!count) continue;
    await changeGold(tx, playerId, reward.gold, 'ACHIEVEMENT', id, at);
    await recordTelemetry(tx, { name: 'ACHIEVEMENT_UNLOCKED', playerId, achievementId: id, definitionVersion: version, occurredAt: at });
    unlocked.push({ id, name, reward });
  }
  return unlocked;
}
