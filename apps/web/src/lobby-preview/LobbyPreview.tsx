import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { HubIcon } from '../adventure/HubMenu';
import { AuthPanel, AuthScreen, ProfileButton, ProfileDialog } from '../adventure/Screens';
import AdventureJourney from '../adventure/AdventureJourney';
import { useAccount } from '../adventure/useAccount';
import { useResource } from '../adventure/useResource';
import { WalletBar } from '../adventure/WalletBar';
import type { Inventory, Profile } from '../adventure/types';
import { equippedAppearance } from '../board-media/style-catalog';
import { Dice, type JourneyLobbyState } from '../GameView';
import { EffectSettings } from '../effect-settings/EffectSettings';
import { MobileOrientation } from '../MobileOrientation';
import { MAIN_LOBBY_PATH } from '../routes';
import LobbyPreviewBoard from './LobbyPreviewBoard';
import pveArt from './mode-pve.jpg';
import pvpArt from './mode-pvp.jpg';
import './lobby-preview.css';

const sections = [
  { id: 'collection', label: 'Trang bị' },
  { id: 'shop', label: 'Cửa hàng' },
  { id: 'quests', label: 'Tiến độ' },
  { id: 'achievements', label: 'Thành tựu' },
] as const;

function pickingMode() {
  return new URLSearchParams(location.search).get('view') === 'modes';
}

function playingJourney() {
  const view = new URLSearchParams(location.search).get('view');
  return location.pathname.replace(/\/$/, '') === '/adventure' && (!view || view === 'adventure');
}

const modeExitFallbackMs = 2500;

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
    <ProfileButton profile={profile} buttonRef={avatar} open={profileOpen} onOpen={() => setProfileOpen(true)} />
    {profileOpen && <ProfileDialog profile={profile} save={account.saveProfile} logout={logout} onClose={closeProfile} />}
  </>;
}

export default function LobbyPreview() {
  const account = useAccount();
  const { checking, restore } = account;
  const profile = checking ? null : account.profile;
  const [ready, setReady] = useState(pickingMode);
  const [racing, setRacing] = useState(playingJourney);
  const [modesLeaving, setModesLeaving] = useState(false);
  const [botOpen, setBotOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const authButton = useRef<HTMLButtonElement>(null);
  const authDialog = useRef<HTMLDialogElement>(null);
  const playButton = useRef<HTMLButtonElement>(null);
  const botButton = useRef<HTMLButtonElement>(null);
  const adventureButton = useRef<HTMLButtonElement>(null);
  const wasReady = useRef(ready);
  const wasRacing = useRef(racing);
  const coursesId = useId();
  const signedIn = Boolean(profile);
  const showAuth = !signedIn && authOpen;
  const inventory = useResource<Inventory>(signedIn ? '/api/v1/inventory' : null, account.authorized, profile?.id);
  const appearance = equippedAppearance(signedIn ? inventory.data?.equipped : undefined);

  useEffect(() => {
    function syncMode() {
      setModesLeaving(false);
      setReady(pickingMode());
      setRacing(playingJourney());
      setBotOpen(false);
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
      if (event.persisted) void restore();
    }
    window.addEventListener('pageshow', refreshFromHistory);
    return () => window.removeEventListener('pageshow', refreshFromHistory);
  }, [restore]);

  useLayoutEffect(() => {
    if (!ready && !racing && (wasReady.current || wasRacing.current)) playButton.current?.focus({ preventScroll: true });
    wasReady.current = ready;
    wasRacing.current = racing;
    if (!ready || racing || checking || showAuth) return;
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

  async function logout() {
    await account.logout();
    if (racing) leaveJourney(false);
    inventory.setData(undefined);
    setBotOpen(false);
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
    setBotOpen(false);
  }

  function enterJourney() {
    window.history.pushState({ diceRushFromModes: true }, '', '/adventure');
    setModesLeaving(ready && !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    setRacing(true);
    setBotOpen(false);
  }

  function leaveJourney(showModes = true) {
    if (showModes && window.history.state?.diceRushFromModes === true) {
      window.history.back();
      return;
    }
    window.history.replaceState(null, '', showModes ? MAIN_LOBBY_PATH : '/');
    setRacing(false);
    setReady(showModes);
    setModesLeaving(false);
    setBotOpen(false);
  }

  function renderLobby(journey: JourneyLobbyState = {}) {
    const showModes = ready && !racing && signedIn;
    const renderModeOptions = showModes || modesLeaving;
    const hidePlayControls = !showModes && !racing;
    const setModeInert = (element: HTMLElement | null) => { if (element) element.inert = !showModes; };
    return <>
    {(ready || racing) && <button type="button" className="preview-mode-back" data-testid={racing ? 'adventure-home' : 'lobby-mode-back'}
      aria-label={racing ? 'Về sảnh' : 'Quay lại'} onClick={racing ? () => leaveJourney() : closeModes}>
      <span className="preview-back-icon" aria-hidden="true">←</span>
      <span className="preview-back-label" aria-hidden="true">{racing && 'Về sảnh'}</span>
    </button>}
    {(!racing || modesLeaving) && <h1 className="preview-brand" aria-label="Dice Rush" aria-hidden={racing || undefined}
      data-exiting={modesLeaving || undefined}><span>Dice</span><span>Rush</span></h1>}
    {racing && journey.region && <h1 className="preview-journey-region" id="course-title" data-journey-map={journey.region.map}>{journey.region.name}</h1>}

    <div className="preview-account" data-testid="preview-account">
      {profile ? <SignedInControls key={profile.id} account={account} profile={profile} logout={logout} journey={journey} showWallet={ready || racing} />
        : <button type="button" className="quiet preview-auth-action" ref={authButton} aria-haspopup="dialog"
          aria-expanded={showAuth} disabled={checking} onClick={() => setAuthOpen(true)}>Đăng ký / Đăng nhập</button>}
    </div>

    {showModes && <EffectSettings hub />}

    {!ready && !racing && <div className="preview-entry-actions">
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
        {sections.map(({ id, label }) => <a key={id} href={`/adventure?view=${id}`} data-testid={`nav-${id}`}>
          <HubIcon name={id} /><span>{label}</span>
        </a>)}
      </nav>

      <section className="preview-ready-controls preview-slide" aria-label={racing ? 'Xúc xắc' : 'Chọn cách chơi'}
        hidden={hidePlayControls} ref={(element) => { if (element) element.inert = hidePlayControls; }}>
        <div className="preview-solo-action">
          {!racing && <span id="preview-solo-label">Chơi đơn · Adventure</span>}
          {journey.sessionFailure && <p className="notice" role="alert">{journey.sessionFailure}</p>}
          <button type="button" autoFocus={showModes} ref={adventureButton} className="preview-roll" aria-describedby={racing ? undefined : 'preview-solo-label'}
            data-testid={racing ? 'roll-normal' : 'lobby-adventure'} hidden={journey.hideRoll}
            disabled={racing && !journey.action} aria-disabled={!journey.action} onClick={journey.action}>
            <Dice /><span>{journey.actionLabel ?? 'Tung xúc xắc'}</span>
          </button>
        </div>
      </section>
        <div className="preview-mode-options preview-slide" role="group" aria-label="Chế độ chơi" ref={setModeInert}
          hidden={!renderModeOptions} aria-hidden={!showModes || undefined} data-exiting={modesLeaving || undefined}>
          <div className="preview-pve" onKeyDown={(event) => {
            if (event.key !== 'Escape' || !botOpen) return;
            event.preventDefault();
            setBotOpen(false);
            botButton.current?.focus();
          }}>
            <button type="button" ref={botButton} className="preview-mode-card" aria-label="PvE – Đấu với bot" data-testid="lobby-bot"
              aria-expanded={botOpen} aria-controls={coursesId} onClick={() => setBotOpen((open) => !open)}>
              <img src={pveArt} alt="" draggable={false} /><span>PvE</span>
            </button>
            <div id={coursesId} className="preview-pve-courses" hidden={!botOpen}>
              <a className="primary" href="/play?course=standard&from=lobby" data-testid="lobby-play-short">Đường ngắn</a>
              <a className="secondary" href="/play?course=expedition&from=lobby" data-testid="lobby-play-long">Đường dài</a>
            </div>
          </div>
          <a className="preview-mode-card" href="/multiplayer" aria-label="PvP – Chơi với người khác" data-testid="lobby-multiplayer">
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
    {profile ? <AdventureJourney key={profile.id} authorized={account.authorized} onBack={leaveJourney}
      lobby={{ ready, active: racing, loadout: appearance, openRace: enterJourney, render: renderLobby }} />
      : <main className="lobby-preview" data-stage={ready ? 'ready' : 'entry'} data-testid="game-lobby" aria-label="Sảnh Dice Rush">
        <div className="preview-world" data-testid="race-loadout" data-pawn={appearance.pawn?.id} data-board={appearance.board?.id}>
          <LobbyPreviewBoard focused={ready} appearance={appearance} />
        </div>
        {renderLobby()}
      </main>}
  </MobileOrientation>;
}
