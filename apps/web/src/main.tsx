import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { useAccount } from './adventure/useAccount';
import { AuthScreen } from './adventure/Screens';
import { useAppAudio } from './board-media/game-audio';
import { Dice } from './GameView';
import { MobileOrientation } from './MobileOrientation';
import { LOBBY_INVENTORY_PANEL } from './routes';
import './styles.css';
import './adventure/adventure.css';
import './adventure/lobby.css';

const AdventureHub = lazy(() => import('./adventure/AdventureHub'));
const MultiplayerHub = lazy(() => import('./multiplayer/MultiplayerHub'));
const BotGame = lazy(() => import('./BotGame').then(({ BotGame }) => ({ default: BotGame })));
const LobbyPreview = lazy(() => import('./lobby-preview/LobbyPreview'));

function canonicalPath() {
  const url = new URL(location.href);
  const path = url.pathname.replace(/\/$/, '') || '/';
  const view = url.searchParams.get('view');
  if (path === '/preview/sanh') url.pathname = '/';
  if ((url.pathname === '/' || path === '/adventure') && view === 'collection') {
    url.pathname = '/';
    url.searchParams.set('view', 'modes');
    url.searchParams.set('panel', LOBBY_INVENTORY_PANEL);
  } else if (url.pathname === '/' && ['adventure', 'achievements', 'profile', 'quests', 'shop'].some((id) => id === view)) {
    url.pathname = '/adventure';
    if (view === 'adventure') url.searchParams.delete('view');
  } else if (path === '/adventure' && (view === 'lobby' || view === 'modes')) {
    url.pathname = '/';
    if (view === 'lobby') url.searchParams.delete('view');
  }
  if (url.href !== location.href) window.history.replaceState(window.history.state, '', url);
  return url.pathname.replace(/\/$/, '') || '/';
}

function App({ path }: { path: string }) {
  const account = useAccount();
  const profile = account.profile;
  if (!profile) return <div className="app-shell">
    <header className="topbar"><a href="/" className="wordmark" aria-label="Dice Rush"><Dice /><span>DICE<span>RUSH</span></span></a></header>
    {account.checking ? <p className="load-panel" role="status">Đang kiểm tra phiên đăng nhập…</p> : account.connectionError
      ? <div className="load-panel"><p className="notice" role="alert">{account.connectionError}</p><button className="quiet" onClick={() => void account.restore()}>Thử lại</button></div>
      : <AuthScreen login={account.login} register={account.register} />}
  </div>;

  return <MobileOrientation key={profile.id}>
    <Suspense fallback={<p className="page-loading" role="status">Đang mở Dice Rush…</p>}>
      {path === '/play' ? <BotGame preview={new URLSearchParams(location.search).get('from') === 'lobby'} authorized={account.authorized} />
        : path === '/multiplayer' ? <MultiplayerHub account={account} profile={profile} />
        : <AdventureHub account={account} profile={profile} />}
    </Suspense>
  </MobileOrientation>;
}

const path = canonicalPath();
const view = new URLSearchParams(location.search).get('view');

function AppAudio() {
  useAppAudio();
  return null;
}

createRoot(document.getElementById('root')!).render(<StrictMode>
  <AppAudio />
  {path === '/' || (path === '/adventure' && (!view || view === 'adventure')) ?
    <Suspense fallback={<p className="page-loading" role="status">Đang mở sảnh Dice Rush…</p>}>
      <LobbyPreview />
    </Suspense> : <App path={path} />}
</StrictMode>);
