import { defaultTileConfig, validateBoard } from '@dice-rush/game-config';
import {
  PROTOCOL_VERSION, type Board, type BoardEdge, type BoardNode, type CommandErrorCode, type DiceType,
  type GameCommand, type GameEvent, type GameEventBatch, type GameResult, type GameSnapshot, type GameState,
  type PlayerState,
} from '@dice-rush/shared-types';

const ROLL_WINDOW_MS = 20_000;
const PATH_WINDOW_MS = 8_000;
const MAX_TILE_ACTIVATIONS = 3;

type Participant = Pick<PlayerState, 'id' | 'name' | 'isBot'>;
type RandomIndex = (maxExclusive: number) => number;
type MatchOptions = { roomId: string; matchId: string; board: Board; players: Participant[]; now: number; maxTurns?: number; rollWindowMs?: number; shieldEnabled?: boolean; journey?: boolean };
type TurnContext = { playerIndex: number; visitedTiles: string[]; pathTimeRemaining: number; pathOpenedAt: number };
type MatchProgress = { state: GameState; nodeHistory: string[][]; turn: TurnContext };
export type Match = {
  readonly roomId: string;
  readonly matchId: string;
  readonly board: Board;
  readonly maxTurns: number;
  readonly rollWindowMs: number;
  readonly nodes: ReadonlyMap<string, BoardNode>;
  readonly outgoing: ReadonlyMap<string, BoardEdge[]>;
  readonly distance: ReadonlyMap<string, number>;
  progress: MatchProgress;
};
export type SerializedMatch = Pick<Match, 'roomId' | 'matchId' | 'board' | 'maxTurns' | 'rollWindowMs' | 'progress'>;
type Action = { type: 'ROLL_DICE'; diceType: DiceType } | { type: 'CHOOSE_PATH'; pathId: string } | { type: 'RESUME_JOURNEY_PATH' };
type CommandResult = { ok: true; batches: GameEventBatch[] } | { ok: false; code: CommandErrorCode };

export function createMatch(options: MatchOptions): Match {
  const { roomId, matchId, players, now, maxTurns = 24, rollWindowMs = ROLL_WINDOW_MS } = options;
  const board = structuredClone(options.board);
  validateBoard(board);
  if (!players.length || players.length > 4 || new Set(players.map((player) => player.id)).size !== players.length) {
    throw new Error('Match requires one to four distinct slots');
  }
  if (!Number.isSafeInteger(maxTurns) || maxTurns < 1 || !Number.isSafeInteger(rollWindowMs) || rollWindowMs < 1) {
    throw new Error('Turn limit and roll window must be positive integers');
  }

  const nodes = new Map(board.nodes.map((node) => [node.id, node]));
  const outgoing = new Map<string, BoardEdge[]>();
  for (const edge of board.edges) {
    const edges = outgoing.get(edge.from) ?? [];
    edges.push(edge);
    outgoing.set(edge.from, edges);
  }
  for (const edges of outgoing.values()) {
    edges.sort((a, b) => a.priority - b.priority || (a.id < b.id ? -1 : Number(a.id > b.id)));
  }

  const distance = new Map<string, number>([[board.finishNodeId, 0]]);
  function distanceFrom(nodeId: string): number {
    const existing = distance.get(nodeId);
    if (existing !== undefined) return existing;
    const min = Math.min(...(outgoing.get(nodeId) ?? []).map((edge) => 1 + distanceFrom(edge.to)));
    distance.set(nodeId, min);
    return min;
  }
  distanceFrom(board.startNodeId);

  const state: GameState = {
    version: 1, phase: 'WAITING_ROLL', turnNumber: 1, currentPlayerId: players[0].id, deadlineAt: options.journey ? null : now + rollWindowMs,
    players: players.map((player) => ({ ...player, nodeId: board.startNodeId, doubleUses: options.journey ? 0 : 1, runCoins: 0,
      ...(!options.journey && options.shieldEnabled ? { shieldUses: 1, shielded: false } : {}) })),
    ...(options.journey ? { journey: { completedMaps: 0, collectedDiceNodeIds: [] } } : {}),
  };
  const progress: MatchProgress = {
    state,
    nodeHistory: players.map(() => [board.startNodeId]),
    turn: { playerIndex: 0, visitedTiles: [], pathTimeRemaining: PATH_WINDOW_MS, pathOpenedAt: 0 },
  };
  return { roomId, matchId, board, maxTurns, rollWindowMs, nodes, outgoing, distance, progress };
}

export function getSnapshot(match: Match): GameSnapshot {
  return structuredClone({
    protocolVersion: PROTOCOL_VERSION, roomId: match.roomId, matchId: match.matchId,
    version: match.progress.state.version, state: match.progress.state, board: match.board,
  });
}

export function serializeMatch(match: Match): SerializedMatch {
  const { roomId, matchId, board, maxTurns, rollWindowMs, progress } = match;
  return structuredClone({ roomId, matchId, board, maxTurns, rollWindowMs, progress });
}

export function restoreMatch(saved: SerializedMatch): Match {
  const { roomId, matchId, board, maxTurns, rollWindowMs, progress } = saved;
  const match = createMatch({ roomId, matchId, board, maxTurns, rollWindowMs, players: progress.state.players, now: 0, journey: Boolean(progress.state.journey) });
  match.progress = structuredClone(progress);
  return match;
}

export function abandonMatch(match: Match): GameEventBatch | null {
  const state = match.progress.state;
  if (state.phase === 'FINISHED' || state.phase === 'ABANDONED') return null;
  state.phase = 'ABANDONED';
  state.currentPlayerId = null;
  state.deadlineAt = null;
  state.version++;
  delete state.pathSelection;
  for (const player of state.players) if (player.shielded) player.shielded = false;
  return structuredClone({ protocolVersion: PROTOCOL_VERSION, roomId: match.roomId, matchId: match.matchId,
    version: state.version, events: [], state });
}

export function setPlayerControl(match: Match, playerId: string, isBot: boolean): GameEventBatch | null {
  const { state } = match.progress;
  if (state.phase === 'ABANDONED' || state.phase === 'FINISHED') return null;
  const player = state.players.find(({ id }) => id === playerId);
  if (!player || player.isBot === isBot) return null;
  player.isBot = isBot;
  state.version++;
  return structuredClone({ protocolVersion: PROTOCOL_VERSION, roomId: match.roomId, matchId: match.matchId,
    version: state.version, events: [{ type: 'PLAYER_CONTROL_CHANGED', playerId, isBot }], state });
}

export function validateCommand(match: Match, actorId: string, command: GameCommand, now: number): CommandErrorCode | undefined {
  const { state } = match.progress;
  const actor = state.players.find((player) => player.id === actorId);
  if (command.matchId !== match.matchId || command.roomId !== match.roomId || !actor || actor.isBot) {
    return 'FORBIDDEN';
  }
  if (state.phase === 'FINISHED' || state.phase === 'ABANDONED') return 'MATCH_ENDED';
  if (state.currentPlayerId !== actorId) return 'NOT_YOUR_TURN';
  if (command.turnNumber !== state.turnNumber || command.expectedVersion !== state.version) return 'STALE_STATE';
  const phase = command.type === 'ROLL_DICE' ? 'WAITING_ROLL' : 'WAITING_PATH';
  if (state.phase !== phase || (state.journey && command.type === 'CHOOSE_PATH')) return 'INVALID_PHASE';
  if (!state.journey && (state.deadlineAt === null || now >= state.deadlineAt)) return 'DEADLINE_PASSED';
  if (command.type === 'ROLL_DICE' && ((command.diceType === 'DOUBLE' && !actor.doubleUses)
    || (command.diceType === 'SHIELD' && !actor.shieldUses))) {
    return 'SKILL_UNAVAILABLE';
  }
  if (command.type === 'CHOOSE_PATH' && (state.pathSelection?.selectionId !== command.selectionId
      || !state.pathSelection.allowedPathIds.includes(command.pathId))) {
    return 'INVALID_PATH';
  }
}

export function executeCommand(match: Match, actorId: string, command: GameCommand, now: number, randomInt: RandomIndex): CommandResult {
  const code = validateCommand(match, actorId, command, now);
  return code ? { ok: false, code } : { ok: true, batches: [applyAction(match, command, now, randomInt)] };
}

export function advanceMatch(match: Match, now: number, randomInt: RandomIndex): GameEventBatch[] {
  const { state, turn } = match.progress;
  if (state.deadlineAt === null) return [];
  if (!state.players[turn.playerIndex].isBot && now < state.deadlineAt) return [];
  if (state.phase === 'WAITING_ROLL') return [applyAction(match, { type: 'ROLL_DICE', diceType: 'NORMAL' }, now, randomInt)];
  if (state.phase === 'WAITING_PATH' && state.pathSelection) {
    return [applyAction(match, { type: 'CHOOSE_PATH', pathId: state.pathSelection.allowedPathIds[0] }, now, randomInt)];
  }
  return [];
}

export function resumeJourneyPath(match: Match, now: number, randomInt: RandomIndex): GameEventBatch[] {
  const { state } = match.progress;
  if (!state.journey || state.phase !== 'WAITING_PATH' || !state.pathSelection) return [];
  return [applyAction(match, { type: 'RESUME_JOURNEY_PATH' }, now, randomInt)];
}

function applyAction(match: Match, action: Action, now: number, randomInt: RandomIndex): GameEventBatch {
  const progress = structuredClone(match.progress);
  const { state, turn } = progress;
  const journey = state.journey;
  const player = state.players[turn.playerIndex];
  const history = progress.nodeHistory[turn.playerIndex];
  const events: GameEvent[] = [];
  const config = match.board.tileConfig ?? defaultTileConfig;

  const viableAt = new Map<string, boolean>();
  function canMove(nodeId: string, steps: number): boolean {
    if (steps === 0) return true;
    if (nodeId === match.board.finishNodeId) return Boolean(journey);
    if (steps >= match.nodes.size && !journey) return false;
    const key = JSON.stringify([nodeId, steps]);
    const cached = viableAt.get(key);
    if (cached !== undefined) return cached;
    const available = (match.outgoing.get(nodeId) ?? []).some((edge) => canMove(edge.to, steps - 1));
    viableAt.set(key, available);
    return available;
  }

  function land(): void {
    state.phase = 'TILE_EVENT';
    const node = match.nodes.get(player.nodeId)!;
    if (journey && node.dicePickup && !journey.collectedDiceNodeIds.includes(node.id)) {
      journey.collectedDiceNodeIds.push(node.id);
      events.push({ type: 'DICE_PICKED_UP', playerId: player.id, nodeId: node.id });
    }
    if (turn.visitedTiles.length >= MAX_TILE_ACTIVATIONS || turn.visitedTiles.includes(player.nodeId)) {
      finishTurn();
      return;
    }
    turn.visitedTiles.push(node.id);
    if (node.tile === 'NORMAL') {
      finishTurn();
      return;
    }
    const outcome = node.tile === 'MYSTERY' ? config.mystery[randomInt(config.mystery.length)] : undefined;
    events.push({ type: 'TILE_TRIGGERED', playerId: player.id, nodeId: node.id, tile: node.tile, ...(outcome ? { outcome } : {}) });
    switch (outcome ?? node.tile) {
      case 'BOOST': return moveForward(config.boostSteps);
      case 'BOOST_1': return moveForward(1);
      case 'TRAP': return moveBackward(config.trapSteps);
      case 'TRAP_1': return moveBackward(1);
      case 'COIN': player.runCoins += config.coinValue; break;
      case 'COIN_1': player.runCoins++; break;
    }
    finishTurn();
  }

  function moveForward(steps: number, firstEdge?: BoardEdge): void {
    state.phase = 'MOVING';
    if (!firstEdge && !canMove(player.nodeId, steps)) {
      // Exact Finish: an overshoot cannot trigger the tile already occupied.
      finishTurn();
      return;
    }
    let path = [player.nodeId];
    let reportedMaps = journey?.completedMaps;
    function append(edge: BoardEdge): void {
      player.nodeId = edge.to;
      history.push(edge.to);
      path.push(edge.to);
      steps--;
      if (journey && !journey.completedMaps && match.nodes.get(edge.to)?.journeyMap === 2) {
        journey.completedMaps = 1;
        // The second map starts here. Future trap movement may return to this checkpoint.
        history.splice(0, history.length - 1);
      }
    }
    function recordForwardMovement() {
      recordMovement(path);
      path = [player.nodeId];
      if (journey?.completedMaps === 1 && reportedMaps === 0) {
        events.push({ type: 'JOURNEY_MAP_COMPLETED', playerId: player.id, map: 1, nodeId: history[0] });
        reportedMaps = 1;
      }
    }
    if (firstEdge) append(firstEdge);
    while (steps > 0 && player.nodeId !== match.board.finishNodeId) {
      const viable = (match.outgoing.get(player.nodeId) ?? []).filter((edge) => canMove(edge.to, steps - 1));
      if (journey && viable.length > 1) {
        recordForwardMovement();
        const chosen = viable[randomInt(viable.length)];
        events.push({ type: 'JOURNEY_PATH_RANDOMIZED', playerId: player.id, nodeId: player.nodeId,
          allowedPathIds: viable.map(({ id }) => id), pathId: chosen.id });
        append(chosen);
      } else if (viable.length > 1 && !player.isBot && turn.pathTimeRemaining > 0) {
        recordForwardMovement();
        const selectionId = `${state.turnNumber}-${state.version + 1}`;
        const deadlineAt = now + turn.pathTimeRemaining;
        state.phase = 'WAITING_PATH';
        state.deadlineAt = deadlineAt;
        state.pathSelection = { selectionId, nodeId: player.nodeId, remainingSteps: steps,
          allowedPathIds: viable.map((edge) => edge.id), deadlineAt };
        turn.pathOpenedAt = now;
        events.push({ type: 'PATH_REQUIRED', playerId: player.id, selectionId });
        return;
      } else {
        append(viable[0]);
      }
    }
    recordForwardMovement();
    land();
  }

  function moveBackward(steps: number): void {
    const distanceBack = Math.min(steps, history.length - 1);
    if (distanceBack === 0) {
      finishTurn();
      return;
    }
    if (player.shielded) {
      player.shielded = false;
      events.push({ type: 'PLAYER_PROTECTED', playerId: player.id });
      finishTurn();
      return;
    }
    const position = history.length - 1 - distanceBack;
    const path = history.slice(position).reverse();
    player.nodeId = history[position];
    history.length = position + 1;
    recordMovement(path);
    land();
  }

  function recordMovement(path: string[]): void {
    if (path.length > 1) events.push({ type: 'PLAYER_MOVED', playerId: player.id, path });
  }

  function finishTurn(): void {
    state.phase = 'TURN_END';
    delete state.pathSelection;
    const reachedFinish = player.nodeId === match.board.finishNodeId;
    if (reachedFinish || (!journey && state.turnNumber >= match.maxTurns)) {
      const ordered = state.players.map((pawn) => ({ playerId: pawn.id, distance: match.distance.get(pawn.nodeId)! }))
        .sort((a, b) => a.distance - b.distance);
      let rank = 0;
      const rankings = ordered.map((entry, index) => {
        if (index === 0 || entry.distance !== ordered[index - 1].distance) rank = index + 1;
        return { ...entry, rank };
      });
      const result: GameResult = reachedFinish
        ? { winnerId: player.id, reason: 'EXACT_FINISH', rankings }
        : { reason: 'TURN_LIMIT', rankings };
      if (reachedFinish) {
        if (journey) {
          journey.completedMaps = 2;
          events.push({ type: 'JOURNEY_MAP_COMPLETED', playerId: player.id, map: 2, nodeId: player.nodeId });
        }
        events.push({ type: 'PLAYER_FINISHED', playerId: player.id });
      }
      state.phase = 'FINISHED';
      state.currentPlayerId = null;
      state.deadlineAt = null;
      state.result = result;
      for (const pawn of state.players) if (pawn.shielded) pawn.shielded = false;
      events.push({ type: 'MATCH_FINISHED', result });
      return;
    }
    const playerIndex = (turn.playerIndex + 1) % state.players.length;
    const nextPlayer = state.players[playerIndex];
    progress.turn = { playerIndex, visitedTiles: [], pathTimeRemaining: PATH_WINDOW_MS, pathOpenedAt: 0 };
    state.phase = 'WAITING_ROLL';
    state.turnNumber++;
    state.currentPlayerId = nextPlayer.id;
    state.deadlineAt = journey ? null : now + match.rollWindowMs;
    events.push({ type: 'TURN_CHANGED', playerId: nextPlayer.id, turnNumber: state.turnNumber });
  }

  if (action.type === 'ROLL_DICE') {
    state.phase = 'ROLLING';
    const base = randomInt(6) + 1;
    const result = action.diceType === 'DOUBLE' ? base * 2 : base;
    if (action.diceType === 'DOUBLE') player.doubleUses--;
    if (action.diceType === 'SHIELD') {
      player.shieldUses = (player.shieldUses ?? 0) - 1;
      player.shielded = true;
    }
    events.push({ type: 'DICE_ROLLED', playerId: player.id, diceType: action.diceType, base, result });
    moveForward(result);
  } else if (action.type === 'RESUME_JOURNEY_PATH') {
    const { remainingSteps } = state.pathSelection!;
    delete state.pathSelection;
    moveForward(remainingSteps);
  } else {
    const selection = state.pathSelection!;
    const edge = match.outgoing.get(selection.nodeId)!.find((candidate) => candidate.id === action.pathId)!;
    turn.pathTimeRemaining -= Math.min(turn.pathTimeRemaining, Math.max(0, now - turn.pathOpenedAt));
    delete state.pathSelection;
    moveForward(selection.remainingSteps, edge);
  }
  state.version++;
  match.progress = progress;
  return structuredClone({ protocolVersion: PROTOCOL_VERSION, roomId: match.roomId, matchId: match.matchId,
    version: state.version, events, state });
}
