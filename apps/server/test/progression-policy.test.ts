import { describe, expect, it } from 'vitest';
import { parseGameCommand } from '@dice-rush/shared-types';
import { achievementProgress, questPeriod } from '../src/progression/policy';

describe('progression rules', () => {
  it('allocates events at midnight to the new UTC quest period', () => {
    expect(questPeriod(new Date('2026-12-04T23:59:59.999Z'))).toEqual({ periodId: '2026-12-04', resetAt: '2026-12-05T00:00:00.000Z' });
    expect(questPeriod(new Date('2026-12-05T00:00:00.000Z'))).toEqual({ periodId: '2026-12-05', resetAt: '2026-12-06T00:00:00.000Z' });
  });

  it('starts a new weekly quest period exactly at midnight on Monday UTC', () => {
    expect(questPeriod(new Date('2026-12-06T23:59:59.999Z'), 'weekly')).toEqual({ periodId: '2026-11-30', resetAt: '2026-12-07T00:00:00.000Z' });
    expect(questPeriod(new Date('2026-12-07T00:00:00.000Z'), 'weekly')).toEqual({ periodId: '2026-12-07', resetAt: '2026-12-14T00:00:00.000Z' });
  });

  it('accepts provenance only as true on normal rolls and preserves old roll fingerprints', () => {
    const roll = { protocolVersion: 1, roomId: 'room', matchId: 'match', requestId: '00000000-0000-4000-8000-000000000001', expectedVersion: 1, turnNumber: 1, type: 'ROLL_DICE', diceType: 'NORMAL' };
    expect(parseGameCommand(roll)).toEqual({ ok: true, command: roll });
    expect(parseGameCommand({ ...roll, automatic: true })).toMatchObject({ ok: true, command: { automatic: true } });
    expect(parseGameCommand({ ...roll, automatic: false })).toMatchObject({ ok: false, code: 'INVALID_PAYLOAD' });
    expect(parseGameCommand({ ...roll, automatic: true, diceType: 'DOUBLE' })).toMatchObject({ ok: false, code: 'INVALID_PAYLOAD' });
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
