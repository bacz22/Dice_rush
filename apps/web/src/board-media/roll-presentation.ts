import { useLayoutEffect, useRef, useState } from 'react';
import type { GameEvent, GameSnapshot } from '@dice-rush/shared-types';
import type { VisualEvent } from '../match';
import { pawnPathSeconds } from '../movement';
import { impactStyle, pawnCues } from './tile-impacts';

export type ConfirmedRoll = Extract<GameEvent, { type: 'DICE_ROLLED' }>;
export type RollScene = { key: string; roll: ConfirmedRoll; phase: 'drop' | 'result' };
type Playback = {
  last: string | undefined;
  queued: VisualEvent[];
  phase: 'idle' | RollScene['phase'];
  timer?: number;
  nextRollAt: number;
};

export const DICE_DROP_MS = 760;
const RESULT_HOLD_MS = 920;
const HANDOFF_MS = 550;
const MAX_PAWN_PACING_MS = 4750;

function firstRoll(entries: readonly VisualEvent[]) {
  return entries.findIndex(({ event }) => event.type === 'DICE_ROLLED');
}

export function holdPawnPositions(snapshot: GameSnapshot, live: readonly VisualEvent[], played: readonly VisualEvent[]) {
  const cursor = played.at(-1)?.key;
  if (live.at(-1)?.key === cursor || !live.length) return snapshot;
  const index = cursor ? live.findIndex(({ key }) => key === cursor) : -1;
  if (cursor && index < 0) return snapshot;
  const origins = new Map<string, string>();
  for (const { event } of live.slice(index + 1)) {
    if (event.type === 'PLAYER_MOVED' && event.path[0] && !origins.has(event.playerId)) origins.set(event.playerId, event.path[0]);
  }
  if (!origins.size) return snapshot;
  return { ...snapshot, state: { ...snapshot.state, players: snapshot.state.players.map((pawn) => {
    const nodeId = origins.get(pawn.id);
    return nodeId ? { ...pawn, nodeId } : pawn;
  }) } };
}

// Use the same timing as the board. Parallel pawns do not add to one another's time.
export function movementPlaybackMs(entries: readonly VisualEvent[]) {
  const players = new Set(entries.flatMap(({ event }) =>
    'playerId' in event && (event.type === 'PLAYER_MOVED' || event.type === 'TILE_TRIGGERED') ? [event.playerId] : []));
  let longest = 0;
  for (const id of players) {
    const ms = pawnCues(entries, id).reduce((total, cue) => total + 1000 * (cue.type === 'move'
      ? pawnPathSeconds(cue.path.length - 1) : impactStyle[cue.impact.kind].wait), 0);
    longest = Math.max(longest, ms);
  }
  return Math.min(MAX_PAWN_PACING_MS, Math.ceil(longest));
}

// Stage the dice, then the moves, then leave a beat before the next throw.
export function useRollPresentation(events: VisualEvent[], scope: string | null) {
  const [played, setPlayed] = useState(events);
  const [scene, setScene] = useState<RollScene | null>(null);
  const playback = useRef<Playback>();
  const [settling, setSettling] = useState(false);
  useLayoutEffect(() => {
    const track: Playback = { last: events.at(-1)?.key, queued: [], phase: 'idle', nextRollAt: 0 };
    playback.current = track;
    setPlayed(events);
    setScene(null);
    setSettling(false);
    return () => {
      window.clearTimeout(track.timer);
      if (playback.current === track) playback.current = undefined;
    };
  }, [scope]);
  useLayoutEffect(() => {
    const track = playback.current;
    const latest = events.at(-1)?.key;
    if (!track || !latest || latest === track.last) return;
    const index = track.last ? events.findIndex(({ key }) => key === track.last) : -1;
    if (track.last && index < 0) {
      // Recovery lost old event keys. Render the catch-up state without playing a stale sequence.
      window.clearTimeout(track.timer);
      track.last = latest;
      track.queued.length = 0;
      track.phase = 'idle';
      track.nextRollAt = 0;
      setPlayed(events);
      setScene(null);
      setSettling(false);
      return;
    }
    track.last = latest;
    track.queued.push(...events.slice(index + 1));

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const publish = (entries: VisualEvent[], paced = true) => {
      if (!entries.length) return;
      if (paced) {
        const duration = movementPlaybackMs(entries);
        if (duration && !reducedMotion) {
          const start = Math.max(performance.now(), track.nextRollAt - HANDOFF_MS);
          track.nextRollAt = start + duration + HANDOFF_MS;
        }
      }
      setPlayed((previous) => [...previous, ...entries].slice(-120));
    };
    const drainBeforeNextRoll = (lead: VisualEvent[] = []) => {
      const next = firstRoll(track.queued);
      publish([...lead, ...track.queued.splice(0, next === -1 ? track.queued.length : next)]);
    };
    const pump = () => {
      if (playback.current !== track || track.phase !== 'idle') return;
      window.clearTimeout(track.timer);
      // Catch-up bursts should not make the viewer sit through old throws.
      const rolls = track.queued.reduce((count, item) => count + (item.event.type === 'DICE_ROLLED' ? 1 : 0), 0);
      if (rolls > 2) {
        const lastRoll = track.queued.map(({ event }) => event.type).lastIndexOf('DICE_ROLLED');
        publish(track.queued.splice(0, lastRoll), false);
        track.nextRollAt = 0;
      }
      const waitForPawn = () => {
        const remaining = track.nextRollAt - performance.now();
        if (remaining <= 0) return false;
        setSettling(true);
        track.timer = window.setTimeout(pump, Math.ceil(remaining));
        return true;
      };
      // A late branch continuation (e.g. a bot choice) must not replace a hop in progress.
      if (waitForPawn()) return;
      drainBeforeNextRoll();
      if (waitForPawn()) return;
      if (!track.queued.length) {
        setSettling(false);
        return;
      }
      setSettling(true);
      const entry = track.queued.shift()!;
      if (entry.event.type !== 'DICE_ROLLED') return;
      const preview = { key: entry.key, roll: entry.event };
      const reveal = () => {
        if (playback.current !== track) return;
        track.phase = 'result';
        setScene({ ...preview, phase: 'result' });
        drainBeforeNextRoll([entry]);
        track.timer = window.setTimeout(() => {
          track.phase = 'idle';
          setScene(null);
          pump();
        }, RESULT_HOLD_MS);
      };
      if (reducedMotion) reveal();
      else {
        track.phase = 'drop';
        setScene({ ...preview, phase: 'drop' });
        track.timer = window.setTimeout(reveal, DICE_DROP_MS);
      }
    };
    pump();
  }, [events, scope]);

  return { played, scene, settling };
}
