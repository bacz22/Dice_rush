import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dice, GameView } from '../GameView';
import { errorMessage, newRequestId } from '../api';
import { MAIN_LOBBY_PATH } from '../routes';
import { createStageStarter, toGameAppearance } from './flow';
import { equippedAppearance } from '../board-media/style-catalog';
import { AchievementScreen, StageList, Stars } from './Screens';
import { ProfileButton, ProfileDialog } from './ProfileHub';
import { InventoryDialog } from './InventoryDialog';
import { QuestBook, useQuestList } from './QuestBook';
import type { Achievement, AdventureOutcome, AdventureSession, Profile, Stage, Wallet, World } from './types';
import type { useAccount } from './useAccount';
import { useInventory } from './useInventory';
import { useResource } from './useResource';
import { WalletBar } from './WalletBar';
import { HubIcon, HubMenuTitle } from './HubMenu';
import { createShopCheckout, type PurchaseReceipt } from '../shop/checkout';
import { ShopScreen, ShopTitle } from '../shop/ShopScreen';
import { ShopHub } from '../shop/ShopHub';
import './adventure.css';

const api = '/api/v1';
const adventure = `${api}/adventure`;
const navigation = [
  ['adventure', 'Bản đồ'], ['quests', 'Nhiệm vụ'],
  ['achievements', 'Thành tựu'], ['collection', 'Túi đồ'], ['shop', 'Cửa hàng'],
] as const;
type View = Exclude<(typeof navigation)[number][0], 'collection'>;

function currentView(): View {
  const requested = new URLSearchParams(location.search).get('view');
  const view = navigation.find(([id]) => id === requested)?.[0];
  return !view || view === 'collection' ? 'adventure' : view;
}

function ResourceNotice({ failure, reload }: { failure: string; reload: () => void }) {
  return failure ? <div className="load-panel"><p className="notice" role="alert">{failure}</p><button className="quiet" onClick={reload}>Thử lại</button></div> : <p className="load-panel" role="status">Đang tải…</p>;
}

function Logo() {
  return <a href={MAIN_LOBBY_PATH} className="wordmark" aria-label="Dice Rush, về sảnh"><Dice /><span>DICE<span>RUSH</span></span></a>;
}

export default function AdventureHub({ account, profile }: { account: ReturnType<typeof useAccount>; profile: Profile }) {
  const { authorized, reloadProfile } = account;
  const [view, setView] = useState<View>(currentView);
  const [profileOpen, setProfileOpen] = useState(() => new URLSearchParams(location.search).get('view') === 'profile');
  const [inventoryOpen, setInventoryOpen] = useState(false);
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
  const legacyMap = view === 'adventure';
  const worlds = useResource<World[]>(legacyMap ? `${adventure}/worlds` : null, authorized);
  const active = useResource<AdventureSession | null>(legacyMap ? `${adventure}/matches/active` : null, authorized);
  const showQuestStatus = view === 'quests';
  const dailyQuests = useQuestList(authorized, profile.id, showQuestStatus, 'daily');
  const weeklyQuests = useQuestList(authorized, profile.id, showQuestStatus, 'weekly');
  const achievements = useResource<{ achievements: Achievement[] }>(view === 'achievements' ? `${api}/achievements` : null, authorized);
  const inventory = useInventory(authorized, profile.id);
  const world = worlds.data?.find(({ id }) => id === worldId) ?? worlds.data?.[0];
  const selected = world?.stages.find(({ id }) => id === stageId) ?? world?.stages[0];
  const stageDetails = useResource<Stage>(view === 'adventure' && selected ? `${adventure}/stages/${encodeURIComponent(selected.id)}` : null, authorized);
  const stage = stageDetails.data?.id === selected?.id ? stageDetails.data : selected;

  useEffect(() => {
    function syncLocation() {
      setView(currentView());
      setGame(null);
      setConfirmAbandon(false);
      setNotice('');
      setProfileOpen(new URLSearchParams(location.search).get('view') === 'profile');
      setInventoryOpen(false);
      active.reload();
    }
    window.addEventListener('popstate', syncLocation);
    return () => window.removeEventListener('popstate', syncLocation);
  }, [active.reload]);

  const refreshProgress = useCallback(() => {
    wallet.reload();
    worlds.reload();
    active.reload();
    dailyQuests.reload();
    weeklyQuests.reload();
    achievements.reload();
    inventory.reload();
    stageDetails.reload();
    void reloadProfile().catch(() => undefined);
  }, [wallet.reload, worlds.reload, active.reload, dailyQuests.reload, weeklyQuests.reload, achievements.reload, inventory.reload, stageDetails.reload, reloadProfile]);

  const starter = useMemo(() => createStageStarter(newRequestId, (id, requestId) =>
    authorized<AdventureSession>(`${adventure}/stages/${encodeURIComponent(id)}/start`, { method: 'POST', body: JSON.stringify({ requestId }) })), [authorized]);

  const checkout = useMemo(() => createShopCheckout(newRequestId, (purchase) =>
    authorized<PurchaseReceipt>(`${api}/shop/purchase`, { method: 'POST', body: JSON.stringify(purchase) })), [authorized]);

  function refreshShop() {
    wallet.reload();
    inventory.reload();
  }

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
    const url = new URL(location.href);
    url.pathname = '/adventure';
    url.searchParams.delete('resume');
    url.searchParams.set('view', next === 'adventure' ? 'map' : next);
    if (url.href !== location.href) window.history.pushState(null, '', url);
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

  const enter = useCallback((session: AdventureSession) => {
    setWorldId(session.stage.worldId);
    setStageId(session.stage.id);
    setGame(session);
    setConfirmAbandon(false);
  }, []);

  useEffect(() => {
    if (view !== 'adventure' || active.data === undefined) return;
    const url = new URL(location.href);
    if (url.searchParams.get('resume') !== '1') return;
    url.searchParams.delete('resume');
    window.history.replaceState(window.history.state, '', url);
    if (active.data) enter(active.data);
  }, [active.data, enter, view]);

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

  if (game) return <GameView key={game.snapshot.matchId} adventure={{
    source: { initial: game.snapshot, endpoint: `${adventure}/matches`, request: authorized },
    stage: game.stage,
    appearance: { ...equippedAppearance(game.cosmetics), ...toGameAppearance(game.cosmetics, inventory.data?.items ?? []) },
    finish,
    onBack: () => { setGame(null); select('adventure'); refreshProgress(); },
  }} />;

  const accountControls = <div className="hub-account">
    <WalletBar wallet={wallet.data} failure={wallet.failure} reload={wallet.reload} legacyEnergy={legacyMap} />
    <ProfileButton profile={profile} buttonRef={avatar} open={profileOpen} onOpen={() => {
      setProfileOpen(true);
      void reloadProfile().catch(() => undefined);
      wallet.reload();
    }} />
  </div>;
  const feedback = notice && <p className={`hub-message ${failed ? 'notice' : 'success-note'}`} role={failed ? 'alert' : 'status'}>{notice}</p>;

  return <div className="app-shell dashboard-shell dashboard-section">
    <header className="topbar hub-topbar"><Logo />{accountControls}</header>
    <nav className="hub-nav" aria-label="Điều hướng Adventure">
      <a href={MAIN_LOBBY_PATH} data-testid="nav-lobby"><HubIcon name="lobby" /><span>Sảnh</span></a>
      {navigation.map(([id, label]) => {
        if (id === 'adventure' && !legacyMap) return <a key={id} href="/adventure" data-testid="nav-adventure"><HubIcon name={id} /><span>Adventure</span></a>;
        if (id === 'collection') return <button key={id} type="button" data-testid="nav-collection" aria-haspopup="dialog"
          aria-expanded={inventoryOpen} onClick={() => setInventoryOpen(true)}><HubIcon name={id} /><span>{label}</span></button>;
        return <button key={id} data-testid={`nav-${id}`} aria-current={view === id ? 'page' : undefined} onClick={() => select(id)}><HubIcon name={id} /><span>{label}</span></button>;
      })}
    </nav>
    <main className="hub-main" id="hub-main" tabIndex={-1}>
      {feedback}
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
      {view === 'quests' && <QuestBook daily={dailyQuests} weekly={weeklyQuests} request={authorized} onReward={wallet.reload} />}
      {view === 'achievements' && (achievements.data ? <AchievementScreen data={achievements.data.achievements} /> : <ResourceNotice failure={achievements.failure} reload={achievements.reload} />)}
      {view === 'shop' && <div className="shop-screen">
        <ShopTitle onOpenInventory={() => setInventoryOpen(true)} />
        <ShopHub request={authorized} playerId={profile.id} jumpToSkins={new URLSearchParams(location.search).has('item')} onPurchase={refreshShop}
          skins={<ShopScreen request={authorized} purchase={checkout} gold={wallet.data?.gold}
            onPurchase={refreshShop} onOpenInventory={() => setInventoryOpen(true)} />} />
      </div>}
    </main>
    {inventoryOpen && <InventoryDialog inventory={inventory.data} failure={inventory.failure} reload={inventory.reload} equip={inventory.equip}
      busy={inventory.busy} feedback={inventory.feedback} onClose={() => setInventoryOpen(false)} />}
    {profileOpen && <ProfileDialog profile={profile} gold={wallet.data?.gold} reloadWallet={wallet.reload} request={authorized}
      saving={account.savingProfile} save={account.saveProfile} logout={account.logout} onClose={() => {
      setProfileOpen(false);
      window.requestAnimationFrame(() => avatar.current?.focus({ preventScroll: true }));
    }} />}
  </div>;
}
