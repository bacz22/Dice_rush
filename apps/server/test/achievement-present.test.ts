import { achievementDefinitions, type AchievementDefinition } from '@dice-rush/game-config/achievements';
import { describe, expect, it } from 'vitest';
import { presentAchievement } from '../src/progression/achievements';

const sample = achievementDefinitions.find(({ id }) => id === 'journey-completed')!;
const secret: AchievementDefinition = { ...sample, id: 'secret-path', name: 'Lối tắt bí mật', description: 'Về đích bằng đường vòng.', hidden: true };
const at = new Date('2030-01-02T03:04:05.000Z');

describe('hidden achievement presentation (ACH-15)', () => {
  it('masks the name and condition of a locked hidden achievement', () => {
    const view = presentAchievement({ definition: secret, target: 5, progress: 3 });
    expect(view).toMatchObject({
      id: 'secret-path', name: '???', description: '???', hidden: true, status: 'LOCKED', progress: 0, target: 1,
      category: null, reward: null, rewardGold: 0, groupId: undefined, tier: undefined,
    });
    expect(JSON.stringify(view)).not.toMatch(/Lối tắt|đường vòng|EXPLORER|gold|frame/);
  });

  it('reveals a hidden achievement once it is unlocked', () => {
    const view = presentAchievement({ definition: secret, target: 5, progress: 5 }, { reward: { gold: 50 }, unlockedAt: at, rewardedAt: at });
    expect(view).toMatchObject({ name: 'Lối tắt bí mật', description: 'Về đích bằng đường vòng.', progress: 5, target: 5, status: 'CLAIMED' });
  });

  it('keeps tier metadata for visible grouped achievements and reports the stored frame receipt', () => {
    const tier = achievementDefinitions.find(({ id }) => id === 'competitor-wins-50')!;
    const frame = { frameId: 'champion', outcome: 'CONVERTED', gold: 200 };
    expect(presentAchievement({ definition: tier, target: 50, progress: 50 }, {
      reward: { gold: 250, frameId: 'champion', frame }, unlockedAt: at, rewardedAt: at,
    })).toMatchObject({ groupId: 'competitor-wins', tier: 'DIAMOND', reward: { gold: 250, frameId: 'champion', frame }, rewardGold: 450 });
  });

  it('drops malformed frame receipts and keeps the paid Gold', () => {
    const tier = achievementDefinitions.find(({ id }) => id === 'competitor-wins-50')!;
    const row = { definition: tier, target: 50, progress: 50 };
    for (const frame of [{ frameId: 'champion', outcome: 'LOST' }, { frameId: 'starlight', outcome: 'GRANTED' },
      { frameId: 'champion', outcome: 'CONVERTED', gold: -5 }, 'GRANTED', [1]]) {
      const view = presentAchievement(row, { reward: { gold: 250, frameId: 'champion', frame }, unlockedAt: at, rewardedAt: at });
      expect(view.reward).toEqual({ gold: 250, frameId: 'champion' });
      expect(view.rewardGold).toBe(250);
    }
    expect(presentAchievement(row, { reward: { gold: 250, frameId: 'champion', frame: { frameId: 'champion', outcome: 'GRANTED' } },
      unlockedAt: at, rewardedAt: at }).reward).toEqual({ gold: 250, frameId: 'champion', frame: { frameId: 'champion', outcome: 'GRANTED' } });
  });
});
