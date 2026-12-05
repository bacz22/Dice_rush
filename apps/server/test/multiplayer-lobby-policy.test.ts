import { describe, expect, it } from 'vitest';
import { canStartRoom, nextHost, selectQuickMatch } from '../src/multiplayer/lobby/lobby-policy';

const now = new Date('2026-12-04T06:00:00Z');
const ago = (ms: number) => new Date(now.getTime() - ms);

describe('private room roster policy', () => {
  const human = { playerId: 'p1', slot: 0, joinedAt: ago(20), ready: true, connected: true, isBot: false };
  const bot = { playerId: null, slot: 1, joinedAt: ago(10), ready: true, connected: true, isBot: true };

  it('starts with one human and one bot but refuses an unready or disconnected human', () => {
    expect(canStartRoom([human, bot])).toBe(true);
    expect(canStartRoom([human, { ...bot, isBot: false, connected: false }])).toBe(false);
    expect(canStartRoom([human, { ...bot, isBot: false, ready: false }])).toBe(false);
    expect(canStartRoom([bot, bot])).toBe(false);
  });

  it('passes host to earliest human even if their slot is held during reconnect', () => {
    expect(nextHost([{ ...human, playerId: 'p2', connected: false, slot: 2 }, { ...human, playerId: 'p3', slot: 3 }, bot]))
      .toBe('p2');
    expect(nextHost([bot])).toBeNull();
  });
});

describe('Quick Match queue policy', () => {
  const queued = (playerId: string, age: number, sequence: number) => ({ playerId, joinedAt: ago(age), sequence: BigInt(sequence) });

  it('starts four immediately in FIFO order including tied join timestamps', () => {
    const outcome = selectQuickMatch([queued('a', 1, 3), queued('b', 1, 2), queued('c', 2, 1), queued('d', 0, 4), queued('e', 0, 5)], now);
    expect(outcome?.players.map(({ playerId }) => playerId)).toEqual(['c', 'b', 'a', 'd']);
    expect(outcome?.addBot).toBe(false);
  });

  it('waits for ten seconds with a group and thirty seconds for a sole player', () => {
    expect(selectQuickMatch([queued('a', 9999, 1), queued('b', 0, 2)], now)).toBeNull();
    expect(selectQuickMatch([queued('a', 10_000, 1), queued('b', 0, 2)], now)?.addBot).toBe(false);
    expect(selectQuickMatch([queued('a', 29_999, 1)], now)).toBeNull();
    expect(selectQuickMatch([queued('a', 30_000, 1)], now)?.addBot).toBe(true);
    expect(selectQuickMatch([queued('a', 30_000, 1), queued('b', 0, 2)], now)?.addBot).toBe(false);
  });
});
