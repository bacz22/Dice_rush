import { describe, expect, it } from 'vitest';
import type { Board, GameCommand } from '@dice-rush/shared-types';
import { createDemoBoard, validateBoard } from '@dice-rush/game-config';
import { advanceMatch, createMatch, executeCommand, getSnapshot } from '../src/index';

const players = [{ id: 'human', name: 'Human', isBot: false }, { id: 'bot', name: 'Bot', isBot: true }];

function line(tiles: Board['nodes'][number]['tile'][]): Board {
  const nodes = tiles.map((tile, i) => ({ id: `n${i}`, x: i, y: 0, tile }));
  return { id: 'fixture', seed: 1, version: 1, startNodeId: 'n0', finishNodeId: nodes.at(-1)!.id, nodes,
    edges: nodes.slice(1).map(({ id }, i) => ({ id: `e${i}`, from: `n${i}`, to: id, priority: 0 })) };
}

function matchOn(board: Board, maxTurns = 24) {
  return createMatch({ board, roomId: 'room', matchId: 'match', players, now: 0, maxTurns });
}

function roll(match: ReturnType<typeof matchOn>, face: number, diceType: 'NORMAL' | 'DOUBLE' = 'NORMAL') {
  const { state } = getSnapshot(match);
  const command: GameCommand = { protocolVersion: 1, roomId: 'room', matchId: 'match', requestId: 'roll',
    expectedVersion: state.version, turnNumber: state.turnNumber, type: 'ROLL_DICE', diceType };
  return executeCommand(match, 'human', command, 5, () => face - 1);
}

describe('Dice Rush match', () => {
  it('wins on an exact result in the last allowed turn', () => {
    const game = matchOn(line(['NORMAL', 'NORMAL', 'NORMAL']), 1);
    expect(roll(game, 2).ok).toBe(true);
    expect(getSnapshot(game).state.result).toMatchObject({ winnerId: 'human', reason: 'EXACT_FINISH' });
  });

  it('stays put and consumes one Double when it overshoots', () => {
    const game = matchOn(line(['NORMAL', 'NORMAL', 'NORMAL']));
    expect(roll(game, 2, 'DOUBLE').ok).toBe(true);
    expect(getSnapshot(game).state.players[0]).toMatchObject({ nodeId: 'n0', doubleUses: 0 });
    expect(getSnapshot(game).state.currentPlayerId).toBe('bot');
  });

  it('resolves Boost then Coin in the same turn', () => {
    const game = matchOn(line(['NORMAL', 'BOOST', 'NORMAL', 'COIN', 'NORMAL']));
    const response = roll(game, 1);
    expect(response.ok && response.batches[0].events.map((event) => event.type)).toEqual([
      'DICE_ROLLED', 'PLAYER_MOVED', 'TILE_TRIGGERED', 'PLAYER_MOVED', 'TILE_TRIGGERED', 'TURN_CHANGED',
    ]);
    expect(getSnapshot(game).state.players[0]).toMatchObject({ nodeId: 'n3', runCoins: 1 });
  });

  it('resolves Mystery with the injected RNG and can move backward', () => {
    const game = matchOn(line(['NORMAL', 'NORMAL', 'MYSTERY', 'NORMAL']));
    expect(roll(game, 2).ok).toBe(true);
    expect(getSnapshot(game).state.players[0].nodeId).toBe('n1');
  });

  it('stops a Boost–Trap loop at the already activated landing', () => {
    const game = matchOn(line(['NORMAL', 'BOOST', 'NORMAL', 'TRAP', 'NORMAL']));
    const response = roll(game, 1);
    expect(response.ok && response.batches[0].events.filter((event) => event.type === 'TILE_TRIGGERED'))
      .toMatchObject([{ nodeId: 'n1', tile: 'BOOST' }, { nodeId: 'n3', tile: 'TRAP' }]);
    expect(getSnapshot(game).state.players[0].nodeId).toBe('n1');
  });

  it('commits the movement from the third tile without triggering a fourth tile', () => {
    const game = matchOn(line(['NORMAL', 'BOOST', 'NORMAL', 'BOOST', 'NORMAL', 'BOOST', 'NORMAL', 'COIN', 'NORMAL']));
    const response = roll(game, 1);
    expect(response.ok && response.batches[0].events.filter((event) => event.type === 'TILE_TRIGGERED')).toHaveLength(3);
    expect(getSnapshot(game).state.players[0]).toMatchObject({ nodeId: 'n7', runCoins: 0 });
  });

  it('auto-picks the sole viable path when the other path overshoots Finish', () => {
    const board = line(['NORMAL', 'NORMAL', 'NORMAL', 'NORMAL']);
    board.edges.push({ id: 'shortcut', from: 'n1', to: 'n3', priority: -1 });
    const game = matchOn(board);
    roll(game, 3);
    expect(getSnapshot(game).state.result).toMatchObject({ winnerId: 'human', reason: 'EXACT_FINISH' });
  });

  it('auto-chooses the preferred path after the choice deadline', () => {
    const game = matchOn(createDemoBoard(101));
    roll(game, 4);
    const { state } = getSnapshot(game);
    expect(state.pathSelection).toMatchObject({ nodeId: 'n3', deadlineAt: 8005 });
    expect(advanceMatch(game, 8004, () => 0)).toHaveLength(0);
    expect(advanceMatch(game, 8005, () => 0)).toHaveLength(1);
    expect(getSnapshot(game).state.players[0].nodeId).toBe('n4');
  });

  it('does not apply an action from a timer or actor that does not own the phase', () => {
    const game = matchOn(line(['NORMAL', 'NORMAL', 'NORMAL']));
    expect(advanceMatch(game, 19_999, () => 0)).toHaveLength(0);
    expect(advanceMatch(game, 20_000, () => 0)).toHaveLength(1);
    expect(getSnapshot(game).state.currentPlayerId).toBe('bot');
    expect(advanceMatch(game, 20_100, () => 0)).toHaveLength(1);
    expect(getSnapshot(game).state.currentPlayerId).toBe('human');
  });

  it('waits for a valid edge and resumes with exactly the remaining steps', () => {
    const board = line(['NORMAL', 'NORMAL', 'NORMAL', 'NORMAL', 'NORMAL', 'NORMAL']);
    board.nodes.push({ id: 'side', x: 2, y: 1, tile: 'NORMAL' });
    board.edges.push({ id: 'side-in', from: 'n1', to: 'side', priority: 1 }, { id: 'side-out', from: 'side', to: 'n3', priority: 0 });
    const game = matchOn(board);
    roll(game, 3);
    const { state } = getSnapshot(game);
    expect(state.phase).toBe('WAITING_PATH');
    expect(state.pathSelection?.remainingSteps).toBe(2);
    const command: GameCommand = { protocolVersion: 1, roomId: 'room', matchId: 'match', requestId: 'choose',
      expectedVersion: state.version, turnNumber: state.turnNumber, type: 'CHOOSE_PATH', pathId: 'side-in',
      selectionId: state.pathSelection!.selectionId };
    expect(executeCommand(game, 'human', { ...command, pathId: 'side-out' }, 6, () => 0)).toEqual({ ok: false, code: 'INVALID_PATH' });
    const response = executeCommand(game, 'human', command, 6, () => 0);
    expect(response.ok && response.batches[0].events[0]).toMatchObject({ type: 'PLAYER_MOVED', path: ['n1', 'side', 'n3'] });
    expect(getSnapshot(game).state.players[0].nodeId).toBe('n3');
  });

  it.each([0, 1])('randomizes two Journey forks in order during one roll starting with branch index %i', (first) => {
    const board = line(Array(8).fill('NORMAL'));
    board.nodes.push({ id: 'side-first', x: 2, y: 1, tile: 'NORMAL' }, { id: 'side-second', x: 4, y: 1, tile: 'NORMAL' });
    board.edges.push(
      { id: 'first-in', from: 'n1', to: 'side-first', priority: 1 }, { id: 'first-out', from: 'side-first', to: 'n3', priority: 0 },
      { id: 'second-in', from: 'n3', to: 'side-second', priority: 1 }, { id: 'second-out', from: 'side-second', to: 'n5', priority: 0 },
    );
    const match = createMatch({ board, roomId: 'room', matchId: 'match', players: [players[0]], now: 0, journey: true });
    const draws = [4, first, 1 - first];
    const bounds: number[] = [];
    const result = executeCommand(match, 'human', { protocolVersion: 1, roomId: 'room', matchId: 'match', requestId: 'roll',
      expectedVersion: 1, turnNumber: 1, type: 'ROLL_DICE', diceType: 'NORMAL' }, 5, (max) => {
      bounds.push(max);
      return draws.shift()!;
    });
    expect(bounds).toEqual([6, 2, 2]);
    expect(result.ok && result.batches[0].events).toEqual([
      { type: 'DICE_ROLLED', playerId: 'human', diceType: 'NORMAL', base: 5, result: 5 },
      { type: 'PLAYER_MOVED', playerId: 'human', path: ['n0', 'n1'] },
      { type: 'JOURNEY_PATH_RANDOMIZED', playerId: 'human', nodeId: 'n1', allowedPathIds: ['e1', 'first-in'], pathId: first ? 'first-in' : 'e1' },
      { type: 'PLAYER_MOVED', playerId: 'human', path: ['n1', first ? 'side-first' : 'n2', 'n3'] },
      { type: 'JOURNEY_PATH_RANDOMIZED', playerId: 'human', nodeId: 'n3', allowedPathIds: ['e3', 'second-in'], pathId: first ? 'e3' : 'second-in' },
      { type: 'PLAYER_MOVED', playerId: 'human', path: ['n3', first ? 'n4' : 'side-second', 'n5'] },
      { type: 'TURN_CHANGED', playerId: 'human', turnNumber: 2 },
    ]);
    expect(getSnapshot(match).state).toMatchObject({ phase: 'WAITING_ROLL', players: [{ nodeId: 'n5' }] });
  });
});

describe('board fixtures', () => {
  it('generates 25–30 nodes with exactly two forks and five tile types', () => {
    const board = createDemoBoard(101);
    expect(board.nodes.length).toBeGreaterThanOrEqual(25);
    expect(board.nodes.length).toBeLessThanOrEqual(30);
    expect(board.nodes.filter((node) => board.edges.filter((edge) => edge.from === node.id).length > 1)).toHaveLength(2);
    expect(new Set(board.nodes.map((node) => node.tile)).size).toBe(5);
    expect(createDemoBoard(101)).toEqual(board);
    const next = createDemoBoard(102);
    expect(next.edges).toEqual(board.edges);
    expect(next.nodes.map((node) => [node.id, node.tile])).not.toEqual(board.nodes.map((node) => [node.id, node.tile]));
  });

  it('rejects duplicate IDs, dangling edges, and unreachable finish', () => {
    const board = line(['NORMAL', 'NORMAL']);
    expect(() => validateBoard({ ...board, nodes: [...board.nodes, board.nodes[0]] })).toThrow();
    expect(() => validateBoard({ ...board, edges: [{ ...board.edges[0], to: 'missing' }] })).toThrow();
    expect(() => validateBoard({ ...board, edges: [] })).toThrow();
  });
});
