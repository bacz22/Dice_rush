import { raceThemes, type Board, type RaceLength, type RaceTheme } from '@dice-rush/shared-types';
import { validateBoard } from './index';
import { createProceduralRaceBoard, proceduralRaceVersion } from './procedural-race';

// Typed Adventure content (GDD §3.3, §5.1, §16.2; D07, D08, D17). The server validates and syncs it into the database.

export const visualThemes = ['forest', 'canyon', 'frost', 'ember', 'dragon', 'future', 'journey', 'tet'] as const;
export type VisualTheme = (typeof visualThemes)[number];
/** Display label only (D17 Q6). Simulation bands per label are decided later. */
export type Difficulty = 1 | 2 | 3 | 4 | 5;

export type StageLayout =
  /** Server rolls a fresh board for every attempt; the match stores the seed and generator version. */
  | { kind: 'procedural'; generator: 'race'; theme: RaceTheme; length: RaceLength; campaign: boolean; generatorVersion: number }
  /** Hand-made board (special or boss stages, D17 Q2). */
  | { kind: 'authored'; board: Board };

/** D07: the first win of the previous stage in content order unlocks the next stage. */
export type UnlockRule = { kind: 'STAGE_WON'; stageId: string };
export type RewardBundle = { gold: number; xp: number };

export interface StageDefinition {
  id: string;
  worldId: string;
  sortOrder: number;
  /** Bump when rules, rewards or board change. Matches store the version they started with. */
  contentVersion: number;
  /** `false` retires the stage: hidden from lists and not startable, progress and history are kept. */
  enabled: boolean;
  title: string;
  description: string;
  difficulty: Difficulty;
  layout: StageLayout;
  /**
   * Reference board stored in `adventure_stages.board`. Journey and the lobby preview read it; procedural layouts take
   * the map ID and tile configuration from it. An authored layout must use the same board.
   */
  board: Board;
  maxTurns: number;
  stars: { twoStarTurnLimit: number; threeStarMinRunCoins: number };
  rewards: { firstWin: RewardBundle; repeatWin: RewardBundle };
  /** Empty means open from the start. Until explicit unlock rules ship (D17 Q5), this must match D07 order. */
  unlock: UnlockRule[];
}

export interface WorldDefinition {
  id: string;
  title: string;
  description: string;
  sortOrder: number;
  contentVersion: number;
  enabled: boolean;
  theme: VisualTheme;
  stages: StageDefinition[];
}

/** Database row shape for `adventure_stages`, derived from one definition. */
export type AdventureStageRecord = {
  id: string; worldId: string; title: string; description: string; sortOrder: number; board: Board; mapVersion: number;
  maxTurns: number; twoStarTurnLimit: number; threeStarMinRunCoins: number;
  firstWinGold: number; firstWinXp: number; repeatWinGold: number; repeatWinXp: number;
  contentVersion: number; enabled: boolean; definition: StoredStageDefinition;
};
export type AdventureWorldRecord = {
  id: string; title: string; description: string; sortOrder: number; theme: VisualTheme; contentVersion: number; enabled: boolean;
  stages: AdventureStageRecord[];
};
/** The definition kept in `adventure_stages.definition`; the reference board lives in its own column. */
export type StoredStageDefinition = Omit<StageDefinition, 'board'>;

/** Sort orders at or above this value are reserved for retired rows. */
export const RETIRED_SORT_ORDER_BASE = 100_000;

export function layoutMapVersion(layout: StageLayout): number {
  return layout.kind === 'procedural' ? layout.generatorVersion : layout.board.version;
}

/** Rows written before typed content have no definition: they used the world-based race generator. */
export function legacyStageLayout(worldId: string): StageLayout {
  return { kind: 'procedural', generator: 'race', theme: worldId === 'ice' ? 'frost' : 'forest', length: 'standard',
    campaign: true, generatorVersion: proceduralRaceVersion };
}

/** Builds the board a match is played on. Same layout, reference board and seed give the same board. */
export function createStageBoard(stage: { board: Board; layout: StageLayout }, seed: number): Board {
  const { layout } = stage;
  if (layout.kind === 'authored') return structuredClone(layout.board);
  if (layout.generatorVersion !== proceduralRaceVersion) {
    throw new Error(`Race generator version ${layout.generatorVersion} is not available`);
  }
  return { ...createProceduralRaceBoard(layout.theme, layout.length, seed, { campaign: layout.campaign }),
    id: stage.board.id, tileConfig: stage.board.tileConfig };
}

export function toStageRecord(stage: StageDefinition): AdventureStageRecord {
  const { board, ...definition } = stage;
  return {
    id: stage.id, worldId: stage.worldId, title: stage.title, description: stage.description, sortOrder: stage.sortOrder,
    board, mapVersion: layoutMapVersion(stage.layout), maxTurns: stage.maxTurns,
    twoStarTurnLimit: stage.stars.twoStarTurnLimit, threeStarMinRunCoins: stage.stars.threeStarMinRunCoins,
    firstWinGold: stage.rewards.firstWin.gold, firstWinXp: stage.rewards.firstWin.xp,
    repeatWinGold: stage.rewards.repeatWin.gold, repeatWinXp: stage.rewards.repeatWin.xp,
    contentVersion: stage.contentVersion, enabled: stage.enabled, definition,
  };
}

export function compileAdventureContent(worlds: readonly WorldDefinition[]): AdventureWorldRecord[] {
  return worlds.map(({ stages, ...world }) => ({ ...world, stages: stages.map(toStageRecord) }));
}

export type ContentIssueCode =
  | 'DUPLICATE_WORLD_ID' | 'DUPLICATE_STAGE_ID' | 'DUPLICATE_WORLD_SORT_ORDER' | 'DUPLICATE_STAGE_SORT_ORDER'
  | 'INVALID_SORT_ORDER' | 'STAGE_WORLD_MISMATCH' | 'INVALID_ID' | 'INVALID_THEME' | 'INVALID_DIFFICULTY'
  | 'INVALID_CONTENT_VERSION' | 'INVALID_BOARD' | 'AUTHORED_BOARD_MISMATCH' | 'INVALID_LAYOUT'
  | 'STAR_THRESHOLD' | 'INVALID_REWARD' | 'UNLOCK_UNKNOWN_STAGE' | 'UNLOCK_CYCLE' | 'UNLOCK_UNSUPPORTED'
  | 'THREE_STARS_UNREACHABLE';
export type ContentIssue = { code: ContentIssueCode; worldId?: string; stageId?: string; message: string };

const isInt = (value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number =>
  Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max;
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

function boardIssue(board: Board): string | null {
  try {
    if (!isInt(board.seed, 0, 0xffff_ffff)) return 'Board seed must be an unsigned 32-bit integer';
    if (!isInt(board.version, 1, 0x7fff_ffff)) return 'Board version must be a positive signed 32-bit integer';
    validateBoard(board);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/** Upper bound for run coins on a board: every Coin and Mystery tile paying coins once. */
function maxRunCoins(board: Board): number {
  const coinValue = board.tileConfig?.coinValue ?? 1;
  return board.nodes.filter(({ tile }) => tile === 'COIN' || tile === 'MYSTERY').length * coinValue;
}

/** The default D07 order: enabled stages by world order, then stage order. */
export function playableStageOrder(worlds: readonly WorldDefinition[]): StageDefinition[] {
  return [...worlds].filter(({ enabled }) => enabled).sort((a, b) => a.sortOrder - b.sortOrder)
    .flatMap(({ stages }) => [...stages].filter(({ enabled }) => enabled).sort((a, b) => a.sortOrder - b.sortOrder));
}

/** Static checks that need no match simulation (ADV-LB-01, ADV-LB-02). Returns every issue found. */
export function validateAdventureContent(worlds: readonly WorldDefinition[]): ContentIssue[] {
  const issues: ContentIssue[] = [];
  const add = (code: ContentIssueCode, message: string, at: { worldId?: string; stageId?: string } = {}) =>
    issues.push({ code, message, ...at });
  const worldIds = new Set<string>();
  const worldOrders = new Set<number>();
  const stages = new Map<string, StageDefinition>();

  for (const world of worlds) {
    const at = { worldId: world.id };
    if (!ID.test(world.id)) add('INVALID_ID', `World ID "${world.id}" must be lower-case letters, digits or dashes`, at);
    if (worldIds.has(world.id)) add('DUPLICATE_WORLD_ID', `World ID ${world.id} is used more than once`, at);
    worldIds.add(world.id);
    if (!isInt(world.sortOrder, 1, RETIRED_SORT_ORDER_BASE - 1)) {
      add('INVALID_SORT_ORDER', `World sortOrder must be an integer from 1 to ${RETIRED_SORT_ORDER_BASE - 1}`, at);
    } else if (worldOrders.has(world.sortOrder)) add('DUPLICATE_WORLD_SORT_ORDER', `World sortOrder ${world.sortOrder} is used more than once`, at);
    worldOrders.add(world.sortOrder);
    if (!visualThemes.includes(world.theme)) add('INVALID_THEME', `Unknown world theme ${String(world.theme)}`, at);
    if (!isInt(world.contentVersion, 1)) add('INVALID_CONTENT_VERSION', 'World contentVersion must be a positive integer', at);

    const stageOrders = new Set<number>();
    for (const stage of world.stages) {
      const where = { worldId: world.id, stageId: stage.id };
      const fail = (code: ContentIssueCode, message: string) => add(code, message, where);
      if (!ID.test(stage.id)) fail('INVALID_ID', `Stage ID "${stage.id}" must be lower-case letters, digits or dashes`);
      if (stages.has(stage.id)) fail('DUPLICATE_STAGE_ID', `Stage ID ${stage.id} is used more than once`);
      stages.set(stage.id, stage);
      if (stage.worldId !== world.id) fail('STAGE_WORLD_MISMATCH', `Stage declares world ${stage.worldId} but is listed in ${world.id}`);
      if (!isInt(stage.sortOrder, 1, RETIRED_SORT_ORDER_BASE - 1)) {
        fail('INVALID_SORT_ORDER', `Stage sortOrder must be an integer from 1 to ${RETIRED_SORT_ORDER_BASE - 1}`);
      } else if (stageOrders.has(stage.sortOrder)) fail('DUPLICATE_STAGE_SORT_ORDER', `Stage sortOrder ${stage.sortOrder} is used more than once in ${world.id}`);
      stageOrders.add(stage.sortOrder);
      if (!isInt(stage.contentVersion, 1)) fail('INVALID_CONTENT_VERSION', 'Stage contentVersion must be a positive integer');
      if (!isInt(stage.difficulty, 1, 5)) fail('INVALID_DIFFICULTY', 'Stage difficulty must be a label from 1 to 5');

      const reference = boardIssue(stage.board);
      if (reference) fail('INVALID_BOARD', `Reference board: ${reference}`);
      const { layout } = stage;
      // Coin bound for the board the runtime plays; unknown (no bound) when that board is itself invalid.
      let runtimeCoins = Number.MAX_SAFE_INTEGER;
      if (layout.kind === 'authored') {
        if (JSON.stringify(layout.board) !== JSON.stringify(stage.board)) {
          fail('AUTHORED_BOARD_MISMATCH', 'An authored layout must use the stage reference board');
          const authored = boardIssue(layout.board);
          if (authored) fail('INVALID_BOARD', `Authored board: ${authored}`);
          else runtimeCoins = maxRunCoins(layout.board);
        } else if (!reference) runtimeCoins = maxRunCoins(layout.board);
      } else if (layout.kind === 'procedural') {
        if (layout.generator !== 'race' || !raceThemes.includes(layout.theme) || !['standard', 'expedition'].includes(layout.length)) {
          fail('INVALID_LAYOUT', 'Procedural layouts need the race generator, a race theme and a race length');
        } else if (layout.generatorVersion !== proceduralRaceVersion) {
          fail('INVALID_LAYOUT', `Race generator version ${layout.generatorVersion} is not available (current ${proceduralRaceVersion})`);
        }
        // Per-seed boards have no single coin count: the simulation check covers reachability.
      } else {
        fail('INVALID_LAYOUT', 'Layout kind must be procedural or authored');
      }

      const { twoStarTurnLimit, threeStarMinRunCoins } = stage.stars;
      if (!isInt(stage.maxTurns, 1)) fail('STAR_THRESHOLD', 'maxTurns must be a positive integer');
      if (!isInt(twoStarTurnLimit, 1) || twoStarTurnLimit > stage.maxTurns) {
        fail('STAR_THRESHOLD', `twoStarTurnLimit ${twoStarTurnLimit} must be from 1 to maxTurns ${stage.maxTurns}`);
      }
      if (!isInt(threeStarMinRunCoins, 0) || threeStarMinRunCoins > runtimeCoins) {
        fail('STAR_THRESHOLD', `threeStarMinRunCoins ${threeStarMinRunCoins} exceeds the ${runtimeCoins} coins the board can pay`);
      }
      for (const [name, bundle] of Object.entries(stage.rewards)) {
        if (!isInt(bundle?.gold, 0) || !isInt(bundle?.xp, 0)) fail('INVALID_REWARD', `${name} reward needs non-negative integer gold and xp`);
      }
    }
  }

  // Unlock references and cycles. Each stage depends on the stages it names.
  for (const stage of stages.values()) {
    for (const rule of stage.unlock) {
      if (rule.kind !== 'STAGE_WON' || !stages.has(rule.stageId)) {
        add('UNLOCK_UNKNOWN_STAGE', `Unlock rule points to missing stage ${String(rule.stageId)}`, { worldId: stage.worldId, stageId: stage.id });
      }
    }
  }
  const state = new Map<string, 'visiting' | 'done'>();
  const reported = new Set<string>();
  const visit = (id: string, path: string[]) => {
    if (state.get(id) === 'done') return;
    if (state.get(id) === 'visiting') {
      const cycle = path.slice(path.indexOf(id));
      const key = [...cycle].sort().join(',');
      if (!reported.has(key)) {
        reported.add(key);
        add('UNLOCK_CYCLE', `Unlock rules form a cycle: ${[...cycle, id].join(' -> ')}`, { worldId: stages.get(id)?.worldId, stageId: id });
      }
      return;
    }
    state.set(id, 'visiting');
    for (const rule of stages.get(id)?.unlock ?? []) if (stages.has(rule.stageId)) visit(rule.stageId, [...path, id]);
    state.set(id, 'done');
  };
  for (const id of stages.keys()) visit(id, []);

  // The server still applies D07 by position; explicit rules must describe the same order until D17 Q5 ships.
  const order = playableStageOrder(worlds);
  order.forEach((stage, index) => {
    const expected = index === 0 ? [] : [{ kind: 'STAGE_WON', stageId: order[index - 1].id }];
    if (JSON.stringify(stage.unlock) !== JSON.stringify(expected)) {
      add('UNLOCK_UNSUPPORTED', `Unlock must be ${JSON.stringify(expected)} (D07 content order) until explicit unlock rules are supported`,
        { worldId: stage.worldId, stageId: stage.id });
    }
  });
  return issues;
}

export function formatContentIssue(issue: ContentIssue): string {
  const where = [issue.worldId && `world=${issue.worldId}`, issue.stageId && `stage=${issue.stageId}`].filter(Boolean).join(' ');
  return `${issue.code}${where ? ` [${where}]` : ''}: ${issue.message}`;
}
