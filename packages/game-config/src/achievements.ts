import type { AchievementUnlock } from '@dice-rush/shared-types';

export const countedAchievementMetrics = ['JOURNEY_COMPLETED', 'MULTIPLAYER_WINS', 'SKILL_DICE_USED'] as const;
export type CountedAchievementMetric = (typeof countedAchievementMetrics)[number];

const amountMetrics = [
  'ADVENTURE_DISTINCT_STAGES_WON', 'ADVENTURE_ANY_STAGE_3_STARS', 'ADVENTURE_TOTAL_BEST_STARS',
  'COSMETICS_OWNED', ...countedAchievementMetrics,
] as const;
type AmountMetric = (typeof amountMetrics)[number];
const categories = ['EXPLORER', 'COLLECTOR', 'COMPETITOR', 'STRATEGIST', 'LUCKY', 'SOCIAL'] as const;
const tiers = ['BRONZE', 'SILVER', 'GOLD', 'DIAMOND'] as const;

export type AchievementDefinition = AchievementUnlock & {
  description: string;
  category: (typeof categories)[number];
  version: number;
  enabled: boolean;
  hidden: boolean;
  sortOrder: number;
  groupId?: string;
  tier?: (typeof tiers)[number];
} & (
  | { metric: AmountMetric; target: number }
  | { metric: { kind: 'WORLD_COMPLETED'; worldId: string }; target?: never }
);

export const legacyAchievementGold = 50;
const defaults = { version: 1, enabled: true, hidden: false, reward: { gold: legacyAchievementGold } } as const;
const explorer = { ...defaults, category: 'EXPLORER' } as const;

export const achievementDefinitions: readonly AchievementDefinition[] = [
  { ...explorer, sortOrder: 1, id: 'first-finish', name: 'Về đích lần đầu', description: 'Thắng một trận Adventure.',
    metric: 'ADVENTURE_DISTINCT_STAGES_WON', target: 1 },
  { ...explorer, sortOrder: 2, id: 'three-star', name: 'Ba sao đầu tiên', description: 'Đạt ba sao ở một chặng Adventure.',
    metric: 'ADVENTURE_ANY_STAGE_3_STARS', target: 1 },
  { ...explorer, sortOrder: 3, id: 'three-stages', name: 'Khám phá ba màn', description: 'Thắng ba chặng Adventure khác nhau.',
    metric: 'ADVENTURE_DISTINCT_STAGES_WON', target: 3 },
  { ...explorer, sortOrder: 4, id: 'first-world', name: 'Hoàn thành world đầu', description: 'Thắng tất cả chặng đang mở của Thung lũng Xanh.',
    metric: { kind: 'WORLD_COMPLETED', worldId: 'green' } },
  { ...explorer, sortOrder: 5, id: 'ten-stages', name: 'Khám phá mười màn', description: 'Thắng mười chặng Adventure khác nhau.',
    metric: 'ADVENTURE_DISTINCT_STAGES_WON', target: 10 },
  { ...explorer, sortOrder: 6, id: 'twelve-stars', name: 'Mười hai sao', description: 'Đạt tổng cộng 12 sao tốt nhất qua các chặng Adventure.',
    metric: 'ADVENTURE_TOTAL_BEST_STARS', target: 12 },
  { ...defaults, sortOrder: 7, id: 'collector-10', category: 'COLLECTOR', name: 'Nhà sưu tập',
    description: 'Sở hữu 10 vật phẩm trang trí khác nhau.', metric: 'COSMETICS_OWNED', target: 10 },
  { ...defaults, sortOrder: 8, id: 'competitor-wins-3', category: 'COMPETITOR', name: 'Tay đua tranh tài',
    description: 'Thắng 3 trận đấu nhiều người.', metric: 'MULTIPLAYER_WINS', target: 3 },
  { ...defaults, sortOrder: 9, id: 'strategist-skill-10', category: 'STRATEGIST', name: 'Bậc thầy chiến thuật',
    description: 'Dùng 10 Xúc xắc kép hoặc Xúc xắc khiên trong các trận được lưu.', metric: 'SKILL_DICE_USED', target: 10 },
  { ...explorer, sortOrder: 10, id: 'journey-completed', name: 'Trọn vẹn hành trình',
    description: 'Về đích ở vùng cuối của Journey.', metric: 'JOURNEY_COMPLETED', target: 1 },
];

const contentId = /^[a-z0-9][a-z0-9-]{0,63}$/;
const positiveInt = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 0x7fffffff;

type AchievementContentIssue = { id: string; code: string; message: string };

/** Keeps malformed definitions and non-Gold rewards out of the MVP catalog (ACH-09). */
export function validateAchievementDefinitions(
  definitions: readonly AchievementDefinition[], worldIds: readonly string[],
): AchievementContentIssue[] {
  const issues: AchievementContentIssue[] = [];
  const seenIds = new Set<string>();
  const seenPositions = new Set<number>();
  for (const definition of definitions) {
    const { id, version, sortOrder, metric, target, reward, groupId, tier, hidden, enabled, category } = definition;
    const report = (code: string, message: string) => issues.push({ id, code, message });
    if (!contentId.test(id)) report('INVALID_ID', 'Use a stable content ID.');
    if (seenIds.has(id)) report('DUPLICATE_ID', 'Use a unique achievement ID.');
    seenIds.add(id);
    if (!positiveInt(version)) report('INVALID_VERSION', 'Version must be a positive integer.');
    if (!positiveInt(sortOrder) || seenPositions.has(sortOrder)) report('INVALID_ORDER', 'Use a unique positive sort order.');
    seenPositions.add(sortOrder);
    if (!categories.includes(category) || typeof enabled !== 'boolean' || typeof hidden !== 'boolean'
      || (groupId !== undefined && !contentId.test(groupId)) || (tier !== undefined && (!tiers.includes(tier) || !groupId))) {
      report('INVALID_METADATA', 'Invalid category, visibility, group or tier.');
    }
    if (typeof metric === 'string') {
      if (!amountMetrics.includes(metric)) report('INVALID_METRIC', 'Unsupported progress metric.');
      if (!positiveInt(target)) report('INVALID_TARGET', 'Target must be a positive integer.');
    } else if (!metric || metric.kind !== 'WORLD_COMPLETED' || !worldIds.includes(metric.worldId) || target !== undefined) {
      report('INVALID_METRIC', 'World completion needs a known world and derives its target from enabled stages.');
    }
    if (!reward || typeof reward !== 'object' || Object.keys(reward).length !== 1 || !positiveInt(reward.gold)) {
      report('INVALID_REWARD', 'Only a positive Gold reward is supported.');
    }
  }
  return issues;
}
