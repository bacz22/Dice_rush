const dayMs = 24 * 60 * 60_000;

export const quests = [
  { id: 'roll-20', name: 'Tung xúc xắc 20 lần', description: 'Chủ động tung xúc xắc trong Adventure.', target: 20, rewardGold: 25 },
  { id: 'win-2', name: 'Thắng hai trận Adventure', description: 'Về đích ở hai trận riêng biệt trong Adventure.', target: 2, rewardGold: 50 },
] as const;

export const weeklyQuests = [
  { id: 'weekly-roll-60', name: 'Tung xúc xắc 60 lần', description: 'Chủ động tung xúc xắc trong Adventure trong tuần này.', target: 60, rewardGold: 75 },
] as const;

export type QuestPeriod = 'daily' | 'weekly';
export type QuestId = (typeof quests | typeof weeklyQuests)[number]['id'];

export function questPeriod(now: Date, period: QuestPeriod = 'daily') {
  const dayStart = Math.floor(now.getTime() / dayMs) * dayMs;
  const daysSinceMonday = (now.getUTCDay() + 6) % 7;
  const start = period === 'weekly' ? dayStart - daysSinceMonday * dayMs : dayStart;
  const periodId = new Date(start).toISOString().slice(0, 10);
  const resetAt = new Date(start + (period === 'weekly' ? 7 : 1) * dayMs).toISOString();
  return { periodId, resetAt };
}

export function adventureAchievementFacts(rows: { stageId: string; wins: number; bestStars: number }[]) {
  const wonStageIds = new Set(rows.filter((row) => row.wins > 0).map((row) => row.stageId));
  return {
    wonStageIds,
    values: {
      ADVENTURE_DISTINCT_STAGES_WON: wonStageIds.size,
      ADVENTURE_ANY_STAGE_3_STARS: Number(rows.some((row) => row.bestStars >= 3)),
      ADVENTURE_TOTAL_BEST_STARS: rows.reduce((total, row) => total + row.bestStars, 0),
    },
  };
}
