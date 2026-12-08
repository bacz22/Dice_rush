import { expect, it } from 'vitest';
import { boardCameraInsets, boardFollowShift } from './board-camera-framing';

it('stays centered in the safe area and adjusts equally at the left and right edges', () => {
  expect(boardFollowShift(-4, 12, 14)).toBe(0);
  expect(boardFollowShift(4, 12, 14)).toBe(0);
  const right = boardFollowShift(6, 12, 14);
  const left = boardFollowShift(-6, 12, 14);
  expect(left).toBeCloseTo(-right);
  expect(right).toBeCloseTo(.68);
});

it('keeps the pawn visible with a small adjustment in a compact frame', () => {
  const { top, bottom } = boardCameraInsets(667, 375);
  const usableHeight = 375 - top - bottom;
  const boardHeight = 210;
  const pawn = 100;
  const shift = boardFollowShift(pawn, boardHeight, usableHeight);
  expect(shift).toBeLessThan(usableHeight * .08);
  expect(pawn - shift).toBeLessThan(usableHeight / 2);
});

it('tracks a pawn at manual zoom without translating beyond the useful board', () => {
  const boardSpan = 10;
  const viewSpan = 4;
  const pawn = 5;
  const shift = boardFollowShift(pawn, boardSpan, viewSpan);
  expect(shift).toBeGreaterThan(2);
  expect(shift + viewSpan / 2).toBeCloseTo(5.1);
  expect(pawn - shift).toBeLessThan(viewSpan / 2);
});
