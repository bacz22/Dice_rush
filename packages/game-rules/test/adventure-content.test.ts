import { describe, expect, it } from 'vitest';
import {
  adventureContent, adventureWorlds, createStageBoard, layoutMapVersion, legacyStageLayout, type WorldDefinition,
} from '../../game-config/src/adventure';
import { proceduralRaceVersion } from '../../game-config/src/index';
import { canEarnThreeStars, checkAdventureContent, simulateAdventureContent, stageRuntimeBoards } from '../src/adventure-content-check';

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
      expect(stage.unlock).toEqual(stage.id === 'green-1' ? [] : [{ kind: 'STAGE_WON', stageId: stages[stages.indexOf(stage) - 1].id }]);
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

describe('Adventure content validation', () => {
  const codes = (worlds: WorldDefinition[]) => checkAdventureContent(worlds).map(({ code, stageId }) => [code, stageId]);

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

  it('rejects unlock rules that point to missing stages, form a cycle or leave D07 order', () => {
    const missing = clone();
    missing[0].stages[1].unlock = [{ kind: 'STAGE_WON', stageId: 'green-9' }];
    expect(codes(missing)).toEqual(expect.arrayContaining([['UNLOCK_UNKNOWN_STAGE', 'green-2']]));

    const loop = clone();
    loop[0].stages[0].unlock = [{ kind: 'STAGE_WON', stageId: 'green-2' }];
    expect(checkAdventureContent(loop)).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'UNLOCK_CYCLE',
      message: expect.stringMatching(/green-1 -> green-2 -> green-1|green-2 -> green-1 -> green-2/) })]));

    const skip = clone();
    skip[1].stages[0].unlock = [{ kind: 'STAGE_WON', stageId: 'green-1' }];
    expect(codes(skip)).toEqual([['UNLOCK_UNSUPPORTED', 'ice-1']]);
  });

  it('accepts a retired stage when the next stage unlocks from the nearest enabled stage before it', () => {
    const retired = clone();
    retired[0].stages[2].enabled = false;
    expect(codes(retired)).toEqual([['UNLOCK_UNSUPPORTED', 'green-4']]);
    retired[0].stages[3].unlock = [{ kind: 'STAGE_WON', stageId: 'green-2' }];
    expect(checkAdventureContent(retired)).toEqual([]);
  });

  it('skips three-star simulation for stages in a retired world', () => {
    const retired = clone();
    retired[0].enabled = false;
    retired[0].stages[4].stars.twoStarTurnLimit = 2;
    expect(simulateAdventureContent(retired)).toEqual([]);
  });
});
