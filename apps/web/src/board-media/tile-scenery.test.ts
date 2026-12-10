import { Color } from 'three';
import { describe, expect, it } from 'vitest';
import type { Board } from '@dice-rush/shared-types';
import { terrainHeight } from './DioramaTerrain';
import { boardThemes, type ThemeId } from './style-catalog';
import track from './cosmetic-preview-track.json';
import {
  EFFECT_TILE_KINDS,
  TILE_SCENERY_SURFACE_OFFSET,
  TILE_SIGN_CORNER_OFFSET,
  isEffectTileKind,
  resolveEffectTileScenery,
  tileSceneryPalettes,
  trapSceneForTheme,
} from './tile-scenery';
import { resolveStartHousePlacement } from './StartHouseLandmark';
import { createBoardClearance, resolveForestLivingAssets } from './forest-world';
import { resolveTileBorders } from './TileBorders3D';
import { resolveFloatingTileItems, resolveGroundTilePlacements } from './floating-tile-items';
import { describeBoardItem, findNearestBoardItem, resolveInspectableBoardItems } from './tile-item-info';

describe('tile scenery tokens and placement', () => {
  it('provides skin-ready palette tokens for every board theme', () => {
    const themeIds = Object.keys(boardThemes) as ThemeId[];
    for (const id of themeIds) {
      const palette = tileSceneryPalettes[id];
      expect(palette).toBeDefined();
      expect(palette.pad).toMatch(/^#[0-9a-f]{6}$/i);
      expect(palette.padRim).toMatch(/^#[0-9a-f]{6}$/i);
      for (const kind of EFFECT_TILE_KINDS) {
        expect(palette[kind]).toBeDefined();
      }
    }
  });

  it('gives TRAP a hot warning palette that strongly contrasts with the green forest terrain', () => {
    const trapColor = new Color(tileSceneryPalettes.forest.TRAP.spike);
    const forestGrass = new Color('#6eab57');
    expect(trapColor.r).toBeGreaterThan(0.85);
    expect(trapColor.r - trapColor.g).toBeGreaterThan(0.35);
    expect(trapColor.r - forestGrass.r).toBeGreaterThan(0.4);
  });

  it('uses avalanche for frost, magma for ember, and the vortex for the remaining skins', () => {
    for (const theme of Object.keys(boardThemes) as ThemeId[]) {
      expect(trapSceneForTheme(theme)).toBe(theme === 'frost' ? 'avalanche' : theme === 'ember' ? 'magma' : 'vortex');
    }
  });

  it('resolves only effect tiles, skips start/finish/passage nodes, and aims BOOST along the outgoing edge', () => {
    const board = track as Board;
    const placements = resolveEffectTileScenery(board, 1.38, () => 0, 'n11');

    expect(placements.length).toBeGreaterThan(0);
    for (const item of placements) {
      expect(isEffectTileKind(item.kind)).toBe(true);
      expect(item.id).not.toBe(board.startNodeId);
      expect(item.id).not.toBe(board.finishNodeId);
      expect(item.id).not.toBe('n11');
    }

    // In cosmetic-preview-track.json, n20 is BOOST and leads to n21 (+X direction: dx = 1, dz = 0 -> atan2(1, 0) = PI/2).
    const boost = placements.find((p) => p.id === 'n20');
    expect(boost?.kind).toBe('BOOST');
    expect(boost?.yaw).toBeCloseTo(Math.PI / 2);
  });

  it('keeps placed scene footprints clear of neighboring scenes, branch rings, lanes and corner icons', () => {
    const board = track as Board;
    const spacing = 1.38;
    const edgeClearance = createBoardClearance(board, spacing);
    const placements = resolveEffectTileScenery(board, spacing, () => 0);
    expect(new Set(placements.map(({ kind }) => kind))).toEqual(new Set(EFFECT_TILE_KINDS));
    for (const [index, { radius, position: [x, , z] }] of placements.entries()) {
      expect(edgeClearance(x, z) - radius).toBeGreaterThanOrEqual(.245 - 1e-8);
      for (const node of board.nodes) {
        expect(Math.hypot(x - node.x * spacing, z - node.y * spacing) - radius).toBeGreaterThanOrEqual(.45 - 1e-8);
        if (isEffectTileKind(node.tile)) {
          expect(Math.hypot(x - node.x * spacing - TILE_SIGN_CORNER_OFFSET[0], z - node.y * spacing - TILE_SIGN_CORNER_OFFSET[1]) - radius).toBeGreaterThanOrEqual(.24 - 1e-8);
        }
      }
      for (const next of placements.slice(index + 1)) {
        expect(Math.hypot(x - next.position[0], z - next.position[2]) - radius - next.radius).toBeGreaterThanOrEqual(.07 - 1e-8);
      }
    }
  });

  it('moves off a diagonal lane and carries the region tag for a snowy trap', () => {
    const board: Board = {
      id: 'diagonal-track', version: 1, seed: 1, startNodeId: 'start', finishNodeId: 'finish',
      nodes: [
        { id: 'start', x: 0, y: 0, tile: 'NORMAL', journeyMap: 2 },
        { id: 'trap', x: 1, y: 1, tile: 'TRAP', journeyMap: 2 },
        { id: 'finish', x: 2, y: 2, tile: 'NORMAL', journeyMap: 2 },
      ],
      edges: [{ id: 'a', from: 'start', to: 'trap', priority: 0 }, { id: 'b', from: 'trap', to: 'finish', priority: 0 }],
    };
    const [trap] = resolveEffectTileScenery(board, 1.38, () => 0);
    expect(trap).toMatchObject({ id: 'trap', kind: 'TRAP', journeyMap: 2 });
    expect(Math.abs(trap.position[0] - trap.position[2]) / Math.SQRT2 - trap.radius).toBeGreaterThanOrEqual(.245);
  });

  it('leaves a crowded junction to its fallback icon', () => {
    const neighbors: Board['nodes'] = Array.from({ length: 8 }, (_, index) => ({
      id: 'neighbor-' + index, x: Math.cos(index * Math.PI / 4), y: Math.sin(index * Math.PI / 4), tile: 'NORMAL',
    }));
    const board: Board = {
      id: 'crowded-track', version: 1, seed: 1, startNodeId: neighbors[0].id, finishNodeId: neighbors[4].id,
      nodes: [{ id: 'crowded', x: 0, y: 0, tile: 'COIN' }, ...neighbors],
      edges: neighbors.map(({ id }, priority) => ({ id, from: 'crowded', to: id, priority })),
    };
    expect(resolveEffectTileScenery(board, 1.38, () => 0)).toEqual([]);
  });

  it('falls back to PI/4 yaw when a BOOST tile has no outgoing edge', () => {
    const board: Board = {
      id: 'boost-deadend',
      version: 2,
      seed: 1,
      startNodeId: 'n0',
      finishNodeId: 'n2',
      nodes: [
        { id: 'n0', x: 0, y: 0, tile: 'NORMAL' },
        { id: 'n1', x: 1, y: 0, tile: 'BOOST' },
        { id: 'n2', x: 2, y: 0, tile: 'NORMAL' },
      ],
      edges: [{ id: 'e0', from: 'n0', to: 'n1', priority: 0 }],
    };
    const [boost] = resolveEffectTileScenery(board, 1.38, () => 0);
    expect(boost?.kind).toBe('BOOST');
    expect(boost?.yaw).toBeCloseTo(Math.PI / 4);
  });

  it('samples sloped forest terrain height at the chosen shoulder', () => {
    const board = track as Board;
    const spacing = 1.38;
    const finish = board.nodes.find((n) => n.id === board.finishNodeId)!;
    const goalX = finish.x * spacing;
    const goalZ = finish.y * spacing;
    const lift = (x: number, z: number) => terrainHeight(x, z, goalX, goalZ, 'forest');

    const placements = resolveEffectTileScenery(board, spacing, lift);
    for (const item of placements) {
      const node = board.nodes.find((n) => n.id === item.id)!;
      const wx = node.x * spacing;
      const wz = node.y * spacing;
      const [px, , pz] = item.position;
      expect(item.position[1]).toBeCloseTo(lift(px, pz) + TILE_SCENERY_SURFACE_OFFSET);
      expect(lift(px, pz)).not.toBeCloseTo(lift(wx, wz), 3);
    }
  });

  it('places the start house behind the START tile, facing toward START and clear of other nodes', () => {
    const board = track as Board;
    const spacing = 1.38;
    const goal = board.nodes.find((n) => n.id === board.finishNodeId)!;
    const lift = (x: number, z: number) => terrainHeight(x, z, goal.x * spacing, goal.y * spacing, 'forest');
    const house = resolveStartHousePlacement(board, spacing, lift);

    expect(house).not.toBeNull();
    const start = board.nodes.find((n) => n.id === board.startNodeId)!;
    const sx = start.x * spacing;
    const sz = start.y * spacing;
    const [hx, hy, hz] = house!.position;

    expect(hy).toBeCloseTo(lift(hx, hz), 5);
    expect(Math.hypot(hx - sx, hz - sz)).toBeCloseTo(1.02, 2);
    expect(house!.yaw).toBeCloseTo(Math.atan2(sx - hx, sz - hz), 5);

    for (const node of board.nodes) {
      if (node.id === board.startNodeId) continue;
      expect(Math.hypot(hx - node.x * spacing, hz - node.y * spacing)).toBeGreaterThan(0.92);
    }
  });

  it('generates expanded forest island waterfalls, clouds, and swaying trees clear of the track', () => {
    const board = track as Board;
    const spacing = 1.38;
    const goal = board.nodes.find((n) => n.id === board.finishNodeId)!;
    const lift = (x: number, z: number) => terrainHeight(x, z, goal.x * spacing, goal.y * spacing, 'forest');
    const clearance = createBoardClearance(board, spacing);
    const living = resolveForestLivingAssets(board, spacing, lift);

    expect(living.waterfalls).toHaveLength(2);
    expect(living.clouds.length).toBeGreaterThanOrEqual(4);
    expect(living.supportClouds.length).toBeGreaterThanOrEqual(20);
    expect(living.supportClouds.every((cloud) => cloud.y < -1.3)).toBe(true);
    const richLiving = resolveForestLivingAssets(board, spacing, lift, undefined, true);
    expect(Math.min(...richLiving.supportClouds.map((cloud) => cloud.y))).toBeLessThan(-2.7);
    expect(living.swayTrees.length).toBeGreaterThan(10);
    for (const tree of living.swayTrees) {
      expect(clearance(tree.x, tree.z)).toBeGreaterThanOrEqual(1.05);
    }
  });

  it('resolves tile border rings for forest nodes and marks the standing tile of the local player', () => {
    const board = track as Board;
    const spacing = 1.38;
    const lift = (x: number, z: number) => terrainHeight(x, z, 0, 0, 'forest');
    const players = [
      { id: 'bot-1', nodeId: 'n3' },
      { id: 'human-1', nodeId: 'n7' },
    ];
    const colors = new Map([['bot-1', '#b4a0ee'], ['human-1', '#ffbd55']]);

    const { borders, primaryNodeId } = resolveTileBorders(
      board,
      spacing,
      lift,
      players,
      'bot-1',
      'human-1',
      colors,
      'n11',
    );

    expect(primaryNodeId).toBe('n7');
    expect(borders.some((b) => b.id === 'n11')).toBe(false);
    expect(borders.find((b) => b.id === 'n7')?.isPrimaryOccupied).toBe(true);
    expect(borders.find((b) => b.id === 'n3')?.occupiedColor).toBe('#b4a0ee');
  });

  const floatingItemThemes: ThemeId[] = ['forest', 'frost', 'canyon', 'journey', 'ember', 'dragon', 'future', 'tet'];
  it.each(floatingItemThemes)('places coins, gifts and uncollected dice above tiles on %s', (theme) => {
    const board: Board = {
      id: 'floating-items',
      version: 1,
      seed: 1,
      startNodeId: 'n0',
      finishNodeId: 'n6',
      nodes: [
        { id: 'n0', x: 0, y: 0, tile: 'COIN' },
        { id: 'n1', x: 1, y: 0, tile: 'COIN' },
        { id: 'n2', x: 2, y: 0, tile: 'MYSTERY' },
        { id: 'n3', x: 3, y: 0, tile: 'NORMAL', dicePickup: true },
        { id: 'n4', x: 4, y: 0, tile: 'TRAP' },
        { id: 'n5', x: 5, y: 0, tile: 'BOOST' },
        { id: 'n6', x: 6, y: 0, tile: 'NORMAL' },
      ],
      edges: [
        { id: 'e0', from: 'n0', to: 'n1', priority: 0 },
        { id: 'e1', from: 'n1', to: 'n2', priority: 0 },
        { id: 'e2', from: 'n2', to: 'n3', priority: 0 },
        { id: 'e3', from: 'n3', to: 'n4', priority: 0 },
        { id: 'e4', from: 'n4', to: 'n5', priority: 0 },
        { id: 'e5', from: 'n5', to: 'n6', priority: 0 },
      ],
    };

    const lift = () => 0.1;
    const uncollected = resolveFloatingTileItems(board, 1.38, lift, undefined, undefined, theme);
    expect(uncollected.map(({ id, kind }) => [id, kind])).toEqual([
      ['n1', 'COIN'],
      ['n2', 'MYSTERY'],
      ['n3', 'DICE_PICKUP'],
    ]);
    expect(uncollected[0].position[0]).toBeCloseTo(1.38);
    expect(uncollected[0].position[1]).toBeGreaterThan(0.5);

    const afterPickup = resolveFloatingTileItems(board, 1.38, lift, new Set(['n3']), undefined, theme);
    expect(afterPickup.map(({ id }) => id)).toEqual(['n1', 'n2']);

    const overlap = ['n2', 'n4', 'n5'];
    const overlayBoard = { ...board, nodes: board.nodes.map((node) => overlap.includes(node.id) ? { ...node, dicePickup: true } : node) };
    const placements = resolveEffectTileScenery(overlayBoard, 1.38, lift);
    const before = resolveFloatingTileItems(overlayBoard, 1.38, lift, undefined, undefined, theme);
    expect(before.filter(({ kind }) => kind === 'DICE_PICKUP').map(({ id }) => id)).toEqual(['n2', 'n3', 'n4', 'n5']);
    const ground = resolveGroundTilePlacements(placements, new Map(before.map((item) => [item.id, item])));
    expect(ground.map(({ id, kind }) => [id, kind])).toEqual([['n2', 'MYSTERY'], ['n4', 'TRAP'], ['n5', 'BOOST']]);

    const collected = new Set(['n3', ...overlap]);
    const after = resolveFloatingTileItems(overlayBoard, 1.38, lift, collected, undefined, theme);
    expect(after.map(({ id, kind }) => [id, kind])).toEqual([['n1', 'COIN'], ['n2', 'MYSTERY']]);
    const hover = resolveInspectableBoardItems(overlayBoard, 1.38, lift, theme, placements, collected);
    expect(hover.map(({ id, kind }) => [id, kind])).toEqual([['n1', 'COIN'], ['n2', 'MYSTERY'], ['n4', 'TRAP'], ['n5', 'BOOST']]);
    expect(hover[1]).toMatchObject({ point: after[1].position, theme });
  });

  it('resolves inspectable board items, hit-tests nearest projected item, and describes tile effects', () => {
    const board: Board = {
      id: 'inspect-items',
      version: 1,
      seed: 1,
      startNodeId: 'n0',
      finishNodeId: 'n4',
      tileConfig: { boostSteps: 3, trapSteps: 2, coinValue: 5, mystery: ['BOOST_1', 'TRAP_1', 'COIN_1'] },
      nodes: [
        { id: 'n0', x: 0, y: 0, tile: 'NORMAL' },
        { id: 'n1', x: 1, y: 0, tile: 'COIN' },
        { id: 'n2', x: 2, y: 0, tile: 'TRAP' },
        { id: 'n3', x: 3, y: 0, tile: 'NORMAL', dicePickup: true },
        { id: 'n4', x: 4, y: 0, tile: 'NORMAL' },
      ],
      edges: [
        { id: 'e0', from: 'n0', to: 'n1', priority: 0 },
        { id: 'e1', from: 'n1', to: 'n2', priority: 0 },
        { id: 'e2', from: 'n2', to: 'n3', priority: 0 },
        { id: 'e3', from: 'n3', to: 'n4', priority: 0 },
      ],
    };

    const placements = resolveEffectTileScenery(board, 1.38, () => 0);
    const items = resolveInspectableBoardItems(board, 1.38, () => 0, 'forest', placements);
    expect(items.map((item) => [item.id, item.kind])).toEqual([
      ['n1', 'COIN'],
      ['n3', 'DICE_PICKUP'],
      ['n2', 'TRAP'],
    ]);

    const hit = findNearestBoardItem(
      items,
      145,
      105,
      ([x]) => [x * 100, 100],
      36,
    );
    expect(hit?.id).toBe('n1');

    const miss = findNearestBoardItem(items, 10, 10, ([x]) => [x * 100, 100], 36);
    expect(miss).toBeUndefined();

    expect(describeBoardItem(items[0], board.tileConfig)).toMatchObject({
      title: 'Đồng xu',
      badge: '+5 xu',
    });
    expect(describeBoardItem(items[2], board.tileConfig)).toMatchObject({
      title: 'Bẫy lốc xoáy',
      badge: 'Lùi 2 ô',
    });
  });
});
