import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MultiplayerLobbyService } from '../src/multiplayer/lobby/multiplayer-lobby.service';
import { MultiplayerMatchService } from '../src/multiplayer/match/multiplayer-match.service';

const url = process.env.DICE_RUSH_TEST_DATABASE_URL;

describe.skipIf(!url)('Multiplayer lobby against PostgreSQL', () => {
  const epoch = Date.parse('2030-01-01T00:00:00Z');
  let now = epoch;
  let db: PrismaClient;
  let lobby: MultiplayerLobbyService;
  const rooms = new Set<string>();
  const playerIds = new Set<string>();

  const service = () => new MultiplayerLobbyService(db, new MultiplayerMatchService(db, { now: () => new Date(now), sweepIntervalMs: 0 }),
    { now: () => new Date(now), sweepIntervalMs: 0 });

  beforeAll(async () => { db = new PrismaClient({ datasourceUrl: url }); await db.$connect(); });
  beforeEach(() => { now = epoch; lobby = service(); });
  afterEach(async () => {
    const ownSeats = await db.multiplayerMember.findMany({ where: { playerId: { in: [...playerIds] } }, select: { roomId: true } });
    for (const { roomId } of ownSeats) rooms.add(roomId);
    await db.matchmakingEntry.deleteMany({ where: { playerId: { in: [...playerIds] } } });
    await db.telemetryEvent.deleteMany({ where: { roomId: { in: [...rooms] } } });
    await db.multiplayerRoom.deleteMany({ where: { id: { in: [...rooms] } } });
    rooms.clear();
    playerIds.clear();
  });
  afterAll(async () => db?.$disconnect());

  function player(displayName: string) {
    const id = randomUUID();
    playerIds.add(id);
    return { id, displayName };
  }

  it('checks visibility and host rights and creates one persisted match for concurrent starts', async () => {
    const host = player('Host');
    const guest = player('Guest');
    const outsider = player('Other');
    const room = await lobby.create(host);
    rooms.add(room.id);
    await expect(lobby.getRoom(outsider.id, room.id)).rejects.toMatchObject({ status: 404 });
    await expect(lobby.ready(host.id, room.id, true)).rejects.toMatchObject({ status: 409 });
    const joined = await lobby.join(guest, room.code.toLowerCase());
    expect((await lobby.join(guest, room.code)).members).toEqual(joined.members);
    await expect(lobby.start(guest.id, room.id)).rejects.toMatchObject({ status: 403 });

    await lobby.presence(host.id, room.id, true);
    await lobby.presence(guest.id, room.id, true);
    await lobby.ready(host.id, room.id, true);
    expect((await lobby.addBot(host.id, room.id)).members[0].ready).toBe(false);
    await lobby.ready(host.id, room.id, true);
    await lobby.ready(guest.id, room.id, true);
    const [first, retry] = await Promise.all([lobby.start(host.id, room.id), service().start(host.id, room.id)]);
    expect(first).toMatchObject({ status: 'ACTIVE', matchId: expect.any(String) });
    expect(retry.matchId).toBe(first.matchId);
    expect(await db.multiplayerMatch.count({ where: { roomId: room.id } })).toBe(1);
    expect(await db.telemetryEvent.count({ where: { roomId: room.id, name: 'MATCH_CREATED' } })).toBe(1);
    expect(await db.telemetryEvent.count({ where: { roomId: room.id, name: 'MATCH_JOINED' } })).toBe(2);
    expect(await lobby.current(guest.id)).toMatchObject({ matchId: first.matchId });
  });

  it('leaves a disconnected host slot until the exact deadline, then transfers host and resets readiness', async () => {
    const host = player('Host');
    const first = player('First guest');
    const later = player('Later guest');
    const room = await lobby.create(host);
    rooms.add(room.id);
    await lobby.presence(host.id, room.id, true);
    now += 1;
    await lobby.join(first, room.code);
    await lobby.presence(first.id, room.id, true);
    now += 1;
    await lobby.join(later, room.code);
    await lobby.presence(later.id, room.id, true);
    await lobby.ready(first.id, room.id, true);
    await lobby.ready(later.id, room.id, true);
    await lobby.presence(host.id, room.id, false);
    now += 29_999;
    await lobby.processDeadlines();
    expect((await lobby.getRoom(first.id, room.id)).hostId).toBe(host.id);
    now += 1;
    await lobby.processDeadlines();
    const transferred = await lobby.getRoom(first.id, room.id);
    expect(transferred.hostId).toBe(first.id);
    expect(transferred.members.map(({ ready }) => ready)).toEqual([false, false]);
    expect(await lobby.current(host.id)).toBeNull();
  });

  it('cancels before allocation and preserves one allocation when two workers race at the group threshold', async () => {
    const first = player('First');
    const second = player('Second');
    const cancelled = player('Cancelled');
    expect(await lobby.joinQueue(cancelled)).toMatchObject({ status: 'QUEUED' });
    expect(await lobby.cancelQueue(cancelled.id)).toMatchObject({ status: 'IDLE' });
    const [joined, repeat] = await Promise.all([lobby.joinQueue(first), service().joinQueue(first)]);
    expect(joined).toEqual(repeat);
    now += 9_999;
    expect(await lobby.joinQueue(second)).toMatchObject({ status: 'QUEUED' });
    now += 1;
    await Promise.all([lobby.processDeadlines(), service().processDeadlines()]);
    const one = await lobby.quickStatus(first.id);
    const two = await lobby.cancelQueue(second.id);
    expect(one).toMatchObject({ status: 'MATCHED', room: { mode: 'QUICK', status: 'ACTIVE' } });
    expect(two.room?.matchId).toBe(one.room?.matchId);
    expect(one.room?.members.map(({ playerId }) => playerId)).toEqual([first.id, second.id]);
    expect(await lobby.quickStatus(cancelled.id)).toMatchObject({ status: 'IDLE' });
  });

  it('does not allocate a lone player until 30 seconds, then fills exactly one bot slot', async () => {
    const solo = player('Solo');
    await lobby.joinQueue(solo);
    now += 29_999;
    await lobby.processDeadlines();
    expect(await lobby.quickStatus(solo.id)).toMatchObject({ status: 'QUEUED' });
    now += 1;
    await lobby.processDeadlines();
    const result = await lobby.quickStatus(solo.id);
    expect(result.status).toBe('MATCHED');
    expect(result.room?.members.map(({ isBot }) => isBot)).toEqual([false, true]);
    expect(await db.telemetryEvent.count({ where: { roomId: result.room?.id, name: 'MATCH_JOINED' } })).toBe(1);
  });
});
