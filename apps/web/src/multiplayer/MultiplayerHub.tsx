import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';
import { Dice, RaceView } from '../GameView';
import type { RaceGold } from '../board-media/RaceReward';
import { errorMessage, RequestError } from '../api';
import { MAIN_LOBBY_PATH } from '../routes';
import { isPlainLink } from '../lobby-preview/ModeTransition';
import { HubDialog } from '../adventure/HubDialog';
import { HubIcon } from '../adventure/HubMenu';
import { InventoryDialog } from '../adventure/InventoryDialog';
import type { useAccount } from '../adventure/useAccount';
import { useInventory } from '../adventure/useInventory';
import type { Profile } from '../adventure/types';
import { useRoomSocket } from './useRoomSocket';
import { multiplayerError, pawnColors, type Queue, type Room } from './types';
import { shouldReplaceRoom } from './versions';
import soloArt from './pvp-solo.webp';
import duoArt from './pvp-duo.webp';
import '../adventure/adventure.css';
import '../adventure/hub-back.css';
import './multiplayer.css';

const rooms = '/api/v1/rooms';
const matchmaking = '/api/v1/matchmaking';
const idle: Queue = { status: 'IDLE', joinedAt: null, room: null };
type Account = ReturnType<typeof useAccount>;

function describe(error: unknown) {
  return error instanceof RequestError ? multiplayerError(error.code) ?? errorMessage(error) : errorMessage(error);
}

type LobbyNavigation = { blocked: boolean; onBack: () => void };

function Frame({ children, syncingMatch = false, blocked, onBack }: LobbyNavigation & {
  children: ReactNode; syncingMatch?: boolean;
}) {
  const brand = <><Dice /><span>DICE<span>RUSH</span></span></>;
  const back = useRef<HTMLAnchorElement>(null);

  useLayoutEffect(() => {
    if (blocked || syncingMatch) return;
    const frame = window.requestAnimationFrame(() => back.current?.focus({ preventScroll: true }));
    return () => window.cancelAnimationFrame(frame);
  }, [blocked, syncingMatch]);

  function navigateBack(event: MouseEvent<HTMLAnchorElement>) {
    if (!isPlainLink(event)) return;
    event.preventDefault();
    onBack();
  }

  return <div className="app-shell mp-shell" data-testid="pvp-lobby">
    <header className="topbar hub-topbar">
      {syncingMatch ? <span className="wordmark">{brand}</span> : <a href={MAIN_LOBBY_PATH} className="wordmark" aria-label="Dice Rush, về sảnh" onClick={navigateBack}>{brand}</a>}
      {!syncingMatch && <a ref={back} className="quiet mp-room-back" href={MAIN_LOBBY_PATH} data-testid="pvp-back" onClick={navigateBack}>Về sảnh</a>}
    </header>
    <main className="mp-main">{children}</main>
  </div>;
}

export default function MultiplayerHub({ account, profile, blocked, onReady, onBack }: LobbyNavigation & { account: Account; profile: Profile; onReady: () => void }) {
  const [room, setRoom] = useState<Room | null>(null);
  const [queue, setQueue] = useState<Queue>(idle);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [roomFailure, setRoomFailure] = useState('');
  const [code, setCode] = useState('');
  const [panel, setPanel] = useState<'inventory' | 'rooms' | null>(null);
  const [now, setNow] = useState(Date.now);
  const busyRef = useRef(false);
  const queueGeneration = useRef(0);
  const back = useRef<HTMLAnchorElement>(null);
  const inventoryTab = useRef<HTMLButtonElement>(null);
  const roomsTab = useRef<HTMLButtonElement>(null);
  const { authorized } = account;
  const inventory = useInventory(authorized, profile.id);
  const hasRoom = room !== null;

  useLayoutEffect(() => { onReady(); }, [onReady]);

  useLayoutEffect(() => {
    if (blocked || hasRoom) return;
    const frame = window.requestAnimationFrame(() => back.current?.focus({ preventScroll: true }));
    return () => window.cancelAnimationFrame(frame);
  }, [blocked, hasRoom]);

  const restore = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setFailure('');
    try {
      const [existing, waiting] = await Promise.all([authorized<Room | null>(`${rooms}/current`, { signal }), authorized<Queue>(matchmaking, { signal })]);
      if (signal?.aborted) return;
      setRoom(existing ?? waiting.room);
      setQueue(waiting);
    } catch (error) {
      if (!signal?.aborted) setFailure(describe(error));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [authorized]);

  useEffect(() => {
    const controller = new AbortController();
    void restore(controller.signal);
    return () => controller.abort();
  }, [restore]);

  useEffect(() => {
    if (room || queue.status !== 'QUEUED') return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        if (!busyRef.current) {
          const generation = queueGeneration.current;
          const result = await authorized<Queue>(matchmaking, { signal: controller.signal });
          if (controller.signal.aborted || busyRef.current || generation !== queueGeneration.current) return;
          setQueue(result);
          if (result.room) setRoom(result.room);
        }
      } catch (error) {
        if (!controller.signal.aborted) setFailure(describe(error));
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(() => void poll(), 850);
      }
    }
    void poll();
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => { controller.abort(); clearTimeout(timer); clearInterval(clock); };
  }, [room?.id, queue.status, authorized]);

  const acceptRoom = useCallback((next: Room) => setRoom((current) => current && shouldReplaceRoom(current, next) ? next : current), []);
  const exitRoom = useCallback(() => {
    setRoom(null);
    setQueue(idle);
    setFailure('');
    setPanel(null);
  }, []);

  async function run(action: () => Promise<void>, reportFailure = setFailure) {
    if (busyRef.current) return;
    busyRef.current = true;
    queueGeneration.current++;
    setBusy(true);
    reportFailure('');
    try { await action(); }
    catch (error) { reportFailure(describe(error)); }
    finally { busyRef.current = false; setBusy(false); }
  }

  if (room) return <RoomSession key={room.id} room={room} profile={profile} account={account} onRoom={acceptRoom} onExit={exitRoom}
    blocked={blocked} onBack={onBack} />;

  const queueBusy = queue.status === 'QUEUED';
  const elapsed = queue.joinedAt === null ? 0 : Math.max(0, Math.floor((now - queue.joinedAt) / 1000));
  const unavailable = busy || loading;

  function enterRoom(next: Room) {
    setPanel(null);
    setCode('');
    setRoom(next);
  }

  function closePanel() {
    const trigger = panel === 'inventory' ? inventoryTab : roomsTab;
    setPanel(null);
    window.requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  }

  function create() {
    void run(async () => enterRoom(await authorized<Room>(rooms, { method: 'POST', body: '{}' })), setRoomFailure);
  }

  function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!code.trim()) return;
    void run(async () => enterRoom(await authorized<Room>(`${rooms}/join`, {
      method: 'POST', body: JSON.stringify({ code: code.trim().toUpperCase() }),
    })), setRoomFailure);
  }

  function updateQueue(action: 'join' | 'cancel') {
    void run(async () => {
      const next = await authorized<Queue>(`${matchmaking}/${action}`, { method: 'POST', body: '{}' });
      setNow(Date.now());
      setQueue(next);
      if (next.room) setRoom(next.room);
    });
  }

  return <div className="pvp-hub" data-testid="pvp-lobby">
    <header className="pvp-hub-header">
      <a className="hub-back" href={MAIN_LOBBY_PATH} ref={back} aria-label="Về sảnh" data-testid="pvp-back"
        data-orientation-focus="" onClick={(event) => {
          if (!isPlainLink(event)) return;
          event.preventDefault();
          onBack();
        }}><span aria-hidden="true">←</span></a>
      <span className="wordmark pvp-wordmark"><Dice /><span>DICE<span>RUSH</span></span></span>
      <div className="pvp-hub-tools" role="group" aria-label="Tiện ích PvP">
        <button type="button" ref={inventoryTab} data-testid="pvp-tab-inventory" aria-haspopup="dialog"
          aria-expanded={panel === 'inventory'} onClick={() => setPanel('inventory')}><HubIcon name="collection" />Túi đồ</button>
        <button type="button" ref={roomsTab} data-testid="pvp-tab-rooms" aria-haspopup="dialog"
          aria-expanded={panel === 'rooms'} disabled={unavailable || queueBusy} onClick={() => {
            setRoomFailure('');
            setPanel('rooms');
          }}><HubIcon name="multiplayer" />Tạo phòng</button>
      </div>
    </header>
    <main className="pvp-hub-main">
      <h1>PvP</h1>
      <div className="pvp-mode-grid">
        <section className="pvp-mode pvp-mode-solo" data-testid="pvp-mode-solo" aria-labelledby="pvp-solo-title">
          <img src={soloArt} alt="" draggable={false} />
          {queueBusy && <p className="pvp-mode-waiting" data-testid="mp-status" role="status">Đang tìm trận · {elapsed}s</p>}
          <div className="pvp-mode-info">
            <div><h2 id="pvp-solo-title">Solo</h2><p>Đua cá nhân · 2–4 người</p></div>
            <button type="button" className={queueBusy ? 'secondary' : 'primary'}
              data-testid={queueBusy ? 'mp-quick-cancel' : 'mp-quick-join'} disabled={unavailable}
              onClick={() => updateQueue(queueBusy ? 'cancel' : 'join')}>{queueBusy ? 'Hủy tìm trận' : <>Tìm trận <span aria-hidden="true">↗</span></>}</button>
          </div>
        </section>
        <section className="pvp-mode pvp-mode-duo" data-testid="pvp-mode-duo" aria-labelledby="pvp-duo-title">
          <img src={duoArt} alt="" draggable={false} />
          <div className="pvp-mode-info">
            <div><h2 id="pvp-duo-title">2v2</h2><p>Đua theo đội · 4 người</p></div>
            <span className="pvp-mode-upcoming">Sắp mở</span>
          </div>
        </section>
      </div>
      {loading && <p className="pvp-hub-status" role="status">Đang kiểm tra phòng hiện tại…</p>}
      {failure && <p className="notice pvp-hub-status" role="alert">{failure} <button className="quiet" onClick={() => void restore()} disabled={unavailable}>Tải lại</button></p>}
    </main>
    {panel === 'inventory' && <InventoryDialog inventory={inventory.data} failure={inventory.failure} reload={inventory.reload}
      equip={inventory.equip} busy={inventory.busy} feedback={inventory.feedback} onClose={closePanel} />}
    {panel === 'rooms' && <HubDialog className="pvp-rooms-dialog" title="Tạo phòng" icon="multiplayer" onClose={closePanel}>
      {roomFailure && <p className="pvp-rooms-error" role="alert">{roomFailure}</p>}
      <div className="pvp-room-create">
        <div><h2>Phòng riêng</h2><p>Tạo phòng và chia sẻ mã để mời bạn bè.</p></div>
        <button className="primary" type="button" data-testid="mp-create-room" onClick={create} disabled={unavailable || queueBusy}>Tạo phòng</button>
      </div>
      <form className="mp-join" onSubmit={join}>
        <label htmlFor="room-code">Mã phòng</label>
        <input id="room-code" data-testid="mp-join-code" value={code} onChange={(event) => setCode(event.target.value.toUpperCase())}
          maxLength={12} autoComplete="off" spellCheck={false} placeholder="Nhập mã phòng" disabled={unavailable || queueBusy} />
        <button className="secondary" data-testid="mp-join-room" disabled={unavailable || queueBusy || !code.trim()}>Vào phòng</button>
      </form>
    </HubDialog>}
  </div>;
}

function RoomSession({ room, profile, account, onRoom, onExit, blocked, onBack }: LobbyNavigation & {
  room: Room; profile: Profile; account: Account; onRoom: (room: Room) => void; onExit: () => void;
}) {
  const match = useRoomSocket(room.id, account, onRoom, onExit);
  const accountMember = room.members.find((entry) => entry.playerId === profile.id);
  const playerId = match.playerId ?? accountMember?.id;
  const host = room.hostId === profile.id;
  const route = `${rooms}/${encodeURIComponent(room.id)}`;
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const busyRef = useRef(false);

  async function change(path: string, body?: object, exit = false) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setFailure('');
    try {
      const next = await account.authorized<Room | null>(`${route}${path}`, { method: 'POST', body: JSON.stringify(body ?? {}) });
      if (exit) onExit();
      else if (next) onRoom(next);
    } catch (error) {
      setFailure(describe(error));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
    } catch {
      setFailure('Không thể sao chép tự động. Bạn có thể chọn và sao chép mã phòng.');
    }
  }

  const reward = useCallback((id: string) => account.authorized<RaceGold>(
    `/api/v1/multiplayer/matches/${encodeURIComponent(id)}/reward`), [account.authorized]);

  if (match.snapshot) {
    return <>
      <RaceView match={match} multiplayer={{ playerId, roomCode: room.code, name: room.mode === 'QUICK' ? 'Ghép trận nhanh' : 'Phòng riêng',
        reward, onBack: () => match.finished ? onBack() : setConfirmAbandon(true) }} />
      {confirmAbandon && <section className="mp-confirm" role="dialog" aria-labelledby="mp-abandon-title">
        <h2 id="mp-abandon-title">Rời trận đang chơi?</h2><p>Bot có thể tiếp quản quân cờ của bạn.</p>
        {match.message && <p className="notice" role="status">{match.message}</p>}
        <div><button className="quiet" onClick={() => setConfirmAbandon(false)}>Ở lại</button><button className="primary" data-testid="mp-abandon-confirm" disabled={!match.finished && (!match.online || match.sending)} onClick={async () => {
          if (match.finished || await match.abandon()) onBack();
        }}>Rời trận</button></div>
      </section>}
    </>;
  }

  const waiting = room.status === 'WAITING';
  const syncingMatch = room.status === 'ACTIVE' || room.status === 'STARTING';
  const canEdit = waiting && match.online && !busy;
  const ready = room.members.filter((member) => !member.isBot).every((member) => member.connected && member.ready);
  const canStart = canEdit && host && ready && room.members.length >= 2;
  const connectionStatus = room.status === 'CLOSED' ? 'Phòng đã đóng.' : match.syncing ? 'Đang kết nối lại với phòng…' : waiting ? 'Đang chờ người chơi' : 'Đang mở trận…';

  return <Frame syncingMatch={syncingMatch} blocked={blocked} onBack={onBack}>
    <section className="mp-intro mp-room-head"><div><p className="hub-kicker" data-testid="mp-status" role="status">{connectionStatus}</p><h1>{room.mode === 'QUICK' ? 'Ghép trận nhanh' : 'Phòng riêng'}</h1></div>
      {room.mode === 'PRIVATE' && <div className="mp-code"><label htmlFor="mp-display-code">Mã phòng</label><div><input id="mp-display-code" value={room.code} readOnly onFocus={(event) => event.currentTarget.select()} data-testid="mp-room-code" /><button className="quiet" onClick={() => void copyCode()}>{copied ? 'Đã sao chép' : 'Sao chép'}</button></div></div>}
    </section>
    {(failure || match.message) && <p className="notice" role="alert">{failure || match.message}</p>}
    <section className="mp-card mp-room" aria-label="Người chơi trong phòng">
      <div className="mp-section-head"><h2>Người chơi</h2><span>{room.members.length}/4</span></div>
      <ol className="mp-members">
        {[0, 1, 2, 3].map((slot) => {
          const member = room.members.find((entry) => entry.slot === slot);
          return <li key={slot} data-testid={`mp-member-${slot}`} data-connected={member?.connected ?? false} data-ready={member?.ready ?? false}>
            <i className="mp-member-color" style={{ background: member ? pawnColors[slot] : undefined }} aria-hidden="true">{slot + 1}</i>
            <div><strong>{member?.displayName ?? 'Chỗ trống'}{member?.playerId === profile.id ? ' (bạn)' : ''}</strong>
              {member && <small>{member.isBot ? 'Bot' : member.playerId === room.hostId ? 'Chủ phòng' : 'Người chơi'}</small>}</div>
            {member && <span className={`mp-ready-state${member.connected && member.ready ? ' mp-is-ready' : ''}`}>{member.isBot || member.connected && member.ready ? 'Sẵn sàng' : member.connected ? 'Chưa sẵn sàng' : 'Mất kết nối'}</span>}
            {member?.isBot && host && waiting && <button className="quiet" aria-label={`Gỡ ${member.displayName}`} data-testid={`mp-remove-bot-${slot}`} disabled={!canEdit} onClick={() => void change(`/bots/${encodeURIComponent(member.id)}/remove`)}>Gỡ</button>}
          </li>;
        })}
      </ol>
      <div className="mp-room-actions">
        {waiting && accountMember && <button className={host ? 'secondary' : 'primary'} data-testid="mp-ready" disabled={!canEdit || !accountMember.connected} onClick={() => void change('/ready', { ready: !accountMember.ready })}>{accountMember.ready ? 'Hủy sẵn sàng' : 'Sẵn sàng'}</button>}
        {waiting && host && <><button className="quiet" data-testid="mp-add-bot" disabled={!canEdit || room.members.length >= 4} onClick={() => void change('/bots')}>Thêm bot</button><button className="primary" data-testid="mp-start" disabled={!canStart} onClick={() => void change('/start')}>Bắt đầu trận</button></>}
        {!syncingMatch && <button className="quiet mp-exit" data-testid="mp-leave" disabled={busy} onClick={() => room.status === 'CLOSED' ? onExit() : void change('/leave', undefined, true)}>Rời phòng</button>}
      </div>
    </section>
  </Frame>;
}
