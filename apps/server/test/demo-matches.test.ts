import { createThemedDemoBoard } from '@dice-rush/game-config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DemoMatches } from '../src/demo/demo-matches';

describe('DemoMatches command boundary', () => {
  let matches: DemoMatches;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(100_000);
    matches = new DemoMatches({ random: () => 0, createSeed: () => 1, createBoard: createThemedDemoBoard });
  });

  afterEach(() => {
    matches.onModuleDestroy();
    vi.useRealTimers();
  });

  it('serves the long practice course without replacing the original one', () => {
    const short = matches.create().snapshot.board;
    const long = matches.create('expedition').snapshot.board;
    expect(short.nodes).toHaveLength(28);
    expect(long.id).toBe('canyon-expedition');
    expect(long.nodes).toHaveLength(83);
    const coords = new Map(long.nodes.map((node) => [node.id, node]));
    expect(new Set(long.nodes.map(({ x, y }) => x + ':' + y)).size).toBe(83);
    expect(long.edges.every(({ from, to }) => {
      const a = coords.get(from)!, b = coords.get(to)!;
      return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
    })).toBe(true);
    expect(new Set(long.edges.filter(({ priority }) => priority === 1).map(({ from }) => from)).size).toBe(4);
    expect(long.nodes.some(({ x, y }) => x === 12 && y === 12)).toBe(true);
    expect(long.nodes.some(({ y }) => y === 0)).toBe(true);
  });

  it('authenticates each match capability before returning state', () => {
    const first = matches.create();
    const second = matches.create();
    expect(first.token).not.toBe(second.token);
    expect(() => matches.snapshot(first.snapshot.matchId, second.token)).toThrow();
    expect(matches.snapshot(first.snapshot.matchId, first.token)).toMatchObject({
      version: 1,
      state: { currentPlayerId: 'player', players: [{ id: 'player' }, { id: 'bot' }] },
    });
  });

  it('replays an accepted ACK without rerolling or spending Double Dice twice', () => {
    const { token, snapshot } = matches.create();
    const input = {
      protocolVersion: 1,
      roomId: snapshot.roomId,
      matchId: snapshot.matchId,
      requestId: '2983d27f-495c-4e15-b360-9032c6ee7c83',
      turnNumber: 1,
      expectedVersion: 1,
      type: 'ROLL_DICE',
      diceType: 'DOUBLE',
    };
    const ack = matches.command(snapshot.matchId, token, input);
    expect(ack).toMatchObject({ ok: true, version: 2 });
    expect(matches.command(snapshot.matchId, token, input)).toEqual(ack);
    expect(matches.command(snapshot.matchId, token, { ...input, diceType: 'NORMAL' }))
      .toMatchObject({ ok: false, code: 'REQUEST_ID_CONFLICT' });
    const updates = matches.updates(snapshot.matchId, token, 1);
    expect(updates.batches.map(({ version }) => version)).toEqual([2]);
    expect(updates.batches[0]?.state.players.find(({ id }) => id === 'player')?.doubleUses).toBe(0);
  });

  it('auto-rolls when the human deadline expires and advances the bot independently', () => {
    const { token, snapshot } = matches.create();
    vi.advanceTimersByTime(19_999);
    expect(matches.updates(snapshot.matchId, token, 1).batches).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(matches.updates(snapshot.matchId, token, 1).batches).toHaveLength(1);
    expect(matches.snapshot(snapshot.matchId, token).state.currentPlayerId).toBe('bot');
    vi.advanceTimersByTime(750);
    const updates = matches.updates(snapshot.matchId, token, 1);
    expect(updates.batches.map(({ version }) => version)).toEqual([2, 3]);
    expect(updates.batches.at(-1)?.state.currentPlayerId).toBe('player');
  });

  it('runs the three chaos bots in order before returning the next turn to the player', () => {
    const { token, snapshot } = matches.create(undefined, undefined, undefined, 'chaos');
    const { matchId, version } = snapshot;
    const bots = ['bot-1', 'bot-2', 'bot-3'];
    expect(snapshot.board.id).toBe('canyon-expedition');
    expect(snapshot.state.players).toMatchObject([
      { id: 'player', isBot: false },
      ...bots.map((id, index) => ({ id, name: `Bot ${index + 1}`, isBot: true })),
    ]);
    expect(Object.keys(snapshot.cosmeticsByPlayer ?? {})).toEqual(['player', ...bots]);
    vi.advanceTimersByTime(20_000);
    for (const bot of bots) {
      expect(matches.snapshot(matchId, token).state.currentPlayerId).toBe(bot);
      vi.advanceTimersByTime(650);
    }
    const { batches } = matches.updates(matchId, token, version);
    expect(batches.flatMap(({ events }) => events.flatMap((event) => event.type === 'DICE_ROLLED' ? [event.playerId] : [])))
      .toEqual(['player', ...bots]);
    expect(matches.snapshot(matchId, token).state).toMatchObject({ currentPlayerId: 'player', turnNumber: 5 });
  });

  it('keeps the same per-player turn budget as an expedition with one bot', () => {
    const { token, snapshot } = matches.create(undefined, undefined, undefined, 'chaos');
    const roundsAtSoloLimit = (20_000 + 3 * 650) * 14;
    vi.advanceTimersByTime(roundsAtSoloLimit);
    expect(matches.snapshot(snapshot.matchId, token).state).toMatchObject({ phase: 'WAITING_ROLL', turnNumber: 57 });
    vi.advanceTimersByTime(roundsAtSoloLimit);
    expect(matches.snapshot(snapshot.matchId, token).state).toMatchObject({
      phase: 'FINISHED', turnNumber: 112, result: { reason: 'TURN_LIMIT', rankings: expect.arrayContaining([{ playerId: 'player', distance: expect.any(Number), rank: expect.any(Number) }]) },
    });
  });

  it('returns a current snapshot when the client starts ahead of the server version', () => {
    const { token, snapshot } = matches.create();
    const recovery = matches.updates(snapshot.matchId, token, snapshot.version + 1);
    expect(recovery).toEqual({ batches: [], snapshot });
  });
});
