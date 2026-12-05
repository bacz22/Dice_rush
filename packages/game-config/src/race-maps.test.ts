import { describe, expect, it } from 'vitest';
import { raceBoardTheme, raceThemes, raceTileCount, type RaceLength } from '@dice-rush/shared-types';
import { createThemedDemoBoard, validateBoard } from './index';

describe('themed bot races', () => {
  for (const length of ['standard', 'expedition'] satisfies RaceLength[]) {
    it(`uses four distinct, valid ${length} boards`, () => {
      const boards = raceThemes.map((theme) => {
        const board = createThemedDemoBoard(theme, length, 17);
        expect(raceBoardTheme(board.id)).toBe(theme);
        expect(board.nodes).toHaveLength(raceTileCount(theme, length));
        expect(new Set(board.nodes.map(({ x, y }) => `${x}:${y}`)).size).toBe(board.nodes.length);
        const positions = new Map(board.nodes.map((node) => [node.id, node]));
        const legacy = theme === 'canyon' && length === 'standard';
        if (!legacy) for (const { from, to } of board.edges) {
          const a = positions.get(from)!, b = positions.get(to)!;
          expect(Math.abs(a.x - b.x) + Math.abs(a.y - b.y)).toBe(1);
        }
        expect(() => validateBoard(board)).not.toThrow();
        expect(createThemedDemoBoard(theme, length, 17)).toEqual(board);
        return board;
      });
      expect(new Set(boards.map(({ id }) => id)).size).toBe(4);
      expect(new Set(boards.map(({ edges }) => JSON.stringify(edges.map(({ from, to }) => [from, to])))).size).toBe(4);
      expect(new Set(boards.map(({ nodes }) => JSON.stringify(nodes.map(({ x, y }) => [x, y])))).size).toBe(4);
    });
  }
});
