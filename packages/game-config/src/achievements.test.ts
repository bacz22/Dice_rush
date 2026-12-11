import { describe, expect, it } from 'vitest';
import {
  achievementDefinitions, frameRewardAchievement, rewardFrameDuplicateGold, validateAchievementDefinitions,
  type AchievementDefinition,
} from './achievements';

const worlds = ['green', 'ice'];
const byId = (id: string) => achievementDefinitions.find((definition) => definition.id === id)!;
const codes = (definitions: AchievementDefinition[]) => validateAchievementDefinitions(definitions, worlds);

describe('achievement content gate', () => {
  it('accepts the shipped versioned achievement definitions', () => {
    expect(validateAchievementDefinitions(achievementDefinitions, ['green', 'ice'])).toEqual([]);
  });

  it('rejects power rewards even when the definition also contains valid Gold', () => {
    const sample = achievementDefinitions[0];
    const reward = { gold: 50, skillDice: 1 };
    expect(validateAchievementDefinitions([{ ...sample, reward }], ['green', 'ice']))
      .toContainEqual(expect.objectContaining({ id: sample.id, code: 'INVALID_REWARD' }));
  });

  it('reports definition IDs for invalid references, duplicate IDs, versions and targets', () => {
    const first = achievementDefinitions[0];
    const submitted: AchievementDefinition[] = [
      { ...first, version: 0, target: 1.5, metric: 'ADVENTURE_DISTINCT_STAGES_WON' },
      { ...first, sortOrder: 99 },
      { ...first, id: 'test-world', sortOrder: 98, target: undefined, metric: { kind: 'WORLD_COMPLETED', worldId: 'missing' } },
    ];
    expect(validateAchievementDefinitions(submitted, ['green', 'ice'])).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: first.id, code: 'INVALID_VERSION' }),
      expect.objectContaining({ id: first.id, code: 'INVALID_TARGET' }),
      expect.objectContaining({ id: first.id, code: 'DUPLICATE_ID' }),
      expect.objectContaining({ id: 'test-world', code: 'INVALID_METRIC' }),
    ]));
  });

  it('keeps shipped IDs, targets and Gold rewards while adding tiers and frame rewards on new IDs', () => {
    for (const [id, target] of [['twelve-stars', 12], ['competitor-wins-3', 3], ['strategist-skill-10', 10]] as const) {
      expect(byId(id)).toMatchObject({ target, version: 1, tier: 'BRONZE', reward: { gold: 50 } });
      expect(byId(id).reward).not.toHaveProperty('frameId');
    }
    expect(frameRewardAchievement('champion')).toMatchObject({ id: 'competitor-wins-50', tier: 'DIAMOND' });
    expect(frameRewardAchievement('starlight')).toMatchObject({ id: 'explorer-stars-30', tier: 'GOLD' });
    expect(frameRewardAchievement('gold')).toBeUndefined();
    expect(rewardFrameDuplicateGold).toEqual({ champion: 200, starlight: 200 });
  });

  it('accepts reward frames and rejects unknown, free or extra reward keys', () => {
    const sample = byId('collector-10');
    const withReward = (reward: unknown) => ({ ...sample, reward } as AchievementDefinition);
    expect(codes([withReward({ gold: 10, frameId: 'champion' })])).toEqual([]);
    expect(codes([{ ...withReward({ gold: 10, frameId: 'champion' }), hidden: true }]))
      .toContainEqual(expect.objectContaining({ id: sample.id, code: 'INVALID_REWARD' }));
    for (const reward of [{ gold: 10, frameId: 'vip' }, { gold: 10, frameId: 'gold' }, { gold: 0, frameId: 'champion' },
      { frameId: 'champion' }, { gold: 10, cosmeticId: 'pawn-jade' }, null]) {
      expect(codes([withReward(reward)])).toContainEqual(expect.objectContaining({ id: sample.id, code: 'INVALID_REWARD' }));
    }
  });

  it('requires one ID per tier with one metric, unique tiers and rising targets in each group', () => {
    const bronze = byId('competitor-wins-3');
    const silver = byId('competitor-wins-10');
    const tier = (overrides: Partial<AchievementDefinition>) => ({ ...bronze, ...overrides } as AchievementDefinition);
    expect(codes([bronze, silver])).toEqual([]);
    expect(codes([bronze, tier({ id: 'x-silver', sortOrder: 90, tier: 'SILVER', target: 3 })]))
      .toContainEqual(expect.objectContaining({ id: 'x-silver', code: 'INVALID_TIER' }));
    expect(codes([bronze, tier({ id: 'x-bronze', sortOrder: 90, target: 9 })]))
      .toContainEqual(expect.objectContaining({ id: 'x-bronze', code: 'INVALID_TIER' }));
    expect(codes([bronze, tier({ id: 'x-metric', sortOrder: 90, tier: 'GOLD', target: 9, metric: 'SKILL_DICE_USED' })]))
      .toContainEqual(expect.objectContaining({ id: 'x-metric', code: 'INVALID_TIER' }));
    expect(codes([bronze, tier({ id: 'x-untiered', sortOrder: 90, tier: undefined, target: 9 })])).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'x-untiered', code: 'INVALID_TIER' }),
    ]));
    // Diamond listed before Silver still compares by tier rank, not array order.
    expect(codes([tier({ id: 'x-diamond', sortOrder: 90, tier: 'DIAMOND', target: 5 }), bronze, silver]))
      .toContainEqual(expect.objectContaining({ id: 'x-diamond', code: 'INVALID_TIER' }));
    expect(codes([tier({ id: 'x-hidden', sortOrder: 90, tier: 'SILVER', target: 9, hidden: true }), bronze]))
      .toContainEqual(expect.objectContaining({ id: 'x-hidden', code: 'INVALID_METADATA' }));
  });
});
