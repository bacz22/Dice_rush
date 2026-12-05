import { describe, expect, it } from 'vitest';
import { createDemoBoard } from '@dice-rush/game-config';
import { abandonMatch, createMatch, executeCommand, getSnapshot, restoreMatch, serializeMatch } from '@dice-rush/game-rules';
import { calculateStageOutcome, isStageUnlocked, updatedBest } from '../src/adventure/adventure-domain';

const goal = {
  twoStarTurnLimit: 14, threeStarMinRunCoins: 2,
  firstWinGold: 30, firstWinXp: 20, repeatWinGold: 10, repeatWinXp: 10,
};

describe('Adventure progress', () => {
  it('awards stars at inclusive thresholds and uses the configured replay reward', () => {
    expect(calculateStageOutcome(goal, 'WON', 14, 2, false)).toEqual({ stars: 3, gold: 30, xp: 20, firstWin: true });
    expect(calculateStageOutcome(goal, 'WON', 14, 1, true)).toEqual({ stars: 2, gold: 10, xp: 10, firstWin: false });
    expect(calculateStageOutcome(goal, 'WON', 15, 2, true)).toMatchObject({ stars: 1 });
    expect(calculateStageOutcome(goal, 'LOST', 24, 10, false)).toEqual({ stars: 0, gold: 0, xp: 0, firstWin: false });
    expect(calculateStageOutcome(goal, 'ABANDONED', 2, 2, false)).toMatchObject({ stars: 0, gold: 0, xp: 0 });
  });

  it('keeps the best stars and the fastest successful turn count independently', () => {
    expect(updatedBest({ bestStars: 3, bestTurns: 14, wins: 1 }, 2, 12))
      .toEqual({ bestStars: 3, bestTurns: 12, wins: 2 });
    const progress = new Map([['stage-5', { wins: 1 }]]);
    const sequence = ['stage-5', 'next-world-stage-1', 'next-world-stage-2'];
    expect(isStageUnlocked(sequence, progress, 'stage-5')).toBe(true);
    expect(isStageUnlocked(sequence, progress, 'next-world-stage-1')).toBe(true);
    expect(isStageUnlocked(sequence, progress, 'next-world-stage-2')).toBe(false);
  });
});

describe('Adventure durable match', () => {
  it('preserves a pending branch through a JSON persistence round trip', () => {
    const match = createMatch({ matchId: 'm', roomId: 'm', board: createDemoBoard(42), players: [
      { id: 'player', name: 'Bạn', isBot: false },
    ], now: 1_000 });
    const base = { matchId: 'm', roomId: 'm', requestId: '5106c12c-2e10-4282-a38a-805576f8ef5a', protocolVersion: 1, turnNumber: 1 } as const;
    expect(executeCommand(match, 'player', { ...base, type: 'ROLL_DICE', diceType: 'NORMAL', expectedVersion: 1 }, 1_200, () => 3).ok)
      .toBe(true);
    const waiting = getSnapshot(match);
    expect(waiting.state.phase).toBe('WAITING_PATH');
    const restored = restoreMatch(JSON.parse(JSON.stringify(serializeMatch(match))));
    expect(getSnapshot(restored)).toEqual(waiting);
    const choice = waiting.state.pathSelection!;
    const move = { ...base, type: 'CHOOSE_PATH', selectionId: choice.selectionId, pathId: choice.allowedPathIds[0], expectedVersion: waiting.version } as const;
    expect(executeCommand(restored, 'player', move, 1_400, () => 0)).toEqual(executeCommand(match, 'player', move, 1_400, () => 0));
  });

  it('abandonment clears deadlines and cannot change a terminal match again', () => {
    const match = createMatch({ matchId: 'x', roomId: 'x', board: createDemoBoard(42),
      players: [{ id: 'player', name: 'Bạn', isBot: false }], now: 1_000 });
    expect(abandonMatch(match)).toMatchObject({ version: 2, state: { phase: 'ABANDONED', deadlineAt: null, currentPlayerId: null } });
    expect(abandonMatch(match)).toBeNull();
  });
});
