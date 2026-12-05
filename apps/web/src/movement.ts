export type Point = readonly [x: number, z: number];

export const PAWN_STEP_SECONDS = .48;
const AIR_TIME = .76;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

export function pawnPathSeconds(steps: number) {
  if (steps <= 0) return 0;
  const stepSeconds = Math.min(PAWN_STEP_SECONDS, Math.max(.30, 4.2 / steps));
  return steps * stepSeconds;
}

export function samplePawnHop(path: readonly [Point, ...Point[]], seconds: number) {
  const steps = path.length - 1;
  const duration = pawnPathSeconds(steps);
  const elapsed = Math.max(0, Math.min(seconds, duration));
  const done = elapsed >= duration;
  const cursor = steps ? (elapsed / duration) * steps : 0;
  const index = Math.min(Math.max(0, steps - 1), Math.floor(cursor));
  const start = path[index], end = path[index + 1] ?? start;
  const phase = done ? 1 : cursor - index;
  const travel = clamp01(phase / AIR_TIME);
  const eased = travel * travel * (3 - 2 * travel);
  const footfall = clamp01((phase - AIR_TIME) / (1 - AIR_TIME));
  const landing = !done && phase >= AIR_TIME ? 1 - footfall : 0;
  const dx = end[0] - start[0], dz = end[1] - start[1];
  const length = Math.hypot(dx, dz) || 1;
  const position: Point = [start[0] + dx * eased, start[1] + dz * eased];
  return { position, hop: travel >= 1 ? 0 : Math.sin(travel * Math.PI) * .22,
    squash: 1 - Math.sin(footfall * Math.PI) * .15,
    leanX: travel < 1 ? (dz / length) * Math.sin(travel * Math.PI) * .17 : 0,
    leanZ: travel < 1 ? (-dx / length) * Math.sin(travel * Math.PI) * .17 : 0,
    landing, done };
}

