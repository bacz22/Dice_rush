import { lazy, StrictMode, Suspense, useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { useAccount } from './adventure/useAccount';
import { useAppAudio } from './board-media/game-audio';
import { isPlainLink, ModeTransition, type TransitionPhase } from './lobby-preview/ModeTransition';
import { MobileOrientation } from './MobileOrientation';
import { canonicalUrl, isAdminPath, isLobbyModePath, MAIN_LOBBY_PATH, PVE_ADVENTURE_PATH, PVE_PATH, PVP_PATH, type LobbyModePath } from './routes';
import './styles.css';
import './adventure/adventure.css';
import './adventure/lobby.css';
import './lobby-preview/lobby-island-motion.css';
import './lobby-preview/pve-lobby.css';
import './lobby-preview/pvp-transition.css';

const loadMultiplayerHub = () => import('./multiplayer/MultiplayerHub');
const MultiplayerHub = lazy(loadMultiplayerHub);
const BotGame = lazy(() => import('./BotGame').then(({ BotGame }) => ({ default: BotGame })));
const LobbyPreview = lazy(() => import('./lobby-preview/LobbyPreview'));
const loadPveLobby = () => {
  // Start the 3D code during the handoff instead of waiting for the inventory response.
  void import('./lobby-preview/LobbyPreviewBoard').catch(() => undefined);
  return import('./lobby-preview/PveLobby');
};
const PveLobby = lazy(loadPveLobby);
const PveAdventure = lazy(() => import('./lobby-preview/PveAdventure'));
const ProtectedSignIn = lazy(() => import('./adventure/ProtectedSignIn'));
// The admin console is a separate chunk that only loads on /admin (AC-ADM-07).
const AdminApp = lazy(() => import('./admin/AdminApp'));

function canonicalPath() {
  const href = canonicalUrl(location.href);
  if (href !== location.href) window.history.replaceState(window.history.state, '', href);
  return location.pathname.replace(/\/$/, '') || '/';
}

function currentScreen(path = canonicalPath()) {
  return path === '/' || path === '/adventure' ? 'lobby' : path;
}
const initialScreen = currentScreen();

function App() {
  const account = useAccount();
  const { profile, checking } = account;
  const [screen, setScreen] = useState(initialScreen);
  const [transition, setTransition] = useState<{ mode: LobbyModePath; phase: TransitionPhase } | null>(null);
  const [focusMode, setFocusMode] = useState<LobbyModePath | null>(null);
  const returnPending = useRef(false);
  const finishModeFocus = useCallback(() => setFocusMode(null), []);

  const showMode = useCallback((mode: LobbyModePath) => {
    if (location.pathname !== mode) window.history.pushState({ diceRushFromModeCard: true }, '', mode);
    setFocusMode(null);
    setScreen(mode);
  }, []);

  function openMode(mode: LobbyModePath, event: MouseEvent<HTMLAnchorElement>) {
    if (!isPlainLink(event)) return;
    event.preventDefault();
    if (transition || isLobbyModePath(location.pathname)) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) showMode(mode);
    else {
      void (mode === PVE_PATH ? loadPveLobby() : loadMultiplayerHub()).catch(() => undefined);
      setTransition({ mode, phase: 'cover' });
    }
  }

  const finishTransitionPhase = useCallback(() => {
    if (!transition) return;
    const { mode, phase } = transition;
    if (phase === 'cover' && mode === PVP_PATH) setTransition({ mode, phase: 'flags' });
    else if (phase === 'cover' || phase === 'flags') {
      setTransition({ mode, phase: 'covered' });
      showMode(mode);
    } else if (phase === 'reveal') setTransition(null);
  }, [transition, showMode]);

  const revealMode = useCallback(() => setTransition((current) => current?.phase === 'covered' ? { ...current, phase: 'reveal' } : current), []);

  const returnToLobby = useCallback(() => {
    if (returnPending.current) return;
    const current = location.pathname.replace(/\/$/, '');
    if (!isLobbyModePath(current)) return;
    const state = window.history.state;
    const fromModeCard = state?.diceRushFromModeCard === true || (current === PVE_PATH && state?.diceRushFromPveCard === true);
    if (fromModeCard && window.history.length > 1) {
      returnPending.current = true;
      window.history.back();
      return;
    }
    window.history.replaceState(null, '', MAIN_LOBBY_PATH);
    setScreen('lobby');
    setFocusMode(current);
  }, []);

  const openAdventure = useCallback(() => {
    window.history.pushState({ diceRushFromPveAdventureCard: true }, '', PVE_ADVENTURE_PATH);
    setScreen(PVE_ADVENTURE_PATH);
  }, []);

  const leaveAdventure = useCallback(() => {
    if (window.history.state?.diceRushFromPveAdventureCard === true && window.history.length > 1) {
      window.history.back();
      return;
    }
    window.history.replaceState(null, '', PVE_PATH);
    setScreen(PVE_PATH);
  }, []);

  useEffect(() => {
    function syncModeHistory() {
      const current = location.pathname.replace(/\/$/, '');
      const adventure = screen === PVE_ADVENTURE_PATH || current === PVE_ADVENTURE_PATH;
      if (!adventure && !isLobbyModePath(screen) && !isLobbyModePath(current) && current !== '/multiplayer' && !transition) return;
      returnPending.current = false;
      setTransition(null);
      const next = currentScreen();
      setScreen(next);
      setFocusMode(next === 'lobby' && isLobbyModePath(screen) ? screen : null);
    }
    window.addEventListener('popstate', syncModeHistory);
    return () => window.removeEventListener('popstate', syncModeHistory);
  }, [screen, transition]);

  useEffect(() => {
    if (!isLobbyModePath(screen) || checking || transition?.phase !== 'covered') return;
    if (!profile || window.matchMedia('(pointer: coarse) and (orientation: portrait)').matches) revealMode();
  }, [checking, transition, profile, revealMode, screen]);

  const content = screen === 'lobby'
    ? <LobbyPreview account={account} openMode={openMode} focusMode={focusMode} onModeFocusRestored={finishModeFocus} leavingForMode={transition !== null} />
    : !profile ? (checking ? <p className="page-loading" role="status">Đang kiểm tra phiên đăng nhập…</p> : <ProtectedSignIn account={account} />)
      : <MobileOrientation key={`${profile.id}:${screen}`}>
        {screen === PVE_PATH ? <PveLobby authorized={account.authorized} profile={profile} blocked={transition !== null} onReady={revealMode} onBack={returnToLobby} onOpenAdventure={openAdventure} />
          : screen === PVE_ADVENTURE_PATH ? <PveAdventure account={account} profile={profile} onBack={leaveAdventure} />
          : screen === '/play' ? <BotGame preview={new URLSearchParams(location.search).get('from') === 'lobby'} authorized={account.authorized} />
          : <MultiplayerHub account={account} profile={profile} blocked={transition !== null} onReady={revealMode} onBack={returnToLobby} />}
      </MobileOrientation>;

  return <>
    <div ref={(element) => { if (element) element.inert = transition !== null; }}>
      <Suspense fallback={<p className="page-loading" role="status">Đang mở Dice Rush…</p>}>{content}</Suspense>
    </div>
    {transition && <ModeTransition {...transition} onEnd={finishTransitionPhase} />}
  </>;
}

function AppAudio() {
  useAppAudio();
  return null;
}

createRoot(document.getElementById('root')!).render(<StrictMode>
  {isAdminPath(location.pathname.replace(/\/$/, '')) ? <Suspense fallback={<p role="status">Đang tải trang quản trị…</p>}><AdminApp /></Suspense>
    : <><AppAudio /><App /></>}
</StrictMode>);
