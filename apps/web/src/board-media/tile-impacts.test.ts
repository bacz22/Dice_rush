import { describe, expect, it } from 'vitest';
import type { GameEvent } from '@dice-rush/shared-types';
import { pawnCues, impactStyle } from './tile-impacts';

const p = 'player';
const clip = (...events: GameEvent[]) => events.map((event, i) => ({ key: `3-${i}`, event }));
describe('tile impacts follow the engine timeline', () => {
  it('does not trigger effects just because a pawn passes over cells', () => {
    expect(pawnCues(clip({ type: 'PLAYER_MOVED', playerId: p, path: ['a', 'coin', 'boost', 'b'] }), p))
      .toEqual([{ type: 'move', path: ['a', 'coin', 'boost', 'b'] }]);
  });
  it('inserts effects between arrival and forced steps', () => {
    const items = pawnCues(clip(
      { type: 'PLAYER_MOVED', playerId: p, path: ['a', 'b'] },
      { type: 'TILE_TRIGGERED', playerId: p, nodeId: 'b', tile: 'BOOST' },
      { type: 'PLAYER_MOVED', playerId: p, path: ['b', 'c'] },
      { type: 'TILE_TRIGGERED', playerId: p, nodeId: 'c', tile: 'MYSTERY', outcome: 'COIN_1' },
    ), p);
    expect(items).toEqual([
      { type: 'move', path: ['a', 'b'] }, { type: 'tile', impact: { key: '3-1', playerId: p, nodeId: 'b', kind: 'BOOST' } },
      { type: 'move', path: ['b', 'c'] }, { type: 'tile', impact: { key: '3-3', playerId: p, nodeId: 'c', kind: 'MYSTERY', outcome: 'COIN_1' } },
    ]);
    expect(impactStyle.MYSTERY.wait).toBeGreaterThan(impactStyle.BOOST.wait);
  });
  it('shows one shield marker instead of announcing an unblocked trap', () => {
    const items = pawnCues(clip(
      { type: 'TILE_TRIGGERED', playerId: p, nodeId: 'trap', tile: 'TRAP' },
      { type: 'PLAYER_PROTECTED', playerId: p },
      { type: 'TILE_TRIGGERED', playerId: 'bot', nodeId: 'c', tile: 'COIN' },
    ), p);
    expect(items).toEqual([{ type: 'tile', impact: { key: '3-0', playerId: p, nodeId: 'trap', kind: 'SHIELD' } }]);
  });
});
