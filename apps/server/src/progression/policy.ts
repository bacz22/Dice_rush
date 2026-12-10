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

export const achievements = [
  { id: 'first-finish', name: 'Về đích lần đầu', description: 'Thắng một trận Adventure.' },
  { id: 'three-star', name: 'Ba sao đầu tiên', description: 'Đạt ba sao ở một stage.' },
  { id: 'three-stages', name: 'Khám phá ba màn', description: 'Thắng ba stage khác nhau.' },
  { id: 'first-world', name: 'Hoàn thành world đầu', description: 'Thắng tất cả stage của world đầu tiên.' },
  { id: 'ten-stages', name: 'Khám phá mười màn', description: 'Thắng mười stage khác nhau.' },
  { id: 'twelve-stars', name: 'Mười hai sao', description: 'Đạt tổng cộng 12 sao tốt nhất qua các stage.' },
] as const;

export const achievementReward = 50;

export function achievementProgress(rows: { stageId: string; wins: number; bestStars: number }[], firstWorldStageIds: string[]) {
  const wins = new Set(rows.filter((row) => row.wins > 0).map((row) => row.stageId));
  return {
    'first-finish': { progress: Number(wins.size > 0), target: 1 },
    'three-star': { progress: Number(rows.some((row) => row.bestStars >= 3)), target: 1 },
    'three-stages': { progress: wins.size, target: 3 },
    'first-world': { progress: firstWorldStageIds.filter((id) => wins.has(id)).length, target: firstWorldStageIds.length || 1 },
    'ten-stages': { progress: wins.size, target: 10 },
    'twelve-stars': { progress: rows.reduce((total, row) => total + row.bestStars, 0), target: 12 },
  };
}
