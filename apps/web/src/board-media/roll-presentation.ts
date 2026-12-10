import { useLayoutEffect, useRef, useState } from 'react';
import type { Board, GameEvent, GameSnapshot, JourneyMap } from '@dice-rush/shared-types';
import type { VisualEvent } from '../match';
import { pawnPathSeconds, planPreviewMove, type Point } from '../movement';
import { impactStyle, pawnCues } from './tile-impacts';
import { PASSAGE_COVER_MS, PASSAGE_REVEAL_MS, type PassagePhase } from './journey-passage-timing';
import type { PresentationEvent } from './journey-scenes';

export type ConfirmedRoll = Extract<GameEvent, { type: 'DICE_ROLLED' }>;
export type RollScene = { key: string; roll: ConfirmedRoll; phase: 'drop' | 'result' };
export type JourneyBranchScene = {
  key: string;
  fork: Extract<GameEvent, { type: 'JOURNEY_PATH_RANDOMIZED' }>;
  phase: 'spin' | 'result';
};
type RouteDirection = { heading?: number; map?: JourneyMap };
type Playback = {
  last: string | undefined;
  queued: PresentationEvent[];
  phase: 'idle' | 'passage' | 'branch' | RollScene['phase'];
  timer?: number;
  nextRollAt: number;
  direction: RouteDirection;
};
type RouteFacing = { board: Board; playerId: string; regions?: Record<JourneyMap, Board> };
type MoveTiming = (id: string, path: readonly string[]) => number | undefined;

export const DICE_DROP_MS = 760;
export const JOURNEY_BRANCH_SPIN_MS = 960;
const JOURNEY_BRANCH_HOLD_MS = 620;
const RESULT_HOLD_MS = 920;
const HANDOFF_MS = 550;
const MAX_PAWN_PACING_MS = 4750;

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
export function movementPlaybackMs(entries: readonly VisualEvent[], moveTiming?: MoveTiming) {
  const players = new Set(entries.flatMap(({ event }) =>
    'playerId' in event && (event.type === 'PLAYER_MOVED' || event.type === 'TILE_TRIGGERED') ? [event.playerId] : []));
  let longest = 0;
  for (const id of players) {
    const ms = pawnCues(entries, id).reduce((total, cue) => total + 1000 * (cue.type === 'move'
      ? moveTiming?.(id, cue.path) ?? pawnPathSeconds(cue.path.length - 1) : impactStyle[cue.impact.kind].wait), 0);
    longest = Math.max(longest, ms);
  }
  return moveTiming ? Math.ceil(longest) : Math.min(MAX_PAWN_PACING_MS, Math.ceil(longest));
}

export function routeMoveTiming({ board, playerId, regions }: RouteFacing, direction: RouteDirection): MoveTiming {
  const coordinates = (region: Board) => new Map(region.nodes.map(({ id, x, y }) => [id, [x, y] as Point]));
  const full = coordinates(board);
  const local = regions && { 1: coordinates(regions[1]), 2: coordinates(regions[2]) };
  return (id, path) => {
    if (id !== playerId) return undefined;
    // The approach starts in the valley, while the arrival starts on the shared checkpoint in the ice scene.
    const map = local ? (path[0]?.startsWith('map2:') ? 2 : 1) : undefined;
    if (map !== direction.map) {
      direction.map = map;
      direction.heading = undefined;
    }
    const pointsById = local && map ? local[map] : full;
    const points = path.flatMap((nodeId) => {
      const position = pointsById.get(nodeId);
      return position ? [position] : [];
    });
    const plan = planPreviewMove(points, direction.heading);
    direction.heading = plan.heading;
    return plan.hops.length ? plan.seconds : undefined;
  };
}

// Stage the dice, then the moves, then leave a beat before the next throw.
export function useRollPresentation(events: PresentationEvent[], scope: string | null, facing?: RouteFacing, playbackRate = 1, maxQueuedRolls = 2) {
  const facingBoard = facing?.board;
  const facingPlayerId = facing?.playerId;
  const facingRegions = facing?.regions;
  const [played, setPlayed] = useState(events);
  const [scene, setScene] = useState<RollScene | null>(null);
  const [branch, setBranch] = useState<JourneyBranchScene | null>(null);
  const [passage, setPassage] = useState<PassagePhase | null>(null);
  const [presentationEpoch, setPresentationEpoch] = useState(0);
  const playback = useRef<Playback>();
  const [settling, setSettling] = useState(false);
  useLayoutEffect(() => {
    const track: Playback = { last: events.at(-1)?.key, queued: [], phase: 'idle', nextRollAt: 0, direction: {} };
    playback.current = track;
    setPlayed(events);
    setScene(null);
    setBranch(null);
    setPassage(null);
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
      track.direction = {};
      setPlayed(events);
      setScene(null);
      setBranch(null);
      setPassage(null);
      setSettling(false);
      return;
    }
    track.last = latest;
    track.queued.push(...events.slice(index + 1));

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handoff = HANDOFF_MS / playbackRate;
    const moveTiming = facingBoard && facingPlayerId
      ? routeMoveTiming({ board: facingBoard, playerId: facingPlayerId, regions: facingRegions }, track.direction) : undefined;
    const publish = (entries: PresentationEvent[], paced = true) => {
      if (!entries.length) return;
      const duration = paced || moveTiming ? movementPlaybackMs(entries, moveTiming) / playbackRate : 0;
      if (paced) {
        if (duration && !motion.matches) {
          const start = Math.max(performance.now(), track.nextRollAt - handoff);
          track.nextRollAt = start + duration + handoff;
        }
      }
      setPlayed((previous) => [...previous, ...entries].slice(-120));
    };
    const drainBeforeNextRoll = (lead: PresentationEvent[] = []) => {
      const next = track.queued.findIndex(({ event, passage }) =>
        event.type === 'DICE_ROLLED' || event.type === 'JOURNEY_PATH_RANDOMIZED' || (!motion.matches && passage === 'arrival'));
      publish([...lead, ...track.queued.splice(0, next === -1 ? track.queued.length : next)]);
    };
    const pump = () => {
      if (playback.current !== track || track.phase !== 'idle') return;
      window.clearTimeout(track.timer);
      // Catch-up bursts should not make the viewer sit through old throws.
      const rolls = track.queued.reduce((count, item) => count + (item.event.type === 'DICE_ROLLED' ? 1 : 0), 0);
      if (rolls > maxQueuedRolls) {
        const lastRoll = track.queued.map(({ event }) => event.type).lastIndexOf('DICE_ROLLED');
        // Snap the pawn to the last retained throw before replaying its forks.
        if (track.queued.some(({ event }) => event.type === 'JOURNEY_PATH_RANDOMIZED')) {
          setPresentationEpoch((epoch) => epoch + 1);
        }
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
      if (!motion.matches && track.queued[0].passage === 'arrival') {
        track.phase = 'passage';
        setPassage('cover');
        track.timer = window.setTimeout(() => {
          setPassage('reveal');
          track.timer = window.setTimeout(() => {
            track.phase = 'idle';
            setPassage(null);
            drainBeforeNextRoll([track.queued.shift()!]);
            pump();
          }, PASSAGE_REVEAL_MS / playbackRate);
        }, PASSAGE_COVER_MS / playbackRate);
        return;
      }
      const entry = track.queued.shift()!;
      if (entry.event.type === 'JOURNEY_PATH_RANDOMIZED') {
        const fork = { key: entry.key, fork: entry.event };
        track.phase = 'branch';
        const showResult = () => {
          if (playback.current !== track) return;
          setBranch({ ...fork, phase: 'result' });
          track.timer = window.setTimeout(() => {
            track.phase = 'idle';
            setBranch(null);
            drainBeforeNextRoll([entry]);
            pump();
          }, (motion.matches ? 380 : JOURNEY_BRANCH_HOLD_MS) / playbackRate);
        };
        if (motion.matches) showResult();
        else {
          setBranch({ ...fork, phase: 'spin' });
          track.timer = window.setTimeout(showResult, JOURNEY_BRANCH_SPIN_MS / playbackRate);
        }
        return;
      }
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
        }, RESULT_HOLD_MS / playbackRate);
      };
      if (motion.matches) reveal();
      else {
        track.phase = 'drop';
        setScene({ ...preview, phase: 'drop' });
        track.timer = window.setTimeout(reveal, DICE_DROP_MS / playbackRate);
      }
    };
    pump();
  }, [events, scope, facingBoard, facingPlayerId, facingRegions, playbackRate, maxQueuedRolls]);

  return { played, scene, branch, settling, passage, presentationEpoch };
}
