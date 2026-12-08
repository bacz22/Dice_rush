export type Point = readonly [x: number, z: number];

export const PAWN_STEP_SECONDS = .48;
const AIR_TIME = .76;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const previewTurnSeconds = .22;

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

export function routeHeading(from: Point, to: Point) {
  return Math.atan2(to[0] - from[0], to[1] - from[1]);
}

export function closestEquivalentHeading(heading: number, reference: number) {
  const difference = heading - reference;
  return reference + Math.atan2(Math.sin(difference), Math.cos(difference));
}

type PreviewHop = {
  path: [Point, Point];
  fromHeading?: number;
  heading: number;
  start: number;
  takeoff: number;
  end: number;
};

export function planPreviewMove(path: readonly Point[], incomingHeading?: number) {
  const hops: PreviewHop[] = [];
  const stepSeconds = pawnPathSeconds(path.length - 1) / Math.max(1, path.length - 1);
  let seconds = 0;
  let heading = incomingHeading;
  for (let index = 1; index < path.length; index++) {
    const from = path[index - 1], to = path[index];
    if (from[0] === to[0] && from[1] === to[1]) continue;
    const nextHeading = routeHeading(from, to);
    const straight = heading !== undefined && Math.cos(nextHeading - heading) > 1 - 1e-8;
    const takeoff = seconds + (straight ? 0 : previewTurnSeconds);
    const end = takeoff + stepSeconds;
    hops.push({ path: [from, to], fromHeading: heading, heading: nextHeading, start: seconds, takeoff, end });
    heading = nextHeading;
    seconds = end;
  }
  return { hops, seconds, heading, stepSeconds };
}

export function samplePreviewMove(plan: ReturnType<typeof planPreviewMove>, seconds: number, initialHeading: number) {
  const hop = plan.hops.find(({ end }) => seconds < end) ?? plan.hops.at(-1);
  if (!hop) return;
  const done = seconds >= plan.seconds;
  const from = hop.fromHeading ?? initialHeading;
  const delta = closestEquivalentHeading(hop.heading, from) - from;
  const turnSeconds = hop.takeoff - hop.start;
  const progress = turnSeconds ? clamp01((seconds - hop.start) / turnSeconds) : 1;
  const eased = progress * progress * (3 - 2 * progress);
  const heading = from + delta * eased;
  const hopSeconds = done ? PAWN_STEP_SECONDS : (seconds - hop.takeoff) * PAWN_STEP_SECONDS / plan.stepSeconds;
  return { ...samplePawnHop(hop.path, hopSeconds), heading, done };
}

