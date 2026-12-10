import { describe, expect, it } from 'vitest';
import { achievementDefinitions, validateAchievementDefinitions, type AchievementDefinition } from './achievements';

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
});
