import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { newRequestId } from '../api';
import { HubIcon } from '../adventure/HubMenu';
import { AchievementScreen, AuthPanel, AuthScreen } from '../adventure/Screens';
import { ProfileButton, ProfileDialog } from '../adventure/ProfileHub';
import AdventureJourney from '../adventure/AdventureJourney';
import { HubDialog } from '../adventure/HubDialog';
import { InventoryDialog } from '../adventure/InventoryDialog';
import { QuestBook, useQuestList } from '../adventure/QuestBook';
import type { useAccount } from '../adventure/useAccount';
import { useInventory } from '../adventure/useInventory';
import { useResource } from '../adventure/useResource';
import { WalletBar } from '../adventure/WalletBar';
import type { Achievement, Profile, QuestList } from '../adventure/types';
import { equippedAppearance } from '../board-media/style-catalog';
import { Dice, type JourneyLobbyState } from '../GameView';
import { EffectSettings } from '../effect-settings/EffectSettings';
import { MobileOrientation } from '../MobileOrientation';
import { LOBBY_ACHIEVEMENTS_PANEL, LOBBY_INVENTORY_PANEL, LOBBY_QUESTS_PANEL, LOBBY_SHOP_PANEL, MAIN_LOBBY_PATH, PVE_PATH, PVP_PATH, type LobbyModePath } from '../routes';
import { createShopCheckout, type PurchaseReceipt } from '../shop/checkout';
import { JourneyVipDialog } from '../shop/JourneyVipDialog';
import { ShopDialog } from '../shop/ShopDialog';
import LobbyPreviewBoard from './LobbyPreviewBoard';
import pveArt from './mode-pve.jpg';
import pvpArt from './mode-pvp.jpg';
import '../adventure/hub-back.css';
import './lobby-preview.css';

const sections = [
  { id: 'collection', label: 'Túi đồ' },
  { id: 'shop', label: 'Cửa hàng' },
  { id: 'quests', label: 'Nhiệm vụ' },
  { id: 'achievements', label: 'Thành tựu' },
] as const;

function pickingMode() {
  return new URLSearchParams(location.search).get('view') === 'modes';
}

function openingInventory() {
  return new URLSearchParams(location.search).get('panel') === LOBBY_INVENTORY_PANEL;
}

function openingQuests() {
  return new URLSearchParams(location.search).get('panel') === LOBBY_QUESTS_PANEL;
}

function openingAchievements() {
  return new URLSearchParams(location.search).get('panel') === LOBBY_ACHIEVEMENTS_PANEL;
}

type ShopSelection = { itemId?: string };

function linkedShop(): ShopSelection | null {
  const params = new URLSearchParams(location.search);
  return params.get('panel') === LOBBY_SHOP_PANEL ? { itemId: params.get('item') || undefined } : null;
}

function clearPanelLink() {
  const url = new URL(location.href);
  if (!url.searchParams.has('panel')) return;
  url.searchParams.delete('panel');
  window.history.replaceState(window.history.state, '', url);
}

function playingJourney() {
  const view = new URLSearchParams(location.search).get('view');
  return location.pathname.replace(/\/$/, '') === '/adventure' && (!view || view === 'adventure');
}

const modeExitFallbackMs = 2500;
const dailyQuestLabels: Record<string, string> = { 'roll-20': 'Tung xúc xắc', 'win-2': 'Thắng Adventure' };

function DailyQuestProgress({ data, failure }: { data?: QuestList; failure: string }) {
  return <div className="preview-daily-quests" role="group" aria-label="Tiến trình nhiệm vụ hằng ngày" data-testid="lobby-daily-quests">
    {data ? data.quests.slice(0, 2).map((quest) => {
      const amount = Math.min(quest.progress, quest.target);
      return <div className="preview-daily-quest" key={quest.id}>
        <span>{dailyQuestLabels[quest.id] ?? quest.name}</span><strong>{amount}/{quest.target}</strong>
        <progress value={amount} max={quest.target} aria-label={quest.name} />
      </div>;
    }) : <small role="status">{failure ? 'Chưa tải tiến trình' : 'Đang tải tiến trình…'}</small>}
  </div>;
}

function SignedInControls({ account, profile, logout, journey, showWallet }: {
  account: ReturnType<typeof useAccount>; profile: Profile; logout: () => Promise<void>; journey: JourneyLobbyState; showWallet: boolean;
}) {
  const [profileOpen, setProfileOpen] = useState(false);
  const avatar = useRef<HTMLButtonElement>(null);

  function closeProfile() {
    setProfileOpen(false);
    window.requestAnimationFrame(() => avatar.current?.focus({ preventScroll: true }));
  }

  return <>
    {journey.reloadWallet && <div className="preview-wallet preview-slide" hidden={!showWallet}
      ref={(element) => { if (element) element.inert = !showWallet; }}>
      <WalletBar wallet={journey.wallet} failure={journey.walletFailure ?? ''} reload={journey.reloadWallet} />
    </div>}
    <ProfileButton profile={profile} buttonRef={avatar} open={profileOpen} onOpen={() => {
      setProfileOpen(true);
      void account.reloadProfile().catch(() => undefined);
      journey.reloadWallet?.();
    }} />
    {profileOpen && <ProfileDialog profile={profile} gold={journey.wallet?.gold} reloadWallet={journey.reloadWallet}
      request={account.authorized} saving={account.savingProfile} save={account.saveProfile} logout={logout} onClose={closeProfile} />}
  </>;
}

export default function LobbyPreview({ account, openMode, focusMode, onModeFocusRestored, leavingForMode }: {
  account: ReturnType<typeof useAccount>; openMode: (mode: LobbyModePath, event: MouseEvent<HTMLAnchorElement>) => void;
  focusMode: LobbyModePath | null; onModeFocusRestored: () => void; leavingForMode: boolean;
}) {
  const { checking, restore } = account;
  const profile = checking ? null : account.profile;
  const [ready, setReady] = useState(pickingMode);
  const [racing, setRacing] = useState(playingJourney);
  const [modesLeaving, setModesLeaving] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [inventoryOpen, setInventoryOpen] = useState(openingInventory);
  const [mailOpen, setMailOpen] = useState(false);
  const [questsOpen, setQuestsOpen] = useState(openingQuests);
  const [achievementsOpen, setAchievementsOpen] = useState(openingAchievements);
  const [shop, setShop] = useState<ShopSelection | null>(linkedShop);
  const [vipOpener, setVipOpener] = useState<HTMLButtonElement | null>(null);
  const [walletRefresh, setWalletRefresh] = useState(0);
  const authButton = useRef<HTMLButtonElement>(null);
  const authDialog = useRef<HTMLDialogElement>(null);
  const playButton = useRef<HTMLButtonElement>(null);
  const adventureButton = useRef<HTMLButtonElement>(null);
  const inventoryButton = useRef<HTMLButtonElement>(null);
  const mailButton = useRef<HTMLButtonElement>(null);
  const questsButton = useRef<HTMLButtonElement>(null);
  const achievementsButton = useRef<HTMLButtonElement>(null);
  const shopButton = useRef<HTMLButtonElement>(null);
  const wasReady = useRef(ready);
  const wasRacing = useRef(racing);
  const signedIn = Boolean(profile);
  const showAuth = !signedIn && authOpen;
  const inventory = useInventory(account.authorized, profile?.id);
  const appearance = equippedAppearance(signedIn ? inventory.data?.equipped : undefined);
  const { authorized } = account;
  const showModes = ready && !racing && signedIn;
  useEffect(() => {
    if (!showModes) setMailOpen(false);
  }, [showModes]);
  useEffect(() => {
    if (!racing || !signedIn) setVipOpener(null);
  }, [racing, signedIn]);
  const dailyQuests = useQuestList(authorized, profile?.id, showModes, 'daily');
  const weeklyQuests = useQuestList(authorized, profile?.id, showModes && questsOpen, 'weekly');
  const achievements = useResource<{ achievements: Achievement[] }>(showModes && achievementsOpen ? '/api/v1/achievements' : null, authorized, profile?.id);
  const achievementList = achievements.data?.achievements;
  const refreshQuests = useCallback(() => {
    dailyQuests.reload();
    weeklyQuests.reload();
  }, [dailyQuests.reload, weeklyQuests.reload]);
  const checkout = useMemo(() => createShopCheckout(newRequestId, (purchase) =>
    authorized<PurchaseReceipt>('/api/v1/shop/purchase', { method: 'POST', body: JSON.stringify(purchase) })), [authorized, profile?.id]);

  const restoreModeFocus = useCallback((card: HTMLAnchorElement | null) => {
    if (!card || card.pathname !== focusMode) return;
    window.requestAnimationFrame(() => {
      if (!card.isConnected || card.closest('[inert]')) return;
      card.focus({ preventScroll: true });
      if (document.activeElement === card) onModeFocusRestored();
    });
  }, [focusMode, onModeFocusRestored]);

  useEffect(() => {
    function syncMode() {
      setVipOpener(null);
      setModesLeaving(false);
      setReady(pickingMode());
      setRacing(playingJourney());
      setInventoryOpen(openingInventory());
      setMailOpen(false);
      setQuestsOpen(openingQuests());
      setAchievementsOpen(openingAchievements());
      setShop(linkedShop());
    }
    window.addEventListener('popstate', syncMode);
    return () => window.removeEventListener('popstate', syncMode);
  }, []);

  useEffect(() => {
    if (!modesLeaving) return;
    const timer = window.setTimeout(() => setModesLeaving(false), modeExitFallbackMs);
    return () => window.clearTimeout(timer);
  }, [modesLeaving]);

  useEffect(() => {
    function refreshFromHistory(event: PageTransitionEvent) {
      if (event.persisted) {
        void restore();
        inventory.reload();
        refreshQuests();
        achievements.reload();
      }
    }
    window.addEventListener('pageshow', refreshFromHistory);
    return () => window.removeEventListener('pageshow', refreshFromHistory);
  }, [restore, inventory.reload, refreshQuests, achievements.reload]);

  useLayoutEffect(() => {
    if (!ready && !racing && (wasReady.current || wasRacing.current)) playButton.current?.focus({ preventScroll: true });
    wasReady.current = ready;
    wasRacing.current = racing;
    if (!ready || racing || checking || showAuth || inventoryOpen || mailOpen || questsOpen || achievementsOpen || shop) return;
    if (signedIn && focusMode) return;
    (signedIn ? adventureButton : authButton).current?.focus({ preventScroll: true });
  }, [ready, racing, checking, signedIn, showAuth]);

  useLayoutEffect(() => {
    const dialog = authDialog.current;
    if (!showAuth || !dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [showAuth]);

  function closeAuth() {
    setAuthOpen(false);
    window.requestAnimationFrame(() => authButton.current?.focus({ preventScroll: true }));
  }

  function closeInventory() {
    clearPanelLink();
    setInventoryOpen(false);
    window.requestAnimationFrame(() => inventoryButton.current?.focus({ preventScroll: true }));
  }

  function closeMail() {
    setMailOpen(false);
    window.requestAnimationFrame(() => mailButton.current?.focus({ preventScroll: true }));
  }

  function openShop(itemId?: string) {
    clearPanelLink();
    setInventoryOpen(false);
    setShop({ itemId });
  }

  function closeShop() {
    clearPanelLink();
    setShop(null);
    window.requestAnimationFrame(() => shopButton.current?.focus({ preventScroll: true }));
  }

  function closeVip() {
    setVipOpener(null);
    window.requestAnimationFrame(() => vipOpener?.focus({ preventScroll: true }));
  }

  function closeQuests() {
    clearPanelLink();
    setQuestsOpen(false);
    window.requestAnimationFrame(() => questsButton.current?.focus({ preventScroll: true }));
  }

  function closeAchievements() {
    clearPanelLink();
    setAchievementsOpen(false);
    window.requestAnimationFrame(() => achievementsButton.current?.focus({ preventScroll: true }));
  }

  async function logout() {
    await account.logout();
    if (racing) leaveJourney(false);
    closeInventory();
    setMailOpen(false);
    setShop(null);
    setQuestsOpen(false);
    setAchievementsOpen(false);
    inventory.setData(undefined);
    window.requestAnimationFrame(() => authButton.current?.focus({ preventScroll: true }));
  }

  function openModes() {
    const url = new URL(location.href);
    url.searchParams.set('view', 'modes');
    window.history.pushState({ diceRushFromMenu: true }, '', url);
    setReady(true);
  }

  function closeModes() {
    if (window.history.state?.diceRushFromMenu === true) {
      window.history.back();
      return;
    }
    const url = new URL(location.href);
    url.searchParams.delete('view');
    window.history.replaceState(window.history.state, '', url);
    setReady(false);
  }

  function enterJourney() {
    window.history.pushState({ diceRushFromModes: true }, '', '/adventure');
    setModesLeaving(ready && !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    setRacing(true);
  }

  function leaveJourney(showModes = true) {
    setVipOpener(null);
    void account.reloadProfile().catch(() => undefined);
    if (showModes && window.history.state?.diceRushFromModes === true) {
      window.history.back();
      return;
    }
    window.history.replaceState(null, '', showModes ? MAIN_LOBBY_PATH : '/');
    setRacing(false);
    setReady(showModes);
    setModesLeaving(false);
  }

  function renderLobby(journey: JourneyLobbyState = {}) {
    const renderModeOptions = showModes || modesLeaving;
    const hidePlayControls = !showModes && !racing;
    const lobbyControlsReady = Boolean(journey.reloadWallet || journey.sessionFailure);
    const setModeInert = (element: HTMLElement | null) => { if (element) element.inert = !showModes; };
    const entry = !ready && !racing;
    return <>
    <button type="button" className="hub-back preview-mode-back"
      data-testid={entry ? 'entry-brand-die' : racing ? 'adventure-home' : 'lobby-mode-back'}
      aria-label={entry ? undefined : racing ? 'Về sảnh' : 'Quay lại'} aria-hidden={entry || undefined}
      disabled={entry} onClick={racing ? () => leaveJourney() : closeModes}>
      <span className="wordmark preview-back-die" aria-hidden="true"><Dice /></span>
      <span className="preview-back-icon" aria-hidden="true">←</span>
      <span className="preview-back-label" aria-hidden="true">{racing && 'Về sảnh'}</span>
    </button>
    {(!racing || modesLeaving) && <h1 className="preview-brand" aria-label="Dice Rush" aria-hidden={racing || undefined}
      data-exiting={modesLeaving || undefined}>
      <span className="preview-brand-entry" aria-hidden="true">
        <span className="preview-brand-word">Dice</span><span className="preview-brand-word">Rush</span>
      </span>
      <span className="preview-brand-ready" aria-hidden="true">
        <span className="preview-brand-word">Dice</span><span className="preview-brand-word">Rush</span>
      </span>
    </h1>}
    {racing && journey.region && <h1 className="preview-journey-region" id="course-title" data-journey-map={journey.region.map}>{journey.region.name}</h1>}

    <div className="preview-account" data-testid="preview-account">
      {profile ? <SignedInControls key={profile.id} account={account} profile={profile} logout={logout} journey={journey} showWallet={ready || racing} />
        : <button type="button" className="quiet preview-auth-action" ref={authButton} aria-haspopup="dialog"
          aria-expanded={showAuth} disabled={checking} onClick={() => setAuthOpen(true)}>Đăng ký / Đăng nhập</button>}
    </div>

    {showModes && <EffectSettings hub />}

    {entry && <div className="preview-entry-actions">
      <button type="button" className="preview-play" ref={playButton} data-testid="lobby-mode-open" onClick={openModes}>
        <span className="preview-play-icon" aria-hidden="true">▶</span>
        <span>Chơi</span>
        <span className="preview-arrow" aria-hidden="true">›</span>
      </button>
    </div>}

    {showAuth && <dialog ref={authDialog} className="preview-auth-dialog" aria-labelledby="preview-auth-title"
      onCancel={(event) => { event.preventDefault(); closeAuth(); }}>
      <header>
        <h2 id="preview-auth-title">Đăng ký / Đăng nhập</h2>
        <button type="button" autoFocus className="quiet" aria-label="Đóng" onClick={closeAuth}>×</button>
      </header>
      <AuthPanel register={account.register} login={async (values) => {
        await account.login(values);
        setAuthOpen(false);
        if (!ready) window.requestAnimationFrame(() => playButton.current?.focus({ preventScroll: true }));
      }} />
    </dialog>}

    {signedIn && <div className="preview-mode-screen" data-testid={showModes ? 'lobby-mode-screen' : undefined}>
      <nav className="preview-rail preview-slide" aria-label="Menu sảnh" ref={setModeInert} hidden={!renderModeOptions}
        aria-hidden={!showModes || undefined}
        data-exiting={modesLeaving || undefined}
        onAnimationEnd={(event) => {
          if (event.animationName === 'preview-rail-out' && event.target === event.currentTarget.lastElementChild) setModesLeaving(false);
        }}>
        {sections.map(({ id, label }) => {
          if (id === 'collection') return <div key={id} className="preview-rail-pair">
            <button ref={inventoryButton} type="button" aria-label={label} aria-haspopup="dialog" aria-expanded={inventoryOpen}
              onClick={() => setInventoryOpen(true)} data-testid={`nav-${id}`}><HubIcon name={id} /><span>{label}</span></button>
            <button ref={mailButton} type="button" aria-label="Hộp thư" aria-haspopup="dialog" aria-expanded={mailOpen}
              onClick={() => setMailOpen(true)} data-testid="nav-mail"><HubIcon name="mail" /><span>Thư</span></button>
          </div>;
          if (id === 'shop') return <button key={id} ref={shopButton} type="button" aria-haspopup="dialog" aria-expanded={Boolean(shop)}
            onClick={() => openShop()} data-testid={`nav-${id}`}><HubIcon name={id} /><span>{label}</span></button>;
          if (id === 'quests') return <div key={id} className="preview-quest-entry">
            <button ref={questsButton} type="button" aria-haspopup="dialog" aria-expanded={questsOpen}
              onClick={() => { dailyQuests.reload(); setQuestsOpen(true); }} data-testid={`nav-${id}`}><HubIcon name={id} /><span>{label}</span></button>
            <DailyQuestProgress data={dailyQuests.data} failure={dailyQuests.failure} />
          </div>;
          return <button key={id} ref={achievementsButton} type="button" aria-haspopup="dialog" aria-expanded={achievementsOpen}
            onClick={() => setAchievementsOpen(true)} data-testid={`nav-${id}`}><HubIcon name={id} /><span>{label}</span></button>;
        })}
      </nav>

      <section className="preview-ready-controls preview-slide" aria-label={racing ? 'Xúc xắc' : 'Chọn cách chơi'}
        hidden={hidePlayControls} ref={(element) => { if (element) element.inert = hidePlayControls; }}>
        <div className="preview-solo-action">
          {!racing && <span id="preview-solo-label">Chơi đơn · Adventure</span>}
          {journey.sessionFailure && <p className="notice" role="alert">{journey.sessionFailure}</p>}
          <button type="button" autoFocus={showModes && !focusMode} ref={adventureButton} className="preview-roll" aria-describedby={racing ? undefined : 'preview-solo-label'}
            data-testid={racing ? 'roll-normal' : 'lobby-adventure'} hidden={journey.hideRoll}
            disabled={racing && !journey.action} aria-disabled={!journey.action} onClick={journey.action}>
            {racing ? <Dice /> : <HubIcon name="adventure" />}
            <span>{journey.actionLabel ?? (racing ? 'Tung xúc xắc' : 'Tiếp tục hành trình')}</span>
          </button>
        </div>
      </section>
        <div className="preview-mode-options preview-slide" role="group" aria-label="Chế độ chơi" ref={setModeInert}
          hidden={!renderModeOptions} aria-hidden={!showModes || undefined} data-exiting={modesLeaving || undefined}>
          <a href={PVE_PATH} ref={lobbyControlsReady ? restoreModeFocus : undefined} className="preview-mode-card" aria-label="PvE – Đấu với máy" data-testid="lobby-bot" onClick={(event) => openMode(PVE_PATH, event)}>
            <img src={pveArt} alt="" draggable={false} /><span>PvE</span>
          </a>
          <a href={PVP_PATH} ref={lobbyControlsReady ? restoreModeFocus : undefined} className="preview-mode-card" aria-label="PvP – Chơi với người khác" data-testid="lobby-multiplayer" onClick={(event) => openMode(PVP_PATH, event)}>
            <img src={pvpArt} alt="" draggable={false} /><span>PvP</span>
          </a>
        </div>
    </div>}

    </>;
  }

  if (racing && !profile) return <div className="app-shell">
    <header className="topbar"><a href={MAIN_LOBBY_PATH} className="wordmark" aria-label="Dice Rush, về sảnh"><Dice /><span>DICE<span>RUSH</span></span></a></header>
    {checking ? <p className="load-panel" role="status">Đang kiểm tra phiên đăng nhập…</p> : account.connectionError
      ? <div className="load-panel"><p className="notice" role="alert">{account.connectionError}</p><button className="quiet" onClick={() => void restore()}>Thử lại</button></div>
      : <AuthScreen login={account.login} register={account.register} />}
  </div>;

  return <MobileOrientation enabled={Boolean(account.profile)}>
    {profile ? <AdventureJourney key={profile.id} authorized={authorized} onBack={leaveJourney} walletRefresh={walletRefresh} onProgress={refreshQuests}
      lobby={{ ready, active: racing, paused: leavingForMode, loadout: appearance, openRace: enterJourney, openVip: setVipOpener, render: renderLobby }} />
      : <main className="lobby-preview" data-stage={ready ? 'ready' : 'entry'} data-testid="game-lobby" aria-label="Sảnh Dice Rush">
        <div className="preview-world" data-testid="race-loadout" data-pawn={appearance.pawn?.id} data-board={appearance.board?.id}>
          <LobbyPreviewBoard focused={ready} appearance={appearance} />
        </div>
        {renderLobby()}
      </main>}
    {ready && !racing && signedIn && inventoryOpen && <InventoryDialog inventory={inventory.data} failure={inventory.failure}
      reload={inventory.reload} equip={inventory.equip} busy={inventory.busy} feedback={inventory.feedback}
      onOpenShop={openShop} onClose={closeInventory} />}
    {showModes && mailOpen && <HubDialog className="preview-mail-dialog" title="Hộp thư" icon="mail" onClose={closeMail}>
      <p>Chưa có thư.</p>
    </HubDialog>}
    {showModes && questsOpen && <HubDialog className="quests-dialog" title="Nhiệm vụ" icon="quests" onClose={closeQuests}>
      <QuestBook daily={dailyQuests} weekly={weeklyQuests} request={authorized}
        onReward={() => setWalletRefresh((revision) => revision + 1)} />
    </HubDialog>}
    {showModes && achievementsOpen && <HubDialog className="achievement-dialog" title="Thành tựu" icon="achievements" onClose={closeAchievements}
      subtitle={achievementList && `${achievementList.filter(({ unlockedAt }) => unlockedAt).length}/${achievementList.length} đã mở`}>
      {achievements.failure && <div className="achievement-dialog-notice" role="alert">
        <span>Chưa tải được tiến trình thành tựu.</span><button type="button" className="quiet" onClick={achievements.reload}>Tải lại</button>
      </div>}
      {achievementList ? <AchievementScreen data={achievementList} />
        : !achievements.failure && <p className="achievement-dialog-notice" role="status">Đang tải thành tựu…</p>}
    </HubDialog>}
    {ready && !racing && profile && shop && <ShopDialog request={authorized} playerId={profile.id}
      purchase={checkout} itemId={shop.itemId} onClose={closeShop}
      onPurchase={() => { setWalletRefresh((revision) => revision + 1); inventory.reload(); }}
      onOpenInventory={() => { clearPanelLink(); setShop(null); setInventoryOpen(true); }} />}
    {racing && profile && vipOpener && <JourneyVipDialog request={authorized} playerId={profile.id}
      onPurchase={() => setWalletRefresh((revision) => revision + 1)} onClose={closeVip} />}
  </MobileOrientation>;
}
