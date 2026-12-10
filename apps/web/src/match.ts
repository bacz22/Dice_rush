import { useCallback, useEffect, useRef, useState } from 'react';
import type { DiceType, GameCommand, GameEventBatch, GameSnapshot, PveMode, RaceLength } from '@dice-rush/shared-types';
import { newRequestId, request, RequestError, type Requester } from './api';

type Session = { token?: string; snapshot: GameSnapshot };
export type MatchSource = { initial: GameSnapshot; endpoint: string; request: Requester; syncOnAction?: boolean };
type Update = { batches: GameEventBatch[]; snapshot?: GameSnapshot };
type Ack = { ok: boolean; version: number; code?: string; batches?: GameEventBatch[] };
type SyncControl = { refresh: () => void; postpone: () => void };

const MATCH_POLL_MS = 300;
const JOURNEY_IDLE_POLL_MS = 5_000;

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
  const syncOnAction = source?.syncOnAction === true;
  const session = useRef<Session | null>(source ? { snapshot: source.initial } : null);
  const syncControl = useRef<SyncControl>();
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

  const expire = useCallback((message: string) => {
    pending.current = null;
    setRetrying(false);
    setAwaitingVersion(null);
    needsSnapshot.current = false;
    setSyncing(false);
    setExpired(true);
    setMessage(message);
  }, []);

  const applyBatches = useCallback((current: Session, batches: readonly GameEventBatch[]) => {
    let next = current.snapshot;
    const entries: VisualEvent[] = [];
    for (const batch of batches) {
      if (!batch || !Number.isSafeInteger(batch.version)) return false;
      if (batch.matchId !== next.matchId || batch.roomId !== next.roomId || batch.version <= next.version) continue;
      if (batch.version !== next.version + 1 || batch.state?.version !== batch.version || !Array.isArray(batch.events)) return false;
      next = { ...next, version: batch.version, state: batch.state };
      entries.push(...batch.events.map((event, index) => ({ key: `${batch.version}-${index}`, event })));
    }
    if (next !== current.snapshot) {
      current.snapshot = next;
      setSnapshot(next);
      setVisualEvents((previous) => [...previous, ...entries].slice(-120));
    }
    return true;
  }, []);

  useEffect(() => {
    if (!matchId || !session.current || finished) return;
    const route = `${endpoint}/${encodeURIComponent(matchId)}`;
    const interval = syncOnAction ? JOURNEY_IDLE_POLL_MS : MATCH_POLL_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let reading: AbortController | undefined;
    let refreshPending = false;
    let disposed = false;
    const canRead = () => !disposed && (!syncOnAction || document.visibilityState !== 'hidden');

    function replace(current: Session, next: GameSnapshot) {
      const previous = current.snapshot;
      if (next.matchId !== previous.matchId || next.roomId !== previous.roomId || next.version < previous.version) return;
      needsSnapshot.current = false;
      setSyncing(false);
      if (next.version === previous.version) return;
      current.snapshot = next;
      setSnapshot(next);
      setAnimationEpoch((value) => value + 1);
      setVisualEvents([]);
    }

    function schedule() {
      clearTimeout(timer);
      if (!canRead()) return;
      timer = setTimeout(() => {
        if (syncOnAction && inCommand.current) schedule();
        else refresh();
      }, interval);
    }

    function refresh(afterCurrent = false) {
      if (!canRead()) return;
      clearTimeout(timer);
      if (reading) {
        refreshPending ||= afterCurrent;
        return;
      }
      void poll();
    }

    async function poll() {
      const current = session.current;
      if (!current || current.snapshot.matchId !== matchId) return;
      const controller = new AbortController();
      reading = controller;
      const isCurrent = () => !controller.signal.aborted && session.current === current;
      const loadSnapshot = async () => {
        const next = await fetchMatch<GameSnapshot>(route, { signal: controller.signal }, current.token);
        if (isCurrent()) replace(current, next);
      };
      try {
        if (needsSnapshot.current) await loadSnapshot();
        else {
          const { batches, snapshot: next } = await fetchMatch<Update>(`${route}/updates?afterVersion=${current.snapshot.version}`, { signal: controller.signal }, current.token);
          if (!isCurrent()) return;
          if (next) replace(current, next);
          else if (!applyBatches(current, batches)) {
            needsSnapshot.current = true;
            setSyncing(true);
            await loadSnapshot();
          }
        }
        if (isCurrent()) setOnline(true);
      } catch (error) {
        if (isCurrent()) {
          setOnline(false);
          if (error instanceof RequestError) {
            if (error.status === 404) expire(error.message);
            else setMessage(error.message);
          }
        }
      } finally {
        if (reading === controller) {
          reading = undefined;
          if (refreshPending && canRead()) {
            refreshPending = false;
            refresh();
          } else schedule();
        }
      }
    }

    function onVisible() {
      if (!canRead()) {
        clearTimeout(timer);
        reading?.abort();
        reading = undefined;
        refreshPending = false;
      } else refresh();
    }
    const onReturn = () => refresh();
    const onPageShow = (event: PageTransitionEvent) => { if (event.persisted) refresh(); };
    const control = { refresh: () => refresh(true), postpone: schedule };
    if (syncOnAction) {
      syncControl.current = control;
      document.addEventListener('visibilitychange', onVisible);
      window.addEventListener('focus', onReturn);
      window.addEventListener('online', onReturn);
      window.addEventListener('pageshow', onPageShow);
      // Opening a journey already supplied its current snapshot.
      schedule();
    } else refresh();
    return () => {
      disposed = true;
      reading?.abort();
      clearTimeout(timer);
      if (syncControl.current === control) syncControl.current = undefined;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onReturn);
      window.removeEventListener('online', onReturn);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [matchId, finished, endpoint, fetchMatch, syncOnAction, applyBatches, expire]);

  async function start(course: RaceLength = 'standard', mode: PveMode = 'solo') {
    if (starting || inCommand.current) return;
    setStarting(true);
    setMessage('');
    try {
      const options = mode === 'chaos' ? { course: 'expedition', mode } : { course };
      const current = await createDemo<Session>('/api/demo/matches', { method: 'POST', body: JSON.stringify(options) });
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
      if (session.current !== current) return;
      if (syncOnAction && ack.ok && Array.isArray(ack.batches)) applyBatches(current, ack.batches);
      pending.current = null;
      setRetrying(false);
      setAwaitingVersion(ack.version);
      if (!ack.ok) setMessage(errors[ack.code ?? ''] ?? 'Máy chủ đã từ chối thao tác.');
      if (syncOnAction) {
        setOnline(true);
        if (ack.version > current.snapshot.version || ack.code === 'STALE_STATE') syncControl.current?.refresh();
        else syncControl.current?.postpone();
      }
    } catch (error) {
      if (error instanceof RequestError && error.status === 404) {
        expire(error.message);
      } else {
        setRetrying(true);
        setMessage('Mất phản hồi. Gửi lại để xác nhận kết quả thao tác này.');
        if (syncOnAction) syncControl.current?.refresh();
      }
    } finally {
      inCommand.current = false;
      setSending(false);
    }
  }

  const waiting = !expired && awaitingVersion !== null && (snapshot?.version ?? -1) < awaitingVersion;
  return { snapshot, visualEvents, animationEpoch, start, send, starting, sending: sending || waiting, retrying, message, online, syncing, finished, expired };
}
