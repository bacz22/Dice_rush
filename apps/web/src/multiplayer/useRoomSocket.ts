import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { GameCommand, GameEventBatch, GameSnapshot } from '@dice-rush/shared-types';
import { newRequestId } from '../api';
import { isCommandAck, type Intent, type VisualEvent } from '../match';
import { multiplayerError, type Room, type RoomAck } from './types';
import { batchDisposition, shouldReplaceSnapshot } from './versions';

type TokenSource = { accessToken: () => string | undefined; refreshAccessToken: () => Promise<string | undefined> };
type SnapshotRequest = { matchId?: string; minimumVersion?: number };
type AbandonAck = { ok: true; snapshot?: GameSnapshot } | { ok: false; code?: string };

const acknowledgmentTimeout = 5000;
const isSessionError = (code?: string) => code === 'UNAUTHORIZED' || code === 'AUTH_EXPIRED' || code === 'SESSION_EXPIRED';

function resultCode(ack: unknown) {
  if (!ack || typeof ack !== 'object' || !('code' in ack) || typeof ack.code !== 'string') return undefined;
  return ack.code;
}

export function useRoomSocket(roomId: string, tokens: TokenSource, onRoom: (room: Room) => void, onClosed: () => void) {
  const { accessToken, refreshAccessToken } = tokens;
  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const [playerId, setPlayerId] = useState<string>();
  const [visualEvents, setVisualEvents] = useState<VisualEvent[]>([]);
  const [animationEpoch, setAnimationEpoch] = useState(0);
  const [online, setOnline] = useState(false);
  const [syncing, setSyncing] = useState(true);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [awaitedVersion, setAwaitedVersion] = useState(0);
  const current = useRef<GameSnapshot | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const needsSync = useRef(true);
  const pending = useRef<GameCommand | null>(null);
  const savingRef = useRef(false);
  const requestSync = useRef<(request?: SnapshotRequest) => void>(() => {});
  const recoverAuth = useRef<() => void>(() => {});

  useEffect(() => {
    let disposed = false;
    let subscribed = false;
    let synchronizing = false;
    let recovering = false;
    let refreshAttempted = false;
    let generation = 0;
    let wantedMatch: string | undefined;
    let wantedVersion = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const socket = io({ autoConnect: false, auth: (done) => done({ accessToken: accessToken() }) });
    socketRef.current = socket;

    function replace(incoming: GameSnapshot) {
      if (incoming.roomId !== roomId || !shouldReplaceSnapshot(current.current, incoming)) return;
      current.current = incoming;
      setSnapshot(incoming);
      setVisualEvents([]);
      setAnimationEpoch((value) => value + 1);
    }

    function disconnected() {
      generation++;
      subscribed = false;
      synchronizing = false;
      needsSync.current = true;
      setOnline(false);
      setSyncing(true);
      clearTimeout(retry);
    }

    async function reauthenticate() {
      if (disposed || recovering) return;
      if (refreshAttempted) {
        setMessage('Không thể xác thực kết nối vào phòng. Hãy thử tải lại trang.');
        return;
      }
      recovering = true;
      refreshAttempted = true;
      socket.disconnect();
      disconnected();
      try {
        const token = await refreshAccessToken();
        if (disposed) return;
        if (token) socket.connect();
        else setMessage('Phiên đăng nhập đã hết. Hãy đăng nhập lại.');
      } catch {
        if (!disposed) setMessage('Không thể khôi phục phiên. Hãy thử tải lại trang.');
      } finally {
        recovering = false;
      }
    }
    recoverAuth.current = () => void reauthenticate();

    async function synchronize({ matchId, minimumVersion = 0 }: SnapshotRequest = {}) {
      if (disposed) return;
      wantedMatch = matchId ?? current.current?.matchId ?? wantedMatch;
      wantedVersion = Math.max(wantedVersion, minimumVersion);
      needsSync.current = true;
      setSyncing(true);
      if (!socket.connected || synchronizing) return;
      clearTimeout(retry);
      synchronizing = true;
      const activeGeneration = generation;
      let tryAgain = true;
      try {
        const ack: RoomAck = subscribed && wantedMatch
          ? await socket.timeout(acknowledgmentTimeout).emitWithAck('game:reconnect', { roomId, matchId: wantedMatch })
          : await socket.timeout(acknowledgmentTimeout).emitWithAck('room:join', { roomId });
        if (disposed || generation !== activeGeneration) return;
        if (!ack?.ok || !ack.room || ack.room.id !== roomId) {
          const code = resultCode(ack);
          if (isSessionError(code)) {
            tryAgain = false;
            void reauthenticate();
            return;
          }
          if (code) {
            tryAgain = false;
            setMessage(multiplayerError(code) ?? 'Không thể tham gia phiên phòng này.');
          }
          return;
        }
        subscribed = true;
        onRoom(ack.room);
        if (ack.playerId) setPlayerId(ack.playerId);
        if (ack.snapshot) replace(ack.snapshot);
        const latest = current.current;
        if (wantedMatch && (!latest || latest.matchId !== wantedMatch || latest.version < wantedVersion)) return;
        if (ack.room.matchId && !latest) {
          wantedMatch = ack.room.matchId;
          return;
        }
        wantedVersion = 0;
        needsSync.current = false;
        setSyncing(false);
        setOnline(true);
        setMessage('');
        tryAgain = false;
      } catch {
        if (!disposed && generation === activeGeneration) setMessage('Đang kết nối lại với phòng…');
      } finally {
        if (!disposed && generation === activeGeneration) {
          synchronizing = false;
          if (tryAgain && socket.connected) retry = setTimeout(() => void synchronize(), 650);
        }
      }
    }
    requestSync.current = (options) => void synchronize(options);

    socket.on('connect', () => {
      refreshAttempted = false;
      void synchronize();
    });
    socket.on('disconnect', disconnected);
    socket.on('auth:expired', () => void reauthenticate());
    socket.on('room:closed', (notice: { roomId: string }) => { if (notice?.roomId === roomId) onClosed(); });
    socket.on('connect_error', () => {
      setOnline(false);
      if (!socket.active) void reauthenticate();
    });
    socket.on('room:state', (room: Room) => {
      if (room?.id !== roomId) return;
      onRoom(room);
      if (room.matchId && !current.current) void synchronize({ matchId: room.matchId });
    });
    socket.on('game:start', (next: GameSnapshot) => {
      if (next.version > (current.current?.version ?? 0)) replace(next);
    });
    socket.on('game:snapshot', (next: GameSnapshot) => replace(next));
    socket.on('game:event', (batch: GameEventBatch) => {
      if (batch?.roomId !== roomId) return;
      const disposition = batchDisposition(current.current, batch);
      if (disposition === 'ignore') return;
      if (disposition === 'gap') {
        void synchronize({ matchId: batch.matchId, minimumVersion: batch.version });
        return;
      }
      if (!current.current) return;
      const incoming = { ...current.current, version: batch.version, state: batch.state };
      current.current = incoming;
      setSnapshot(incoming);
      const events = batch.events.map((event, index) => ({ key: `${batch.version}-${index}`, event }));
      setVisualEvents((previous) => [...previous, ...events].slice(-120));
    });
    socket.connect();
    return () => {
      disposed = true;
      clearTimeout(retry);
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [roomId, accessToken, refreshAccessToken, onRoom, onClosed]);

  useEffect(() => {
    if (!online || !awaitedVersion || (snapshot?.version ?? 0) >= awaitedVersion) return;
    const timer = setTimeout(() => requestSync.current({ minimumVersion: awaitedVersion }), 350);
    return () => clearTimeout(timer);
  }, [awaitedVersion, online, snapshot?.version]);

  async function send(intent?: Intent) {
    const socket = socketRef.current;
    const active = current.current;
    if (!socket?.connected || !active || savingRef.current || needsSync.current) return;
    if (!pending.current) {
      if (!intent) return;
      pending.current = { ...intent, protocolVersion: 1, roomId, matchId: active.matchId,
        turnNumber: active.state.turnNumber, expectedVersion: active.version, requestId: newRequestId() };
    }
    savingRef.current = true;
    setSaving(true);
    setMessage('');
    try {
      const ack: unknown = await socket.timeout(acknowledgmentTimeout).emitWithAck('game:command', pending.current);
      const code = resultCode(ack);
      if (isSessionError(code)) {
        setRetrying(true);
        recoverAuth.current();
        return;
      }
      if (!isCommandAck(ack)) throw new Error('Invalid game acknowledgment');
      pending.current = null;
      setRetrying(false);
      setAwaitedVersion(ack.version);
      if (!ack.ok) setMessage(multiplayerError(ack.code) ?? 'Máy chủ từ chối thao tác.');
    } catch {
      setRetrying(true);
      setMessage('Chưa nhận được xác nhận. Có thể gửi lại cùng thao tác.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function abandon() {
    const socket = socketRef.current;
    const active = current.current;
    if (!socket?.connected || !active || savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    try {
      const ack: AbandonAck = await socket.timeout(acknowledgmentTimeout).emitWithAck('game:abandon', { roomId, matchId: active.matchId });
      if (ack?.ok) return true;
      if (isSessionError(resultCode(ack))) recoverAuth.current();
      setMessage(multiplayerError(resultCode(ack)) ?? 'Chưa thể rời trận. Hãy thử lại.');
      return false;
    } catch {
      setMessage('Chưa xác nhận được thao tác rời trận.');
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return {
    snapshot, playerId, visualEvents, animationEpoch, send, abandon,
    sending: saving || (snapshot?.version ?? 0) < awaitedVersion, retrying, message, online, syncing,
    finished: snapshot?.state.phase === 'FINISHED' || snapshot?.state.phase === 'ABANDONED',
  };
}
