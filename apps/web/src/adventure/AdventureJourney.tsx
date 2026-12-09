import { useCallback, useEffect, useRef } from 'react';
import type { Requester } from '../api';
import { RaceView, type JourneyLobby } from '../GameView';
import { useMatch } from '../match';
import { MAIN_LOBBY_PATH } from '../routes';
import type { AdventureJourneySession, Wallet } from './types';
import { useResource } from './useResource';

const endpoint = '/api/v1/adventure/journeys';

type JourneyProps = { authorized: Requester; onBack: () => void; lobby: JourneyLobby; walletRefresh: number; onProgress: () => void };

export default function AdventureJourney({ authorized, onBack, lobby, walletRefresh, onProgress }: JourneyProps) {
  const open = useCallback<Requester>((url, options) => authorized(url, { ...options, method: 'POST' }), [authorized]);
  const session = useResource<AdventureJourneySession>(endpoint, open);

  if (session.data) return <JourneyGame key={session.data.snapshot.matchId} session={session.data} authorized={authorized}
    onBack={onBack} lobby={lobby} walletRefresh={walletRefresh} onProgress={onProgress} />;

  if (!lobby.active) return <main className="lobby-preview" data-stage={lobby.ready ? 'ready' : 'entry'} data-testid="game-lobby" aria-label="Sảnh Dice Rush">
    {lobby.render({
      action: session.failure ? session.reload : undefined,
      actionLabel: session.failure ? 'Thử lại' : 'Đang mở hành trình…',
      sessionFailure: session.failure,
    })}
  </main>;

  return <main className="app-shell">
    <section className="load-panel" aria-label="Mở Adventure">
      {session.failure ? <>
        <p className="notice" role="alert">{session.failure}</p>
        <button type="button" className="primary" onClick={session.reload}>Thử lại</button>
      </> : <p role="status">Đang mở hành trình…</p>}
      <a href={MAIN_LOBBY_PATH} className="quiet">← Về sảnh</a>
    </section>
  </main>;
}

function JourneyGame({ session, authorized, onBack, lobby, walletRefresh, onProgress }: JourneyProps & { session: AdventureJourneySession }) {
  const match = useMatch({ initial: session.snapshot, endpoint, request: authorized, syncOnAction: true });
  const version = match.snapshot?.version;
  const questVersion = useRef(version);
  const inLobby = lobby.ready && !lobby.active;
  const wallet = useResource<Wallet>('/api/v1/wallet', authorized, `${version}:${walletRefresh}`);
  const lastWallet = useRef<Wallet>();
  useEffect(() => {
    if (wallet.data) lastWallet.current = wallet.data;
  }, [wallet.data]);
  useEffect(() => {
    if (version === questVersion.current || version === undefined) return;
    questVersion.current = version;
    if (inLobby) onProgress();
  }, [version, inLobby, onProgress]);

  return <RaceView match={match} journey={{
    cosmetics: session.cosmetics,
    wallet: wallet.data ?? lastWallet.current,
    walletReady: Boolean(wallet.data),
    walletFailure: wallet.failure,
    reloadWallet: wallet.reload,
    onBack,
    lobby,
  }} />;
}
