import { createProceduralRaceBoard } from '@dice-rush/game-config';
import type { Board } from '@dice-rush/shared-types';
import { Triangle, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createCanyonLandscape } from './CanyonIsland';
import preview from './cosmetic-preview-track.json';
import { finishGateFoundation, terrainHeight } from './DioramaTerrain';

const spacing = 1.38;
const boards: [string, Board][] = [
  ['standard', createProceduralRaceBoard('ember', 'standard', 7)],
  ['expedition', createProceduralRaceBoard('ember', 'expedition', 7)],
  ['shop preview', preview as Board],
];

describe('volcanic terrain', () => {
  it.each(boards)('carries lava from an inland lake over the island rim for the %s layout', (_, board) => {
    const goal = board.nodes.find((node) => node.id === board.finishNodeId)!;
    const lift = (x: number, z: number) => terrainHeight(x, z, goal.x * spacing, goal.y * spacing, 'ember');
    const landscape = createCanyonLandscape(board, spacing, lift, 'ember')!;
    const [source] = landscape.basins;
    expect(source.radius).toBeGreaterThan(.8);
    expect(landscape.isDry(source.x, source.z)).toBe(false);
    expect(landscape.spillways.length).toBeGreaterThanOrEqual(2);
    for (const spill of landscape.spillways) {
      expect(spill.points[0]).toEqual([source.x, source.z]);
      expect(spill.y[0]).toBeCloseTo(source.waterY);
      expect(spill.y[spill.rimIndex] - spill.y.at(-1)!).toBeGreaterThan(2.5);
      const [fallX, fallZ] = spill.points.at(-1)!;
      expect(landscape.cameraBounds).toContainEqual([fallX, spill.y.at(-1), fallZ]);
    }
    // The track climbs the stepped plateaus, always a little above the rock it crosses.
    const track = landscape.trackHeight ?? lift;
    for (const node of board.nodes) {
      const x = node.x * spacing, z = node.y * spacing;
      expect(landscape.surfaceHeight(x, z)).toBeLessThan(track(x, z));
    }
  });

  it.each(boards)('drapes each lava fall against the actual cliff faces for the %s layout', (_, board) => {
    const goal = board.nodes.find((node) => node.id === board.finishNodeId)!;
    const lift = (x: number, z: number) => terrainHeight(x, z, goal.x * spacing, goal.y * spacing, 'ember');
    const landscape = createCanyonLandscape(board, spacing, lift, 'ember')!;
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
    for (const fall of landscape.spillways) {
      const [lipX, lipZ] = fall.points[fall.rimIndex];
      const rimGap = Math.min(...landscape.outline.map(([x, , z]) => Math.hypot(lipX - x, lipZ - z)));
      expect(rimGap).toBeLessThan(.09);
      for (let i = fall.rimIndex + 1; i < fall.points.length; i++) {
        const [beforeX, beforeZ] = fall.points[i - 1];
        const [x, z] = fall.points[i];
        const drop = fall.y[i - 1] - fall.y[i];
        expect(Math.hypot(x - beforeX, z - beforeZ)).toBeLessThan(drop * .32);
      }
      const wall = fall.wall;
      expect(wall?.rows.length).toBeGreaterThan(2);
      for (const point of wall!.rows.slice(1).flat()) {
        const flow = new Vector3(...point);
        const gap = Math.min(...faces.map((face) => face.closestPointToPoint(flow, nearest).distanceTo(flow)));
        expect(gap).toBeLessThan(.12);
      }
    }
  });

  it('seats the finish gate foundation on the rock beside the finish', () => {
    const board = createProceduralRaceBoard('ember', 'standard', 14);
    const goal = board.nodes.find((node) => node.id === board.finishNodeId)!;
    const x = goal.x * spacing, z = goal.y * spacing;
    const lift = (px: number, pz: number) => terrainHeight(px, pz, x, z, 'ember');
    const landscape = createCanyonLandscape(board, spacing, lift, 'ember')!;
    const gateX = x + .36, gateZ = z + .46;
    const track = landscape.trackHeight ?? lift;
    const depth = finishGateFoundation(gateX, track(gateX, gateZ), gateZ, landscape);
    expect(depth).toBeGreaterThan(0);
    expect(track(gateX, gateZ) - depth).toBeLessThan(landscape.surfaceHeight(gateX, gateZ));
  });
});
