import { describe, expect, it } from 'vitest';
import { achievementProgress, questPeriod } from '../src/progression/policy';

describe('progression rules', () => {
  it('allocates events at midnight to the new UTC quest period', () => {
    expect(questPeriod(new Date('2026-12-04T23:59:59.999Z'))).toEqual({ periodId: '2026-12-04', resetAt: '2026-12-05T00:00:00.000Z' });
    expect(questPeriod(new Date('2026-12-05T00:00:00.000Z'))).toEqual({ periodId: '2026-12-05', resetAt: '2026-12-06T00:00:00.000Z' });
  });

  it('measures distinct won stages, original best stars and only first-world stages', () => {
    const stats = achievementProgress([
      { stageId: 'meadow-1', wins: 8, bestStars: 3 },
      { stageId: 'meadow-2', wins: 2, bestStars: 2 },
      { stageId: 'cove-1', wins: 1, bestStars: 3 },
    ], ['meadow-1', 'meadow-2', 'meadow-3']);
    expect(stats).toMatchObject({
      'first-finish': { progress: 1, target: 1 },
      'three-star': { progress: 1, target: 1 },
      'three-stages': { progress: 3, target: 3 },
      'first-world': { progress: 2, target: 3 },
      'ten-stages': { progress: 3, target: 10 },
      'twelve-stars': { progress: 8, target: 12 },
    });
  });
});
