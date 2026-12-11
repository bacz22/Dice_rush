import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { newRequestId } from '../api';
import {
  AdminError, adminRequest, clearSession, formatDate, formatRate, loadSession, saveSession, type AdminSession,
} from './admin-api';
import { ConfirmProvider, useConfirm } from './confirm-dialog';
import { ledgerReason } from './ledger-reasons';
import './admin.css';

type Api = <T>(path: string, options?: { method?: string; body?: unknown }) => Promise<T>;
type Tab = 'players' | 'matches' | 'dashboard' | 'audit';
type Page<T> = { items: T[]; nextCursor: string | null };

function errorText(error: unknown) {
  return error instanceof AdminError ? error.message : 'Đã có lỗi xảy ra.';
}

function Notice({ error, ok }: { error?: string | null; ok?: string | null }) {
  if (error) return <p className="admin-error" role="alert">{error}</p>;
  if (ok) return <p className="admin-ok" role="status">{ok}</p>;
  return null;
}

function Json({ value }: { value: unknown }) {
  return <pre className="admin-json">{JSON.stringify(value, null, 2)}</pre>;
}

// ---------------- Login ----------------

function Login({ onLogin }: { onLogin: (session: AdminSession) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onLogin(await adminRequest<AdminSession>('/login', null, { method: 'POST', body: { email, password } }));
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
      setPassword('');
    }
  }

  return <main className="admin admin-login">
    <form onSubmit={submit} className="admin-card">
      <h1 className="admin-brand"><i className="admin-die" aria-hidden="true" />Dice <b>Rush</b><small>Quản trị</small></h1>
      <p className="admin-muted">Đăng nhập bằng tài khoản quản trị.</p>
      <label>Tài khoản<input type="text" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
      <label>Mật khẩu<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
      <button type="submit" disabled={busy}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
      <Notice error={error} />
    </form>
  </main>;
}

// ---------------- Players ----------------

type PlayerRow = { id: string; email: string; displayName: string | null; createdAt: string; bannedAt: string | null };
type PlayerDetail = {
  id: string; email: string; createdAt: string; bannedAt: string | null; banReason: string | null; activeSessions: number;
  profile: { displayName: string; xp: number; avatarId: string; frameId: string } | null;
  wallet: { gold: number; energy: number; energyCap: number; dice: number; diceCap: number; vip: boolean };
  progress: { stageId: string; bestStars: number; bestTurns: number | null; wins: number }[];
  achievements: { achievementId: string; unlockedAt: string }[];
  cosmetics: string[];
  equipment: { slot: string; cosmeticId: string }[];
};
type LedgerRow = { id: string; currency: string; amount: number; balance: number; reason: string; referenceId: string; createdAt: string };

function PlayersPanel({ api }: { api: Api }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Page<PlayerRow> | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [applied, setApplied] = useState('');

  async function load(term: string, cursor?: string) {
    setError(null);
    setLoading(true);
    try {
      const page = await api<Page<PlayerRow>>(`/players?q=${encodeURIComponent(term)}${cursor ? `&cursor=${cursor}` : ''}`);
      setResults((previous) => cursor && previous ? { items: [...previous.items, ...page.items], nextCursor: page.nextCursor } : page);
      setApplied(term);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setLoading(false);
    }
  }

  // Show every player (newest first) as soon as the tab opens.
  useEffect(() => { void load(''); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function search(event: FormEvent) {
    event.preventDefault();
    void load(query.trim());
  }

  function clear() {
    setQuery('');
    void load('');
  }

  if (selected) return <PlayerView api={api} id={selected} onBack={() => setSelected(null)} />;
  return <section>
    <form className="admin-row" onSubmit={search}>
      <input placeholder="Lọc theo email, tên hiển thị hoặc ID (≥ 2 ký tự)" value={query} onChange={(event) => setQuery(event.target.value)} />
      <button type="submit" disabled={loading}>Tìm</button>
      {applied && <button type="button" onClick={clear} disabled={loading}>Xóa lọc</button>}
      <button type="button" onClick={() => void load(applied)} disabled={loading}>Làm mới</button>
    </form>
    <Notice error={error} />
    {results && <p className="admin-muted">
      {applied ? `Kết quả cho “${applied}”` : 'Tất cả người chơi, mới nhất trước'} · đang hiện {results.items.length}{results.nextCursor ? '+' : ''} người
    </p>}
    {!results && loading && <p className="admin-muted">Đang tải danh sách…</p>}
    {results && <table className="admin-table">
      <thead><tr><th>Tên</th><th>Email</th><th>ID</th><th>Tạo lúc</th><th>Trạng thái</th></tr></thead>
      <tbody>{results.items.map((player) => <tr key={player.id} className="admin-click" onClick={() => setSelected(player.id)}>
        <td>{player.displayName ?? '—'}</td><td>{player.email}</td><td className="admin-mono">{player.id}</td>
        <td>{formatDate(player.createdAt)}</td><td>{player.bannedAt ? <b className="admin-bad">Đã khóa</b> : 'Hoạt động'}</td>
      </tr>)}</tbody>
    </table>}
    {results && !results.items.length && <p>Không có kết quả.</p>}
    {results?.nextCursor && <button type="button" disabled={loading} onClick={() => void load(applied, results.nextCursor!)}>Tải thêm</button>}
  </section>;
}

function PlayerView({ api, id, onBack }: { api: Api; id: string; onBack: () => void }) {
  const [player, setPlayer] = useState<PlayerDetail | null>(null);
  const [ledger, setLedger] = useState<Page<LedgerRow> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setError(null);
    try {
      const [detail, firstPage] = await Promise.all([api<PlayerDetail>(`/players/${id}`), api<Page<LedgerRow>>(`/players/${id}/ledger`)]);
      setPlayer(detail);
      setLedger(firstPage);
    } catch (failure) {
      setError(errorText(failure));
    }
  }, [api, id]);
  useEffect(() => { void reload(); }, [reload]);

  async function more() {
    if (!ledger?.nextCursor) return;
    try {
      const page = await api<Page<LedgerRow>>(`/players/${id}/ledger?cursor=${ledger.nextCursor}`);
      setLedger({ items: [...ledger.items, ...page.items], nextCursor: page.nextCursor });
    } catch (failure) {
      setError(errorText(failure));
    }
  }

  return <section>
    <button type="button" onClick={onBack}>← Danh sách</button>
    <Notice error={error} />
    {player && <>
      <h2>{player.profile?.displayName ?? player.email} {player.bannedAt && <span className="admin-bad">(đã khóa)</span>}</h2>
      <div className="admin-grid">
        <div className="admin-card">
          <h3>Hồ sơ</h3>
          <dl className="admin-dl">
            <dt>ID</dt><dd className="admin-mono">{player.id}</dd>
            <dt>Email</dt><dd>{player.email}</dd>
            <dt>XP</dt><dd>{player.profile?.xp ?? 0}</dd>
            <dt>Avatar / khung</dt><dd>{player.profile ? `${player.profile.avatarId} / ${player.profile.frameId}` : '—'}</dd>
            <dt>Tạo lúc</dt><dd>{formatDate(player.createdAt)}</dd>
            <dt>Phiên đang mở</dt><dd>{player.activeSessions}</dd>
            {player.bannedAt && <><dt>Khóa lúc</dt><dd>{formatDate(player.bannedAt)}</dd><dt>Lý do</dt><dd>{player.banReason}</dd></>}
          </dl>
        </div>
        <div className="admin-card">
          <h3>Ví</h3>
          <dl className="admin-dl">
            <dt>Gold</dt><dd>{player.wallet.gold}</dd>
            <dt>Energy</dt><dd>{player.wallet.energy} / {player.wallet.energyCap}</dd>
            <dt>Dice</dt><dd>{player.wallet.dice} / {player.wallet.diceCap}</dd>
            <dt>VIP</dt><dd>{player.wallet.vip ? 'Có' : 'Không'}</dd>
          </dl>
          <GoldAdjustForm api={api} id={player.id} onDone={reload} />
        </div>
        <div className="admin-card">
          <h3>Khóa tài khoản</h3>
          <BanForm api={api} id={player.id} banned={Boolean(player.bannedAt)} onDone={reload} />
        </div>
        <div className="admin-card">
          <h3>Mật khẩu</h3>
          <PasswordResetForm api={api} id={player.id} email={player.email} onDone={reload} />
        </div>
      </div>
      <h3>Tiến trình Adventure</h3>
      <table className="admin-table"><thead><tr><th>Stage</th><th>Sao</th><th>Lượt tốt nhất</th><th>Số lần thắng</th></tr></thead>
        <tbody>{player.progress.map((row) => <tr key={row.stageId}><td>{row.stageId}</td><td>{row.bestStars}</td><td>{row.bestTurns ?? '—'}</td><td>{row.wins}</td></tr>)}</tbody></table>
      <div className="admin-grid">
        <div><h3>Thành tựu</h3><ul>{player.achievements.map((item) => <li key={item.achievementId}>{item.achievementId} · {formatDate(item.unlockedAt)}</li>)}</ul></div>
        <div><h3>Vật phẩm sở hữu</h3><ul>{player.cosmetics.map((item) => <li key={item}>{item}</li>)}</ul></div>
        <div><h3>Đang trang bị</h3><ul>{player.equipment.map((item) => <li key={item.slot}>{item.slot}: {item.cosmeticId}</li>)}</ul></div>
      </div>
    </>}
    {ledger && <>
      <h3>Ledger (mới nhất trước)</h3>
      <table className="admin-table"><thead><tr><th>Thời gian</th><th>Tiền tệ</th><th>Số lượng</th><th>Số dư sau</th><th>Lý do</th><th>Tham chiếu</th></tr></thead>
        <tbody>{ledger.items.map((row) => <tr key={row.id}><td>{formatDate(row.createdAt)}</td><td>{row.currency}</td>
          <td className={row.amount < 0 ? 'admin-bad' : 'admin-good'}>{row.amount > 0 ? `+${row.amount}` : row.amount}</td><td>{row.balance}</td>
          <td title={row.reason}>{(() => { const reason = ledgerReason(row.reason); return <>{reason.label}{reason.detail && <span className="admin-muted"> · {reason.detail}</span>}</>; })()}</td><td className="admin-mono">{row.referenceId}</td></tr>)}</tbody></table>
      {ledger.nextCursor && <button type="button" onClick={() => void more()}>Tải thêm</button>}
    </>}
  </section>;
}

function GoldAdjustForm({ api, id, onDone }: { api: Api; id: string; onDone: () => Promise<void> }) {
  const confirm = useConfirm();
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  // One requestId per intended adjustment: retries of the same input reuse it, so a double submit is applied once.
  const [requestId, setRequestId] = useState(newRequestId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  function edit(change: () => void) {
    change();
    setRequestId(newRequestId());
    setOk(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const value = Number(amount);
    if (!(await confirm({
      title: value > 0 ? 'Cộng Gold' : 'Trừ Gold',
      message: <>{value > 0 ? 'Cộng' : 'Trừ'} <b>{Math.abs(value).toLocaleString('vi-VN')} Gold</b> cho người chơi này? Thao tác được ghi vào ledger và audit.</>,
      confirmLabel: value > 0 ? 'Cộng Gold' : 'Trừ Gold', danger: value < 0,
    }))) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ balance: number }>(`/players/${id}/wallet-adjustments`, { method: 'POST',
        body: { requestId, currency: 'GOLD', amount: value, note } });
      setOk(`Đã ghi. Số dư mới: ${result.balance} Gold.`);
      setAmount('');
      setNote('');
      setRequestId(newRequestId());
      await onDone();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  return <form onSubmit={submit} className="admin-form">
    <h4>Điều chỉnh Gold</h4>
    <label>Số lượng (âm để trừ)<input type="number" step={1} min={-1_000_000} max={1_000_000} required value={amount}
      onChange={(event) => edit(() => setAmount(event.target.value))} /></label>
    <label>Ghi chú (5–500 ký tự)<textarea minLength={5} maxLength={500} required value={note} onChange={(event) => edit(() => setNote(event.target.value))} /></label>
    <button type="submit" disabled={busy || !amount || Number(amount) === 0}>Ghi điều chỉnh</button>
    <Notice error={error} ok={ok} />
  </form>;
}

function BanForm({ api, id, banned, onDone }: { api: Api; id: string; banned: boolean; onDone: () => Promise<void> }) {
  const confirm = useConfirm();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!(await confirm(banned
      ? { title: 'Mở khóa tài khoản', message: 'Người chơi sẽ đăng nhập lại được bình thường.', confirmLabel: 'Mở khóa' }
      : { title: 'Khóa tài khoản', message: 'Người chơi bị đăng xuất khỏi mọi thiết bị và không thể đăng nhập cho tới khi được mở khóa.', confirmLabel: 'Khóa tài khoản', danger: true }))) return;
    setBusy(true);
    setError(null);
    setWarning(null);
    try {
      const result = await api<{ socketsDisconnected?: boolean }>(`/players/${id}/${banned ? 'unban' : 'ban'}`,
        { method: 'POST', body: banned ? { note: text } : { reason: text } });
      if (result?.socketsDisconnected === false) {
        setWarning('Đã khóa và thu hồi phiên, nhưng chưa ngắt được socket trên mọi server. Kết nối còn lại sẽ bị ngắt khi xác thực lại (≤ 10 giây).');
      }
      setText('');
      await onDone();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  return <form onSubmit={submit} className="admin-form">
    <label>{banned ? 'Ghi chú mở khóa' : 'Lý do khóa'} (5–500 ký tự)
      <textarea minLength={5} maxLength={500} required value={text} onChange={(event) => setText(event.target.value)} /></label>
    <button type="submit" className={banned ? '' : 'admin-danger'} disabled={busy}>{banned ? 'Mở khóa' : 'Khóa tài khoản'}</button>
    <Notice error={error} />
    {warning && <p className="admin-warning" role="alert">{warning}</p>}
  </form>;
}

function PasswordResetForm({ api, id, email, onDone }: { api: Api; id: string; email: string; onDone: () => Promise<void> }) {
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ password: string; revokedSessions: number; socketsDisconnected: boolean } | null>(null);

  async function reset() {
    if (!(await confirm({
      title: 'Reset mật khẩu',
      message: <>Đặt lại mật khẩu của <b>{email}</b> về mật khẩu mặc định? Mọi phiên đăng nhập của người chơi sẽ bị thu hồi.</>,
      confirmLabel: 'Reset mật khẩu', danger: true,
    }))) return;
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      setDone(await api<{ password: string; revokedSessions: number; socketsDisconnected: boolean }>(`/players/${id}/password-reset`, { method: 'POST', body: {} }));
      await onDone();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  return <div className="admin-form">
    <p className="admin-muted">Đặt lại mật khẩu về mặc định, đăng xuất người chơi khỏi mọi thiết bị.</p>
    <button type="button" className="admin-danger" disabled={busy} onClick={() => void reset()}>{busy ? 'Đang reset…' : 'Reset mật khẩu'}</button>
    <Notice error={error} />
    {done && <p className="admin-ok" role="status">
      Đã reset. Mật khẩu mới: <b className="admin-mono">{done.password}</b> · thu hồi {done.revokedSessions} phiên.
    </p>}
    {done && !done.socketsDisconnected && <p className="admin-warning" role="alert">Chưa ngắt được socket trên mọi server; kết nối còn lại sẽ bị ngắt khi xác thực lại.</p>}
  </div>;
}

// ---------------- Matches ----------------

type MatchRow = {
  kind: 'multiplayer' | 'adventure'; id: string; status: string; turnNumber: number | null; deadlineAt: string | null;
  updatedAt: string; stale: boolean; roomCode?: string; mode?: string; revision?: number; stageId?: string; playerId?: string;
  players?: { displayName: string; isBot: boolean; connected: boolean }[];
};
type MatchDetail = Record<string, unknown> & {
  kind: 'multiplayer' | 'adventure'; id: string; status: string; phase: string | null; turnNumber: number | null; version: number | null;
  revision?: number; deadlineAt: string | null; updatedAt: string; stale: boolean; result: unknown; batches: unknown[];
  members?: { id: string; displayName: string; slot: number; isBot: boolean; connected: boolean; active: boolean; disconnectUntil: string | null }[];
};

function MatchesPanel({ api }: { api: Api }) {
  const [kind, setKind] = useState('');
  const [rows, setRows] = useState<MatchRow[] | null>(null);
  const [selected, setSelected] = useState<{ kind: string; id: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setRows((await api<{ items: MatchRow[] }>(`/matches${kind ? `?kind=${kind}` : ''}`)).items);
    } catch (failure) {
      setError(errorText(failure));
    }
  }, [api, kind]);
  useEffect(() => { if (!selected) void load(); }, [load, selected]);

  if (selected) return <MatchView api={api} {...selected} onBack={() => setSelected(null)} />;
  return <section>
    <div className="admin-row">
      <select value={kind} onChange={(event) => setKind(event.target.value)}>
        <option value="">Tất cả</option><option value="multiplayer">Multiplayer</option><option value="adventure">Adventure</option>
      </select>
      <button type="button" onClick={() => void load()}>Làm mới</button>
    </div>
    <Notice error={error} />
    {rows && <table className="admin-table">
      <thead><tr><th>Loại</th><th>ID</th><th>Trạng thái</th><th>Chi tiết</th><th>Lượt</th><th>Deadline</th><th>Cập nhật</th><th>Kẹt?</th></tr></thead>
      <tbody>{rows.map((row) => <tr key={`${row.kind}:${row.id}`} className={`admin-click${row.stale ? ' admin-stale' : ''}`}
        onClick={() => setSelected({ kind: row.kind, id: row.id })}>
        <td>{row.kind}</td><td className="admin-mono">{row.id}</td><td>{row.status}</td>
        <td>{row.kind === 'multiplayer' ? `${row.roomCode} · ${row.mode} · ${row.players?.map((player) => player.displayName + (player.isBot ? ' (bot)' : '')).join(', ')}`
          : `${row.stageId} · ${row.playerId}`}</td>
        <td>{row.turnNumber ?? '—'}</td><td>{formatDate(row.deadlineAt)}</td><td>{formatDate(row.updatedAt)}</td>
        <td>{row.stale ? <b className="admin-bad">Có</b> : 'Không'}</td>
      </tr>)}</tbody>
    </table>}
    {rows && !rows.length && <p>Không có trận hoặc phòng đang mở.</p>}
  </section>;
}

function MatchView({ api, kind, id, onBack }: { api: Api; kind: string; id: string; onBack: () => void }) {
  const confirm = useConfirm();
  const [detail, setDetail] = useState<MatchDetail | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setDetail(await api<MatchDetail>(`/matches/${kind}/${id}`));
    } catch (failure) {
      setError(errorText(failure));
    }
  }, [api, kind, id]);
  useEffect(() => { void load(); }, [load]);

  async function close(event: FormEvent) {
    event.preventDefault();
    if (!(await confirm({
      title: 'Buộc đóng trận',
      message: 'Đóng trận/phòng này ngay? Người chơi sẽ bị đưa ra khỏi trận và không nhận thưởng.',
      confirmLabel: 'Đóng trận', danger: true,
    }))) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/matches/${kind}/${id}/close`, { method: 'POST', body: { note } });
      setOk('Đã buộc đóng.');
      setNote('');
      await load();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  const open = detail && (detail.kind === 'adventure' ? detail.status === 'ACTIVE'
    : detail.roomStatus !== 'CLOSED' && (detail.status === 'ACTIVE' || detail.status === 'WAITING' || detail.status === 'STARTING'));
  return <section>
    <div className="admin-row"><button type="button" onClick={onBack}>← Danh sách</button><button type="button" onClick={() => void load()}>Làm mới</button></div>
    <Notice error={error} ok={ok} />
    {detail && <>
      <h2>{detail.kind} · <span className="admin-mono">{detail.id}</span></h2>
      <dl className="admin-dl">
        <dt>Trạng thái</dt><dd>{detail.status}{detail.stale && <b className="admin-bad"> (kẹt)</b>}</dd>
        <dt>Phase</dt><dd>{detail.phase ?? '—'}</dd>
        <dt>Lượt</dt><dd>{detail.turnNumber ?? '—'}</dd>
        <dt>Version</dt><dd>{detail.version ?? '—'}</dd>
        {detail.revision !== undefined && <><dt>Revision phòng</dt><dd>{detail.revision}</dd></>}
        {typeof detail.roomCode === 'string' && <><dt>Mã phòng</dt><dd>{detail.roomCode}</dd></>}
        {typeof detail.stageId === 'string' && <><dt>Stage</dt><dd>{detail.stageId}</dd></>}
        {typeof detail.email === 'string' && <><dt>Người chơi</dt><dd>{detail.email}</dd></>}
        <dt>Deadline</dt><dd>{formatDate(detail.deadlineAt)}</dd>
        <dt>Cập nhật</dt><dd>{formatDate(detail.updatedAt)}</dd>
      </dl>
      {detail.members && <table className="admin-table">
        <thead><tr><th>Ghế</th><th>Tên</th><th>Loại</th><th>Kết nối</th><th>Còn trong trận</th><th>Hạn kết nối lại</th></tr></thead>
        <tbody>{detail.members.map((member) => <tr key={member.id}><td>{member.slot}</td><td>{member.displayName}</td>
          <td>{member.isBot ? 'Bot' : 'Người'}</td><td>{member.connected ? 'Có' : 'Không'}</td><td>{member.active ? 'Có' : 'Không'}</td>
          <td>{formatDate(member.disconnectUntil)}</td></tr>)}</tbody>
      </table>}
      {open && <form onSubmit={close} className="admin-form admin-card">
        <h3>Buộc đóng</h3>
        <label>Ghi chú (5–500 ký tự)<textarea minLength={5} maxLength={500} required value={note} onChange={(event) => setNote(event.target.value)} /></label>
        <button type="submit" className="admin-danger" disabled={busy}>Buộc đóng</button>
      </form>}
      {detail.result !== null && detail.result !== undefined && <><h3>Kết quả</h3><Json value={detail.result} /></>}
      <details><summary>{detail.batches.length} batch gần nhất</summary><Json value={detail.batches} /></details>
    </>}
  </section>;
}

// ---------------- Dashboard ----------------

type DashboardDay = {
  date: string; registered: number; loggedIn: number; matchesStarted: number; matchesCompleted: number; matchesAbandoned: number;
  completionRate: number | null; stagesStarted: number; stagesCompleted: number; stagePassRate: number | null;
  goldIssued: number; goldSpent: number; adminAdjust: number; economy: Record<string, { issued: number; spent: number; adminAdjust: number }>;
};
type Dashboard = { from: string; to: string; days: DashboardDay[]; stages: { stageId: string; started: number; completed: number; passRate: number | null }[] };

function DashboardPanel({ api }: { api: Api }) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (event?: FormEvent) => {
    event?.preventDefault();
    setError(null);
    try {
      const params = new URLSearchParams();
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      const query = params.toString();
      const result = await api<Dashboard>(`/dashboard${query ? `?${query}` : ''}`);
      setData(result);
      setFrom(result.from);
      setTo(result.to);
    } catch (failure) {
      setError(errorText(failure));
    }
  }, [api, from, to]);
  // Load once per session; later loads use the filter form.
  useEffect(() => { void load(); }, [api]);

  const maxStarted = Math.max(1, ...(data?.days.map((day) => day.matchesStarted + day.stagesStarted) ?? [1]));
  return <section>
    <form className="admin-row" onSubmit={load}>
      <label>Từ (UTC)<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
      <label>Đến (UTC)<input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
      <button type="submit">Xem</button>
    </form>
    <Notice error={error} />
    {data && <>
      <div className="admin-scroll"><table className="admin-table">
        <thead><tr><th>Ngày (UTC)</th><th>Đăng ký</th><th>Đăng nhập</th><th>Trận bắt đầu</th><th>Hoàn thành</th><th>Bỏ dở</th><th>Tỷ lệ hoàn thành</th>
          <th>Stage bắt đầu</th><th>Stage qua</th><th>Tỷ lệ qua</th><th>Gold phát</th><th>Gold tiêu</th><th>Admin điều chỉnh</th><th>Hoạt động</th></tr></thead>
        <tbody>{data.days.map((day) => <tr key={day.date}>
          <td>{day.date}</td><td>{day.registered}</td><td>{day.loggedIn}</td><td>{day.matchesStarted}</td><td>{day.matchesCompleted}</td>
          <td>{day.matchesAbandoned}</td><td>{formatRate(day.completionRate)}</td><td>{day.stagesStarted}</td><td>{day.stagesCompleted}</td>
          <td>{formatRate(day.stagePassRate)}</td><td>{day.goldIssued}</td><td>{day.goldSpent}</td><td>{day.adminAdjust}</td>
          <td><span className="admin-bar" style={{ width: `${((day.matchesStarted + day.stagesStarted) / maxStarted) * 100}%` }} /></td>
        </tr>)}</tbody>
      </table></div>
      <h3>Economy theo currency</h3>
      <div className="admin-scroll"><table className="admin-table">
        <thead><tr><th>Ngày</th>{['GOLD', 'ENERGY', 'DICE'].map((currency) => <th key={currency}>{currency} phát / tiêu / admin</th>)}</tr></thead>
        <tbody>{data.days.map((day) => <tr key={day.date}><td>{day.date}</td>{['GOLD', 'ENERGY', 'DICE'].map((currency) => {
          const value = day.economy[currency] ?? { issued: 0, spent: 0, adminAdjust: 0 };
          return <td key={currency}>{value.issued} / {value.spent} / {value.adminAdjust}</td>;
        })}</tr>)}</tbody>
      </table></div>
      <h3>Tỷ lệ qua stage ({data.from} → {data.to})</h3>
      <table className="admin-table"><thead><tr><th>Stage</th><th>Bắt đầu</th><th>Hoàn thành</th><th>Tỷ lệ qua</th></tr></thead>
        <tbody>{data.stages.map((stage) => <tr key={stage.stageId}><td>{stage.stageId}</td><td>{stage.started}</td><td>{stage.completed}</td><td>{formatRate(stage.passRate)}</td></tr>)}</tbody></table>
    </>}
  </section>;
}

// ---------------- Audit ----------------

const AUDIT_ACTIONS = ['ADMIN_LOGIN_FAILED', 'ADMIN_LOGIN', 'WALLET_ADJUST', 'PLAYER_BAN', 'PLAYER_UNBAN', 'PLAYER_PASSWORD_RESET', 'MATCH_FORCE_CLOSE', 'ROOM_FORCE_CLOSE'];
type AuditRow = { id: string; action: string; targetType: string | null; targetId: string | null; note: string | null; data: unknown; ip: string | null; createdAt: string };

function AuditPanel({ api }: { api: Api }) {
  const [action, setAction] = useState('');
  const [targetId, setTargetId] = useState('');
  const [page, setPage] = useState<Page<AuditRow> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (cursor?: string) => {
    setError(null);
    try {
      const params = new URLSearchParams();
      if (action) params.set('action', action);
      if (targetId.trim()) params.set('targetId', targetId.trim());
      if (cursor) params.set('cursor', cursor);
      const query = params.toString();
      const next = await api<Page<AuditRow>>(`/audit${query ? `?${query}` : ''}`);
      setPage((previous) => cursor && previous ? { items: [...previous.items, ...next.items], nextCursor: next.nextCursor } : next);
    } catch (failure) {
      setError(errorText(failure));
    }
  }, [api, action, targetId]);
  // Load once per session; later loads use the filter form.
  useEffect(() => { void load(); }, [api]);

  return <section>
    <form className="admin-row" onSubmit={(event) => { event.preventDefault(); void load(); }}>
      <select value={action} onChange={(event) => setAction(event.target.value)}>
        <option value="">Mọi thao tác</option>{AUDIT_ACTIONS.map((name) => <option key={name}>{name}</option>)}
      </select>
      <input placeholder="targetId" value={targetId} onChange={(event) => setTargetId(event.target.value)} />
      <button type="submit">Lọc</button>
    </form>
    <Notice error={error} />
    {page && <table className="admin-table">
      <thead><tr><th>Thời gian</th><th>Thao tác</th><th>Đối tượng</th><th>Ghi chú</th><th>Dữ liệu</th><th>IP</th></tr></thead>
      <tbody>{page.items.map((row) => <tr key={row.id}><td>{formatDate(row.createdAt)}</td><td>{row.action}</td>
        <td>{row.targetType ?? ''} <span className="admin-mono">{row.targetId ?? ''}</span></td><td>{row.note ?? ''}</td>
        <td>{row.data ? <code className="admin-mono">{JSON.stringify(row.data)}</code> : ''}</td><td>{row.ip ?? ''}</td></tr>)}</tbody>
    </table>}
    {page?.nextCursor && <button type="button" onClick={() => void load(page.nextCursor!)}>Tải thêm</button>}
  </section>;
}

// ---------------- Shell ----------------

const TABS: { id: Tab; label: string }[] = [
  { id: 'players', label: 'Người chơi' }, { id: 'matches', label: 'Trận' }, { id: 'dashboard', label: 'Dashboard' }, { id: 'audit', label: 'Audit log' },
];

export default function AdminApp() {
  const [session, setSession] = useState<AdminSession | null>(() => loadSession());
  const [verified, setVerified] = useState(false);
  const [tab, setTab] = useState<Tab>('players');
  const [email, setEmail] = useState('');

  const signOut = useCallback(() => {
    clearSession();
    setSession(null);
    setVerified(false);
  }, []);

  const api: Api = useCallback(async <T,>(path: string, options?: { method?: string; body?: unknown }) => {
    try {
      return await adminRequest<T>(path, session?.token ?? null, options);
    } catch (error) {
      if (error instanceof AdminError && (error.status === 401 || error.code === 'ADMIN_DISABLED')) signOut();
      throw error;
    }
  }, [session, signOut]) as Api;

  // Re-validate a stored token before showing any data (AC-ADM-06).
  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    adminRequest<{ email: string }>('/me', session.token)
      .then((me) => { if (!cancelled) { setEmail(me.email); setVerified(true); } })
      .catch(() => { if (!cancelled) signOut(); });
    const remaining = Date.parse(session.expiresAt) - Date.now();
    const timer = window.setTimeout(signOut, Math.max(0, Math.min(remaining, 2 ** 31 - 1)));
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [session, signOut]);

  useEffect(() => { document.title = 'Dice Rush · Quản trị'; }, []);

  if (!session) return <Login onLogin={(next) => { saveSession(next); setSession(next); }} />;
  if (!verified) return <main className="admin"><p role="status">Đang kiểm tra phiên…</p></main>;

  async function logout() {
    await adminRequest('/logout', session!.token, { method: 'POST' }).catch(() => undefined);
    signOut();
  }

  const panels: Record<Tab, ReactNode> = {
    players: <PlayersPanel api={api} />, matches: <MatchesPanel api={api} />, dashboard: <DashboardPanel api={api} />, audit: <AuditPanel api={api} />,
  };
  return <main className="admin">
    <header className="admin-header">
      <strong className="admin-brand"><i className="admin-die" aria-hidden="true" />Dice <b>Rush</b><small>Quản trị</small></strong>
      <nav>{TABS.map((item) => <button key={item.id} type="button" className={tab === item.id ? 'admin-active' : ''}
        aria-pressed={tab === item.id} onClick={() => setTab(item.id)}>{item.label}</button>)}</nav>
      <span className="admin-muted">{email} · hết hạn {formatDate(session.expiresAt)}</span>
      <button type="button" onClick={() => void logout()}>Đăng xuất</button>
    </header>
    <ConfirmProvider>{panels[tab]}</ConfirmProvider>
  </main>;
}
