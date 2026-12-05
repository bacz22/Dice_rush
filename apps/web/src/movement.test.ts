import { describe, expect, it } from 'vitest';
import { pawnPathSeconds, PAWN_STEP_SECONDS, samplePawnHop } from './movement';

describe('pawn hops along authoritative steps', () => {
  const path = [[0, 0], [2, 0], [2, 2]] as const;
  it('takes a separate jump to each node, touching down before it changes direction', () => {
    expect(samplePawnHop(path, 0)).toMatchObject({ position: [0, 0], hop: 0, done: false });
    const firstJump = samplePawnHop(path, .38 * PAWN_STEP_SECONDS);
    expect(firstJump.position[0]).toBeCloseTo(1);
    expect(firstJump.position[1]).toBe(0);
    expect(firstJump.hop).toBeCloseTo(.22);
    expect(firstJump.leanZ).toBeLessThan(0);

    const landing = samplePawnHop(path, .86 * PAWN_STEP_SECONDS);
    expect(landing).toMatchObject({ position: [2, 0], hop: 0, done: false });
    expect(landing.landing).toBeGreaterThan(0);
    expect(landing.squash).toBeLessThan(1);

    const secondJump = samplePawnHop(path, 1.38 * PAWN_STEP_SECONDS);
    expect(secondJump.position[0]).toBe(2);
    expect(secondJump.position[1]).toBeCloseTo(1);
    expect(secondJump.hop).toBeGreaterThan(0);
    expect(secondJump.leanX).toBeGreaterThan(0);
  });
  it('ends on the exact destination without a remainder from the effect', () => {
    expect(samplePawnHop(path, 2)).toMatchObject({ position: [2, 2], hop: 0, landing: 0, squash: 1, done: true });
    expect(samplePawnHop([[3, 1]], 0)).toMatchObject({ position: [3, 1], done: true });
  });
  it('keeps normal rolls leisurely and long rolls readable', () => {
    expect(pawnPathSeconds(4)).toBeCloseTo(1.92);
    expect(pawnPathSeconds(6)).toBeCloseTo(2.88);
    expect(pawnPathSeconds(12)).toBeCloseTo(4.2);
  });
});
