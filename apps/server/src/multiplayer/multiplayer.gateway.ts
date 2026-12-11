import { HttpException, Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';
import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import { AuthService } from '../account/auth.service';
import { MultiplayerLobbyService } from './lobby/multiplayer-lobby.service';
import { MultiplayerMatchService } from './match/multiplayer-match.service';

type Subscription = { roomId: string; roomRevision: number; matchId: string | null; version: number };
type Ack = (payload: unknown) => void;
const validId = (id: unknown): id is string => typeof id === 'string' && id.length > 0 && id.length <= 128;
const channel = (roomId: string) => `multiplayer:${roomId}`;
const noop = () => undefined;

function errorCode(error: unknown) {
  if (error instanceof HttpException) {
    const body = error.getResponse();
    if (body && typeof body === 'object' && 'code' in body && typeof body.code === 'string') return body.code;
    if (error.getStatus() === 401) return 'UNAUTHORIZED';
    if (error.getStatus() === 403 || error.getStatus() === 404) return 'FORBIDDEN';
    if (error.getStatus() < 500) return 'INVALID_PAYLOAD';
  }
  return 'TEMPORARILY_UNAVAILABLE';
}

@Injectable()
export class MultiplayerGateway implements OnModuleDestroy {
  private io?: Server;
  private timer?: NodeJS.Timeout;
  private redis: Redis[] = [];
  private refreshing = false;
  private readonly logger = new Logger(MultiplayerGateway.name);

  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(MultiplayerLobbyService) private readonly lobby: MultiplayerLobbyService,
    @Inject(MultiplayerMatchService) private readonly matches: MultiplayerMatchService,
  ) {}

  async attach(http: HttpServer) {
    const io = new Server(http, { path: '/socket.io', maxHttpBufferSize: 16_384, serveClient: false });
    this.io = io;
    await this.configureAdapter(io);
    io.use(async (socket, next) => {
      try {
        const profile = await this.authorize(socket);
        socket.data.playerId = profile.id;
        socket.data.validatedAt = Date.now();
        next();
      } catch {
        next(new Error('UNAUTHORIZED'));
      }
    });
    io.on('connection', (socket) => this.connect(socket));
    this.timer = setInterval(() => void this.refresh(), 250);
    this.timer.unref();
  }

  private async configureAdapter(io: Server) {
    const source = process.env.REDIS_URL ?? 'redis://127.0.0.1:6379';
    const pub = new Redis(source, { lazyConnect: true, connectTimeout: 600, commandTimeout: 600, retryStrategy: () => 800 });
    const sub = pub.duplicate();
    for (const client of [pub, sub]) client.on('error', noop);
    try {
      await Promise.all([pub.connect(), sub.connect()]);
      this.redis = [pub, sub];
      io.adapter(createAdapter(pub, sub, { requestsTimeout: 1200 }));
    } catch {
      pub.disconnect();
      sub.disconnect();
      if (process.env.MULTIPLAYER_REQUIRE_REDIS === '1') throw new Error('Multiplayer Redis adapter unavailable');
      this.logger.warn('Redis adapter unavailable. Multiplayer sockets are limited to one server instance.');
    }
  }

  private authorize(socket: Socket) {
    const token: unknown = socket.handshake.auth?.accessToken;
    return this.auth.requirePlayer(typeof token === 'string' ? `Bearer ${token}` : undefined);
  }

  private connect(socket: Socket) {
    const handle = (name: string, operation: (input: Record<string, unknown>, playerId: string) => Promise<unknown>) => {
      socket.on(name, async (input: unknown, callback?: Ack) => {
        const respond = typeof callback === 'function' ? callback : noop;
        if (!input || typeof input !== 'object' || Array.isArray(input)) return respond({ ok: false, code: 'INVALID_PAYLOAD' });
        try {
          const player = await this.authorize(socket);
          socket.data.validatedAt = Date.now();
          respond(await operation(input as Record<string, unknown>, player.id));
        } catch (error) {
          const code = errorCode(error);
          this.logger.debug(`${name} rejected: ${code}`);
          respond({ ok: false, code });
        }
      });
    };
    handle('room:join', (input, playerId) => this.subscribe(socket, playerId, input.roomId));
    handle('game:reconnect', (input, playerId) => this.subscribe(socket, playerId, input.roomId, input.matchId));
    handle('game:command', async (input, playerId) => {
      const current = this.subscription(socket);
      if (!current || !validId(input.matchId) || input.matchId !== current.matchId || input.roomId !== current.roomId) {
        return { ok: false, code: 'FORBIDDEN', requestId: input.requestId, version: current?.version ?? 0 };
      }
      const { ack } = await this.matches.command(playerId, input.matchId, input);
      void this.refresh();
      return ack;
    });
    handle('game:abandon', async (input, playerId) => {
      const current = this.subscription(socket);
      if (!current || !validId(input.matchId) || input.matchId !== current.matchId || input.roomId !== current.roomId) return { ok: false, code: 'FORBIDDEN' };
      const outcome = await this.matches.abandon(playerId, input.matchId);
      void this.refresh();
      return { ok: true, snapshot: outcome.snapshot };
    });
    socket.on('disconnect', () => {
      const current = this.subscription(socket);
      if (current) void this.trackDisconnect(socket, current).catch(() => this.logger.debug('Could not record disconnected multiplayer socket.'));
    });
  }

  private subscription(socket: Socket): Subscription | undefined {
    return socket.data.subscription as Subscription | undefined;
  }

  private async subscribe(socket: Socket, playerId: string, id: unknown, matchId?: unknown) {
    if (!validId(id)) return { ok: false, code: 'INVALID_PAYLOAD' };
    let room = await this.lobby.getRoom(playerId, id);
    if (matchId !== undefined && matchId !== room.matchId) return { ok: false, code: 'FORBIDDEN' };
    const previous = this.subscription(socket);
    if (previous && previous.roomId !== id) {
      await socket.leave(channel(previous.roomId));
      await this.trackDisconnect(socket, previous);
    }
    const view: Subscription = { roomId: id, roomRevision: room.revision, matchId: room.matchId, version: 0 };
    socket.data.subscription = view;
    await socket.join(channel(id));
    try {
      if (room.status === 'WAITING') {
        const joined = await this.lobby.presence(playerId, id, true);
        if (!joined) {
          if (this.subscription(socket) === view) socket.data.subscription = undefined;
          await socket.leave(channel(id));
          return { ok: false, code: 'ROOM_NOT_FOUND' };
        }
        room = joined;
      }
      const session = room.matchId ? await this.matches.reconnect(playerId, room.matchId) : null;
      view.roomRevision = room.revision;
      view.matchId = room.matchId;
      view.version = session?.snapshot.version ?? 0;
      return { ok: true, room, snapshot: session?.snapshot, playerId: session?.playerId ?? room.members.find((member) => member.playerId === playerId)?.id };
    } finally {
      if (!socket.connected) await this.trackDisconnect(socket, view);
    }
  }

  private async trackDisconnect(socket: Socket, view: Subscription, excluding = new Set([socket.id])) {
    if (!this.io) return;
    const playerId = socket.data.playerId as string;
    const siblings = await this.io.in(channel(view.roomId)).fetchSockets();
    if (siblings.some((peer) => !excluding.has(peer.id) && peer.data.playerId === playerId)) return;
    const room = await this.lobby.getRoom(playerId, view.roomId);
    if (room.status === 'ACTIVE' && room.matchId) await this.matches.disconnect(playerId, room.matchId);
    else if (room.status === 'WAITING') await this.lobby.presence(playerId, room.id, false);
  }

  private async refresh() {
    if (this.refreshing || !this.io) return;
    this.refreshing = true;
    try {
      await Promise.all([...this.io.sockets.sockets.values()].map((socket) => this.refreshSocket(socket)));
    } finally {
      this.refreshing = false;
    }
  }

  private async refreshSocket(socket: Socket) {
    const view = this.subscription(socket);
    if (!view) return;
    const playerId = socket.data.playerId as string;
    try {
      if (Date.now() - Number(socket.data.validatedAt) >= 10_000) {
        await this.authorize(socket);
        socket.data.validatedAt = Date.now();
      }
      const room = await this.lobby.getRoom(playerId, view.roomId);
      if (this.subscription(socket) !== view || !socket.connected) return;
      if (room.revision !== view.roomRevision) {
        socket.emit('room:state', room);
        view.roomRevision = room.revision;
      }
      if (!room.matchId) return;
      if (view.matchId !== room.matchId) {
        const session = await this.matches.reconnect(playerId, room.matchId);
        if (this.subscription(socket) !== view || !socket.connected) return;
        view.matchId = room.matchId;
        view.version = session.snapshot.version;
        socket.emit('game:start', session.snapshot);
        return;
      }
      const update = await this.matches.updates(playerId, room.matchId, view.version);
      if (this.subscription(socket) !== view || !socket.connected) return;
      if (update.snapshot) {
        view.version = update.snapshot.version;
        socket.emit('game:snapshot', update.snapshot);
      } else {
        for (const batch of update.batches) {
          if (batch.version <= view.version) continue;
          socket.emit('game:event', batch);
          view.version = batch.version;
        }
      }
    } catch (error) {
      const code = errorCode(error);
      if (code === 'UNAUTHORIZED' || code === 'ACCOUNT_BANNED') {
        socket.emit('auth:expired');
        socket.disconnect(true);
      } else if (code === 'FORBIDDEN' || code === 'ROOM_NOT_FOUND') {
        socket.emit('room:closed', { roomId: view.roomId });
        await socket.leave(channel(view.roomId));
        if (this.subscription(socket) === view) socket.data.subscription = undefined;
      }
    }
  }

  /** Admin room close: notify every socket in the room channel and stop serving that room to them. */
  async closeRoom(roomId: string) {
    const io = this.io;
    if (!io) return;
    io.in(channel(roomId)).emit('room:closed', { roomId });
    for (const socket of io.sockets.sockets.values()) {
      if (this.subscription(socket)?.roomId === roomId) socket.data.subscription = undefined;
    }
    io.in(channel(roomId)).socketsLeave(channel(roomId));
  }

  /**
   * Admin ban: expire and disconnect every socket of the player. Local sockets go first; other instances are reached
   * through the adapter. Returns false when the cross-instance step failed (local sockets are still disconnected).
   */
  async disconnectPlayer(playerId: string): Promise<boolean> {
    const io = this.io;
    if (!io) return true;
    const handled = new Set<string>();
    for (const socket of io.sockets.sockets.values()) {
      if (socket.data.playerId !== playerId) continue;
      handled.add(socket.id);
      socket.emit('auth:expired');
      socket.disconnect(true);
    }
    try {
      for (const socket of await io.fetchSockets()) {
        if (handled.has(socket.id) || socket.data.playerId !== playerId) continue;
        socket.emit('auth:expired');
        socket.disconnect(true);
      }
      return true;
    } catch (error) {
      this.logger.warn(`Could not disconnect remote sockets of a banned player (${error instanceof Error ? error.name : 'unknown'})`);
      return false;
    }
  }

  async onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    const io = this.io;
    if (io) {
      const sockets = [...io.sockets.sockets.values()];
      const closingIds = new Set(sockets.map((socket) => socket.id));
      const seen = new Set<string>();
      await Promise.allSettled(sockets.flatMap((socket) => {
        const view = this.subscription(socket);
        const key = `${view?.roomId}:${socket.data.playerId}`;
        if (!view || seen.has(key)) return [];
        seen.add(key);
        return [this.trackDisconnect(socket, view, closingIds)];
      }));
      this.io = undefined;
      // close() ends local transports. A broadcast disconnect would also evict peers on other instances.
      await io.close();
    }
    // The adapter queues unsubscribe commands when it closes. Let Redis acknowledge them before teardown.
    await Promise.all(this.redis.splice(0).map((client) => client.quit().catch(() => client.disconnect())));
  }
}
