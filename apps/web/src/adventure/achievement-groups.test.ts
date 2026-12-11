import { describe, expect, it } from 'vitest';
import { groupAchievementCards } from './achievement-groups';
import type { Achievement } from './types';

const entry = (id: string, extra: Partial<Achievement> = {}): Achievement => ({
  id, name: id, description: '', target: 1, progress: 0, rewardGold: 50, unlockedAt: null, rewardedAt: null, ...extra,
});

describe('achievement tier cards', () => {
  it('shows one card per group with the current and next tier, keeping server order', () => {
    const cards = groupAchievementCards([
      entry('solo', { unlockedAt: 1 }),
      entry('wins-3', { groupId: 'wins', tier: 'BRONZE', unlockedAt: 1 }),
      entry('other'),
      entry('wins-25', { groupId: 'wins', tier: 'GOLD' }),
      entry('wins-10', { groupId: 'wins', tier: 'SILVER', unlockedAt: 2 }),
    ]);
    expect(cards.map(({ key }) => key)).toEqual(['solo', 'wins', 'other']);
    expect(cards[1]).toMatchObject({
      shown: { id: 'wins-25' }, current: { id: 'wins-10' }, next: { id: 'wins-25' }, tiers: 3, unlockedTiers: 2, done: false,
    });
  });

  it('shows the top tier once every tier is unlocked and no current tier before the first', () => {
    const done = groupAchievementCards([
      entry('a', { groupId: 'g', tier: 'BRONZE', unlockedAt: 1 }), entry('b', { groupId: 'g', tier: 'SILVER', unlockedAt: 1 }),
    ])[0];
    expect(done).toMatchObject({ shown: { id: 'b' }, current: { id: 'b' }, next: undefined, done: true });
    const fresh = groupAchievementCards([entry('a', { groupId: 'g', tier: 'BRONZE' }), entry('b', { groupId: 'g', tier: 'SILVER' })])[0];
    expect(fresh).toMatchObject({ shown: { id: 'a' }, current: undefined, next: { id: 'a' }, unlockedTiers: 0 });
  });
});
