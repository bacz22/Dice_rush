import type { Board, TileKind } from '@dice-rush/shared-types';
import { describe, expect, it } from 'vitest';
import {
  adventureContent, adventureWorlds, createStageBoard, layoutMapVersion, legacyStageLayout, validateAdventureContent,
  type WorldDefinition,
} from '../../game-config/src/adventure';
import { proceduralRaceVersion } from '../../game-config/src/index';
import { canEarnThreeStars, checkAdventureContent, contentCheckBoardSeeds, simulateAdventureContent, stageRuntimeBoards } from '../src/adventure-content-check';

const clone = () => structuredClone(adventureContent) as WorldDefinition[];
const stages = adventureContent.flatMap((world) => world.stages);

describe('Adventure MVP stage content', () => {
  it('keeps ten ordered stages with the shipped numbers and procedural runtime layouts', () => {
    expect(adventureWorlds.map((world) => [world.id, world.theme, world.stages.length])).toEqual([['green', 'forest', 5], ['ice', 'frost', 5]]);
    expect(new Set(stages.map((stage) => stage.board.id)).size).toBe(10);
    expect(adventureWorlds.flatMap((world) => world.stages.map((stage) => [stage.id, stage.maxTurns, stage.twoStarTurnLimit,
      stage.threeStarMinRunCoins, stage.firstWinGold, stage.firstWinXp, stage.repeatWinGold, stage.repeatWinXp, stage.board.seed, stage.board.version])))
      .toEqual([
        ['green-1', 24, 14, 2, 30, 20, 10, 10, 42, 1], ['green-2', 24, 13, 2, 32, 22, 10, 10, 62, 1],
        ['green-3', 24, 13, 2, 34, 24, 10, 10, 117, 1], ['green-4', 23, 12, 2, 36, 26, 10, 10, 155, 1],
        ['green-5', 23, 12, 2, 38, 28, 10, 10, 230, 1], ['ice-1', 23, 12, 2, 40, 30, 10, 10, 314, 1],
        ['ice-2', 23, 12, 2, 42, 32, 10, 10, 379, 1], ['ice-3', 22, 11, 2, 44, 34, 10, 10, 423, 1],
        ['ice-4', 22, 11, 2, 46, 36, 10, 10, 503, 2], ['ice-5', 22, 11, 2, 50, 40, 10, 10, 658, 1],
      ]);
    // The server has always played these stages on the world's race generator (M2: mapVersion follows that board).
    for (const stage of stages) {
      expect(stage.layout).toEqual(legacyStageLayout(stage.worldId));
      expect(stage.unlock).toBeUndefined();
    }
    expect(adventureWorlds.flatMap(({ stages: rows }) => rows.map(({ mapVersion }) => mapVersion))).toEqual(Array(10).fill(proceduralRaceVersion));
  });

  it('passes the full content gate', () => {
    expect(checkAdventureContent(adventureContent)).toEqual([]);
  });

  it('builds the same runtime board for the same layout and seed, keeping the stage map ID and tile rules', () => {
    const stage = stages[5];
    const board = createStageBoard(stage, 77);
    expect(createStageBoard(stage, 77)).toEqual(board);
    expect(board).toMatchObject({ id: stage.board.id, version: layoutMapVersion(stage.layout), seed: 77, tileConfig: stage.board.tileConfig });
    expect(createStageBoard(stage, 78).edges).not.toEqual(board.edges);
    const authored = { ...stage, layout: { kind: 'authored' as const, board: stage.board } };
    expect(createStageBoard(authored, 77)).toEqual(stage.board);
    expect(layoutMapVersion(authored.layout)).toBe(stage.board.version);
  });

  it.each(stages)('has a playable three-star route on every sampled runtime board of $id', (stage) => {
    for (const board of stageRuntimeBoards(stage)) {
      expect(canEarnThreeStars(board, { maxTurns: stage.maxTurns, ...stage.stars }), `${stage.id} seed ${board.seed}`).toBe(true);
    }
  });
});

describe('Adventure layout variants', () => {
  it('varies only authored slots using the match seed and the authored version (ADV-LB-04/06)', () => {
    const stage = clone()[0].stages[0];
    stage.layout = { kind: 'authored', board: stage.board,
      variation: [{ kind: 'TILE_SLOTS', slotNodeIds: ['n1', 'n2'], tilePool: ['COIN', 'TRAP', 'BOOST'] }] };
    const baseline = structuredClone(stage.board);
    const board = createStageBoard(stage, 0xffff_ffff);
    expect(board).toMatchObject({ id: baseline.id, version: baseline.version, seed: 0xffff_ffff,
      startNodeId: baseline.startNodeId, finishNodeId: baseline.finishNodeId, edges: baseline.edges });
    expect(createStageBoard(stage, 0xffff_ffff)).toEqual(board);
    expect(board.nodes.filter(({ id }) => id !== 'n1' && id !== 'n2')).toEqual(baseline.nodes.filter(({ id }) => id !== 'n1' && id !== 'n2'));
    expect(board.nodes.map(({ id, x, y }) => [id, x, y])).toEqual(baseline.nodes.map(({ id, x, y }) => [id, x, y]));
    expect(board.nodes.find(({ id }) => id === 'n1')?.tile).not.toBe('NORMAL');
    expect(stage.board).toEqual(baseline);
    const slotTiles = (boards: Board[]) => boards.map(({ nodes }) => nodes.find(({ id }) => id === 'n1')!.tile);
    const variants = slotTiles(stageRuntimeBoards(stage));
    expect(new Set(variants).size).toBeGreaterThan(1);
    stage.layout.board.version++;
    expect(slotTiles(stageRuntimeBoards(stage))).not.toEqual(variants);
  });

  it('samples all fixed seeds for authored variation and rejects an unreachable sampled variant (ADV-LB-03)', () => {
    const [world] = clone();
    const [stage] = world.stages;
    const content = [{ ...world, stages: [stage] }];
    const board: Board = { id: 'tiny-authored', seed: 1, version: 1, startNodeId: 'n0', finishNodeId: 'n2',
      nodes: [0, 1, 2].map((x) => ({ id: `n${x}`, x, y: 0, tile: 'NORMAL' })),
      edges: [{ id: 'e0', from: 'n0', to: 'n1', priority: 0 }, { id: 'e1', from: 'n1', to: 'n2', priority: 0 }] };
    Object.assign(stage, { board, maxTurns: 4, stars: { twoStarTurnLimit: 4, threeStarMinRunCoins: 1 } });
    stage.layout = { kind: 'authored', board, variation: [{ kind: 'TILE_SLOTS', slotNodeIds: ['n1'], tilePool: ['COIN'] }] };
    expect(validateAdventureContent(content)).toEqual([]);
    expect(stageRuntimeBoards(stage).map(({ seed }) => seed)).toEqual(contentCheckBoardSeeds);
    expect(simulateAdventureContent(content)).toEqual([]);

    stage.layout.variation![0].tilePool = ['NORMAL', 'COIN'];
    expect(validateAdventureContent(content)).toEqual([]);
    expect(simulateAdventureContent(content)).toEqual([expect.objectContaining({ code: 'THREE_STARS_UNREACHABLE', stageId: 'green-1' })]);
  });

  it.each([
    ['unknown node', ['missing']], ['start', ['n0']], ['finish', ['n21']], ['fork', ['n3']], ['merge', ['n6']],
    ['dice pickup', ['n1']], ['empty slots', []], ['duplicate slot', ['n2', 'n2']],
  ])('rejects an authored variation with %s (ADV-LB-04)', (_type, slotNodeIds) => {
    const content = clone();
    const stage = content[0].stages[0];
    stage.board.nodes.find(({ id }) => id === 'n1')!.dicePickup = true;
    stage.layout = { kind: 'authored', board: stage.board,
      variation: [{ kind: 'TILE_SLOTS', slotNodeIds, tilePool: ['COIN'] }] };
    expect(validateAdventureContent(content)).toEqual([expect.objectContaining({ code: 'INVALID_VARIATION', stageId: 'green-1' })]);
  });

  it.each([{ tilePool: [] }, { tilePool: ['CHECKPOINT' as TileKind] }])('rejects invalid authored tile pool $tilePool (ADV-LB-04)', ({ tilePool }) => {
    const content = clone();
    const stage = content[0].stages[0];
    stage.layout = { kind: 'authored', board: stage.board, variation: [{ kind: 'TILE_SLOTS', slotNodeIds: ['n2'], tilePool }] };
    expect(validateAdventureContent(content)).toEqual([expect.objectContaining({ code: 'INVALID_VARIATION', stageId: 'green-1' })]);
  });

  it('rejects a tile slot repeated in a different rule (ADV-LB-04)', () => {
    const content = clone();
    const stage = content[0].stages[0];
    stage.layout = { kind: 'authored', board: stage.board, variation: [
      { kind: 'TILE_SLOTS', slotNodeIds: ['n2'], tilePool: ['COIN'] }, { kind: 'TILE_SLOTS', slotNodeIds: ['n2'], tilePool: ['TRAP'] },
    ] };
    expect(validateAdventureContent(content)).toEqual([expect.objectContaining({ code: 'INVALID_VARIATION', stageId: 'green-1' })]);
  });

  it('preserves the procedural stage theme alongside its stable map ID (ADV-LB-05)', () => {
    const stage = clone()[0].stages[0];
    stage.layout = { ...legacyStageLayout('green'), theme: 'frost', length: 'expedition' };
    const board = createStageBoard(stage, 77);
    expect(board).toMatchObject({ id: 'adventure-green-1', theme: 'frost', seed: 77, version: proceduralRaceVersion });
    expect(board.nodes.length).toBeGreaterThan(createStageBoard(stages[0], 77).nodes.length);
  });
});

describe('Adventure content validation', () => {
  const codes = (worlds: WorldDefinition[]) => checkAdventureContent(worlds).map(({ code, stageId }) => [code, stageId]);

  it('rejects a theme unknown to the client on an authored board (ADV-LB-01)', () => {
    const content = clone();
    const stage = content[0].stages[0];
    const board = { ...stage.board, theme: 'not-a-theme' } as unknown as Board;
    stage.board = board;
    stage.layout = { kind: 'authored', board };
    expect(checkAdventureContent(content)).toEqual([expect.objectContaining({ code: 'INVALID_BOARD', stageId: 'green-1',
      message: expect.stringContaining('theme') })]);
  });

  it('allows a three-star goal that needs a coin tile visited again after a trap (ADV-LB-02/03)', () => {
    const [world] = clone();
    const [stage] = world.stages;
    const content = [{ ...world, stages: [stage] }];
    const tiles = ['NORMAL', 'MYSTERY', 'TRAP', 'NORMAL'] as const;
    const board: Board = { id: 'trap-revisit', seed: 1, version: 1, startNodeId: 'n0', finishNodeId: 'n3',
      nodes: tiles.map((tile, x) => ({ id: `n${x}`, x, y: 0, tile })),
      edges: tiles.slice(1).map((_, i) => ({ id: `e${i}`, from: `n${i}`, to: `n${i + 1}`, priority: 0 })),
      tileConfig: { boostSteps: 1, trapSteps: 1, coinValue: 2, mystery: ['COIN_1'] } };
    Object.assign(stage, { board, maxTurns: 4, stars: { twoStarTurnLimit: 4, threeStarMinRunCoins: 2 } });
    stage.layout = { kind: 'authored', board };
    expect(simulateAdventureContent(content)).toEqual([]);
    expect(checkAdventureContent(content)).toEqual([]);

    board.nodes[2].tile = 'NORMAL';
    expect(validateAdventureContent(content)).toEqual([expect.objectContaining({ code: 'STAR_THRESHOLD', stageId: 'green-1' })]);
    stage.layout.variation = [{ kind: 'TILE_SLOTS', slotNodeIds: ['n2'], tilePool: ['TRAP'] }];
    expect(checkAdventureContent(content)).toEqual([]);

    stage.layout.variation = [{ kind: 'TILE_SLOTS', slotNodeIds: ['n2'], tilePool: ['MYSTERY'] }];
    stage.stars.threeStarMinRunCoins = 3;
    board.tileConfig!.mystery = ['COIN_1', 'TRAP_1'];
    expect(validateAdventureContent(content)).toEqual([]);
    board.tileConfig!.mystery = ['TRAP_1'];
    expect(validateAdventureContent(content)).toEqual([expect.objectContaining({ code: 'STAR_THRESHOLD', stageId: 'green-1' })]);
  });

  it('rejects broken authored boards with the stage ID and reason (ADV-LB-01)', () => {
    const dangling = clone();
    const stage = dangling[0].stages[1];
    const board = structuredClone(stage.board);
    board.edges.push({ id: 'dangling', from: 'n4', to: 'missing', priority: 2 });
    Object.assign(stage, { board, layout: { kind: 'authored', board } });
    expect(checkAdventureContent(dangling)).toEqual([expect.objectContaining({ code: 'INVALID_BOARD', stageId: 'green-2',
      message: expect.stringContaining('dangling') })]);

    const sameEnds = clone();
    sameEnds[1].stages[0].board.finishNodeId = sameEnds[1].stages[0].board.startNodeId;
    expect(codes(sameEnds)).toContainEqual(['INVALID_BOARD', 'ice-1']);

    const cycle = clone();
    cycle[0].stages[0].board.edges.push({ id: 'loop', from: 'n6', to: 'n2', priority: 3 });
    expect(checkAdventureContent(cycle)).toEqual([expect.objectContaining({ code: 'INVALID_BOARD', stageId: 'green-1',
      message: expect.stringContaining('acyclic') })]);

    const mismatch = clone();
    mismatch[0].stages[2].layout = { kind: 'authored', board: mismatch[0].stages[3].board };
    expect(codes(mismatch)).toEqual([['AUTHORED_BOARD_MISMATCH', 'green-3']]);
  });

  it('rejects star thresholds the stage cannot meet (ADV-LB-02)', () => {
    const turns = clone();
    turns[0].stages[0].stars.twoStarTurnLimit = turns[0].stages[0].maxTurns + 1;
    expect(codes(turns)).toEqual([['STAR_THRESHOLD', 'green-1']]);

    const coins = clone();
    const stage = coins[1].stages[2];
    stage.layout = { kind: 'authored', board: stage.board };
    stage.stars.threeStarMinRunCoins = 99;
    expect(checkAdventureContent(coins)).toEqual([expect.objectContaining({ code: 'STAR_THRESHOLD', stageId: 'ice-3',
      message: expect.stringContaining('99') })]);

    // Statically possible but unreachable inside the turn limit: the simulation catches it.
    const tight = clone();
    tight[0].stages[4].stars.twoStarTurnLimit = 2;
    expect(simulateAdventureContent(tight).map(({ code, stageId }) => [code, stageId])).toEqual([['THREE_STARS_UNREACHABLE', 'green-5']]);
  });

  it.each([
    ['seed', 1.5], ['seed', -1], ['seed', 2 ** 32],
    ['version', 1.5], ['version', 0], ['version', 2 ** 31],
  ] as const)('rejects an authored board with an invalid %s of %s', (field, value) => {
    const content = clone();
    const stage = content[0].stages[1];
    stage.board[field] = value;
    stage.layout = { kind: 'authored', board: stage.board };
    expect(checkAdventureContent(content)).toEqual([expect.objectContaining({
      code: 'INVALID_BOARD', stageId: 'green-2', message: expect.stringContaining(field),
    })]);
  });

  it('rejects duplicate IDs and sort orders and unknown generator versions', () => {
    const duplicate = clone();
    duplicate[1].stages[1].id = 'green-1';
    duplicate[1].stages[2].sortOrder = 4;
    duplicate[1].sortOrder = 1;
    duplicate[0].stages[0].layout = { kind: 'procedural', generator: 'race', theme: 'forest', length: 'standard', campaign: true, generatorVersion: 99 };
    expect(codes(duplicate)).toEqual(expect.arrayContaining([
      ['DUPLICATE_WORLD_SORT_ORDER', undefined], ['DUPLICATE_STAGE_ID', 'green-1'], ['DUPLICATE_STAGE_SORT_ORDER', 'ice-4'],
      ['INVALID_LAYOUT', 'green-1'],
    ]));
  });

  it('accepts explicit non-neighbor prerequisites and world star gates', () => {
    const content = clone();
    content[1].stages[0].unlock = [{ kind: 'STAGE_WON', stageId: 'green-1' }];
    content[1].unlock = [{ kind: 'TOTAL_STARS_AT_LEAST', value: 3 }];
    expect(codes(content)).toEqual([]);
  });

  it('rejects missing and retired prerequisites for playable stages', () => {
    const missing = clone();
    missing[0].stages[1].unlock = [{ kind: 'STAGE_WON', stageId: 'green-9' }];
    expect(codes(missing)).toEqual(expect.arrayContaining([['UNLOCK_UNKNOWN_STAGE', 'green-2']]));

    const retired = clone();
    retired[0].stages[0].enabled = false;
    retired[1].stages[0].unlock = [{ kind: 'STAGE_WON', stageId: 'green-1' }];
    expect(codes(retired)).toEqual([['UNLOCK_DISABLED_STAGE', 'ice-1']]);
  });

  it('rejects cycles through default and inherited stage dependencies', () => {
    const loop = clone();
    loop[0].stages[0].unlock = [{ kind: 'STAGE_WON', stageId: 'green-2' }];
    expect(validateAdventureContent(loop)).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'UNLOCK_CYCLE',
      message: expect.stringMatching(/green-1 -> green-2 -> green-1|green-2 -> green-1 -> green-2/) })]));

    const inherited = clone();
    inherited[0].unlock = [{ kind: 'STAGE_WON', stageId: 'green-2' }];
    expect(codes(inherited)).toContainEqual(['UNLOCK_CYCLE', 'green-2']);
  });

  it.each([0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1])('rejects an invalid world star threshold of %s', (value) => {
    const content = clone();
    content[1].unlock = [{ kind: 'TOTAL_STARS_AT_LEAST', value }];
    expect(validateAdventureContent(content)).toEqual([expect.objectContaining({ code: 'UNLOCK_INVALID_RULE', worldId: 'ice' })]);
  });

  it('rejects a nonempty campaign without an entry stage for a new player', () => {
    const content = clone();
    content[0].unlock = [{ kind: 'TOTAL_STARS_AT_LEAST', value: 1 }];
    expect(codes(content)).toEqual([['UNLOCK_NO_ENTRY_STAGE', undefined]]);
    content[0].unlock = [];
    expect(codes(content)).toEqual([]);
  });

  it('accepts retirement without editing the default predecessor of the next stage', () => {
    const retired = clone();
    retired[0].stages[2].enabled = false;
    expect(checkAdventureContent(retired)).toEqual([]);
  });

  it('skips three-star simulation for stages in a retired world', () => {
    const retired = clone();
    retired[0].enabled = false;
    retired[0].stages[4].stars.twoStarTurnLimit = 2;
    expect(simulateAdventureContent(retired)).toEqual([]);
  });
});
