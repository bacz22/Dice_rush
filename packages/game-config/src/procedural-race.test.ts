import { describe, expect, it } from 'vitest';
import { raceBoardTheme, raceThemes, type Board, type RaceLength } from '@dice-rush/shared-types';
import { createProceduralRaceBoard, proceduralRaceVersion, validateBoard } from './index';

const layout = (board: Board) => JSON.stringify({
  nodes: board.nodes.map(({ id, x, y }) => [id, x, y]), edges: board.edges.map(({ from, to }) => [from, to]),
});
const junctions = (board: Board) => board.edges.filter(({ priority }) => priority === 1);
const topology = (board: Board) => board.edges.map(({ from, to }) => from + ':' + to).join('|');

describe('procedural races', () => {
  for (const length of ['standard', 'expedition'] satisfies RaceLength[]) {
    it('changes real ' + length + ' routes and forks without invalidating movement', () => {
      const routes = [], graphs = [];
      for (let seed = 0; seed < 300; seed++) {
        const board = createProceduralRaceBoard('forest', length, seed);
        routes.push(layout(board));
        graphs.push(topology(board));
        const index = new Map(board.nodes.map((node) => [node.id, node]));
        expect(junctions(board).length).toBeGreaterThanOrEqual(length === 'standard' ? 2 : 3);
        expect(board.version).toBe(proceduralRaceVersion);
        expect(new Set(board.nodes.map(({ tile }) => tile)).size).toBe(5);
        expect(() => validateBoard(board)).not.toThrow();
        expect(new Set(board.nodes.map(({ x, y }) => x + ':' + y)).size).toBe(board.nodes.length);
        expect(board.edges.every(({ from, to }) => {
          const a = index.get(from)!, b = index.get(to)!;
          return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
        })).toBe(true);
        expect([board.startNodeId, board.finishNodeId, ...junctions(board).map(({ from }) => from)]
          .every((id) => index.get(id)?.tile === 'NORMAL')).toBe(true);
      }
      expect(new Set(routes).size).toBeGreaterThan(275);
      expect(new Set(graphs).size).toBeGreaterThan(50);
    });
  }

  it('reconstructs a route from seed while skins only change its appearance ID', () => {
    for (const seed of [0, 1, 42, 0x7fffffff, 0xffffffff]) {
      const board = createProceduralRaceBoard('canyon', 'standard', seed);
      expect(board).toEqual(createProceduralRaceBoard('canyon', 'standard', seed));
      for (const theme of raceThemes) {
        const restyled = createProceduralRaceBoard(theme, 'standard', seed);
        expect(raceBoardTheme(restyled.id)).toBe(theme);
        expect(restyled.nodes).toEqual(board.nodes);
        expect(restyled.edges).toEqual(board.edges);
      }
    }
    expect(() => createProceduralRaceBoard('forest', 'standard', -1)).toThrow(/unsigned/);
  });

  it('retains the campaign pacing and at least two reachable coins on the main route', () => {
    for (let seed = 0; seed < 300; seed++) {
      const board = createProceduralRaceBoard('frost', 'standard', seed, { campaign: true });
      expect(Number(board.finishNodeId.slice(1))).toBeGreaterThanOrEqual(19);
      expect(Number(board.finishNodeId.slice(1))).toBeLessThanOrEqual(28);
      expect(board.nodes.filter(({ id, tile }) => id.startsWith('n') && tile === 'COIN').length).toBeGreaterThanOrEqual(2);
      expect(junctions(board)).toHaveLength(2);
    }
  });
});
