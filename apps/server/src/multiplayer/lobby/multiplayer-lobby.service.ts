import {
  BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, Logger, NotFoundException, Optional,
  type OnModuleDestroy, type OnModuleInit,
} from '@nestjs/common';
import { Prisma, type PrismaClient } from '@prisma/client';
import { randomInt, randomUUID } from 'node:crypto';
import { DB } from '../../database';
import { recordTelemetry } from '../../telemetry/telemetry';
import { MultiplayerMatchService } from '../match/multiplayer-match.service';
import { canStartRoom, lobbyDisconnectWindowMs, nextHost, selectQuickMatch } from './lobby-policy';

export const MULTIPLAYER_LOBBY_OPTIONS = Symbol('MultiplayerLobbyOptions');
export type MultiplayerLobbyOptions = { now?: () => Date; sweepIntervalMs?: number };
type Actor = { id: string; displayName: string };
type Tx = Prisma.TransactionClient;
const roomInclude = { members: { orderBy: { slot: 'asc' as const } } } satisfies Prisma.MultiplayerRoomInclude;
type Room = Prisma.MultiplayerRoomGetPayload<{ include: typeof roomInclude }>;
const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function roomDto(room: Room) {
  const { id, code, hostId, status, mode, revision, matchId } = room;
  return { id, code, hostId, status, mode, revision, matchId, members: room.members.map((member) => {
    const { id, playerId, displayName, slot, isBot, ready, connected } = member;
    return { id, playerId, displayName, slot, isBot, ready, connected };
  }) };
}

@Injectable()
export class MultiplayerLobbyService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MultiplayerLobbyService.name);
  private timer?: NodeJS.Timeout;
  private sweeping = false;
  private warned = false;

  constructor(
    @Inject(DB) private readonly db: PrismaClient,
    @Inject(MultiplayerMatchService) private readonly matches: MultiplayerMatchService,
    @Optional() @Inject(MULTIPLAYER_LOBBY_OPTIONS) private readonly options: MultiplayerLobbyOptions = {},
  ) {}

  onModuleInit() {
    const interval = this.options.sweepIntervalMs ?? 1000;
    if (interval > 0) {
      this.timer = setInterval(() => void this.processDeadlines(), interval);
      this.timer.unref();
    }
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async getRoom(playerId: string, roomId: string) {
    const room = await this.findRoom(this.db, roomId);
    this.requireMember(room, playerId);
    return roomDto(room);
  }

  async current(playerId: string) {
    const room = await this.findCurrent(this.db, playerId);
    return room ? roomDto(room) : null;
  }

  create(actor: Actor) {
    return this.write(async (tx, now) => {
      await this.ensureAvailable(tx, actor.id, now);
      await tx.matchmakingEntry.deleteMany({ where: { playerId: actor.id, roomId: null } });
      const room = await tx.multiplayerRoom.create({
        data: { id: randomUUID(), code: await this.availableCode(tx), hostId: actor.id, status: 'WAITING', mode: 'PRIVATE',
          members: { create: [this.human(actor, 0, now)] } }, include: roomInclude,
      });
      await recordTelemetry(tx, { name: 'MATCH_CREATED', roomId: room.id, playerId: actor.id, mode: 'PRIVATE', occurredAt: now });
      await recordTelemetry(tx, { name: 'MATCH_JOINED', roomId: room.id, playerId: actor.id, occurrenceId: room.members[0].id, mode: 'PRIVATE', occurredAt: now });
      return roomDto(room);
    });
  }

  join(actor: Actor, input: unknown, expectedRoomId?: string) {
    const code = typeof input === 'string' ? input.trim().toUpperCase() : '';
    if (code.length !== 6 || [...code].some((character) => !alphabet.includes(character))) {
      throw new BadRequestException({ code: 'INVALID_ROOM_CODE', message: 'Mã phòng không hợp lệ.' });
    }
    return this.write(async (tx, now) => {
      const found = await tx.multiplayerRoom.findUnique({ where: { code }, select: { id: true, mode: true } });
      if (!found || found.mode !== 'PRIVATE' || (expectedRoomId !== undefined && found.id !== expectedRoomId)) throw this.notFound();
      // Acquire any previous room first, before this target. Lobby writes are
      // serialized; gameplay touches only one room in its own transaction.
      const previous = await this.findCurrent(tx, actor.id);
      if (previous && previous.id !== found.id) await this.ensureAvailable(tx, actor.id, now);
      const room = await this.expireRoom(tx, await this.lockRoom(tx, found.id), now);
      if (room.members.some((seat) => seat.playerId === actor.id && seat.active)) return roomDto(room);
      this.requireWaiting(room);
      const slot = this.availableSlot(room);
      await tx.matchmakingEntry.deleteMany({ where: { playerId: actor.id, roomId: null } });
      const joined = await tx.multiplayerMember.create({ data: { roomId: room.id, ...this.human(actor, slot, now) } });
      await recordTelemetry(tx, { name: 'MATCH_JOINED', roomId: room.id, playerId: actor.id, occurrenceId: joined.id, mode: 'PRIVATE', occurredAt: now });
      return roomDto(await this.rosterChanged(tx, room.id));
    });
  }

  async leave(playerId: string, roomId: string) {
    const matchId = await this.write(async (tx, now) => {
      const room = await this.expireRoom(tx, await this.lockRoom(tx, roomId), now);
      const member = room.members.find((seat) => seat.playerId === playerId);
      if (!member || room.status === 'CLOSED') return null;
      if (room.status === 'ACTIVE') return room.matchId;
      this.requireWaiting(room);
      await tx.multiplayerMember.delete({ where: { id: member.id } });
      await this.rosterChanged(tx, room.id);
      return null;
    });
    if (matchId) await this.matches.abandon(playerId, matchId);
    return null;
  }

  ready(playerId: string, roomId: string, input: unknown) {
    if (typeof input !== 'boolean') throw new BadRequestException({ code: 'INVALID_READY', message: 'Trạng thái sẵn sàng không hợp lệ.' });
    return this.mutateWaiting(playerId, roomId, async (tx, room, member) => {
      if (!member.connected) throw new ConflictException({ code: 'ROOM_NOT_CONNECTED', message: 'Đang kết nối phòng.' });
      if (member.ready === input) return room;
      await tx.multiplayerMember.update({ where: { id: member.id }, data: { ready: input } });
      return this.bump(tx, room.id);
    });
  }

  addBot(playerId: string, roomId: string) {
    return this.mutateWaiting(playerId, roomId, async (tx, room, _member, now) => {
      this.requireHost(room, playerId);
      await tx.multiplayerMember.create({ data: { roomId, ...this.bot(this.availableSlot(room), now) } });
      return this.rosterChanged(tx, roomId);
    });
  }

  removeBot(playerId: string, roomId: string, id: string) {
    return this.mutateWaiting(playerId, roomId, async (tx, room) => {
      this.requireHost(room, playerId);
      const bot = room.members.find((seat) => seat.id === id && seat.isBot);
      if (!bot) throw new NotFoundException({ code: 'BOT_NOT_FOUND', message: 'Không tìm thấy bot trong phòng.' });
      await tx.multiplayerMember.delete({ where: { id: bot.id } });
      return this.rosterChanged(tx, roomId);
    });
  }

  start(playerId: string, roomId: string) {
    return this.write(async (tx, now) => {
      const room = await this.expireRoom(tx, await this.lockRoom(tx, roomId), now);
      this.requireMember(room, playerId);
      this.requireHost(room, playerId);
      if (room.matchId) return roomDto(room);
      this.requireWaiting(room);
      if (!canStartRoom(room.members)) throw new ConflictException({ code: 'ROOM_NOT_READY', message: 'Cần 2–4 người hoặc bot. Tất cả người chơi phải kết nối và sẵn sàng.' });
      return roomDto(await this.activate(tx, room, now));
    });
  }

  presence(playerId: string, roomId: string, connected: boolean) {
    return this.write(async (tx, now) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM multiplayer_rooms WHERE id = ${roomId} FOR UPDATE`;
      if (!locked.length) return null;
      const room = await this.expireRoom(tx, await this.findRoom(tx, roomId), now);
      const member = room.members.find(({ playerId: account }) => account === playerId);
      if (!member) return null;
      if (room.status !== 'WAITING' || member.connected === connected) return roomDto(room);
      await tx.multiplayerMember.update({ where: { id: member.id }, data: connected
        ? { connected: true, disconnectUntil: null }
        : { connected: false, ready: false, disconnectUntil: new Date(now.getTime() + lobbyDisconnectWindowMs) } });
      return roomDto(await this.bump(tx, room.id));
    });
  }

  /** Admin close of a room that has no match yet (WAITING or STARTING), under the lobby write lock and the room lock. */
  adminCloseRoom(roomId: string, audit: (tx: Tx, room: { id: string; code: string; status: string }) => Promise<void>) {
    return this.write(async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM multiplayer_rooms WHERE id = ${roomId} FOR UPDATE`;
      if (!rows.length) throw new NotFoundException({ code: 'MATCH_NOT_FOUND', message: 'Không tìm thấy phòng.' });
      const room = await this.findRoom(tx, roomId);
      if (room.matchId || (room.status !== 'WAITING' && room.status !== 'STARTING')) {
        throw new ConflictException({ code: 'MATCH_NOT_ACTIVE', message: 'Phòng đã bắt đầu trận hoặc đã đóng.' });
      }
      await tx.multiplayerMember.updateMany({ where: { roomId }, data: { active: false, connected: false, ready: false, disconnectUntil: null } });
      await tx.matchmakingEntry.deleteMany({ where: { roomId } });
      await tx.multiplayerRoom.update({ where: { id: roomId }, data: { status: 'CLOSED', revision: { increment: 1 } } });
      await audit(tx, { id: room.id, code: room.code, status: room.status });
      return { roomStatus: 'CLOSED' as const };
    });
  }

  quickStatus(playerId: string) {
    return this.queueStatus(this.db, playerId);
  }

  joinQueue(actor: Actor) {
    return this.write(async (tx, now) => {
      const room = await this.findCurrent(tx, actor.id);
      if (room?.mode === 'QUICK' && room.status === 'ACTIVE') return this.queueStatus(tx, actor.id);
      if (room) await this.ensureAvailable(tx, actor.id, now);
      const previous = await tx.matchmakingEntry.findUnique({ where: { playerId: actor.id } });
      if (previous?.roomId) await tx.matchmakingEntry.delete({ where: { playerId: actor.id } });
      if (!previous || previous.roomId) {
        await tx.matchmakingEntry.create({ data: { playerId: actor.id, displayName: actor.displayName, joinedAt: now } });
      }
      await this.allocate(tx, now);
      return this.queueStatus(tx, actor.id);
    });
  }

  cancelQueue(playerId: string) {
    return this.write(async (tx) => {
      await tx.matchmakingEntry.deleteMany({ where: { playerId, roomId: null } });
      return this.queueStatus(tx, playerId);
    });
  }

  async processDeadlines() {
    if (this.sweeping) return;
    this.sweeping = true;
    try {
      // Keep idle instances off the write lock; each mutation rechecks under lock.
      const now = this.now();
      const [hasQueueEntry, due] = await Promise.all([
        this.db.matchmakingEntry.findFirst({ where: { roomId: null }, select: { playerId: true } }),
        this.db.multiplayerRoom.findMany({ where: { status: 'WAITING', members: {
          some: { connected: false, isBot: false, disconnectUntil: { lte: now } },
        } }, select: { id: true }, take: 20 }),
      ]);
      if (hasQueueEntry || due.length) await this.write(async (tx, at) => {
        for (const room of due) await this.expireRoom(tx, await this.lockRoom(tx, room.id), at);
        if (hasQueueEntry) await this.allocate(tx, at);
      });
      this.warned = false;
    } catch (error) {
      if (!this.warned) this.logger.warn(`Multiplayer lobby sweep failed: ${error instanceof Error ? error.name : 'unknown'}`);
      this.warned = true;
    } finally {
      this.sweeping = false;
    }
  }

  private async allocate(tx: Tx, now: Date) {
    const entries = await tx.matchmakingEntry.findMany({ where: { roomId: null }, orderBy: [{ joinedAt: 'asc' }, { sequence: 'asc' }], take: 4 });
    const batch = selectQuickMatch(entries, now);
    if (!batch) return;
    const members: Prisma.MultiplayerMemberCreateWithoutRoomInput[] = batch.players.map(({ playerId, displayName }, slot) => ({
      ...this.human({ id: playerId, displayName }, slot, now), ready: true,
      disconnectUntil: new Date(now.getTime() + 45_000),
    }));
    if (batch.addBot) members.push(this.bot(1, now));
    const room = await tx.multiplayerRoom.create({
      data: { id: randomUUID(), code: await this.availableCode(tx), hostId: batch.players[0].playerId, status: 'STARTING', mode: 'QUICK',
        members: { create: members } }, include: roomInclude,
    });
    await recordTelemetry(tx, { name: 'MATCH_CREATED', roomId: room.id, mode: 'QUICK', occurredAt: now });
    for (const seat of room.members) {
      if (seat.playerId) await recordTelemetry(tx, { name: 'MATCH_JOINED', roomId: room.id, playerId: seat.playerId,
        occurrenceId: seat.id, mode: 'QUICK', occurredAt: now });
    }
    await this.activate(tx, room, now);
    await tx.matchmakingEntry.updateMany({ where: { playerId: { in: batch.players.map(({ playerId }) => playerId) }, roomId: null }, data: { roomId: room.id } });
  }

  private async queueStatus(db: Tx, playerId: string) {
    const entry = await db.matchmakingEntry.findUnique({ where: { playerId } });
    if (!entry) return { status: 'IDLE' as const, joinedAt: null, room: null };
    if (!entry.roomId) return { status: 'QUEUED' as const, joinedAt: entry.joinedAt.getTime(), room: null };
    const room = await db.multiplayerRoom.findUnique({ where: { id: entry.roomId }, include: roomInclude });
    if (!room || room.status === 'CLOSED' || !room.members.some((seat) => seat.playerId === playerId && seat.active)) {
      return { status: 'IDLE' as const, joinedAt: null, room: null };
    }
    return { status: 'MATCHED' as const, joinedAt: entry.joinedAt.getTime(), room: roomDto(room) };
  }

  private async activate(tx: Tx, room: Room, now: Date) {
    if (room.status !== 'STARTING') await tx.multiplayerRoom.update({ where: { id: room.id }, data: { status: 'STARTING' } });
    const match = await this.matches.createMatchRecord(tx, { id: room.id }, room.members, now);
    return tx.multiplayerRoom.update({ where: { id: room.id }, data: { status: 'ACTIVE', matchId: match.id, revision: { increment: 1 } }, include: roomInclude });
  }

  private mutateWaiting(playerId: string, roomId: string, change: (tx: Tx, room: Room, member: Room['members'][number], now: Date) => Promise<Room>) {
    return this.write(async (tx, now) => {
      const room = await this.expireRoom(tx, await this.lockRoom(tx, roomId), now);
      const member = this.requireMember(room, playerId);
      this.requireWaiting(room);
      return roomDto(await change(tx, room, member, now));
    });
  }

  private async expireRoom(tx: Tx, room: Room, now: Date) {
    if (room.status !== 'WAITING') return room;
    const expired = room.members.filter((seat) => !seat.isBot && !seat.connected && seat.disconnectUntil !== null && seat.disconnectUntil <= now);
    if (!expired.length) return room;
    await tx.multiplayerMember.deleteMany({ where: { id: { in: expired.map(({ id }) => id) } } });
    return this.rosterChanged(tx, room.id);
  }

  private async rosterChanged(tx: Tx, roomId: string) {
    const room = await this.findRoom(tx, roomId);
    const hostId = room.members.some((seat) => seat.playerId === room.hostId && !seat.isBot) ? room.hostId : nextHost(room.members);
    const status = hostId ? 'WAITING' : 'CLOSED';
    await tx.multiplayerMember.updateMany({ where: { roomId, ...(hostId ? { isBot: false } : {}) },
      data: hostId ? { ready: false } : { active: false } });
    return tx.multiplayerRoom.update({ where: { id: roomId }, data: { hostId, status, revision: { increment: 1 } }, include: roomInclude });
  }

  private bump(tx: Tx, id: string) {
    return tx.multiplayerRoom.update({ where: { id }, data: { revision: { increment: 1 } }, include: roomInclude });
  }

  private async findRoom(db: Tx, id: string) {
    const room = await db.multiplayerRoom.findUnique({ where: { id }, include: roomInclude });
    if (!room) throw this.notFound();
    return room;
  }

  private findCurrent(db: Tx, playerId: string) {
    return db.multiplayerRoom.findFirst({ where: { status: { in: ['WAITING', 'STARTING', 'ACTIVE'] },
      members: { some: { playerId, active: true } } }, include: roomInclude });
  }

  private async lockRoom(tx: Tx, id: string) {
    const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM multiplayer_rooms WHERE id = ${id} FOR UPDATE`;
    if (!rows.length) throw this.notFound();
    return this.findRoom(tx, id);
  }

  private async ensureAvailable(tx: Tx, playerId: string, now: Date) {
    const previous = await this.findCurrent(tx, playerId);
    if (!previous) return;
    const room = await this.expireRoom(tx, await this.lockRoom(tx, previous.id), now);
    if (room.status !== 'CLOSED' && room.members.some((seat) => seat.playerId === playerId && seat.active)) {
      throw new ConflictException({ code: 'ALREADY_IN_ROOM', roomId: room.id, message: 'Bạn đang ở một phòng khác.' });
    }
  }

  private requireMember(room: Room, playerId: string) {
    const member = room.members.find((seat) => seat.playerId === playerId);
    if (!member) throw this.notFound();
    return member;
  }

  private requireHost(room: Room, playerId: string) {
    if (room.hostId !== playerId) throw new ForbiddenException({ code: 'ROOM_HOST_ONLY', message: 'Chỉ chủ phòng có quyền thực hiện.' });
  }

  private requireWaiting(room: Room) {
    if (room.status !== 'WAITING') throw new ConflictException({ code: 'ROOM_NOT_WAITING', message: 'Phòng đã bắt đầu trận hoặc đã đóng.' });
  }

  private notFound() {
    return new NotFoundException({ code: 'ROOM_NOT_FOUND', message: 'Không tìm thấy phòng.' });
  }

  private availableSlot(room: Room) {
    const slot = [0, 1, 2, 3].find((candidate) => room.members.every((seat) => seat.slot !== candidate));
    if (slot === undefined) throw new ConflictException({ code: 'ROOM_FULL', message: 'Phòng đã đủ người.' });
    return slot;
  }

  private async availableCode(tx: Tx) {
    for (let attempt = 0; attempt < 12; attempt++) {
      const code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
      if (!await tx.multiplayerRoom.findUnique({ where: { code }, select: { id: true } })) return code;
    }
    throw new ConflictException({ code: 'ROOM_CODE_UNAVAILABLE', message: 'Chưa thể tạo mã phòng. Vui lòng thử lại.' });
  }

  private human({ id: playerId, displayName }: Actor, slot: number, now: Date) {
    return { id: randomUUID(), playerId, displayName, slot, isBot: false, ready: false, connected: false,
      disconnectUntil: new Date(now.getTime() + lobbyDisconnectWindowMs), joinedAt: now, active: true };
  }

  private bot(slot: number, now: Date) {
    return { id: randomUUID(), playerId: null, displayName: `Bot ${slot + 1}`, slot, isBot: true, ready: true,
      connected: true, disconnectUntil: null, joinedAt: now, active: true };
  }

  private now() { return this.options.now?.() ?? new Date(); }

  private write<T>(operation: (tx: Tx, now: Date) => Promise<T>) {
    return this.db.$transaction(async (tx) => {
      // One transaction lock serializes queue reservations and room membership
      // changes across instances. Gameplay serializes on its individual room.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(43100261)::text AS lock`;
      return operation(tx, this.now());
    });
  }
}
