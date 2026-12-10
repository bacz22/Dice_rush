import { createProceduralRaceBoard } from '@dice-rush/game-config';
import type { Board } from '@dice-rush/shared-types';
import { describe, expect, it } from 'vitest';
import { createCanyonLandscape } from './CanyonIsland';
import preview from './cosmetic-preview-track.json';
import { terrainHeight } from './DioramaTerrain';
import { createBoardClearance } from './forest-world';

const spacing = 1.38;
const boards: [string, Board][] = [
  ['standard', createProceduralRaceBoard('canyon', 'standard', 7)],
  ['expedition', createProceduralRaceBoard('forest', 'expedition', 7)],
  ['shop preview', preview as Board],
];

describe('dragon island', () => {
  it.each(boards)('keeps three cliff-hugging outlets below the %s route', (_, board) => {
    const goal = board.nodes.find((node) => node.id === board.finishNodeId)!;
    const lift = (x: number, z: number) => terrainHeight(x, z, goal.x * spacing, goal.y * spacing, 'dragon');
    const landscape = createCanyonLandscape(board, spacing, lift, 'dragon')!;
    const source = landscape.basins[0];
    expect(landscape.basins.length).toBeGreaterThan(3);
    expect(landscape.spillways).toHaveLength(3);
    for (const spill of landscape.spillways) {
      expect(spill.points[0]).toEqual([source.x, source.z]);
      expect(spill.wall?.rows.length).toBe(landscape.terraces.length);
      const [lipX, lipZ] = spill.points[spill.rimIndex];
      const rimGap = Math.min(...landscape.outline.map(([x, , z]) => Math.hypot(lipX - x, lipZ - z)));
      expect(rimGap).toBeLessThan(.09);
      expect(spill.y[spill.rimIndex] - spill.y.at(-1)!).toBeGreaterThan(2.5);
    }
    // The route climbs the stepped plateaus, always a little above the ground it crosses.
    const track = landscape.trackHeight ?? lift;
    for (const node of board.nodes) {
      const x = node.x * spacing, z = node.y * spacing;
      expect(landscape.surfaceHeight(x, z)).toBeLessThan(track(x, z));
    }
  });

  it.each([14, 119])('keeps the connecting rivers visible outside bridges on expedition seed %s', (seed) => {
    const board = createProceduralRaceBoard('forest', 'expedition', seed);
    const goal = board.nodes.find((node) => node.id === board.finishNodeId)!;
    const lift = (x: number, z: number) => terrainHeight(x, z, goal.x * spacing, goal.y * spacing, 'dragon');
    const clearance = createBoardClearance(board, spacing);
    const landscape = createCanyonLandscape(board, spacing, lift, 'dragon')!;
    for (const spill of landscape.spillways) {
      const gaps = spill.points.slice(0, spill.rimIndex).flatMap(([x, z], i) => {
        const bed = landscape.surfaceHeight(x, z);
        return clearance(x, z) > .66 && Number.isFinite(bed) ? [spill.y[i] - bed] : [];
      });
      expect(gaps.length).toBeGreaterThan(0);
      expect(Math.min(...gaps)).toBeGreaterThan(.02);
    }
  });
});
