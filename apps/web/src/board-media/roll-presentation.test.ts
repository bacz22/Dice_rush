import { expect, it } from 'vitest';
import type { GameEvent, GameSnapshot } from '@dice-rush/shared-types';
import { holdPawnPositions } from './roll-presentation';

const snapshot = {
  state: { turnNumber: 2, players: [{ id: 'player', nodeId: 'n5' }, { id: 'bot', nodeId: 'n3' }] },
} as GameSnapshot;
const entry = (key: string, event: GameEvent) => ({ key, event });
const staged = [
  entry('2-0', { type: 'DICE_ROLLED', playerId: 'player', base: 5, result: 5, diceType: 'NORMAL' }),
  entry('2-1', { type: 'PLAYER_MOVED', playerId: 'player', path: ['n0', 'n5'] }),
  entry('3-0', { type: 'DICE_ROLLED', playerId: 'bot', base: 3, result: 3, diceType: 'NORMAL' }),
  entry('3-1', { type: 'PLAYER_MOVED', playerId: 'bot', path: ['n0', 'n3'] }),
];

it('holds visual pawn positions until each roll is revealed without changing the server result', () => {
  expect(holdPawnPositions(snapshot, staged, []).state.players.map(({ nodeId }) => nodeId)).toEqual(['n0', 'n0']);
  expect(holdPawnPositions(snapshot, staged, staged.slice(0, 2)).state.players.map(({ nodeId }) => nodeId)).toEqual(['n5', 'n0']);
  expect(holdPawnPositions(snapshot, staged, staged)).toBe(snapshot);
  expect(snapshot.state.players.map(({ nodeId }) => nodeId)).toEqual(['n5', 'n3']);
});
