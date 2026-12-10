import { createDemoBoard, createExpeditionBoard, createProceduralRaceBoard } from '@dice-rush/game-config';
import type { Board } from '@dice-rush/shared-types';
import { Triangle, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createCanyonLandscape } from './CanyonIsland';
import preview from './cosmetic-preview-track.json';
import { terrainHeight } from './DioramaTerrain';
import { createBoardClearance } from './forest-world';

const spacing = 1.38;
const boards: [string, Board][] = [
  ['legacy standard', createDemoBoard(7)],
  ['legacy expedition', createExpeditionBoard(7)],
  ['procedural standard', createProceduralRaceBoard('canyon', 'standard', 7)],
  ['procedural expedition', createProceduralRaceBoard('canyon', 'expedition', 119)],
  ['shop preview', preview as Board],
];

function renderLandscape(board: Board) {
  const finish = board.nodes.find(({ id }) => id === board.finishNodeId)!;
  const lift = (x: number, z: number) => terrainHeight(x, z, finish.x * spacing, finish.y * spacing, 'canyon');
  return createCanyonLandscape(board, spacing, lift)!;
}

describe('sandstone canyon terrain', () => {
  it.each(boards)('forms high dry shelves, graded road links, and staggered pools on the %s board', (_, board) => {
    const finish = board.nodes.find(({ id }) => id === board.finishNodeId)!;
    const landscape = renderLandscape(board);
    const deck = landscape.trackHeight!;
    const levels = board.nodes.map(({ x, y }) => deck(x * spacing, y * spacing));
    expect(Math.max(...levels) - Math.min(...levels)).toBeGreaterThan(2.1);
    expect(deck(finish.x * spacing, finish.y * spacing)).toBeGreaterThan(Math.min(...levels) + 2.4);
    const ponds = landscape.basins.map(({ waterY }) => waterY);
    expect(Math.max(...ponds) - Math.min(...ponds)).toBeGreaterThan(.75);
    const nodes = new Map(board.nodes.map((node) => [node.id, node]));
    const links = board.edges.map(({ from, to }) => [nodes.get(from)!, nodes.get(to)!] as const);
    const [a, b] = links.reduce((steepest, pair) => {
      const rise = ([start, end]: typeof pair) => Math.abs(deck(start.x * spacing, start.y * spacing) - deck(end.x * spacing, end.y * spacing));
      return rise(pair) > rise(steepest) ? pair : steepest;
    });
    const start = deck(a.x * spacing, a.y * spacing), end = deck(b.x * spacing, b.y * spacing);
    const halfway = deck((a.x + b.x) * spacing / 2, (a.y + b.y) * spacing / 2);
    expect(Math.abs(start - end)).toBeGreaterThan(.6);
    expect(halfway).toBeCloseTo((start + end) / 2);
  });

  it.each([['standard', 8], ['expedition', 59], ['expedition', 119]] as const)(
    'keeps sandstone beneath the road on the %s layout with seed %s',
    (length, seed) => {
      const board = createProceduralRaceBoard('canyon', length, seed);
      const landscape = renderLandscape(board);
      const deck = landscape.trackHeight!;
      const nodes = new Map(board.nodes.map((node) => [node.id, node]));
      for (const { from, to } of board.edges) {
        const a = nodes.get(from)!, b = nodes.get(to)!;
        for (const t of [0, .125, .25, .375, .50, .625, .75, .875, 1]) {
          const x = (a.x + (b.x - a.x) * t) * spacing, z = (a.y + (b.y - a.y) * t) * spacing;
          expect(landscape.surfaceHeight(x, z), `${from}→${to} at ${t}`).toBeLessThan(deck(x, z) + .02);
        }
      }
    },
  );

  it.each(boards)('connects the river to two falls that hug the cliff on the %s board', (_, board) => {
    const trackClearance = createBoardClearance(board, spacing);
    const landscape = renderLandscape(board);
    expect(landscape.spillways).toHaveLength(2);
    const faces = landscape.terraces.slice(1).flatMap((lower, row) => {
      const upper = landscape.terraces[row];
      return lower.flatMap((corner, i) => {
        const j = (i + 1) % lower.length;
        const a = new Vector3(...upper[i]), b = new Vector3(...corner);
        const c = new Vector3(...lower[j]), d = new Vector3(...upper[j]);
        return [new Triangle(a, b, c), new Triangle(a, c, d)];
      });
    });
    const nearest = new Vector3();
    for (const spill of landscape.spillways) {
      expect(spill.points[0]).toEqual([landscape.basins[0].x, landscape.basins[0].z]);
      const [x, z] = spill.points[spill.rimIndex];
      expect(Math.min(...landscape.outline.map(([px, , pz]) => Math.hypot(x - px, z - pz)))).toBeLessThan(.09);
      const wall = spill.wall;
      expect(wall?.rows.length).toBe(landscape.terraces.length);
      for (const point of wall!.rows.slice(1).flat()) {
        const flow = new Vector3(...point);
        const gap = Math.min(...faces.map((face) => face.closestPointToPoint(flow, nearest).distanceTo(flow)));
        expect(gap).toBeLessThan(.12);
      }
      const openRiver = spill.points.slice(0, spill.rimIndex).flatMap(([px, pz], i) => {
        const bed = landscape.surfaceHeight(px, pz);
        return trackClearance(px, pz) > .66 && Number.isFinite(bed) ? [spill.y[i] - bed] : [];
      });
      expect(openRiver.length).toBeGreaterThan(0);
      expect(Math.min(...openRiver)).toBeGreaterThan(.02);
    }
    const deck = landscape.trackHeight!;
    for (const node of board.nodes) {
      const x = node.x * spacing, z = node.y * spacing;
      expect(landscape.surfaceHeight(x, z)).toBeLessThan(deck(x, z));
    }
  });
});
