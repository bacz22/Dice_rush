import { useCallback, useEffect, useRef } from 'react';
import type { PveMode, RaceLength } from '@dice-rush/shared-types';
import { RaceView } from './GameView';
import { useMatch } from './match';
import type { Requester } from './api';
import type { RaceGold } from './board-media/RaceReward';

export function BotGame({ authorized, preview = false }: { authorized: Requester; preview?: boolean }) {
  const match = useMatch(undefined, authorized);
  const query = new URLSearchParams(location.search);
  const selectedMode = query.get('mode');
  const mode: PveMode = selectedMode === 'chaos' ? 'chaos' : 'solo';
  const length = mode === 'chaos' || (selectedMode !== 'solo' && query.get('course') === 'expedition') ? 'expedition' : 'standard';
  const launched = useRef(false);
  const startingMatch = useRef(false);
  const start = useCallback(async (course: RaceLength = length) => {
    if (startingMatch.current) return;
    startingMatch.current = true;
    try { await match.start(course, mode); }
    finally { startingMatch.current = false; }
  }, [match.start, length, mode]);
  useEffect(() => {
    if (launched.current) return;
    launched.current = true;
    void start();
  }, [start]);
  const reward = useCallback((matchId: string) => authorized<RaceGold>(
    `/api/demo/matches/${encodeURIComponent(matchId)}/reward`, { method: 'POST' }), [authorized]);
  return <RaceView match={{ ...match, start }} bot={{ preview, reward, retry: () => void start() }} />;
}
