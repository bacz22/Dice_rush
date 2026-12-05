import { useCallback, useEffect, useRef } from 'react';
import { RaceView } from './GameView';
import { useMatch } from './match';
import type { Requester } from './api';
import type { RaceGold } from './board-media/RaceReward';

export function BotGame({ authorized }: { authorized: Requester }) {
  const match = useMatch(undefined, authorized);
  const length = new URLSearchParams(location.search).get('course') === 'expedition' ? 'expedition' : 'standard';
  const launched = useRef(false);
  useEffect(() => {
    if (launched.current) return;
    launched.current = true;
    void match.start(length);
  }, [match.start, length]);
  const reward = useCallback((matchId: string) => authorized<RaceGold>(
    `/api/demo/matches/${encodeURIComponent(matchId)}/reward`, { method: 'POST' }), [authorized]);
  return <RaceView match={match} bot={{ reward, retry: () => void match.start(length) }} />;
}
