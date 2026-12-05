import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dice, GameView } from '../GameView';
import { errorMessage, newRequestId, type Requester } from '../api';
import { createStageStarter, toGameAppearance } from './flow';
import { equippedAppearance } from '../board-media/style-catalog';
import { AchievementScreen, CollectionScreen, ProfileDialog, QuestScreen, StageList, Stars } from './Screens';
import type { Achievement, AdventureOutcome, AdventureSession, Cosmetic, Inventory, Profile, QuestList, Stage, Wallet, World } from './types';
import type { useAccount } from './useAccount';
import { Lobby } from './Lobby';
import { WalletBar } from './WalletBar';
import { HubIcon, HubMenuTitle } from './HubMenu';
import { createShopCheckout, type PurchaseReceipt } from '../shop/checkout';
import { ShopScreen } from '../shop/ShopScreen';
import './adventure.css';

const api = '/api/v1';
const adventure = `${api}/adventure`;
const navigation = [
  ['lobby', 'Sảnh'], ['adventure', 'Bản đồ'], ['quests', 'Nhiệm vụ'],
  ['achievements', 'Thành tựu'], ['collection', 'Bộ sưu tập'], ['shop', 'Cửa hàng'],
] as const;
type View = (typeof navigation)[number][0];

function useResource<T>(url: string | null, load: Requester) {
  const [data, setData] = useState<T>();
  const [failure, setFailure] = useState('');
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    setFailure('');
    load<T>(url, { signal: controller.signal }).then((response) => {
      if (!controller.signal.aborted) setData(response);
    }, (error: unknown) => {
      if (!controller.signal.aborted) setFailure(errorMessage(error));
    });
    return () => controller.abort();
  }, [url, load, revision]);

  return { data, setData, failure, reload };
}

function ResourceNotice({ failure, reload }: { failure: string; reload: () => void }) {
  return failure ? <div className="load-panel"><p className="notice" role="alert">{failure}</p><button className="quiet" onClick={reload}>Thử lại</button></div> : <p className="load-panel" role="status">Đang tải…</p>;
}

function Logo() {
  return <a href="/" className="wordmark" aria-label="Dice Rush, về sảnh"><Dice /><span>DICE<span>RUSH</span></span></a>;
}

export default function AdventureHub({ account, profile }: { account: ReturnType<typeof useAccount>; profile: Profile }) {
  const { authorized, reloadProfile } = account;
  const [view, setView] = useState<View>(() => {
    const requested = new URLSearchParams(location.search).get('view');
    return navigation.find(([id]) => id === requested)?.[0] ?? (location.pathname.replace(/\/$/, '') === '/adventure' ? 'adventure' : 'lobby');
  });
  const [profileOpen, setProfileOpen] = useState(() => new URLSearchParams(location.search).get('view') === 'profile');
  const avatar = useRef<HTMLButtonElement>(null);
  const [worldId, setWorldId] = useState('');
  const [stageId, setStageId] = useState('');
  const [game, setGame] = useState<AdventureSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [failed, setFailed] = useState(false);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const results = useRef(new Map<string, Promise<AdventureOutcome>>());

  const wallet = useResource<Wallet>(`${api}/wallet`, authorized);
  const worlds = useResource<World[]>(`${adventure}/worlds`, authorized);
  const active = useResource<AdventureSession | null>(`${adventure}/matches/active`, authorized);
  const quests = useResource<QuestList>(view === 'quests' ? `${api}/quests` : null, authorized);
  const achievements = useResource<{ achievements: Achievement[] }>(view === 'achievements' ? `${api}/achievements` : null, authorized);
  const inventory = useResource<Inventory>(`${api}/inventory`, authorized);
  const world = worlds.data?.find(({ id }) => id === worldId) ?? worlds.data?.[0];
  const selected = world?.stages.find(({ id }) => id === stageId) ?? world?.stages[0];
  const stageDetails = useResource<Stage>(view === 'adventure' && selected ? `${adventure}/stages/${encodeURIComponent(selected.id)}` : null, authorized);
  const stage = stageDetails.data?.id === selected?.id ? stageDetails.data : selected;

  useEffect(() => {
    if (view !== 'quests' || !quests.data) return;
    const untilReset = new Date(quests.data.resetAt).getTime() - Date.now();
    if (!Number.isFinite(untilReset)) return;
    const timer = window.setTimeout(quests.reload, Math.max(0, untilReset) + 250);
    return () => window.clearTimeout(timer);
  }, [view, quests.data, quests.reload]);

  const refreshProgress = useCallback(() => {
    wallet.reload();
    worlds.reload();
    active.reload();
    quests.reload();
    achievements.reload();
    inventory.reload();
    stageDetails.reload();
    void reloadProfile().catch(() => undefined);
  }, [wallet.reload, worlds.reload, active.reload, quests.reload, achievements.reload, inventory.reload, stageDetails.reload, reloadProfile]);

  const starter = useMemo(() => createStageStarter(newRequestId, (id, requestId) =>
    authorized<AdventureSession>(`${adventure}/stages/${encodeURIComponent(id)}/start`, { method: 'POST', body: JSON.stringify({ requestId }) })), [authorized]);

  const checkout = useMemo(() => createShopCheckout(newRequestId, (purchase) =>
    authorized<PurchaseReceipt>(`${api}/shop/purchase`, { method: 'POST', body: JSON.stringify(purchase) })), [authorized]);

  const gameId = game?.snapshot.matchId;
  const finish = useCallback(() => {
    if (!gameId) return Promise.reject(new Error('Adventure session is missing'));
    const prior = results.current.get(gameId);
    if (prior) return prior;
    const operation = authorized<AdventureOutcome>(`${adventure}/matches/${encodeURIComponent(gameId)}/finish`, { method: 'POST' })
      .then((result) => { refreshProgress(); return result; })
      .catch((error: unknown) => { results.current.delete(gameId); throw error; });
    results.current.set(gameId, operation);
    return operation;
  }, [authorized, gameId, refreshProgress]);

  function select(next: View) {
    setView(next);
    setConfirmAbandon(false);
    setNotice('');
    if (next === 'adventure') { active.reload(); worlds.reload(); stageDetails.reload(); }
  }

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setNotice('');
    try {
      await action();
      setFailed(false);
    } catch (error) {
      setFailed(true);
      setNotice(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function enter(session: AdventureSession) {
    setWorldId(session.stage.worldId);
    setStageId(session.stage.id);
    setGame(session);
    setConfirmAbandon(false);
  }

  function startStage(id: string) {
    void run(async () => {
      try {
        const session = await starter(id);
        active.setData(session);
        wallet.reload();
        enter(session);
      } catch (error) {
        active.reload();
        wallet.reload();
        throw error;
      }
    });
  }

  function resumeStage() {
    void run(async () => {
      const session = await authorized<AdventureSession | null>(`${adventure}/matches/active`);
      active.setData(session);
      if (session) enter(session);
      else { refreshProgress(); setNotice('Chặng đang chơi đã kết thúc. Tiến trình đã được tải lại.'); }
    });
  }

  function abandonStage(id: string) {
    void run(async () => {
      const outcome = await authorized<AdventureOutcome>(`${adventure}/matches/${encodeURIComponent(id)}/abandon`, { method: 'POST' });
      active.setData(null);
      setConfirmAbandon(false);
      refreshProgress();
      setNotice(outcome.status === 'ABANDONED' ? 'Đã bỏ chặng. Năng lượng đã dùng sẽ không được hoàn lại.' : `Chặng đã kết thúc. Bạn nhận ${outcome.stars} sao, ${outcome.gold} vàng và ${outcome.xp} XP.`);
    });
  }

  function claim(id: string, periodId: string) {
    void run(async () => {
      const reward = await authorized<{ rewardGold: number }>(`${api}/quests/${encodeURIComponent(id)}/claim`, { method: 'POST', body: JSON.stringify({ periodId }) });
      quests.reload();
      wallet.reload();
      setNotice(`Đã nhận ${reward.rewardGold} vàng.`);
    });
  }

  function equip(item: Cosmetic) {
    void run(async () => {
      const next = await authorized<Inventory>(`${api}/inventory/equip`, { method: 'PATCH', body: JSON.stringify({ itemId: item.id, slot: item.slot }) });
      inventory.setData(next);
      setNotice(`Đã trang bị ${item.name}.`);
    });
  }

  if (game) return <GameView key={game.snapshot.matchId} adventure={{
    source: { initial: game.snapshot, endpoint: `${adventure}/matches`, request: authorized },
    stage: game.stage,
    appearance: { ...equippedAppearance(game.cosmetics), ...toGameAppearance(game.cosmetics, inventory.data?.items ?? []) },
    finish,
    onBack: () => { setGame(null); select('adventure'); refreshProgress(); },
  }} />;

  const inLobby = view === 'lobby';
  const initials = profile.displayName.trim().split(/\s+/).slice(-2).map((word) => Array.from(word)[0]).join('').toLocaleUpperCase('vi') || 'DR';
  return <div className={`app-shell dashboard-shell${inLobby ? ' dashboard-lobby' : ' dashboard-section'}`}>
    <header className="topbar hub-topbar">
      <Logo />
      <div className="hub-account">
        <WalletBar wallet={wallet.data} failure={wallet.failure} reload={wallet.reload} />
        <button type="button" ref={avatar} className="lobby-profile" onClick={() => setProfileOpen(true)}
          data-testid="nav-profile" aria-label="Hồ sơ người chơi" aria-haspopup="dialog" aria-expanded={profileOpen}>
          <span className="lobby-profile-name"><strong>{profile.displayName}</strong><small>Cấp {profile.level}</small></span>
          <span className="lobby-avatar" aria-hidden="true">{initials}</span>
        </button>
      </div>
    </header>
    <nav className="hub-nav" aria-label="Điều hướng Adventure">
      {navigation.map(([id, label]) => <button key={id} data-testid={`nav-${id}`} aria-current={view === id ? 'page' : undefined} onClick={() => select(id)}><HubIcon name={id} /><span>{label}</span></button>)}
    </nav>
    <main className="hub-main" id="hub-main">
      {notice && <p className={`hub-message ${failed ? 'notice' : 'success-note'}`} role={failed ? 'alert' : 'status'}>{notice}</p>}
      {view === 'lobby' && <Lobby profile={profile} inventory={inventory.data} continues={Boolean(active.data)}
        adventure={() => select('adventure')} collection={() => select('collection')} />}
      {view === 'adventure' && <section className="hub-menu-screen hub-map-screen" data-menu-tone="adventure">
        <HubMenuTitle icon="adventure" title="Bản đồ Adventure" aside={worlds.data ? <strong>{worlds.data.length} thế giới</strong> : undefined}>
          Chọn thế giới, xem mục tiêu và vượt từng chặng để thu thập sao.
        </HubMenuTitle>
        {active.data && <section className="active-card" aria-label="Chặng đang chơi">
          <div><span className="hub-kicker">Đang chơi</span><h2>{active.data.stage.title}</h2></div>
          <div className="active-actions">
            <button className="primary" data-testid="adventure-resume" disabled={busy} onClick={resumeStage}>Tiếp tục chặng</button>
            <button className="quiet" data-testid="adventure-abandon" disabled={busy || confirmAbandon} onClick={() => setConfirmAbandon(true)}>Bỏ chặng</button>
          </div>
          {confirmAbandon && <div className="abandon-warning"><p>Năng lượng đã dùng cho chặng này sẽ không được hoàn lại.</p><button className="quiet" disabled={busy} onClick={() => setConfirmAbandon(false)}>Quay lại</button><button className="primary" data-testid="adventure-abandon-confirm" disabled={busy} onClick={() => abandonStage(active.data!.snapshot.matchId)}>Xác nhận bỏ</button></div>}
        </section>}
        {active.failure && <p className="notice" role="status">{active.failure} <button className="quiet" onClick={active.reload}>Tải chặng đang chơi</button></p>}
        {worlds.data ? <div className="adventure-layout">
          <StageList worlds={worlds.data} world={world} selected={selected} chooseWorld={(id) => { setWorldId(id); setStageId(''); }} chooseStage={setStageId} />
          {stage && <aside className="stage-detail" aria-label="Thông tin chặng đã chọn">
            <p className="hub-kicker">{world?.title} · Chi tiết chặng</p>
            <h2>{stage.title}</h2><p>{stage.description}</p>
            <Stars count={stage.bestStars} />
            <ul className="stage-goals"><li>Về đúng ô đích trong {stage.maxTurns} lượt</li><li>Hai sao trong tối đa {stage.twoStarTurnLimit} lượt</li><li>Ba sao khi đạt hai sao và thu {stage.threeStarMinRunCoins} xu</li></ul>
            <p className="reward-label">Thưởng khi thắng · +{stage.bestStars ? stage.repeatWinGold : stage.firstWinGold} vàng · +{stage.bestStars ? stage.repeatWinXp : stage.firstWinXp} XP</p>
            <button className="primary" data-testid="adventure-start" disabled={busy || !stage.unlocked || Boolean(active.data) || wallet.data?.energy === 0} onClick={() => startStage(stage.id)}>{stage.unlocked ? 'Bắt đầu · 1 năng lượng' : 'Chặng đang khóa'}</button>
            {wallet.data?.energy === 0 && <p className="notice">Chờ hồi năng lượng để mở chặng.</p>}
          </aside>}
        </div> : <ResourceNotice failure={worlds.failure} reload={worlds.reload} />}
      </section>}
      {view === 'quests' && (quests.data ? <QuestScreen data={quests.data} busy={busy} claim={claim} /> : <ResourceNotice failure={quests.failure} reload={quests.reload} />)}
      {view === 'achievements' && (achievements.data ? <AchievementScreen data={achievements.data.achievements} /> : <ResourceNotice failure={achievements.failure} reload={achievements.reload} />)}
      {view === 'collection' && (inventory.data ? <CollectionScreen inventory={inventory.data} equip={equip} busy={busy} /> : <ResourceNotice failure={inventory.failure} reload={inventory.reload} />)}
      {view === 'shop' && <ShopScreen request={authorized} purchase={checkout} gold={wallet.data?.gold} onPurchase={() => { wallet.reload(); inventory.reload(); }} />}
    </main>
    {profileOpen && <ProfileDialog profile={profile} save={account.saveProfile} logout={account.logout} onClose={() => {
      setProfileOpen(false);
      window.requestAnimationFrame(() => avatar.current?.focus({ preventScroll: true }));
    }} />}
  </div>;
}
