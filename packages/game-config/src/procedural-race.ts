import { raceDistance, type Board, type BoardEdge, type BoardNode, type RaceLength, type RacePoint, type RaceTheme, type TileKind } from '@dice-rush/shared-types';
import { defaultTileConfig, validateBoard } from './index';

type Int = (bound: number) => number;
type Lane = { to: number; y: number; start: number; end: number };
type Fork = { from: number; to: number; cells: RacePoint[] };

const key = (point: RacePoint) => point.join(':');
export const proceduralRaceVersion = 2;
export const proceduralRaceTurnLimit = (length: RaceLength) => length === 'expedition' ? 56 : 32;

// Independent of dice and cosmetics: only the server-selected seed affects geometry.
function raceRandom(seed: number): Int {
  let value = seed >>> 0;
  return (bound) => {
    value = (value + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(value ^ (value >>> 15), value | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return Math.floor(((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32 * bound);
  };
}

function shuffle<T>(input: readonly T[], random: Int): T[] {
  const out = [...input];
  for (let i = out.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Extend a polyline by a horizontal or vertical segment, one tile at a time.
function extend(route: RacePoint[], [x, y]: RacePoint) {
  if (!route.length) { route.push([x, y]); return; }
  const [sx, sy] = route.at(-1)!;
  for (let i = 1; i <= Math.abs(x - sx) + Math.abs(y - sy); i++) {
    route.push([sx + i * Math.sign(x - sx), sy + i * Math.sign(y - sy)]);
  }
}

function buildMain(random: Int, long: boolean, campaign: boolean) {
  const count = long ? 6 : 3;
  const width = long ? 9 + random(3) : 7 + random(campaign ? 2 : 3);
  const main: RacePoint[] = [], lanes: Lane[] = [];
  let from = random(2), y = 0;
  for (let row = 0; row < count; row++) {
    const inset = random(2);
    const to = row % 2 === 0 ? width - inset : inset;
    extend(main, [from, y]);
    const start = main.length - 1;
    extend(main, [to, y]);
    lanes.push({ to, y, start, end: main.length - 1 });
    from = to;
    y += 2 + random(campaign ? 1 : 2);
  }
  return { main, lanes };
}

function buildForks(main: RacePoint[], lanes: Lane[], random: Int, long: boolean, campaign: boolean) {
  const occupied = new Set(main.map(key));
  const wanted = long ? 3 + random(2) : 2;
  const slots = shuffle(lanes.slice(1).map((_, j) => j), random).map((i) => {
    const top = lanes[i], bottom = lanes[i + 1];
    const candidates: Fork[] = [];
    // Loops trade a few steps for a bonus; shortcuts trade a corner for a possible trap.
    for (const [lane, side] of [[top, 1], [bottom, -1]] as const) {
      for (let from = lane.start + 1; from <= lane.end - 3; from++) {
        for (let span = 2; span <= Math.min(5, lane.end - from - 1); span++) {
          const to = from + span;
          if (from < 2 || to > main.length - 3) continue;
          const [x] = main[from], [target] = main[to];
          const cells = [main[from]];
          const depth = bottom.y - top.y >= 3 && !campaign && random(5) === 0 ? 2 : 1;
          extend(cells, [x, lane.y + side * depth]);
          extend(cells, [target, lane.y + side * depth]);
          extend(cells, main[to]);
          candidates.push({ from, to, cells: cells.slice(1, -1) });
        }
      }
    }
    const shortcuts: Fork[] = [];
    if (!campaign) for (let j = 1; j <= 2; j++) {
      const from = top.end - j, to = bottom.start + j, [x] = main[from];
      const cells = [main[from]];
      extend(cells, [x, bottom.y]);
      shortcuts.push({ from, to, cells: cells.slice(1, -1) });
    }
    return random(3) === 0 ? [...shuffle(shortcuts, random), ...shuffle(candidates, random)]
      : [...shuffle(candidates, random), ...shuffle(shortcuts, random)];
  });

  // Backtrack when one detour would block a later one. Each lane gap supplies at most one fork.
  const forks: Fork[] = [];
  const choose = (index: number, usedShortcut: boolean): boolean => {
    if (forks.length === wanted) return true;
    if (slots.length - index < wanted - forks.length) return false;
    for (const fork of slots[index]) {
      const shorter = fork.cells.length + 1 < fork.to - fork.from;
      if ((!long && usedShortcut && shorter)
        || forks.some((other) => other.from <= fork.to && fork.from <= other.to)
        || fork.cells.some((cell) => occupied.has(key(cell)))) continue;
      fork.cells.forEach((cell) => occupied.add(key(cell)));
      forks.push(fork);
      if (choose(index + 1, usedShortcut || shorter)) return true;
      forks.pop();
      fork.cells.forEach((cell) => occupied.delete(key(cell)));
    }
    return choose(index + 1, usedShortcut);
  };
  if (!choose(0, false)) throw new Error('Procedural board could not fit its required forks');
  return forks.sort((a, b) => a.from - b.from);
}

function orient(nodes: BoardNode[], random: Int) {
  const swap = random(2) === 1, xSign = random(2) === 1 ? -1 : 1, ySign = random(2) === 1 ? -1 : 1;
  for (const node of nodes) {
    const [x, y] = swap ? [node.y, node.x] : [node.x, node.y];
    node.x = x * xSign;
    node.y = y * ySign;
  }
  const minX = Math.min(...nodes.map(({ x }) => x)), minY = Math.min(...nodes.map(({ y }) => y));
  nodes.forEach((node) => { node.x -= minX; node.y -= minY; });
}

export function createProceduralRaceBoard(theme: RaceTheme, length: RaceLength, seed: number,
    options: { campaign?: boolean } = {}): Board {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('Board seed must be an unsigned 32-bit integer');
  const random = raceRandom(seed);
  const campaign = Boolean(options.campaign), long = length === 'expedition';
  const { main, lanes } = buildMain(random, long, campaign);
  const forks = buildForks(main, lanes, random, long, campaign);
  const protectedNodes = new Set([0, 1, 2, main.length - 3, main.length - 2, main.length - 1,
    ...forks.flatMap(({ from, to }) => [from, to])]);
  const eligible = main.map((_, i) => i).filter((i) => !protectedNodes.has(i));
  const deck = [...shuffle<TileKind>(['COIN', 'BOOST', 'TRAP', 'MYSTERY'], random),
    ...shuffle<TileKind>(['COIN', 'BOOST', 'COIN', 'TRAP', 'MYSTERY', 'BOOST', 'TRAP', 'COIN'], random)];
  const tiles = new Map<number, TileKind>();
  // Place features across the course without touching spawns, junctions or the final approach.
  for (let i = 0; i < eligible.length; i += 3) {
    const bucket = eligible.slice(i, i + 3);
    tiles.set(bucket[random(bucket.length)], deck[(i / 3) % deck.length]);
  }
  // Keep the authored two-coin star goal achievable without requiring a specific branch.
  if (campaign) for (let i = 0; i < 2; i++) {
    tiles.set(eligible[Math.floor((i + .5) * eligible.length / 2)], 'COIN');
  }

  const nodes: BoardNode[] = main.map(([x, y], i) => ({ id: 'n' + i, x, y, tile: tiles.get(i) ?? 'NORMAL' }));
  const edges: BoardEdge[] = main.slice(1).map((_, i) => ({ id: 'e' + i, from: 'n' + i, to: 'n' + (i + 1), priority: 0 }));
  for (const [i, { from, to, cells }] of forks.entries()) {
    const longer = cells.length + 1 > to - from;
    const branch = cells.map(([x, y], j) => {
      const id = 's' + i + '-' + j;
      const tile: TileKind = j === Math.floor(cells.length / 2)
        ? longer ? (random(3) ? 'COIN' : 'MYSTERY') : (random(3) ? 'TRAP' : 'MYSTERY')
        : 'NORMAL';
      nodes.push({ id, x, y, tile });
      return id;
    });
    const path = ['n' + from, ...branch, 'n' + to];
    path.slice(1).forEach((id, j) => edges.push({ id: path[j] + '-' + id, from: path[j], to: id, priority: j === 0 ? 1 : 0 }));
  }
  orient(nodes, random);
  const board: Board = { id: theme + '-' + length, version: proceduralRaceVersion, seed, startNodeId: 'n0',
    finishNodeId: 'n' + (main.length - 1), nodes, edges, tileConfig: structuredClone(defaultTileConfig) };
  validateBoard(board);
  const byId = new Map(nodes.map((node) => [node.id, [node.x, node.y] as RacePoint]));
  if (new Set(nodes.map(({ x, y }) => key([x, y]))).size !== nodes.length
    || edges.some(({ from, to }) => raceDistance(byId.get(from)!, byId.get(to)!) !== 1)) {
    throw new Error('Procedural board must use distinct cells and connected road segments');
  }
  return board;
}
