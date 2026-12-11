import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { createDemoBoard } from '@dice-rush/game-config';
import type { Board, GameCommand, GameSnapshot } from '@dice-rush/shared-types';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { MultiplayerMatchService, lockMultiplayerRoom } from '../src/multiplayer/match/multiplayer-match.service';

const database = process.env.DICE_RUSH_TEST_DATABASE_URL;

describe.skipIf(!database)('Multiplayer match with PostgreSQL row locks', () => {
  let db: PrismaClient;
  const rooms: string[] = [];
  const accounts: string[] = [];
  const epoch = new Date('2031-01-02T12:00:00Z');

  beforeAll(async () => {
    db = new PrismaClient({ datasourceUrl: database });
    await db.$connect();
  });

  afterEach(async () => {
    const created = rooms.splice(0);
    await db.telemetryEvent.deleteMany({ where: { roomId: { in: created } } });
    await db.multiplayerRoom.deleteMany({ where: { id: { in: created } } });
    await db.user.deleteMany({ where: { id: { in: accounts.splice(0) } } });
  });

  afterAll(async () => db?.$disconnect());

  async function setup(size = 2, rollWindowMs = 1000, proceduralSeed?: number, board?: Board) {
    let time = epoch.getTime();
    const playerIds = Array.from({ length: size }, () => randomUUID());
    accounts.push(...playerIds);
    await db.user.createMany({ data: playerIds.map((id) => ({ id, email: `${id}@multiplayer-match.test`, passwordHash: 'test' })) });
    function service() {
      return new MultiplayerMatchService(db, { now: () => new Date(time), random: () => 0,
        createSeed: () => proceduralSeed ?? 42,
        ...(board ? { createBoard: () => board } : proceduralSeed === undefined ? { createBoard: createDemoBoard } : {}),
        sweepIntervalMs: 0, rollWindowMs, botDelayMs: 100 });
    }
    const matchService = service();
    const room = await db.multiplayerRoom.create({ data: { hostId: playerIds[0], status: 'WAITING', mode: 'PRIVATE', code: randomUUID() } });
    rooms.push(room.id);
    const match = await db.$transaction(async (tx) => {
      await lockMultiplayerRoom(tx, room.id);
      const members = await Promise.all(playerIds.map((playerId, index) => tx.multiplayerMember.create({ data: {
        roomId: room.id, playerId, displayName: `Player ${index + 1}`, slot: index, ready: true, connected: true,
      } })));
      const created = await matchService.createMatchRecord(tx, room, members);
      await tx.multiplayerRoom.update({ where: { id: room.id }, data: { status: 'ACTIVE', matchId: created.id } });
      return created;
    });
    return { room, match, playerIds, service, matchService, elapse: (ms: number) => { time += ms; } };
  }

  function roll(snapshot: GameSnapshot, diceType: 'NORMAL' | 'SHIELD' = 'NORMAL'): GameCommand {
    const { roomId, matchId, state } = snapshot;
    return { roomId, matchId, protocolVersion: 1, requestId: randomUUID(), expectedVersion: state.version,
      turnNumber: state.turnNumber, type: 'ROLL_DICE', diceType };
  }

  it('persists a single shared generated board per room, with fresh layouts in different rooms', async () => {
    const first = await setup(2, 60_000, 1);
    const second = await setup(2, 60_000, 2);
    const board = first.match.snapshot.board;
    expect(board).toMatchObject({ id: 'forest-standard', version: 2, seed: 1 });
    expect(second.match.snapshot.board.edges).not.toEqual(board.edges);
    for (const player of first.playerIds) {
      expect((await first.service().getSnapshot(player, first.match.id)).board).toEqual(board);
      expect((await first.service().reconnect(player, first.match.id)).snapshot.board).toEqual(board);
    }
  });

  it('accepts one action in a turn across workers and keeps its ACK and ordered batches on restart', async () => {
    const { match, playerIds: [first, opponent], service, matchService } = await setup();
    expect(match.snapshot.state.players.map(({ shieldUses }) => shieldUses)).toEqual([1, 1]);
    const command = roll(match.snapshot, 'SHIELD');
    await expect(matchService.command(opponent, match.id, command)).resolves.toMatchObject({ ack: { ok: false, code: 'NOT_YOUR_TURN' } });
    await expect(matchService.getSnapshot(randomUUID(), match.id)).rejects.toMatchObject({ status: 404 });
    const both = await Promise.all([matchService.command(first, match.id, command), service().command(first, match.id, command)]);
    expect(both.map(({ ack }) => ack)).toEqual([both[0].ack, both[0].ack]);
    expect(both[0].ack).toMatchObject({ ok: true, version: 2 });
    expect(both.flatMap(({ batches }) => batches)).toHaveLength(1);
    const reloaded = await service().getSnapshot(first, match.id);
    expect(reloaded.state.players[0]).toMatchObject({ shieldUses: 0, shielded: true, nodeId: 'n1' });
    expect(await service().updates(first, match.id, 1)).toMatchObject({ batches: [{ version: 2 }] });
    expect(await service().updates(first, match.id, 0)).toMatchObject({ batches: [], snapshot: { version: 2 } });
    expect(await service().updates(first, match.id, 2)).toEqual({ batches: [] });

    const opponentCommand = { ...roll(reloaded), requestId: command.requestId };
    expect((await matchService.command(opponent, match.id, opponentCommand)).ack).toMatchObject({ ok: true });
    const next = await service().getSnapshot(first, match.id);
    const contenders = await Promise.all([matchService.command(first, match.id, roll(next)),
      service().command(first, match.id, roll(next))]);
    expect(contenders.filter(({ ack }) => ack.ok)).toHaveLength(1);
    expect(contenders.flatMap(({ batches }) => batches)).toHaveLength(1);
    const skill = await db.playerStatEvent.findMany({ where: { playerId: { in: [first, opponent] }, metric: 'SKILL_DICE_USED' },
      select: { playerId: true, eventKey: true } });
    expect(skill).toEqual([{ playerId: first, eventKey: `${match.id}:${command.requestId}` }]);
  });

  it('applies the automatic roll only once at the exact deadline', async () => {
    const { match, playerIds: [first], service, matchService, elapse } = await setup();
    elapse(1000);
    const late = await matchService.command(first, match.id, roll(match.snapshot, 'SHIELD'));
    expect(late.ack).toMatchObject({ ok: false, code: 'DEADLINE_PASSED' });
    expect(late.batches).toHaveLength(1);
    expect(late.batches[0].events).toEqual(expect.arrayContaining([expect.objectContaining({ type: 'DICE_ROLLED', diceType: 'NORMAL' })]));
    await Promise.all([service().processDeadlines(), service().processDeadlines()]);
    expect(await service().getSnapshot(first, match.id)).toMatchObject({ version: 2, state: { players: [{ shieldUses: 1 }, { shieldUses: 1 }] } });
    expect(await db.playerStatEvent.count({ where: { playerId: first, metric: 'SKILL_DICE_USED' } })).toBe(0);
  });

  it('restores an eligible human before the deadline and permanently replaces an expired slot', async () => {
    const { match, playerIds: [first, opponent], service, matchService, elapse } = await setup(2, 60_000);
    await matchService.disconnect(first, match.id);
    elapse(500);
    expect(await service().reconnect(first, match.id)).toMatchObject({ canPlay: true, snapshot: { version: 1 } });
    await matchService.disconnect(first, match.id);
    elapse(45_000);
    await service().processDeadlines();
    const expired = await service().reconnect(first, match.id);
    expect(expired.canPlay).toBe(false);
    expect(expired.snapshot.state.players.find(({ id }) => id === expired.playerId)?.isBot).toBe(true);
    expect((await service().reconnect(opponent, match.id)).playerId).not.toBe(expired.playerId);
  });

  it('closes a four-player roster and stores the final rankings exactly once', async () => {
    const { match, room, playerIds: [first], service, elapse } = await setup(4);
    elapse(300_000);
    await Promise.all([service().processDeadlines(), service().processDeadlines()]);
    const finished = await service().getSnapshot(first, match.id);
    const persisted = await db.multiplayerMatch.findUniqueOrThrow({ where: { id: match.id } });
    expect(finished.state).toMatchObject({ phase: 'FINISHED', turnNumber: 48, result: { reason: 'TURN_LIMIT' } });
    expect(finished.state.result?.rankings.map(({ rank }) => rank)).toEqual([1, 1, 1, 1]);
    expect(persisted.result).toEqual({ status: 'FINISHED', ...finished.state.result });
    expect(await db.multiplayerRoom.findUnique({ where: { id: room.id } })).toMatchObject({ status: 'CLOSED' });
    expect(await db.multiplayerMember.count({ where: { roomId: room.id, active: true } })).toBe(0);
    expect(await db.telemetryEvent.count({ where: { matchId: match.id, name: 'MATCH_COMPLETED' } })).toBe(1);
  });

  it('marks a room abandoned with no remaining human when both players leave', async () => {
    const { match, playerIds: [first, opponent], service } = await setup();
    expect((await service().abandon(first, match.id)).snapshot.state.players[0].isBot).toBe(true);
    const result = await service().abandon(opponent, match.id);
    expect(result.snapshot.state.phase).toBe('ABANDONED');
    expect((await service().abandon(opponent, match.id)).batches).toHaveLength(0);
    expect(await db.playerStatEvent.count({ where: { eventKey: match.id, metric: 'MULTIPLAYER_WINS' } })).toBe(0);
  });

  it('does not credit a human account when its takeover bot wins a finished match', async () => {
    const base = createDemoBoard(42);
    const board = { ...base, finishNodeId: 'n1', nodes: base.nodes.slice(0, 2), edges: base.edges.slice(0, 1) };
    const { match, playerIds: [first], service, elapse } = await setup(2, 60_000, undefined, board);
    await service().abandon(first, match.id);
    elapse(100);
    await service().processDeadlines();
    const finished = await service().getSnapshot(first, match.id);
    expect(finished.state).toMatchObject({
      phase: 'FINISHED', players: [{ isBot: true }, { isBot: false }], result: { winnerId: match.snapshot.state.players[0].id },
    });
    expect(await db.playerStatEvent.count({ where: { eventKey: match.id, metric: 'MULTIPLAYER_WINS' } })).toBe(0);
  });

  it.each(['deadline', 'automatic command'])('does not credit an automatic win without participation (%s)', async (origin) => {
    const base = createDemoBoard(42);
    const board = { ...base, finishNodeId: 'n1', nodes: base.nodes.slice(0, 2), edges: base.edges.slice(0, 1) };
    const { match, playerIds: [first], service, elapse } = await setup(2, 1_000, undefined, board);
    if (origin === 'deadline') {
      elapse(1_000);
      await service().processDeadlines();
    } else {
      const ack = await service().command(first, match.id, { ...roll(match.snapshot), automatic: true });
      expect(ack.ack.ok).toBe(true);
    }
    const finished = await service().getSnapshot(first, match.id);
    expect(finished.state).toMatchObject({
      phase: 'FINISHED', players: [{ isBot: false }, { isBot: false }], result: { winnerId: match.snapshot.state.players[0].id },
    });
    expect(await db.playerStatEvent.count({ where: { eventKey: match.id, metric: 'MULTIPLAYER_WINS' } })).toBe(0);
  });

  it('credits an automatic finish when the winning player made an earlier manual roll', async () => {
    const base = createDemoBoard(42);
    const board = { ...base, finishNodeId: 'n2', nodes: base.nodes.slice(0, 3), edges: base.edges.slice(0, 2) };
    const { match, playerIds: [first], service, elapse } = await setup(2, 1_000, undefined, board);
    expect((await service().command(first, match.id, roll(match.snapshot))).ack.ok).toBe(true);
    elapse(2_000);
    await service().processDeadlines();
    const finished = await service().getSnapshot(first, match.id);
    expect(finished.state).toMatchObject({ phase: 'FINISHED', result: { winnerId: match.snapshot.state.players[0].id } });
    expect(await db.playerStatEvent.findMany({ where: { eventKey: match.id, metric: 'MULTIPLAYER_WINS' },
      select: { playerId: true } })).toEqual([{ playerId: first }]);
  });
});
