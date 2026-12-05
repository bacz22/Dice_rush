import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { useAccount } from './adventure/useAccount';
import { AuthScreen } from './adventure/Screens';
import { Dice } from './GameView';
import './styles.css';
import './adventure/adventure.css';
import './adventure/lobby.css';

const AdventureHub = lazy(() => import('./adventure/AdventureHub'));
const MultiplayerHub = lazy(() => import('./multiplayer/MultiplayerHub'));
const BotGame = lazy(() => import('./BotGame').then(({ BotGame }) => ({ default: BotGame })));

function App() {
  const account = useAccount();
  const profile = account.profile;
  const path = location.pathname.replace(/\/$/, '');
  if (!profile) return <div className="app-shell">
    <header className="topbar"><a href="/" className="wordmark" aria-label="Dice Rush"><Dice /><span>DICE<span>RUSH</span></span></a></header>
    {account.checking ? <p className="load-panel" role="status">Đang kiểm tra phiên đăng nhập…</p> : account.connectionError
      ? <div className="load-panel"><p className="notice" role="alert">{account.connectionError}</p><button className="quiet" onClick={() => void account.restore()}>Thử lại</button></div>
      : <AuthScreen login={account.login} register={account.register} />}
  </div>;

  return <Suspense fallback={<p className="page-loading" role="status">Đang mở Dice Rush…</p>}>
    {path === '/play' ? <BotGame key={profile.id} authorized={account.authorized} />
      : path === '/multiplayer' ? <MultiplayerHub key={profile.id} account={account} profile={profile} />
      : <AdventureHub key={profile.id} account={account} profile={profile} />}
  </Suspense>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
