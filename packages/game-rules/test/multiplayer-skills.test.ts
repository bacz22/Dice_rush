import { describe, expect, it } from 'vitest';
import type { Board, GameCommand } from '@dice-rush/shared-types';
import { advanceMatch, createMatch, executeCommand, getSnapshot, restoreMatch, serializeMatch, setPlayerControl } from '../src/index';

const board: Board = {
  id: 'test', version: 1, seed: 42, startNodeId: 'a', finishNodeId: 'd',
  nodes: [
    { id: 'a', x: 0, y: 0, tile: 'NORMAL' }, { id: 'b', x: 1, y: 0, tile: 'TRAP' },
    { id: 'c', x: 2, y: 0, tile: 'NORMAL' }, { id: 'd', x: 3, y: 0, tile: 'NORMAL' },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b', priority: 0 }, { id: 'bc', from: 'b', to: 'c', priority: 0 },
    { id: 'cd', from: 'c', to: 'd', priority: 0 }],
};
const players = [{ id: 'human', name: 'Human', isBot: false }, { id: 'bot', name: 'Bot', isBot: true }];
function match(shieldEnabled = true) {
  return createMatch({ roomId: 'room', matchId: 'match', players, board, now: 0, shieldEnabled });
}
function shield(version: number, turn: number): GameCommand {
  return { protocolVersion: 1, roomId: 'room', matchId: 'match', type: 'ROLL_DICE', diceType: 'SHIELD',
    requestId: '123e4567-e89b-42d3-a456-426614174000', expectedVersion: version, turnNumber: turn };
}

describe('Multiplayer gameplay extensions', () => {
  it('gives both human and bot one shield use and absorbs the first backward effect', () => {
    const game = match();
    expect(getSnapshot(game).state.players.map(({ shieldUses }) => shieldUses)).toEqual([1, 1]);
    const result = executeCommand(game, 'human', shield(1, 1), 1, () => 0);
    expect(result).toMatchObject({ ok: true, batches: [{ events: expect.arrayContaining([{ type: 'PLAYER_PROTECTED', playerId: 'human' }]) }] });
    expect(getSnapshot(game).state.players[0]).toMatchObject({ shieldUses: 0, shielded: false, nodeId: 'b' });
    advanceMatch(game, 2, () => 0);
    expect(executeCommand(game, 'human', shield(3, 3), 3, () => 0)).toMatchObject({ ok: false, code: 'SKILL_UNAVAILABLE' });
  });

  it('retains a spent but unused shield across save and restore and rejects it in legacy matches', () => {
    const game = match();
    expect(executeCommand(game, 'human', shield(1, 1), 1, () => 1)).toMatchObject({ ok: true });
    expect(getSnapshot(restoreMatch(serializeMatch(game))).state.players[0]).toMatchObject({ shieldUses: 0, shielded: true });
    expect(executeCommand(match(false), 'human', shield(1, 1), 1, () => 0)).toMatchObject({ ok: false, code: 'SKILL_UNAVAILABLE' });
  });

  it('treats a Mystery trap as a negative effect for the same shield', () => {
    const mysteryBoard = structuredClone(board);
    mysteryBoard.nodes[1].tile = 'MYSTERY';
    mysteryBoard.tileConfig = { boostSteps: 2, trapSteps: 2, coinValue: 1, mystery: ['TRAP_1'] };
    const game = createMatch({ roomId: 'room', matchId: 'match', players, board: mysteryBoard, now: 0, shieldEnabled: true });
    expect(executeCommand(game, 'human', shield(1, 1), 1, () => 0)).toMatchObject({ ok: true });
    expect(getSnapshot(game).state.players[0]).toMatchObject({ nodeId: 'b', shielded: false });
  });

  it('switches control without resetting the current pawn, position or allowance', () => {
    const game = match();
    expect(setPlayerControl(game, 'human', true)).toMatchObject({ version: 2,
      events: [{ type: 'PLAYER_CONTROL_CHANGED', playerId: 'human', isBot: true }] });
    expect(setPlayerControl(game, 'human', true)).toBeNull();
    expect(getSnapshot(game).state.players[0]).toMatchObject({ id: 'human', nodeId: 'a', shieldUses: 1 });
    expect(executeCommand(game, 'human', shield(2, 1), 1, () => 0)).toMatchObject({ ok: false, code: 'FORBIDDEN' });
    expect(advanceMatch(game, 1, () => 1)[0]?.state.players[0].nodeId).toBe('c');
  });
});
