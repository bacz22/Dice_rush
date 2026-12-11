import {
  defaultProfileFrameIds, profileFrameIds, rewardProfileFrameIds,
  type AchievementUnlock, type ProfileFrameId, type RewardProfileFrameId,
} from '@dice-rush/shared-types';

export const countedAchievementMetrics = ['JOURNEY_COMPLETED', 'MULTIPLAYER_WINS', 'SKILL_DICE_USED'] as const;
export type CountedAchievementMetric = (typeof countedAchievementMetrics)[number];

const amountMetrics = [
  'ADVENTURE_DISTINCT_STAGES_WON', 'ADVENTURE_ANY_STAGE_3_STARS', 'ADVENTURE_TOTAL_BEST_STARS',
  'COSMETICS_OWNED', ...countedAchievementMetrics,
] as const;
type AmountMetric = (typeof amountMetrics)[number];
const categories = ['EXPLORER', 'COLLECTOR', 'COMPETITOR', 'STRATEGIST', 'LUCKY', 'SOCIAL'] as const;
export const achievementTiers = ['BRONZE', 'SILVER', 'GOLD', 'DIAMOND'] as const;
export type AchievementTier = (typeof achievementTiers)[number];
const tiers = achievementTiers;

export type AchievementDefinition = Omit<AchievementUnlock, 'frame'> & {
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
/**
 * Gold paid instead of a reward frame the player already owns (D17 Q10). Recorded with ledger reason
 * `ACHIEVEMENT_FRAME_DUPLICATE` and referenceId = achievement id, separate from the `ACHIEVEMENT` Gold entry.
 */
export const rewardFrameDuplicateGold: Record<RewardProfileFrameId, number> = { champion: 200, starlight: 200 };
export const ACHIEVEMENT_FRAME_DUPLICATE_REASON = 'ACHIEVEMENT_FRAME_DUPLICATE';

const defaults = { version: 1, enabled: true, hidden: false, reward: { gold: legacyAchievementGold } } as const;
const explorer = { ...defaults, category: 'EXPLORER' } as const;
const competitor = { ...defaults, category: 'COMPETITOR', groupId: 'competitor-wins', metric: 'MULTIPLAYER_WINS' } as const;
const strategist = { ...defaults, category: 'STRATEGIST', groupId: 'strategist-skill', metric: 'SKILL_DICE_USED' } as const;
const stars = { ...explorer, groupId: 'explorer-stars', metric: 'ADVENTURE_TOTAL_BEST_STARS' } as const;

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
  { ...stars, sortOrder: 6, tier: 'BRONZE', id: 'twelve-stars', name: 'Mười hai sao',
    description: 'Đạt tổng cộng 12 sao tốt nhất qua các chặng Adventure.', target: 12 },
  { ...defaults, sortOrder: 7, id: 'collector-10', category: 'COLLECTOR', name: 'Nhà sưu tập',
    description: 'Sở hữu 10 vật phẩm trang trí khác nhau.', metric: 'COSMETICS_OWNED', target: 10 },
  { ...competitor, sortOrder: 8, tier: 'BRONZE', id: 'competitor-wins-3', name: 'Tay đua tranh tài',
    description: 'Thắng 3 trận đấu nhiều người.', target: 3 },
  { ...strategist, sortOrder: 9, tier: 'BRONZE', id: 'strategist-skill-10', name: 'Bậc thầy chiến thuật',
    description: 'Dùng 10 Xúc xắc kép hoặc Xúc xắc khiên trong các trận được lưu.', target: 10 },
  { ...explorer, sortOrder: 10, id: 'journey-completed', name: 'Trọn vẹn hành trình',
    description: 'Về đích ở vùng cuối của Journey.', metric: 'JOURNEY_COMPLETED', target: 1 },
  // Higher tiers are new IDs so earlier Gold receipts keep their `ACHIEVEMENT:<id>` reference (D17 Q9, ACH-11).
  { ...stars, sortOrder: 11, tier: 'SILVER', id: 'explorer-stars-20', name: 'Hai mươi sao',
    description: 'Đạt tổng cộng 20 sao tốt nhất qua các chặng Adventure.', target: 20, reward: { gold: 100 } },
  { ...stars, sortOrder: 12, tier: 'GOLD', id: 'explorer-stars-30', name: 'Bầu trời đầy sao',
    description: 'Đạt tổng cộng 30 sao tốt nhất qua các chặng Adventure.', target: 30,
    reward: { gold: 150, frameId: 'starlight' } },
  { ...competitor, sortOrder: 13, tier: 'SILVER', id: 'competitor-wins-10', name: 'Tay đua lão luyện',
    description: 'Thắng 10 trận đấu nhiều người.', target: 10, reward: { gold: 100 } },
  { ...competitor, sortOrder: 14, tier: 'GOLD', id: 'competitor-wins-25', name: 'Ngôi sao đường đua',
    description: 'Thắng 25 trận đấu nhiều người.', target: 25, reward: { gold: 150 } },
  { ...competitor, sortOrder: 15, tier: 'DIAMOND', id: 'competitor-wins-50', name: 'Nhà vô địch',
    description: 'Thắng 50 trận đấu nhiều người.', target: 50, reward: { gold: 250, frameId: 'champion' } },
  { ...strategist, sortOrder: 16, tier: 'SILVER', id: 'strategist-skill-50', name: 'Nhà chiến thuật',
    description: 'Dùng 50 Xúc xắc kép hoặc Xúc xắc khiên trong các trận được lưu.', target: 50, reward: { gold: 100 } },
  { ...strategist, sortOrder: 17, tier: 'GOLD', id: 'strategist-skill-150', name: 'Đại chiến lược gia',
    description: 'Dùng 150 Xúc xắc kép hoặc Xúc xắc khiên trong các trận được lưu.', target: 150, reward: { gold: 150 } },
];

/** The enabled achievement that grants a reward frame, for locked-frame hints. */
export function frameRewardAchievement(frameId: ProfileFrameId, definitions = achievementDefinitions) {
  return definitions.find(({ enabled, reward }) => enabled && reward.frameId === frameId);
}

const contentId = /^[a-z0-9][a-z0-9-]{0,63}$/;
const positiveInt = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 0x7fffffff;

type AchievementContentIssue = { id: string; code: string; message: string };

const isRewardFrame = (frameId: unknown): frameId is RewardProfileFrameId =>
  (rewardProfileFrameIds as readonly unknown[]).includes(frameId);
const metricKey = (metric: AchievementDefinition['metric']) => typeof metric === 'string' ? metric : `${metric.kind}:${metric.worldId}`;

/** Gold plus an optional achievement-only frame; no power rewards (ACH-09, D17 Q10). */
function rewardIssue(reward: unknown): string | null {
  if (!reward || typeof reward !== 'object' || Array.isArray(reward)) return 'Reward must be an object.';
  const { gold, frameId, ...rest } = reward as Record<string, unknown>;
  if (Object.keys(rest).length) return 'Only Gold and an avatar frame are supported rewards.';
  if (!positiveInt(gold)) return 'A positive Gold reward is required.';
  if (frameId === undefined) return null;
  if (!(profileFrameIds as readonly unknown[]).includes(frameId)) return 'Unknown avatar frame.';
  if ((defaultProfileFrameIds as readonly unknown[]).includes(frameId)) return 'Free frames cannot be rewards.';
  if (!isRewardFrame(frameId) || !positiveInt(rewardFrameDuplicateGold[frameId])) return 'Reward frame needs a duplicate Gold value.';
  return null;
}

/** Tier groups: one ID per tier, same metric/category, unique tiers and targets rising BRONZE→DIAMOND (D17 Q9, ACH-11). */
function validateTierGroups(definitions: readonly AchievementDefinition[], issues: AchievementContentIssue[]) {
  const groups = new Map<string, AchievementDefinition[]>();
  for (const definition of definitions) {
    if (definition.groupId === undefined) continue;
    groups.set(definition.groupId, [...groups.get(definition.groupId) ?? [], definition]);
  }
  for (const members of groups.values()) {
    const [first] = members;
    const seenTiers = new Set<string>();
    for (const member of members) {
      const report = (message: string) => issues.push({ id: member.id, code: 'INVALID_TIER', message });
      if (member.tier === undefined) report('Every grouped achievement needs a tier.');
      else if (seenTiers.has(member.tier)) report('Each tier appears once per group.');
      else seenTiers.add(member.tier);
      if (metricKey(member.metric) !== metricKey(first.metric) || member.category !== first.category) {
        report('Tiers in a group share one metric and category.');
      }
    }
    const ranked = members.filter(({ tier }) => tier !== undefined && tiers.includes(tier))
      .sort((a, b) => tiers.indexOf(a.tier!) - tiers.indexOf(b.tier!));
    for (let index = 1; index < ranked.length; index++) {
      const lower = ranked[index - 1].target;
      const upper = ranked[index].target;
      if (!positiveInt(lower) || !positiveInt(upper) || upper <= lower) {
        issues.push({ id: ranked[index].id, code: 'INVALID_TIER', message: 'Tier targets must rise from BRONZE to DIAMOND.' });
      }
    }
  }
}

/** Keeps malformed definitions, power rewards and broken tier groups out of the catalog (ACH-09). */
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
      || (groupId !== undefined && !contentId.test(groupId)) || (tier !== undefined && (!tiers.includes(tier) || !groupId))
      || (hidden && groupId !== undefined)) {
      report('INVALID_METADATA', 'Invalid category, visibility, group or tier.');
    }
    if (typeof metric === 'string') {
      if (!amountMetrics.includes(metric)) report('INVALID_METRIC', 'Unsupported progress metric.');
      if (!positiveInt(target)) report('INVALID_TARGET', 'Target must be a positive integer.');
    } else if (!metric || metric.kind !== 'WORLD_COMPLETED' || !worldIds.includes(metric.worldId) || target !== undefined) {
      report('INVALID_METRIC', 'World completion needs a known world and derives its target from enabled stages.');
    }
    const invalidReward = rewardIssue(reward)
      ?? (hidden && reward?.frameId !== undefined ? 'Hidden achievements cannot grant frames; the frame hint would reveal them.' : null);
    if (invalidReward) report('INVALID_REWARD', invalidReward);
  }
  validateTierGroups(definitions, issues);
  return issues;
}
