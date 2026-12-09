import { Dice } from '../GameView';
import { AuthScreen } from './Screens';
import type { useAccount } from './useAccount';

export default function ProtectedSignIn({ account }: { account: ReturnType<typeof useAccount> }) {
  return <div className="app-shell">
    <header className="topbar"><a href="/" className="wordmark" aria-label="Dice Rush"><Dice /><span>DICE<span>RUSH</span></span></a></header>
    {account.connectionError
      ? <div className="load-panel"><p className="notice" role="alert">{account.connectionError}</p><button className="quiet" onClick={() => void account.restore()}>Thử lại</button></div>
      : <AuthScreen login={account.login} register={account.register} />}
  </div>;
}
