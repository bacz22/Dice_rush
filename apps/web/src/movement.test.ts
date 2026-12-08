import { describe, expect, it } from 'vitest';
import { closestEquivalentHeading, pawnPathSeconds, PAWN_STEP_SECONDS, planPreviewMove, samplePawnHop, samplePreviewMove } from './movement';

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

it('holds at the same bend whether its edges fall within one preview roll or across two', () => {
  const route = [[0, 0], [1, 0], [2, 0], [2, 1]] as const;
  const full = planPreviewMove(route);
  const beforeBend = planPreviewMove(route.slice(0, 3));
  const afterBend = planPreviewMove(route.slice(2), beforeBend.heading);
  expect(full.hops[1].takeoff).toBe(full.hops[0].end);
  expect(full.seconds).toBeCloseTo(beforeBend.seconds + afterBend.seconds);
  expect(samplePreviewMove(full, beforeBend.seconds + .11, -2.22)).toMatchObject({ position: [2, 0], hop: 0 });
  expect(samplePreviewMove(afterBend, .11, Math.PI / 2)?.heading).toBeCloseTo(Math.PI / 4);
  expect(samplePreviewMove(full, full.seconds, -2.22)).toMatchObject({ position: [2, 1], heading: 0, done: true });
  const longStraight = Array.from({ length: 13 }, (_, x) => [x, 0] as const);
  expect(planPreviewMove(longStraight, Math.PI / 2).seconds).toBeCloseTo(pawnPathSeconds(12));
});

it('keeps CSS keyframe angles close together when a route crosses the angle wrap', () => {
  const plan = planPreviewMove([[0, 0], [-1, 0], [-2, 0], [-2, 1]]);
  const initialHeading = Math.PI;
  let previous = initialHeading;
  for (let frame = 0; frame <= 60; frame++) {
    const sample = samplePreviewMove(plan, frame * plan.seconds / 60, initialHeading)!;
    const next = closestEquivalentHeading(sample.heading, previous);
    expect(Math.abs(next - previous)).toBeLessThan(Math.PI / 4);
    previous = next;
  }
  expect(previous).toBeCloseTo(2 * Math.PI);
});
