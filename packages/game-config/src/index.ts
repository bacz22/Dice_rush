import { raceSketches, type RaceLength, type RacePoint, type RaceTheme, tileKinds, type Board, type BoardEdge, type BoardNode, type BoardTileConfig, type TileKind } from '@dice-rush/shared-types';

export { createProceduralRaceBoard, proceduralRaceVersion, proceduralRaceTurnLimit } from './procedural-race';
export { createJourneyBoard } from './journey';

export const defaultTileConfig = {
  boostSteps: 2,
  trapSteps: 2,
  coinValue: 1,
  mystery: ['BOOST_1', 'TRAP_1', 'COIN_1'],
} satisfies BoardTileConfig;

export function validateBoard(board: Board): void {
  const nodes = new Map(board.nodes.map((node) => [node.id, node]));
  if (nodes.size !== board.nodes.length) throw new Error('Duplicate node ID');
  if (new Set(board.edges.map((edge) => edge.id)).size !== board.edges.length) throw new Error('Duplicate edge ID');
  if (!nodes.has(board.startNodeId) || !nodes.has(board.finishNodeId) || board.startNodeId === board.finishNodeId) {
    throw new Error('Start and finish must be distinct board nodes');
  }
  if (board.nodes.some((node) => !node.id || !Number.isFinite(node.x) || !Number.isFinite(node.y) || !tileKinds.includes(node.tile))) {
    throw new Error('Invalid node coordinates, ID, or tile');
  }
  if (board.nodes.some((node) => node.dicePickup && node.tile !== 'NORMAL')) throw new Error('Dice pickups require Normal tiles');
  if (nodes.get(board.startNodeId)?.tile !== 'NORMAL' || nodes.get(board.finishNodeId)?.tile !== 'NORMAL') {
    throw new Error('Start and finish must be Normal tiles');
  }

  const outgoing = new Map<string, BoardEdge[]>();
  for (const edge of board.edges) {
    if (!edge.id || !nodes.has(edge.from) || !nodes.has(edge.to) || !Number.isSafeInteger(edge.priority)) {
      throw new Error('Invalid or dangling board edge');
    }
    const variants = outgoing.get(edge.from) ?? [];
    variants.push(edge);
    outgoing.set(edge.from, variants);
  }
  if (outgoing.has(board.finishNodeId)) throw new Error('Finish must be a terminal node');
  for (const [id, edges] of outgoing) {
    if (edges.length > 1 && nodes.get(id)?.tile !== 'NORMAL') throw new Error('Fork nodes must be Normal tiles');
  }

  const visited = new Set<string>();
  const inPath = new Set<string>();
  function visit(nodeId: string): void {
    if (inPath.has(nodeId)) throw new Error('Forward graph must be acyclic');
    if (visited.has(nodeId)) return;
    inPath.add(nodeId);
    const next = outgoing.get(nodeId) ?? [];
    if (!next.length && nodeId !== board.finishNodeId) throw new Error('Node has no path to finish');
    for (const edge of next) visit(edge.to);
    inPath.delete(nodeId);
    visited.add(nodeId);
  }
  visit(board.startNodeId);
  if (visited.size !== nodes.size) throw new Error('Every node must be reachable from start');

  const config = board.tileConfig ?? defaultTileConfig;
  if ([config.boostSteps, config.trapSteps, config.coinValue].some((value) => !Number.isSafeInteger(value) || value < 1)
      || !config.mystery.length || config.mystery.some((value) => !defaultTileConfig.mystery.includes(value))) {
    throw new Error('Invalid board tile configuration');
  }
}

const mainCoordinates = [
  [0, 2], [1, 2], [2, 2], [3, 2], [4, 2], [5, 2], [6, 2], [7, 2],
  [7, 3], [7, 4], [6, 4], [5, 4], [4, 4], [3, 4], [2, 4], [1, 4], [0, 4],
  [0, 5], [0, 6], [1, 6], [2, 6], [3, 6],
] as const;
const detourCoordinates = [[3, 1], [4, 1], [5, 1], [4, 5], [3, 5], [2, 5]] as const;
const variantSlots = ['n5', 'n8', 'n10', 'n14', 'n16', 'n18', 's1', 's5'];
const variantTiles: TileKind[] = ['BOOST', 'TRAP', 'COIN', 'MYSTERY', 'COIN', 'BOOST', 'NORMAL', 'NORMAL'];

export function createDemoBoard(seed: number): Board {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('Board seed must be an unsigned 32-bit integer');
  const version = 1;
  let randomState = (seed ^ version) >>> 0;
  const shuffled = [...variantTiles];
  for (let i = shuffled.length - 1; i > 0; i--) {
    randomState = (Math.imul(randomState, 1_664_525) + 1_013_904_223) >>> 0;
    const index = Math.floor((randomState / 2 ** 32) * (i + 1));
    [shuffled[i], shuffled[index]] = [shuffled[index], shuffled[i]];
  }
  const tiles = new Map(variantSlots.map((id, i) => [id, shuffled[i]]));
  const makeNodes = (coordinates: ReadonlyArray<readonly [number, number]>, prefix: string): BoardNode[] =>
    coordinates.map(([x, y], i) => {
      const id = `${prefix}${i}`;
      return { id, x, y, tile: tiles.get(id) ?? 'NORMAL' };
    });
  const nodes = [...makeNodes(mainCoordinates, 'n'), ...makeNodes(detourCoordinates, 's')];
  const edges: BoardEdge[] = mainCoordinates.slice(1).map((_, i) => ({ id: `e${i}`, from: `n${i}`, to: `n${i + 1}`, priority: 0 }));
  for (const path of [['n3', 's0', 's1', 's2', 'n6'], ['n12', 's3', 's4', 's5', 'n15']]) {
    path.slice(1).forEach((to, i) => edges.push({ id: `${path[i]}-${to}`, from: path[i], to, priority: 1 }));
  }
  const board = { id: 'ember-circuit', version, seed, startNodeId: 'n0', finishNodeId: 'n21', nodes, edges,
    tileConfig: structuredClone(defaultTileConfig) };
  validateBoard(board);
  return board;
}

export function demoTurnLimit(theme: RaceTheme, length: RaceLength) {
  return length === 'expedition' ? (theme === 'ember' ? 62 : expeditionTurnLimit)
    : theme === 'canyon' ? undefined : 38;
}

function expandSketch(points: readonly RacePoint[]): RacePoint[] {
  const cells: RacePoint[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1], [tx, ty] = points[i];
    if (x !== tx && y !== ty) throw new Error('Race tracks require orthogonal links');
    const steps = Math.abs(tx - x) + Math.abs(ty - y);
    for (let j = 1; j <= steps; j++) cells.push([x + j * Math.sign(tx - x), y + j * Math.sign(ty - y)]);
  }
  return cells;
}

export function createThemedDemoBoard(theme: RaceTheme, length: RaceLength, seed: number): Board {
  if (theme === 'canyon') return length === 'expedition' ? createExpeditionBoard(seed) : createDemoBoard(seed);
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('Board seed must be an unsigned 32-bit integer');
  const plan = raceSketches[theme][length];
  const main = expandSketch(plan.main);
  const forks = plan.forks.map(expandSketch);
  const occupied = new Set<string>();
  const key = (point: RacePoint) => point.join(':');
  const forkKeys = new Set(forks.map(([point]) => key(point)));
  const bands: Record<typeof theme, TileKind[]> = {
    forest: ['NORMAL', 'COIN', 'NORMAL', 'NORMAL', 'BOOST', 'NORMAL', 'MYSTERY', 'NORMAL', 'TRAP'],
    frost: ['NORMAL', 'BOOST', 'NORMAL', 'TRAP', 'NORMAL', 'NORMAL', 'COIN', 'BOOST', 'MYSTERY'],
    ember: ['NORMAL', 'TRAP', 'NORMAL', 'COIN', 'NORMAL', 'TRAP', 'BOOST', 'NORMAL', 'MYSTERY'],
  };
  const createNode = (id: string, point: RacePoint, tile: TileKind): BoardNode => {
    if (occupied.has(key(point))) throw new Error('Race tracks overlap');
    occupied.add(key(point));
    return { id, x: point[0], y: point[1], tile };
  };
  const nodes = main.map((point, index) => createNode(`n${index}`, point,
    index < 3 || index >= main.length - 3 || forkKeys.has(key(point)) ? 'NORMAL' : bands[theme][(index + seed) % bands[theme].length]));
  const mainIds = new Map(main.map((point, i) => [key(point), i]));
  const edges: BoardEdge[] = main.slice(1).map((_, i) => ({ id: `e${i}`, from: `n${i}`, to: `n${i + 1}`, priority: 0 }));
  forks.forEach((fork, i) => {
    const from = mainIds.get(key(fork[0])), to = mainIds.get(key(fork.at(-1)!));
    if (from === undefined || to === undefined || from >= to) throw new Error('Race detours must rejoin farther along the main route');
    const path = [`n${from}`, ...fork.slice(1, -1).map((point, j) => {
      const id = `s${i}-${j}`;
      const tile: TileKind = j === 1 ? theme === 'forest' ? 'COIN' : 'TRAP' : j === 3 ? theme === 'ember' ? 'MYSTERY' : 'BOOST' : j === 5 ? 'COIN' : 'NORMAL';
      nodes.push(createNode(id, point, tile));
      return id;
    }), `n${to}`];
    path.slice(1).forEach((id, j) => edges.push({ id: `${path[j]}-${id}`, from: path[j], to: id, priority: j === 0 ? 1 : 0 }));
  });
  const board: Board = { id: `${theme}-${length}`, version: 1, seed, startNodeId: 'n0',
    finishNodeId: `n${main.length - 1}`, nodes, edges, tileConfig: structuredClone(defaultTileConfig) };
  validateBoard(board);
  return board;
}

// Long practice course is opt-in at the API so existing Adventure and room board IDs remain stable.
export const expeditionTurnLimit = 56;

const range = (first: number, last: number) =>
  Array.from({ length: Math.abs(last - first) + 1 }, (_, i) => first + Math.sign(last - first) * i);

export function createExpeditionBoard(seed: number): Board {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('Board seed must be an unsigned 32-bit integer');
  const row = (y: number, from: number, to: number) => range(from, to).map((x) => [x, y] as const);
  const col = (x: number, from: number, to: number) => range(from, to).map((y) => [x, y] as const);
  const main = [
    ...row(12, 0, 12), ...col(12, 11, 9), ...row(9, 11, 1), ...col(1, 8, 6),
    ...row(6, 2, 12), ...col(12, 5, 3), ...row(3, 11, 2), ...col(2, 2, 0), ...row(0, 3, 7),
  ];
  const branches = [
    { from: [4, 12], through: row(11, 4, 9), to: [9, 12], tile: 'COIN' },
    { from: [10, 9], through: row(8, 10, 5), to: [5, 9], tile: 'MYSTERY' },
    { from: [5, 6], through: row(5, 5, 10), to: [10, 6], tile: 'COIN' },
    { from: [5, 3], through: [[5, 2], [5, 1], [4, 1]], to: [4, 0], tile: 'TRAP' },
  ] as const satisfies ReadonlyArray<{ from: readonly number[]; through: readonly (readonly number[])[]; to: readonly number[]; tile: TileKind }>;
  const forks = new Set(branches.map(({ from }) => from.join(':')));
  const accents: TileKind[] = ['COIN', 'NORMAL', 'BOOST', 'NORMAL', 'TRAP', 'NORMAL', 'MYSTERY', 'NORMAL'];
  const nodes: BoardNode[] = main.map(([x, y], i) => ({
    id: `n${i}`, x, y,
    tile: i < 3 || i >= main.length - 3 || forks.has(`${x}:${y}`) ? 'NORMAL' : accents[(i + seed % accents.length) % accents.length],
  }));
  const edges: BoardEdge[] = main.slice(1).map((_, i) => ({ id: `e${i}`, from: `n${i}`, to: `n${i + 1}`, priority: 0 }));
  const idAt = (target: readonly number[]) => {
    const i = main.findIndex(([x, y]) => x === target[0] && y === target[1]);
    if (i < 0) throw new Error('Expedition branch does not join the main route');
    return `n${i}`;
  };
  branches.forEach(({ from, through, to, tile }, i) => {
    const ids = through.map(([x, y], j) => {
      const id = `s${i}-${j}`;
      nodes.push({ id, x, y, tile: j === 1 ? tile : j === 3 ? 'COIN' : 'NORMAL' });
      return id;
    });
    const path = [idAt(from), ...ids, idAt(to)];
    path.slice(1).forEach((next, j) => edges.push({ id: `${path[j]}-${next}`, from: path[j], to: next, priority: j === 0 ? 1 : 0 }));
  });
  const board: Board = { id: 'canyon-expedition', version: 1, seed, startNodeId: 'n0', finishNodeId: `n${main.length - 1}`, nodes, edges,
    tileConfig: structuredClone(defaultTileConfig) };
  validateBoard(board);
  return board;
}
