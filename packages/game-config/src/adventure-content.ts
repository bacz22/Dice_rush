import { raceThemes, tileKinds, type Board, type RaceLength, type RaceTheme, type TileKind } from '@dice-rush/shared-types';
import { defaultTileConfig, validateBoard } from './index';
import { createProceduralRaceBoard, proceduralRaceVersion } from './procedural-race';
import { seededRandomInt } from './seeded-random';

// Typed Adventure content (GDD §3.3, §5.1, §16.2; D07, D08, D17). The server validates and syncs it into the database.

export const visualThemes = ['forest', 'canyon', 'frost', 'ember', 'dragon', 'future', 'journey', 'tet', 'dino'] as const;
export type VisualTheme = (typeof visualThemes)[number];
/** Display label only (D17 Q6). Simulation bands per label are decided later. */
export type Difficulty = 1 | 2 | 3 | 4 | 5;

/** Server rolls a fresh board for every attempt; the match stores the seed and generator version. */
export type ProceduralStageLayout = {
  kind: 'procedural'; generator: 'race'; theme: RaceTheme; length: RaceLength; campaign: boolean; generatorVersion: number;
};
export type AuthoredTileSlots = { kind: 'TILE_SLOTS'; slotNodeIds: string[]; tilePool: TileKind[] };
/** Hand-made route with optional seeded tile choices (D17 Q2). */
export type AuthoredStageLayout = { kind: 'authored'; board: Board; variation?: AuthoredTileSlots[] };
export type StageLayout = ProceduralStageLayout | AuthoredStageLayout;

export type UnlockRule =
  | { kind: 'STAGE_WON'; stageId: string }
  | { kind: 'TOTAL_STARS_AT_LEAST'; value: number };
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
  /** Omitted uses the previous enabled stage. An explicit empty list adds no stage-specific gate. */
  unlock?: UnlockRule[];
}

export interface WorldDefinition {
  id: string;
  title: string;
  description: string;
  sortOrder: number;
  contentVersion: number;
  enabled: boolean;
  theme: VisualTheme;
  /** Applies to every enabled stage in the world, together with the stage's gates. */
  unlock?: UnlockRule[];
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
  unlock: UnlockRule[];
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
export function legacyStageLayout(worldId: string): ProceduralStageLayout {
  return { kind: 'procedural', generator: 'race', theme: worldId === 'ice' ? 'frost' : 'forest', length: 'standard',
    campaign: true, generatorVersion: proceduralRaceVersion };
}

/** Builds the board a match is played on. Same layout, reference board and seed give the same board. */
export function createStageBoard(stage: { board: Board; layout: StageLayout }, seed: number): Board {
  const { layout } = stage;
  if (layout.kind === 'authored') {
    const board = structuredClone(layout.board);
    const slots = authoredTilePools(board, layout.variation);
    if (!slots.size) return board;
    if (!isInt(seed, 0, 0xffff_ffff)) throw new Error('Board seed must be an unsigned 32-bit integer');
    const random = seededRandomInt(seed ^ board.version);
    board.seed = seed;
    for (const node of board.nodes) {
      const pool = slots.get(node.id);
      if (pool) node.tile = pool[random(pool.length)];
    }
    return board;
  }
  if (layout.generatorVersion !== proceduralRaceVersion) {
    throw new Error(`Race generator version ${layout.generatorVersion} is not available`);
  }
  return { ...createProceduralRaceBoard(layout.theme, layout.length, seed, { campaign: layout.campaign }),
    id: stage.board.id, tileConfig: stage.board.tileConfig, theme: layout.theme };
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
  return worlds.map(({ stages, unlock = [], ...world }) => ({ ...world, unlock, stages: stages.map(toStageRecord) }));
}

export type ContentIssueCode =
  | 'DUPLICATE_WORLD_ID' | 'DUPLICATE_STAGE_ID' | 'DUPLICATE_WORLD_SORT_ORDER' | 'DUPLICATE_STAGE_SORT_ORDER'
  | 'INVALID_SORT_ORDER' | 'STAGE_WORLD_MISMATCH' | 'INVALID_ID' | 'INVALID_THEME' | 'INVALID_DIFFICULTY'
  | 'INVALID_CONTENT_VERSION' | 'INVALID_BOARD' | 'AUTHORED_BOARD_MISMATCH' | 'INVALID_LAYOUT' | 'INVALID_VARIATION'
  | 'STAR_THRESHOLD' | 'INVALID_REWARD' | 'UNLOCK_UNKNOWN_STAGE' | 'UNLOCK_DISABLED_STAGE' | 'UNLOCK_INVALID_RULE'
  | 'UNLOCK_CYCLE' | 'UNLOCK_NO_ENTRY_STAGE'
  | 'THREE_STARS_UNREACHABLE';
export type ContentIssue = { code: ContentIssueCode; worldId?: string; stageId?: string; message: string };

const isInt = (value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number =>
  Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max;
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

function boardIssue(board: Board): string | null {
  try {
    if (!isInt(board.seed, 0, 0xffff_ffff)) return 'Board seed must be an unsigned 32-bit integer';
    if (!isInt(board.version, 1, 0x7fff_ffff)) return 'Board version must be a positive signed 32-bit integer';
    if (board.theme !== undefined && !raceThemes.includes(board.theme)) return 'Board theme must be a supported race theme';
    validateBoard(board);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

function authoredTilePools(board: Board, variation: AuthoredStageLayout['variation']): Map<string, TileKind[]> {
  const slots = new Map<string, TileKind[]>();
  if (variation === undefined) return slots;
  if (!Array.isArray(variation)) throw new Error('Authored variation must be a list of tile slot rules');
  if (!variation.length) return slots;

  const byId = new Map(board.nodes.map((node) => [node.id, node]));
  const protectedIds = new Set([board.startNodeId, board.finishNodeId]);
  const incoming = new Set<string>();
  const outgoing = new Set<string>();
  for (const { from, to } of board.edges) {
    if (outgoing.has(from)) protectedIds.add(from);
    if (incoming.has(to)) protectedIds.add(to);
    outgoing.add(from);
    incoming.add(to);
  }

  for (const rule of variation) {
    if (rule?.kind !== 'TILE_SLOTS') throw new Error('Authored variation only supports TILE_SLOTS rules');
    if (!Array.isArray(rule.slotNodeIds) || !rule.slotNodeIds.length) throw new Error('TILE_SLOTS requires at least one node');
    if (!Array.isArray(rule.tilePool) || !rule.tilePool.length || rule.tilePool.some((tile) => !tileKinds.includes(tile))) {
      throw new Error('TILE_SLOTS requires a non-empty pool of valid tiles');
    }
    for (const id of rule.slotNodeIds) {
      const node = byId.get(id);
      if (!node) throw new Error(`Unknown authored tile slot ${id}`);
      if (protectedIds.has(id) || node.dicePickup) throw new Error(`Authored tile slot ${id} is protected`);
      if (slots.has(id)) throw new Error(`Duplicate authored tile slot ${id}`);
      slots.set(id, rule.tilePool);
    }
  }
  return slots;
}

/** A forward-only route pays at most once per tile. A coin payout always ends the current turn. */
function maxRunCoins(board: Board, slots: ReadonlyMap<string, TileKind[]>, turnLimit: number): number {
  const config = board.tileConfig ?? defaultTileConfig;
  const coinFromMystery = config.mystery.includes('COIN_1') ? 1 : 0;
  const coinForTile = (tile: TileKind) => tile === 'COIN' ? config.coinValue : tile === 'MYSTERY' ? coinFromMystery : 0;
  const pools = board.nodes.map(({ id, tile }) => slots.get(id) ?? [tile]);
  const tilePayments = pools.map((pool) => Math.max(...pool.map(coinForTile)));
  const mysteryCanTrap = config.mystery.includes('TRAP_1');
  const canRevisit = pools.some((pool) => pool.includes('TRAP') || (mysteryCanTrap && pool.includes('MYSTERY')));
  if (!canRevisit) return tilePayments.reduce((total, payment) => total + payment, 0);
  const validTurnLimit = isInt(turnLimit, 1) ? turnLimit : Number.MAX_SAFE_INTEGER;
  return Math.min(Number.MAX_SAFE_INTEGER, Math.max(...tilePayments) * validTurnLimit);
}

type UnlockStage = Pick<StageDefinition, 'id' | 'enabled' | 'sortOrder' | 'unlock'>;
type UnlockWorld<T extends UnlockStage> = Pick<WorldDefinition, 'id' | 'enabled' | 'sortOrder' | 'unlock'> & { stages: T[] };

function enabledInOrder<T extends { id: string; enabled: boolean; sortOrder: number }>(rows: readonly T[]): T[] {
  return rows.filter(({ enabled }) => enabled).sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
}

/** The default progression skips retired stages and worlds. */
export function playableStageOrder<T extends UnlockStage>(worlds: readonly UnlockWorld<T>[]): T[] {
  return enabledInOrder(worlds).flatMap(({ stages }) => enabledInOrder(stages));
}

/** Shared by validation, server access checks and the publication-time capture of outgoing access. */
export function resolveAdventureUnlockRules(worlds: readonly UnlockWorld<UnlockStage>[]): Map<string, UnlockRule[]> {
  const rules = new Map<string, UnlockRule[]>();
  let previousStageId: string | undefined;
  for (const world of enabledInOrder(worlds)) {
    for (const stage of enabledInOrder(world.stages)) {
      const stageRules = stage.unlock ?? (previousStageId ? [{ kind: 'STAGE_WON', stageId: previousStageId } as const] : []);
      rules.set(stage.id, [...(world.unlock ?? []), ...stageRules]);
      previousStageId = stage.id;
    }
  }
  return rules;
}

export function adventureEntryIssue(rules: ReadonlyMap<string, readonly UnlockRule[]>): ContentIssue | undefined {
  if (rules.size && !Array.from(rules.values()).some((conditions) => conditions.length === 0)) {
    return { code: 'UNLOCK_NO_ENTRY_STAGE', message: 'At least one enabled stage must be open to players without wins or stars' };
  }
}

/** Static checks that need no match simulation (ADV-LB-01, ADV-LB-02). Returns every issue found. */
export function validateAdventureContent(worlds: readonly WorldDefinition[], { requireEntry = true }: { requireEntry?: boolean } = {}): ContentIssue[] {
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
        const sameReference = JSON.stringify(layout.board) === JSON.stringify(stage.board);
        const authored = sameReference ? reference : boardIssue(layout.board);
        if (!sameReference) {
          fail('AUTHORED_BOARD_MISMATCH', 'An authored layout must use the stage reference board');
          if (authored) fail('INVALID_BOARD', `Authored board: ${authored}`);
        }
        if (!authored) {
          try {
            runtimeCoins = maxRunCoins(layout.board, authoredTilePools(layout.board, layout.variation), stage.stars.twoStarTurnLimit);
          } catch (error) {
            fail('INVALID_VARIATION', error instanceof Error ? error.message : String(error));
          }
        }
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

  const playableIds = new Set(playableStageOrder(worlds).map(({ id }) => id));
  const validateRules = (rules: UnlockRule[] | undefined, at: { worldId: string; stageId?: string }, playable: boolean) => {
    if (rules === undefined) return;
    if (!Array.isArray(rules)) {
      add('UNLOCK_INVALID_RULE', 'Unlock conditions must be an array', at);
      return;
    }
    for (const rule of rules) {
      if (rule?.kind === 'STAGE_WON' && typeof rule.stageId === 'string') {
        if (playable && !stages.has(rule.stageId)) {
          add('UNLOCK_UNKNOWN_STAGE', `Unlock rule points to missing stage ${rule.stageId}`, at);
        } else if (playable && !playableIds.has(rule.stageId)) {
          add('UNLOCK_DISABLED_STAGE', `Unlock rule points to retired stage ${rule.stageId}`, at);
        }
      } else if (rule?.kind !== 'TOTAL_STARS_AT_LEAST' || !isInt(rule.value, 1)) {
        add('UNLOCK_INVALID_RULE', 'Unlock conditions require a stage ID or a positive integer star threshold', at);
      }
    }
  };
  for (const world of worlds) {
    validateRules(world.unlock, { worldId: world.id }, world.enabled && world.stages.some(({ enabled }) => enabled));
    for (const stage of world.stages) {
      validateRules(stage.unlock, { worldId: world.id, stageId: stage.id }, world.enabled && stage.enabled);
    }
  }
  if (issues.some(({ code }) => code === 'UNLOCK_INVALID_RULE')) return issues;

  const effectiveRules = resolveAdventureUnlockRules(worlds);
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
    for (const rule of effectiveRules.get(id) ?? []) {
      if (rule.kind === 'STAGE_WON' && effectiveRules.has(rule.stageId)) visit(rule.stageId, [...path, id]);
    }
    state.set(id, 'done');
  };
  for (const id of effectiveRules.keys()) visit(id, []);
  if (!issues.length && requireEntry) {
    const issue = adventureEntryIssue(effectiveRules);
    if (issue) issues.push(issue);
  }
  return issues;
}

export function formatContentIssue(issue: ContentIssue): string {
  const where = [issue.worldId && `world=${issue.worldId}`, issue.stageId && `stage=${issue.stageId}`].filter(Boolean).join(' ');
  return `${issue.code}${where ? ` [${where}]` : ''}: ${issue.message}`;
}
