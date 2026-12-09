import { useEffect, useRef, useState } from 'react';
import type { DiceType, GameCommand, GameEventBatch, GameSnapshot, RaceLength } from '@dice-rush/shared-types';
import { newRequestId, request, RequestError, type Requester } from './api';

type Session = { token?: string; snapshot: GameSnapshot };
export type MatchSource = { initial: GameSnapshot; endpoint: string; request: Requester };
type Update = { batches: GameEventBatch[]; snapshot?: GameSnapshot };
type Ack = { ok: boolean; version: number; code?: string };

export function isCommandAck(value: unknown): value is Ack {
  if (!value || typeof value !== 'object') return false;
  const { ok, version, code } = value as Partial<Ack>;
  return typeof ok === 'boolean' && typeof version === 'number' && Number.isSafeInteger(version)
    && version > 0 && (code === undefined || typeof code === 'string');
}
export type Intent = { type: 'ROLL_DICE'; diceType: DiceType; automatic?: true } |
  { type: 'CHOOSE_PATH'; selectionId: string; pathId: string };
export type VisualEvent = { key: string; event: GameEventBatch['events'][number] };

const errors: Record<string, string> = {
  STALE_STATE: 'Lượt chơi vừa thay đổi. Đang đồng bộ trạng thái.',
  DEADLINE_PASSED: 'Đã hết thời gian cho thao tác này.',
  INVALID_PATH: 'Nhánh này đã thay đổi. Hãy chọn lại nếu còn lượt.',
  SKILL_UNAVAILABLE: 'Lượt dùng xúc xắc kép đã hết.',
  INSUFFICIENT_DICE: 'Đã hết xúc xắc. Bạn có thể tiếp tục ở đúng ô này khi xúc xắc hồi lại.',
  NOT_YOUR_TURN: 'Hiện đang là lượt đối thủ.',
  INVALID_PHASE: 'Lượt chơi đã chuyển sang bước tiếp theo.',
  MATCH_ENDED: 'Trận đấu đã kết thúc.',
};

export function useMatch(source?: MatchSource, createDemo: Requester = request) {
  const endpoint = source?.endpoint ?? '/api/demo/matches';
  const fetchMatch = source?.request ?? request;
  const session = useRef<Session | null>(source ? { snapshot: source.initial } : null);
  const inCommand = useRef(false);
  const needsSnapshot = useRef(false);
  const pending = useRef<GameCommand | null>(null);
  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(source?.initial ?? null);
  const [visualEvents, setVisualEvents] = useState<VisualEvent[]>([]);
  const [animationEpoch, setAnimationEpoch] = useState(0);
  const [starting, setStarting] = useState(false);
  const [sending, setSending] = useState(false);
  const [awaitingVersion, setAwaitingVersion] = useState<number | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [message, setMessage] = useState('');
  const [online, setOnline] = useState(true);
  const [expired, setExpired] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const matchId = snapshot?.matchId;
  const finished = expired || snapshot?.state.phase === 'FINISHED' || snapshot?.state.phase === 'ABANDONED';

  function expire(message: string) {
    pending.current = null;
    setRetrying(false);
    setAwaitingVersion(null);
    needsSnapshot.current = false;
    setSyncing(false);
    setExpired(true);
    setMessage(message);
  }

  useEffect(() => {
    if (!matchId || !session.current || finished) return;
    const controller = new AbortController();
    const route = `${endpoint}/${encodeURIComponent(matchId)}`;
    let timer: ReturnType<typeof setTimeout>;

    function replace(next: GameSnapshot) {
      const current = session.current;
      if (!current || current.snapshot.matchId !== matchId || next.matchId !== matchId || next.version < current.snapshot.version) return;
      current.snapshot = next;
      needsSnapshot.current = false;
      setSyncing(false);
      setSnapshot(next);
      setAnimationEpoch((value) => value + 1);
      setVisualEvents([]);
    }

    async function poll() {
      const current = session.current;
      if (!current || current.snapshot.matchId !== matchId) return;
      try {
        if (needsSnapshot.current) {
          replace(await fetchMatch<GameSnapshot>(route, { signal: controller.signal }, current.token));
          if (!controller.signal.aborted && session.current === current) setOnline(true);
          return;
        }
        const { batches, snapshot: next } = await fetchMatch<Update>(`${route}/updates?afterVersion=${current.snapshot.version}`, { signal: controller.signal }, current.token);
        if (controller.signal.aborted || session.current !== current) return;
        if (next) {
          replace(next);
        } else {
          for (const batch of batches) {
            if (batch.matchId !== matchId || batch.version <= current.snapshot.version) continue;
            if (batch.version !== current.snapshot.version + 1) {
              needsSnapshot.current = true;
              setSyncing(true);
              replace(await fetchMatch<GameSnapshot>(route, { signal: controller.signal }, current.token));
              break;
            }
            current.snapshot = { ...current.snapshot, version: batch.version, state: batch.state };
            setSnapshot(current.snapshot);
            const entries = batch.events.map((event, index) => ({ key: `${batch.version}-${index}`, event }));
            setVisualEvents((previous) => [...previous, ...entries].slice(-120));
          }
        }
        setOnline(true);
      } catch (error) {
        if (!controller.signal.aborted) {
          setOnline(false);
          if (error instanceof RequestError) {
            if (error.status === 404) expire(error.message);
            else setMessage(error.message);
          }
        }
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(() => void poll(), 300);
      }
    }

    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [matchId, finished, endpoint, fetchMatch]);

  async function start(course: RaceLength = 'standard') {
    if (starting || inCommand.current) return;
    setStarting(true);
    setMessage('');
    try {
      const current = await createDemo<Session>('/api/demo/matches', { method: 'POST', body: JSON.stringify({ course }) });
      session.current = current;
      needsSnapshot.current = false;
      setSyncing(false);
      pending.current = null;
      setRetrying(false);
      setAwaitingVersion(null);
      setVisualEvents([]);
      setSnapshot(current.snapshot);
      setOnline(true);
      setExpired(false);
    } catch {
      setMessage('Không mở được trận. Hãy thử lại.');
    } finally {
      setStarting(false);
    }
  }

  async function send(intent?: Intent) {
    const current = session.current;
    if (!current || inCommand.current || needsSnapshot.current || expired) return;
    if (!pending.current) {
      if (!intent) return;
      const { matchId, roomId, version, state } = current.snapshot;
      pending.current = { ...intent, protocolVersion: 1, matchId, roomId, expectedVersion: version, turnNumber: state.turnNumber, requestId: newRequestId() };
    }
    inCommand.current = true;
    setSending(true);
    setMessage('');
    try {
      const ack = await fetchMatch<unknown>(`${endpoint}/${encodeURIComponent(current.snapshot.matchId)}/commands`, {
        method: 'POST',
        body: JSON.stringify(pending.current),
      }, current.token);
      if (!isCommandAck(ack)) throw new Error('Invalid command acknowledgement');
      pending.current = null;
      setRetrying(false);
      setAwaitingVersion(ack.version);
      if (!ack.ok) setMessage(errors[ack.code ?? ''] ?? 'Máy chủ đã từ chối thao tác.');
    } catch (error) {
      if (error instanceof RequestError && error.status === 404) {
        expire(error.message);
      } else {
        setRetrying(true);
        setMessage('Mất phản hồi. Gửi lại để xác nhận kết quả thao tác này.');
      }
    } finally {
      inCommand.current = false;
      setSending(false);
    }
  }

  const waiting = !expired && awaitingVersion !== null && (snapshot?.version ?? -1) < awaitingVersion;
  return { snapshot, visualEvents, animationEpoch, start, send, starting, sending: sending || waiting, retrying, message, online, syncing, finished, expired };
}
