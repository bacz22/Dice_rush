import { useLayoutEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { errorMessage, RequestError } from '../api';
import { slots } from './flow';
import { HubIcon, HubMenuTitle } from './HubMenu';
import { CosmeticPreview, MapCover } from '../board-media/CosmeticPreview';
import type { Achievement, Cosmetic, Inventory, Profile, QuestList, Stage, World } from './types';

export function SectionTitle({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: ReactNode }) {
  return <header className="hub-heading">
    {eyebrow && <p className="hub-kicker">{eyebrow}</p>}
    <h1>{title}</h1>
    {children && <div className="hub-intro">{children}</div>}
  </header>;
}

export function Stars({ count }: { count: number }) {
  return <span className="star-line" aria-label={`${count} trên 3 sao`}>{'★'.repeat(count)}<span>{'☆'.repeat(3 - count)}</span></span>;
}

type AuthPanelProps = {
  login: (values: { email: string; password: string }) => Promise<void>;
  register: (values: { email: string; password: string; displayName: string }) => Promise<unknown>;
};

export function AuthScreen(props: AuthPanelProps) {
  return <main id="hub-main" className="auth-layout">
    <section className="auth-art auth-art-game">
      <div className="route-decoration" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /></div>
      <SectionTitle eyebrow="Dice Rush · Đua cờ theo lượt" title="Mỗi ván, một đường đua.">
        Tung xúc xắc, chọn lối rẽ và về đích để kiếm vàng. Tạo tài khoản để lưu tiến độ và bộ skin của bạn.
      </SectionTitle>
      <MapCover id="board-classic" />
    </section>
    <AuthPanel {...props} />
  </main>;
}

export function AuthPanel({ login, register }: AuthPanelProps) {
  const [registering, setRegistering] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [notice, setNotice] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  function select(next: boolean) {
    setRegistering(next);
    setPassword('');
    setProblem('');
    setNotice('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setProblem('');
    try {
      if (registering) {
        await register({ email: email.trim(), password, displayName: displayName.trim() });
        select(false);
        setNotice('Đã tạo tài khoản. Đăng nhập để bắt đầu hành trình.');
      } else {
        await login({ email: email.trim(), password });
      }
    } catch (error) {
      setProblem(registering && error instanceof RequestError && error.status === 409
        ? 'Email này đã có tài khoản.'
        : !registering && error instanceof RequestError && error.status === 401
          ? 'Email hoặc mật khẩu chưa đúng.' : errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return <section className="auth-panel" aria-label="Tài khoản Dice Rush">
      <div className="auth-tabs" aria-label="Hành động tài khoản">
        <button type="button" data-testid="auth-login-tab" aria-pressed={!registering} onClick={() => select(false)} disabled={busy}>Đăng nhập</button>
        <button type="button" data-testid="auth-register-tab" aria-pressed={registering} onClick={() => select(true)} disabled={busy}>Đăng ký</button>
      </div>
      <form className="hub-form" onSubmit={(event) => void submit(event)}>
        <h2>{registering ? 'Tạo tài khoản' : 'Chào mừng trở lại'}</h2>
        {registering && <label>Tên hiển thị<input data-testid="auth-name" autoComplete="nickname" value={displayName} onChange={(event) => setDisplayName(event.target.value)} minLength={2} maxLength={32} required /></label>}
        <label>Email<input data-testid="auth-email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} required /></label>
        <label>Mật khẩu<input data-testid="auth-password" type="password" autoComplete={registering ? 'new-password' : 'current-password'} minLength={registering ? 8 : 1} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
        {notice && <p className="success-note" role="status">{notice}</p>}
        {problem && <p className="notice" role="alert">{problem}</p>}
        <button className="primary" data-testid="auth-submit" disabled={busy}>{busy ? 'Đang xử lý…' : registering ? 'Tạo tài khoản' : 'Đăng nhập'}<span aria-hidden="true">↗</span></button>
      </form>
  </section>;
}

export function ProfileButton({ profile, buttonRef, open, onOpen }: {
  profile: Profile; buttonRef: RefObject<HTMLButtonElement>; open: boolean; onOpen: () => void;
}) {
  const initials = profile.displayName.trim().split(/\s+/).slice(-2).map((word) => Array.from(word)[0]).join('').toLocaleUpperCase('vi') || 'DR';
  return <button type="button" ref={buttonRef} className="lobby-profile" onClick={onOpen}
    data-testid="nav-profile" aria-label="Hồ sơ người chơi" aria-haspopup="dialog" aria-expanded={open}>
    <span className="lobby-profile-name"><strong>{profile.displayName}</strong><small>Cấp {profile.level}</small></span>
    <span className="lobby-avatar" aria-hidden="true">{initials}</span>
  </button>;
}

export function ProfileDialog({ profile, save, logout, onClose }: {
  profile: Profile; save: (name: string) => Promise<Profile>; logout: () => Promise<void>; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const panel = dialog.current;
    if (!panel) return;
    panel.showModal();
    return () => panel.close();
  }, []);
  const [name, setName] = useState(profile.displayName);
  const [status, setStatus] = useState('');
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setStatus('');
    try {
      const saved = await save(name.trim());
      setName(saved.displayName);
      setFailed(false);
      setStatus('Đã lưu tên hiển thị.');
    } catch (error) {
      setFailed(true);
      setStatus(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    setStatus('');
    try {
      await logout();
    } catch (error) {
      setFailed(true);
      setStatus(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return <dialog className="lobby-picker hub-profile-dialog" ref={dialog} aria-labelledby="profile-dialog-title"
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="lobby-picker-panel">
      <header>
        <div><p className="hub-kicker">Tài khoản</p><h2 id="profile-dialog-title">Hồ sơ</h2></div>
        <button type="button" autoFocus className="quiet lobby-picker-close" aria-label="Đóng hồ sơ" onClick={onClose}>×</button>
      </header>
      <div className="profile-panel">
      <div className="profile-summary"><div className="profile-mark">{profile.displayName.trim().charAt(0).toUpperCase()}</div><div><h2>{profile.displayName}</h2><p>{profile.email}</p></div></div>
      <dl className="profile-stats"><div><dt>Cấp độ</dt><dd>{profile.level}</dd></div><div><dt>XP tích lũy</dt><dd>{profile.xp}</dd></div></dl>
      <form className="hub-form" onSubmit={(event) => void submit(event)}>
        <label>Tên hiển thị<input data-testid="profile-name" autoComplete="nickname" value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={32} required /></label>
        {status && <p className={failed ? 'notice' : 'success-note'} role={failed ? 'alert' : 'status'}>{status}</p>}
        <div className="profile-dialog-actions">
          <button type="button" className="quiet" data-testid="auth-logout" disabled={busy} onClick={() => void signOut()}>Đăng xuất</button>
          <button className="primary" data-testid="profile-save" disabled={busy || name.trim() === profile.displayName}>Lưu thay đổi</button>
        </div>
      </form>
      </div>
    </div>
  </dialog>;
}

export function StageList({ worlds, world, selected, chooseWorld, chooseStage }: {
  worlds: World[]; world: World | undefined; selected: Stage | undefined;
  chooseWorld: (id: string) => void; chooseStage: (id: string) => void;
}) {
  return <div>
    <div className="world-switch" aria-label="Thế giới Adventure">
      {worlds.map((entry, index) => (
        <button className="world-card" key={entry.id} data-testid={`adventure-world-${entry.id}`} aria-pressed={world?.id === entry.id} onClick={() => chooseWorld(entry.id)}>
          <span className={`world-icon world-${index % 2}`} aria-hidden="true">{index % 2 === 0 ? '◇' : '△'}</span>
          <span><strong>{entry.title}</strong><small>{entry.stages.filter(({ bestStars }) => bestStars > 0).length}/{entry.stages.length} chặng hoàn thành</small></span>
        </button>
      ))}
    </div>
    {world && <section className="world-stages" aria-label={`Chặng của ${world.title}`}>
      <p>{world.description}</p>
      <ol className="stage-list">
        {world.stages.map((stage, index) => <li key={stage.id}>
          <button className="stage-button" data-testid={`adventure-stage-${stage.id}`} data-unlocked={stage.unlocked} data-stars={stage.bestStars} aria-pressed={selected?.id === stage.id} onClick={() => chooseStage(stage.id)}>
            <span className="stage-index">{String(index + 1).padStart(2, '0')}</span>
            <span className="stage-title"><strong>{stage.title}</strong><small>{stage.unlocked ? (stage.bestTurns ? `Kỷ lục ${stage.bestTurns} lượt` : 'Có thể chơi') : 'Đang khóa'}</small></span>
            <Stars count={stage.bestStars} />
          </button>
        </li>)}
      </ol>
    </section>}
  </div>;
}

function Progress({ value, target, label }: { value: number; target: number; label: string }) {
  return <div className="goal-progress">
    <progress value={Math.min(value, target)} max={target} aria-label={label} />
    <small>{Math.min(value, target)}/{target}</small>
  </div>;
}

export function QuestScreen({ data, busy, claim }: { data: QuestList; busy: boolean; claim: (id: string, periodId: string) => void }) {
  const reset = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(data.resetAt));
  const claimed = data.quests.filter((quest) => quest.claimedAt !== null).length;
  return <section className="hub-menu-screen" data-menu-tone="quests">
    <HubMenuTitle icon="quests" title="Nhiệm vụ hằng ngày" aside={<strong>{claimed}/{data.quests.length} đã nhận</strong>}>
      Làm mới lúc {reset} theo giờ thiết bị.
    </HubMenuTitle>
    <div className="goal-grid">
      {data.quests.map((quest) => <article className="goal-card" key={quest.id} data-goal-status={quest.claimedAt ? 'done' : quest.canClaim ? 'ready' : 'pending'}>
        <div className="goal-top"><HubIcon name="quests" /><span>{quest.claimedAt ? 'Đã nhận' : quest.canClaim ? 'Có thể nhận' : 'Đang thực hiện'}</span></div>
        <h2>{quest.name}</h2><p>{quest.description}</p>
        <Progress value={quest.progress} target={quest.target} label={quest.name} />
        <span className="reward-label">+{quest.rewardGold} vàng</span>
        <button className="primary" data-testid={`quest-claim-${quest.id}`} onClick={() => claim(quest.id, data.periodId)} disabled={busy || !quest.canClaim}>{quest.claimedAt ? 'Đã nhận thưởng' : 'Nhận thưởng'}</button>
      </article>)}
    </div>
  </section>;
}

export function AchievementScreen({ data }: { data: Achievement[] }) {
  const unlocked = data.filter((entry) => entry.unlockedAt).length;
  return <section className="hub-menu-screen" data-menu-tone="achievements">
    <HubMenuTitle icon="achievements" title="Thành tựu" aside={<strong>{unlocked}/{data.length} đã mở</strong>}>
      Theo dõi những cột mốc đã đạt được trên đường đua.
    </HubMenuTitle>
    <div className="goal-grid">
      {data.map((entry) => <article className="goal-card" key={entry.id} data-goal-status={entry.unlockedAt ? 'done' : 'pending'}>
        <div className="goal-top"><HubIcon name="achievements" /><span>{entry.unlockedAt ? 'Đã mở' : 'Chưa mở'}</span></div>
        <h2>{entry.name}</h2><p>{entry.description}</p>
        <Progress value={entry.progress} target={entry.target} label={entry.name} />
        <span className="reward-label">+{entry.rewardGold} vàng · {entry.rewardedAt ? 'Đã cộng vào ví' : entry.unlockedAt ? 'Đã mở' : 'Chưa mở'}</span>
      </article>)}
    </div>
  </section>;
}

const slotLabels = { pawn: 'Quân cờ', dice: 'Xúc xắc', board: 'Skin bản đồ' } as const;

export function CollectionScreen({ inventory, equip, busy }: { inventory: Inventory; equip: (item: Cosmetic) => void; busy: boolean }) {
  const [slot, setSlot] = useState<keyof typeof slotLabels>('pawn');
  const [previewId, setPreviewId] = useState('');
  const visible = inventory.items.filter((item) => item.slot === slot);
  const preview = visible.find(({ id }) => id === previewId) ?? visible.find(({ id }) => id === inventory.equipped[slot]) ?? visible[0];
  return <section className="hub-menu-screen hub-collection" data-menu-tone="collection">
    <HubMenuTitle icon="collection" title="Bộ sưu tập" aside={<strong>{inventory.items.filter(({ owned }) => owned).length} đã sở hữu</strong>}>
      Xem thử và trang bị skin. Thay đổi sẽ áp dụng từ ván tiếp theo.
    </HubMenuTitle>
    <div className="collection-tabs" aria-label="Loại vật phẩm">
      {slots.map((entry) => <button key={entry} className="quiet" aria-pressed={entry === slot} onClick={() => { setSlot(entry); setPreviewId(''); }}>{slotLabels[entry]}</button>)}
    </div>
    <div className="collection-layout">
      {preview && <aside className="cosmetic-preview">
        <div className="collection-preview-heading"><p className="hub-kicker">Xem trước vật phẩm</p><h2>{preview.name}</h2></div>
        <CosmeticPreview key={preview.id} item={preview} showIdentity={false} />
        <p className="collection-preview-description">{preview.description}</p>
        {!preview.owned && preview.price !== undefined && <a className="quiet cosmetic-shop-link"
          href={`/adventure?view=shop&item=${encodeURIComponent(preview.id)}`}>Xem trong Cửa hàng · {preview.price} vàng ↗</a>}
      </aside>}
      <div className="cosmetic-list">
        {visible.map((item) => {
          const equipped = inventory.equipped[item.slot] === item.id;
          return <article className="cosmetic-row" key={item.id}>
            <button className="cosmetic-select" aria-pressed={preview?.id === item.id} onClick={() => setPreviewId(item.id)}><i style={{ background: item.colors.primary }} /><span><strong>{item.name}</strong><small>{equipped ? 'Đang trang bị' : item.owned ? 'Đã sở hữu' : 'Chưa sở hữu'}</small></span></button>
            <button className="quiet" data-testid={`cosmetic-equip-${item.id}`} disabled={busy || equipped || !item.owned} onClick={() => equip(item)}>{equipped ? 'Đã trang bị' : 'Trang bị'}</button>
          </article>;
        })}
      </div>
    </div>
  </section>;
}
