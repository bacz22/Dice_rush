import type { RaceTheme } from './race-maps';
import type { ProfileFrameId } from './account-profile';

export const PROTOCOL_VERSION = 1;

export type AchievementReward = { gold: number; frameId?: ProfileFrameId };
/** A frame reward is granted once; a player who already owns it receives `gold` instead (D17 Q10). */
export type AchievementFrameGrant =
  | { frameId: ProfileFrameId; outcome: 'GRANTED' }
  | { frameId: ProfileFrameId; outcome: 'CONVERTED'; gold: number };
export type AchievementUnlock = { id: string; name: string; reward: AchievementReward; frame?: AchievementFrameGrant };

export const tileKinds = ['NORMAL', 'BOOST', 'TRAP', 'COIN', 'MYSTERY'] as const;
export type TileKind = typeof tileKinds[number];
export type MysteryOutcome = 'BOOST_1' | 'TRAP_1' | 'COIN_1';
export type BoardTileConfig = { boostSteps: number; trapSteps: number; coinValue: number; mystery: MysteryOutcome[] };
export type JourneyMap = 1 | 2;
export type BoardNode = { id: string; x: number; y: number; tile: TileKind; journeyMap?: JourneyMap; dicePickup?: boolean };
export type BoardEdge = { id: string; from: string; to: string; priority: number };
export type Board = {
  id: string; version: number; seed: number; startNodeId: string; finishNodeId: string;
  nodes: BoardNode[]; edges: BoardEdge[]; tileConfig?: BoardTileConfig; theme?: RaceTheme;
};

export type GamePhase = 'WAITING' | 'STARTING' | 'TURN_START' | 'WAITING_ROLL' | 'ROLLING' | 'MOVING'
  | 'WAITING_PATH' | 'TILE_EVENT' | 'TURN_END' | 'FINISHED' | 'ABANDONED';
export type DiceType = 'NORMAL' | 'DOUBLE' | 'SHIELD';
export type PlayerState = { id: string; name: string; nodeId: string; isBot: boolean; doubleUses: number; runCoins: number;
  shieldUses?: number; shielded?: boolean };
export type PathSelection = {
  selectionId: string; nodeId: string; remainingSteps: number; allowedPathIds: string[]; deadlineAt: number | null;
};
export type GameResult = {
  winnerId?: string;
  reason: 'EXACT_FINISH' | 'TURN_LIMIT';
  rankings: { playerId: string; rank: number; distance: number }[];
};
export type GameState = {
  version: number; phase: GamePhase; turnNumber: number; currentPlayerId: string | null;
  deadlineAt: number | null; players: PlayerState[]; pathSelection?: PathSelection; result?: GameResult;
  journey?: { completedMaps: number; collectedDiceNodeIds: string[] };
};
type MatchEnvelope = { protocolVersion: 1; matchId: string; roomId: string };
export type CosmeticLoadout = Record<'pawn' | 'dice' | 'board', string>;
export type GameSnapshot = MatchEnvelope & { version: number; state: GameState; board: Board; cosmeticsByPlayer?: Record<string, CosmeticLoadout> };
export type GameEvent =
  | { type: 'DICE_ROLLED'; playerId: string; diceType: DiceType; base: number; result: number }
  | { type: 'DICE_PICKED_UP'; playerId: string; nodeId: string; amount?: 0 | 1 }
  | { type: 'JOURNEY_MAP_COMPLETED'; playerId: string; map: JourneyMap; nodeId: string }
  | { type: 'JOURNEY_PATH_RANDOMIZED'; playerId: string; nodeId: string; allowedPathIds: string[]; pathId: string }
  | { type: 'PLAYER_MOVED'; playerId: string; path: string[] }
  | { type: 'TILE_TRIGGERED'; playerId: string; nodeId: string; tile: TileKind; outcome?: MysteryOutcome }
  | { type: 'PLAYER_PROTECTED'; playerId: string }
  | { type: 'PLAYER_CONTROL_CHANGED'; playerId: string; isBot: boolean }
  | { type: 'PATH_REQUIRED'; playerId: string; selectionId: string }
  | { type: 'TURN_CHANGED'; playerId: string; turnNumber: number }
  | { type: 'PLAYER_FINISHED'; playerId: string }
  | { type: 'MATCH_FINISHED'; result: GameResult };
export type GameEventBatch = MatchEnvelope & { version: number; events: GameEvent[]; state: GameState };

export type GameCommand = MatchEnvelope & { requestId: string; expectedVersion: number; turnNumber: number } & (
  | { type: 'ROLL_DICE'; diceType: DiceType; automatic?: true }
  | { type: 'CHOOSE_PATH'; pathId: string; selectionId: string }
);

export type CommandErrorCode = 'INVALID_PAYLOAD' | 'UNSUPPORTED_PROTOCOL' | 'UNSUPPORTED_COMMAND' | 'FORBIDDEN'
  | 'MATCH_ENDED' | 'NOT_YOUR_TURN' | 'INVALID_PHASE' | 'STALE_STATE' | 'DEADLINE_PASSED' | 'SKILL_UNAVAILABLE'
  | 'INVALID_PATH' | 'REQUEST_ID_CONFLICT' | 'INSUFFICIENT_DICE';

type ParsedCommand = { ok: true; command: GameCommand } | { ok: false; code: CommandErrorCode; requestId: string | null };

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const commonKeys = ['protocolVersion', 'roomId', 'matchId', 'requestId', 'expectedVersion', 'turnNumber', 'type'];
const validId = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 128;
const positiveInteger = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;

export function parseGameCommand(value: unknown): ParsedCommand {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, code: 'INVALID_PAYLOAD', requestId: null };
  }
  const { protocolVersion, roomId, matchId, requestId, expectedVersion, turnNumber, type, diceType, automatic, pathId, selectionId } =
    value as Record<string, unknown>;
  const id = typeof requestId === 'string' && uuid.test(requestId) ? requestId : null;
  const reject = (code: CommandErrorCode): ParsedCommand => ({ ok: false, code, requestId: id });
  if (!id || !validId(roomId) || !validId(matchId) || !positiveInteger(expectedVersion) || !positiveInteger(turnNumber)) {
    return reject('INVALID_PAYLOAD');
  }
  if (protocolVersion !== PROTOCOL_VERSION) return reject('UNSUPPORTED_PROTOCOL');
  const envelope = { protocolVersion: PROTOCOL_VERSION, roomId, matchId, requestId: id, expectedVersion, turnNumber } as const;
  const keys = Object.keys(value);
  if (type === 'ROLL_DICE') {
    if ((diceType !== 'NORMAL' && diceType !== 'DOUBLE' && diceType !== 'SHIELD') ||
      (automatic !== undefined && (automatic !== true || diceType !== 'NORMAL')) ||
      keys.some((key) => ![...commonKeys, 'diceType', 'automatic'].includes(key))) {
      return reject('INVALID_PAYLOAD');
    }
    return { ok: true, command: { ...envelope, type, diceType, ...(automatic === true && { automatic }) } };
  }
  if (type === 'CHOOSE_PATH') {
    if (!validId(pathId) || !validId(selectionId) || keys.some((key) => ![...commonKeys, 'pathId', 'selectionId'].includes(key))) {
      return reject('INVALID_PAYLOAD');
    }
    return { ok: true, command: { ...envelope, type, pathId, selectionId } };
  }
  return reject(typeof type === 'string' ? 'UNSUPPORTED_COMMAND' : 'INVALID_PAYLOAD');
}

export * from './race-maps';
export * from './shop';
export * from './account-profile';
