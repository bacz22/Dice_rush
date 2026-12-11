import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, ShaderMaterial, type MeshStandardMaterial } from 'three';
import type { Board } from '@dice-rush/shared-types';
import { createBoardClearance } from './forest-world';
import { journeySites } from './journey-sites';
import { createCanyonElevation } from './canyon-elevation';

type Point = readonly [number, number, number];
type Plane = readonly [number, number];
type Height = (x: number, z: number) => number;
type RockLayer = { spread: number; drop: number; shade: Color };
type Basin = { x: number; z: number; radius: number; yaw: number; waterY: number };
type LayoutLayer = readonly Point[];
type Spillway = {
  points: readonly Plane[]; y: readonly number[]; width: number; rimIndex: number; rimSector: number;
  wall?: { across: readonly number[]; rows: readonly LayoutLayer[] };
};
type Batch = { vertices: number[]; colors: number[] };
type Surface = { x: number; z: number; y: number; wet: number };

export type IslandStyle = 'canyon' | 'journey' | 'ember' | 'dragon' | 'frost' | 'forest' | 'tet' | 'dino';
type IslandPalette = { light: Color; dark: Color; paleRock: Color; pondBed: Color; cliffs: readonly RockLayer[]; meadow?: Color; moss?: Color; wall?: Color };

export type CanyonLandscape = {
  style: IslandStyle;
  palette: IslandPalette;
  outline: LayoutLayer;
  cameraBounds: LayoutLayer;
  trackHeight?: Height;
  surfaceHeight: Height;
  isDry: (x: number, z: number) => boolean;
  surface: readonly LayoutLayer[];
  terraces: readonly LayoutLayer[];
  scourAt: (x: number, z: number) => number;
  basins: readonly Basin[];
  spillways: readonly Spillway[];
};

const full = Math.PI * 2;
const sectors = 64;
const layers = 32;
const canyonCliffs: readonly RockLayer[] = [
  { spread: 1, drop: 0, shade: new Color('#dca276') },
  { spread: 1.014, drop: .24, shade: new Color('#bd7758') },
  { spread: 1.003, drop: .55, shade: new Color('#aa6045') },
  { spread: 1.016, drop: .72, shade: new Color('#edb88f') },
  { spread: 1.013, drop: .89, shade: new Color('#d1906a') },
  { spread: .993, drop: 1.18, shade: new Color('#a96550') },
  { spread: .986, drop: 1.54, shade: new Color('#95503d') },
  { spread: .992, drop: 1.70, shade: new Color('#c4876c') },
  { spread: .970, drop: 2.07, shade: new Color('#ad684d') },
  { spread: .929, drop: 2.53, shade: new Color('#77473f') },
  { spread: .830, drop: 3.01, shade: new Color('#713f39') },
  { spread: .668, drop: 3.55, shade: new Color('#523542') },
];

// Linh Son: lush grass top, a mossy lip, then weathered grey-brown karst cliffs.
const journeyCliffs: readonly RockLayer[] = [
  { spread: 1, drop: 0, shade: new Color('#5f9440') },
  { spread: 1.014, drop: .16, shade: new Color('#4f7f38') },
  { spread: 1.004, drop: .38, shade: new Color('#8c7559') },
  { spread: 1.008, drop: .62, shade: new Color('#a58c6b') },
  { spread: .99, drop: .86, shade: new Color('#7a6350') },
  { spread: .982, drop: 1.18, shade: new Color('#957c61') },
  { spread: .968, drop: 1.38, shade: new Color('#6a5446') },
  { spread: .958, drop: 1.62, shade: new Color('#866e58') },
  { spread: .928, drop: 1.92, shade: new Color('#5b4840') },
  { spread: .884, drop: 2.26, shade: new Color('#4c3d39') },
  { spread: .792, drop: 2.58, shade: new Color('#3d3234') },
  { spread: .598, drop: 2.86, shade: new Color('#2f2830') },
];
// Charcoal basalt walls: an ashen lip, then alternating dark column bands down to a near-black base.
const emberCliffs: readonly RockLayer[] = [
  { spread: 1, drop: 0, shade: new Color('#5a5354') },
  { spread: 1.012, drop: .2, shade: new Color('#474144') },
  { spread: 1.006, drop: .62, shade: new Color('#2f2b2f') },
  { spread: .984, drop: .9, shade: new Color('#3a3538') },
  { spread: .98, drop: 1.2, shade: new Color('#262327') },
  { spread: .97, drop: 1.62, shade: new Color('#332e32') },
  { spread: .966, drop: 2.02, shade: new Color('#211e22') },
  { spread: .91, drop: 2.38, shade: new Color('#2c272b') },
  { spread: .836, drop: 2.92, shade: new Color('#1b181c') },
  { spread: .7, drop: 3.5, shade: new Color('#131115') },
];
const dragonCliffs: readonly RockLayer[] = [
  { spread: 1, drop: 0, shade: new Color('#5d8f45') },
  { spread: 1.014, drop: .14, shade: new Color('#4c7a3c') },
  { spread: 1.006, drop: .34, shade: new Color('#8a877c') },
  { spread: 1.008, drop: .6, shade: new Color('#a19d90') },
  { spread: .991, drop: .9, shade: new Color('#77746b') },
  { spread: .985, drop: 1.22, shade: new Color('#8f8b7f') },
  { spread: .972, drop: 1.52, shade: new Color('#65625b') },
  { spread: .954, drop: 1.86, shade: new Color('#7d796f') },
  { spread: .92, drop: 2.2, shade: new Color('#55534e') },
  { spread: .878, drop: 2.58, shade: new Color('#4a4844') },
  { spread: .782, drop: 2.96, shade: new Color('#3d3c3a') },
  { spread: .629, drop: 3.34, shade: new Color('#32312f') },
];
// Frost Kingdom: a snow cap and packed-snow ledge over blue glacier ice and slate rock.
const frostCliffs: readonly RockLayer[] = [
  { spread: 1, drop: 0, shade: new Color('#f4f8fc') },
  { spread: 1.016, drop: .13, shade: new Color('#dfeaf4') },
  { spread: 1.008, drop: .34, shade: new Color('#a9cbe4') },
  { spread: 1.006, drop: .58, shade: new Color('#7fa9cc') },
  { spread: .992, drop: .86, shade: new Color('#8a9bb0') },
  { spread: .985, drop: 1.16, shade: new Color('#6b7f96') },
  { spread: .972, drop: 1.46, shade: new Color('#7c8ea5') },
  { spread: .952, drop: 1.78, shade: new Color('#57697f') },
  { spread: .918, drop: 2.12, shade: new Color('#64768c') },
  { spread: .872, drop: 2.5, shade: new Color('#465569') },
  { spread: .776, drop: 2.88, shade: new Color('#3a4759') },
  { spread: .62, drop: 3.26, shade: new Color('#2e3949') },
];
// Fairy-tale Forest: a grass lip over warm brown earth strata and dark roots at the base.
const forestCliffs: readonly RockLayer[] = [
  { spread: 1, drop: 0, shade: new Color('#6fae3f') },
  { spread: 1.016, drop: .13, shade: new Color('#5a9634') },
  { spread: 1.006, drop: .3, shade: new Color('#8a6a48') },
  { spread: 1.008, drop: .55, shade: new Color('#a07c55') },
  { spread: .992, drop: .84, shade: new Color('#7c5c40') },
  { spread: .986, drop: 1.14, shade: new Color('#94714f') },
  { spread: .972, drop: 1.44, shade: new Color('#6e5038') },
  { spread: .954, drop: 1.76, shade: new Color('#836247') },
  { spread: .92, drop: 2.1, shade: new Color('#5c4231') },
  { spread: .874, drop: 2.48, shade: new Color('#4d382b') },
  { spread: .78, drop: 2.86, shade: new Color('#3e2e25') },
  { spread: .62, drop: 3.24, shade: new Color('#30241e') },
];
// Tết festival isle: an autumn-orange grass lip over warm grey-brown rock strata.
const tetCliffs: readonly RockLayer[] = [
  { spread: 1, drop: 0, shade: new Color('#c86630') },
  { spread: 1.016, drop: .12, shade: new Color('#a84c28') },
  { spread: 1.006, drop: .28, shade: new Color('#9a7a62') },
  { spread: 1.01, drop: .52, shade: new Color('#ae8c70') },
  { spread: .994, drop: .82, shade: new Color('#866954') },
  { spread: .986, drop: 1.12, shade: new Color('#9c7d64') },
  { spread: .972, drop: 1.44, shade: new Color('#755a48') },
  { spread: .954, drop: 1.76, shade: new Color('#88705c') },
  { spread: .92, drop: 2.1, shade: new Color('#5f4a3d') },
  { spread: .874, drop: 2.48, shade: new Color('#4f3e34') },
  { spread: .78, drop: 2.86, shade: new Color('#40322b') },
  { spread: .62, drop: 3.24, shade: new Color('#332822') },
];
// Dino isle: a thick jungle-grass lip over warm red-brown earth strata, darkest at the root-hung base.
const dinoCliffs: readonly RockLayer[] = [
  { spread: 1, drop: 0, shade: new Color('#5f9a35') },
  { spread: 1.016, drop: .14, shade: new Color('#4a822c') },
  { spread: 1.006, drop: .32, shade: new Color('#8a5e3c') },
  { spread: 1.01, drop: .58, shade: new Color('#a87348') },
  { spread: .994, drop: .88, shade: new Color('#7a4f33') },
  { spread: .986, drop: 1.2, shade: new Color('#9a6843') },
  { spread: .972, drop: 1.52, shade: new Color('#6c452e') },
  { spread: .954, drop: 1.86, shade: new Color('#8a5c3d') },
  { spread: .92, drop: 2.22, shade: new Color('#5a3a28') },
  { spread: .874, drop: 2.62, shade: new Color('#4b3123') },
  { spread: .78, drop: 3.02, shade: new Color('#3d281e') },
  { spread: .62, drop: 3.42, shade: new Color('#2f1f18') },
];
const palettes: Record<IslandStyle, IslandPalette> = {
  dino: { light: new Color('#86b844'), dark: new Color('#4f8a2e'), paleRock: new Color('#b89a72'), pondBed: new Color('#4f7a5e'), cliffs: dinoCliffs, meadow: new Color('#a8c855'), moss: new Color('#3d7028'), wall: new Color('#8a5e3c') },
  tet: { light: new Color('#c26a3a'), dark: new Color('#8f4128'), paleRock: new Color('#b08a6a'), pondBed: new Color('#5f7a62'), cliffs: tetCliffs, meadow: new Color('#d27c3e'), moss: new Color('#7a3020'), wall: new Color('#86644e') },
  canyon: { light: new Color('#e4b281'), dark: new Color('#ba7c56'), paleRock: new Color('#f1c39a'), pondBed: new Color('#955e46'), cliffs: canyonCliffs },
  journey: { light: new Color('#8fbf5a'), dark: new Color('#4f8738'), paleRock: new Color('#c4b393'), pondBed: new Color('#7f8f5c'), cliffs: journeyCliffs, meadow: new Color('#c2c96f'), moss: new Color('#3f7434'), wall: new Color('#8a7a64') },
  ember: { light: new Color('#625b5b'), dark: new Color('#383436'), paleRock: new Color('#5a5354'), pondBed: new Color('#5e2a1c'), cliffs: emberCliffs, meadow: new Color('#5a5352'), moss: new Color('#241f23'), wall: new Color('#2e2a2d') },
  forest: { light: new Color('#86c24c'), dark: new Color('#5c9a3a'), paleRock: new Color('#a99b84'), pondBed: new Color('#5d8a72'), cliffs: forestCliffs, meadow: new Color('#b5d35c'), moss: new Color('#4b8a35') },
  frost: { light: new Color('#f3f7fb'), dark: new Color('#cfdcea'), paleRock: new Color('#e4edf5'), pondBed: new Color('#4f86ad'), cliffs: frostCliffs, meadow: new Color('#ffffff'), moss: new Color('#bcd2e6') },
  dragon: { light: new Color('#82a953'), dark: new Color('#558447'), paleRock: new Color('#a2ad91'), pondBed: new Color('#2b554d'), cliffs: dragonCliffs, meadow: new Color('#a2ad63'), moss: new Color('#3b704b'), wall: new Color('#86837a') },
};

function hash(seed: number) {
  const value = Math.sin(seed * 63.731 + .227) * 39463.719;
  return value - Math.floor(value);
}
const blend = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const smooth = (n: number) => { const t = clamp(n); return t * t * (3 - 2 * t); };

function basinRadius(basin: Basin, angle: number) {
  return basin.radius * (1 + .112 * Math.cos(angle * 3 + basin.yaw) + .083 * Math.sin(angle * 5 - basin.yaw));
}

function basinPoint(basin: Basin, angle: number, t: number): Plane {
  const radius = t * basinRadius(basin, angle);
  const x = Math.cos(angle) * radius, z = Math.sin(angle) * radius * .78;
  return [basin.x + Math.cos(basin.yaw) * x - Math.sin(basin.yaw) * z,
    basin.z + Math.sin(basin.yaw) * x + Math.cos(basin.yaw) * z];
}

function basinDistance(x: number, z: number, basin: Basin) {
  const dx = x - basin.x, dz = z - basin.z;
  const sx = Math.cos(basin.yaw) * dx + Math.sin(basin.yaw) * dz;
  const sz = (-Math.sin(basin.yaw) * dx + Math.cos(basin.yaw) * dz) / .78;
  return Math.hypot(sx, sz) / basinRadius(basin, Math.atan2(sz, sx));
}

function spillwaySite(x: number, z: number, spill: Spillway) {
  let distance = Infinity, level = 0, breadth = spill.width;
  for (let i = 1; i <= spill.rimIndex; i++) {
    const [ax, az] = spill.points[i - 1], [bx, bz] = spill.points[i];
    const dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1));
    const d = Math.hypot(x - ax - t * dx, z - az - t * dz);
    if (d < distance) {
      distance = d;
      level = blend(spill.y[i - 1], spill.y[i], t);
      breadth = spillWidth(spill, i - 1 + t);
    }
  }
  return { distance, level, breadth };
}

function spillWidth(spill: Spillway, index: number) {
  if (index > spill.rimIndex) return spill.width * (1.18 + .045 * (index - spill.rimIndex));
  return spill.width * (.93 + .10 * Math.sin(index / Math.max(1, spill.rimIndex) * 4 + .7));
}

const streamAcross = [-1, -.68, -.34, -.07, .22, .53, .80, 1];

function cliffCurtain(spill: Spillway, terraces: readonly LayoutLayer[], cx: number, cz: number, bias: number) {
  const rim = terraces[0], width = spillWidth(spill, spill.rimIndex);
  const at = (index: number) => (index + rim.length) % rim.length;
  const rimSpan = (a: number, b: number) => Math.hypot(rim[a][0] - rim[b][0], rim[a][2] - rim[b][2]);
  const across = [...streamAcross, 0];
  // A column on each facet edge keeps the sheet from cutting across a corner of the cliff.
  for (const side of [-1, 1]) {
    for (let i = spill.rimSector, travelled = 0; travelled < width;) {
      const next = at(i + side);
      travelled += rimSpan(i, next);
      if (travelled < width) across.push(side * travelled / width);
      i = next;
    }
  }
  across.sort((a, b) => a - b);
  const columns = across.map((coordinate) => {
    const side = coordinate < 0 ? -1 : 1;
    let a = spill.rimSector, b = at(a + side);
    let distance = Math.abs(coordinate) * width;
    while (distance > rimSpan(a, b)) {
      distance -= rimSpan(a, b);
      a = b;
      b = at(b + side);
    }
    return { a, b, t: distance / rimSpan(a, b) };
  });
  const rows = terraces.map((terrace, row): LayoutLayer => columns.map(({ a, b, t }): Point => {
    const x = blend(terrace[a][0], terrace[b][0], t), z = blend(terrace[a][2], terrace[b][2], t);
    const y = row === 0 ? spill.y[spill.rimIndex] + bias : blend(terrace[a][1], terrace[b][1], t);
    const length = Math.hypot(x - cx, z - cz) || 1;
    const clearance = .052;
    return [x + (x - cx) / length * clearance, y, z + (z - cz) / length * clearance];
  }));
  return { across, rows };
}

function faceHeight(x: number, z: number, a: Point, b: Point, c: Point) {
  const du = b[0] - a[0], dv = b[2] - a[2];
  const eu = c[0] - a[0], ev = c[2] - a[2];
  const det = du * ev - dv * eu;
  if (Math.abs(det) < 1e-8) return undefined;
  const u = ((x - a[0]) * ev - (z - a[2]) * eu) / det;
  const v = (du * (z - a[2]) - dv * (x - a[0])) / det;
  if (u < -1e-6 || v < -1e-6 || u + v > 1.000001) return undefined;
  return a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]);
}

function islandCatchment(
  basins: Basin[], outlets: Spillway[], pockets: readonly { x: number; z: number; gap: number }[], lift: Height, style: IslandStyle,
) {
  const canyon = style === 'canyon', dragon = style === 'dragon';
  const inlandSites = canyon ? [...pockets].sort((a, b) => lift(b.x, b.z) - lift(a.x, a.z)) : pockets;
  const sourceSite = inlandSites.find(({ x, z, gap }) => gap > (canyon ? 1.27 : dragon ? 1.35 : 1.47)
    && basins.every((pool) => Math.hypot(pool.x - x, pool.z - z) > pool.radius + 1.4));
  if (!outlets.length) return;
  const source: Basin = sourceSite
    ? { x: sourceSite.x, z: sourceSite.z, radius: Math.min(canyon ? 2.5 : dragon ? 2.42 : 2.18, (sourceSite.gap - .39) * (dragon || canyon ? .92 : .84)),
      yaw: sourceSite.x * .27, waterY: lift(sourceSite.x, sourceSite.z) - (canyon ? .60 : dragon ? .85 : .66) }
    : basins[0];
  const inlets = outlets.map((outlet, index) => {
    const [endX, endZ] = outlet.points[0];
    const dx = endX - source.x, dz = endZ - source.z;
    const span = Math.hypot(dx, dz);
    if (span < .01) return [];
    const steps = Math.max(8, Math.ceil(span / .40));
    return Array.from({ length: steps }, (_, i): Plane => {
      const t = i / steps;
      const bend = Math.sin(t * Math.PI) * (index % 2 ? -.65 : .6) + Math.sin(t * full) * (canyon ? .61 : .38);
      return [blend(source.x, endX, t) - dz / span * bend, blend(source.z, endZ, t) + dx / span * bend];
    });
  });
  if (!canyon) source.waterY = Math.min(source.waterY, ...inlets.flatMap((points) => points.map(([x, z]) => lift(x, z) - (dragon ? .65 : .53))));
  basins.forEach((basin, index) => {
    if (basin !== source) basin.waterY = Math.min(basin.waterY, source.waterY - (canyon ? .86 : .056));
    const outlet = outlets[index], upstream = inlets[index];
    let previousLevel = source.waterY;
    const upstreamLevels = upstream.map(([x, z], i) => {
      const t = i / upstream.length;
      const grade = canyon ? .22 * t + .78 * smooth((t - .48) / .28) : t;
      const height = blend(source.waterY, basin.waterY, grade);
      if (!canyon || i === 0) return height;
      previousLevel = Math.min(previousLevel, height, lift(x, z) - .34);
      return previousLevel;
    });
    if (canyon && basin !== source) basin.waterY = Math.min(basin.waterY, previousLevel - .04);
    // Grade to the pool at the rim and preserve the existing length of the curtain.
    const heightDifference = basin.waterY - outlet.y[0];
    outlets[index] = { ...outlet,
      points: [...upstream, ...outlet.points],
      y: [...upstreamLevels,
        ...outlet.y.map((height) => height + heightDifference)],
      rimIndex: outlet.rimIndex + upstream.length,
    };
  });
  // With no interior gap the first shelf doubles as the source.
  if (!sourceSite) return;
  for (const { x, z, gap } of pockets) {
    if (basins.length >= (style === 'frost' ? 2 : style === 'forest' || style === 'dino' ? 3 : 7)) break;
    const radius = Math.min(1.7, (gap - .45) * .79);
    if (Math.hypot(source.x - x, source.z - z) < source.radius + radius + .4
      || basins.some((pool) => Math.hypot(pool.x - x, pool.z - z) < pool.radius + radius + .62)) continue;
    basins.push({ x, z, radius, yaw: z * .57, waterY: Math.min(lift(x, z) - .50, source.waterY + .17) });
  }
  basins.unshift(source);
}

export function createCanyonLandscape(board: Board, spacing: number, lift: Height, style: IslandStyle = 'canyon'): CanyonLandscape | undefined {
  const palette = palettes[style];
  const cliffLayers = palette.cliffs;
  if (!board.nodes.length) return undefined;
  const xs = board.nodes.map(({ x }) => x * spacing), zs = board.nodes.map(({ y }) => y * spacing);
  const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const cx = (minX + maxX) * .5, cz = (minZ + maxZ) * .5;
  const rx = Math.max(2.2, (maxX - minX) * .5) + 2.73, rz = Math.max(2.2, (maxZ - minZ) * .5) + 2.72;
  const seed = board.seed ?? 0;
  const volcanic = style === 'ember';
  const dragon = style === 'dragon';
  const canyon = style === 'canyon';
  const cliffFalls = style !== 'journey';
  const radialLayers = canyon ? 65 : cliffFalls ? 52 : layers;
  const sectorCount = canyon ? sectors * 2 : sectors;
  // Cloud Canyon and the volcano both climb in stepped plateaus.
  const terraced = canyon || volcanic || style === 'dragon' || style === 'journey' || style === 'tet' || style === 'dino';
  const elevation = terraced ? createCanyonElevation(board, spacing) : undefined;
  const clearance = createBoardClearance(board, spacing);
  const plainHeight = (x: number, z: number) => {
    const away = smooth((clearance(x, z) - .45) / 1.21);
    const texture = .12 * Math.sin(x * .51 + z * .81) + .067 * Math.cos(z * 1.48 - x * 1.3);
    const shelves = canyon ? .08 * Math.sin(x * 1.37 + z * .76) + .054 * Math.cos(x * 1.17 - z * 1.35) : 0;
    return (elevation?.ground(x, z) ?? lift(x, z)) - (terraced ? .30 : .14) + away * (texture + shelves - .15);
  };
  const rimPoint = (angle: number, radius: number): Plane => {
    const taper = 1 + .048 * Math.sin(angle * 3 - 1.3)
      + .025 * Math.cos(angle * 5 + .1) + .018 * Math.sin(angle * 12 + .9)
      + (volcanic ? .024 * Math.sin(angle * 24) + .019 * Math.cos(angle * 19) : 0)
      + (canyon ? .014 * Math.sin(angle * 23 - .6) + .013 * Math.cos(angle * 31) : 0);
    const dim = (n: number) => Math.sign(n) * Math.abs(n) ** .73;
    const dx = rx * dim(Math.cos(angle)), dz = rz * dim(Math.sin(angle));
    const cover = Math.min(((maxX - minX) * .5 + 1.05) / Math.abs(dx), ((maxZ - minZ) * .5 + 1.05) / Math.abs(dz));
    const reach = radius * Math.max(taper, cover);
    return [cx + dx * reach, cz + dz * reach];
  };

  const basins: Basin[] = [], spillways: Spillway[] = [];
  // Start on the camera-facing shelves. A graded outlet carries the lagoon
  // over the cliff, while sampled clearance keeps both water and lips off lanes.
  const outletSectors = canyon ? [38, 52, 33, 57, 44, 29, 62, 24, 18, 12, 7, 1]
    : cliffFalls ? [40, 51, 29, 43, 55, 33, 58, 24, 62, 20] : [40, 44, 36, 47, 52, 33, 55, 59, 27, 19, 8, 4, 1, 63, 23, 12];
  outer: for (const shelf of [.80, .86, .90]) for (const slot of outletSectors) {
    // Linh Son keeps a single cascade: the main river's outlet.
    if (spillways.length === (canyon || style === 'frost' ? 2 : cliffFalls ? 3 : 1)) break outer;
    const sector = canyon ? slot * 2 : slot;
    const angle = sector / sectorCount * full;
    const center = rimPoint(angle, shelf);
    const radius = (spillways.length ? .96 : 1.28) - (shelf - .80) * 3.1;
    if (clearance(...center) < radius * 1.18 + .61
      || basins.some((b) => Math.hypot(b.x - center[0], b.z - center[1]) < radius + b.radius + 1.6)) continue;
    const waterY = plainHeight(...center) - .22;
    const width = canyon ? (spillways.length ? .44 : .58) : cliffFalls ? (spillways.length ? .33 : .57) : .61;
    const direction: Plane = [Math.cos(angle + Math.PI / 2), Math.sin(angle + Math.PI / 2)];
    const points = Array.from({ length: 10 }, (_, i): Plane => {
      const t = i / 9;
      const [x, z] = rimPoint(angle, blend(shelf, cliffFalls ? 1 : 1.025, t));
      const bend = Math.sin(t * Math.PI) * .21;
      return [x + direction[0] * bend, z + direction[1] * bend];
    });
    if (points.some((p) => clearance(...p) < width + .60)) continue;
    const y = points.map((_, i) => waterY - .16 * (i / 9) ** 1.45);
    // Linh Son's cascade extends beyond the rim; the others follow the rock surface.
    for (let k = 1; !cliffFalls && k <= 10; k++) {
      const u = k / 10;
      points.push(rimPoint(angle, 1.025 + .062 * (1 - (1 - u) ** 2.2)));
      y.push(waterY - .16 - 2.5 * u ** 1.7);
    }
    basins.push({ x: center[0], z: center[1], radius, yaw: angle + .62, waterY });
    spillways.push({ points, width, y, rimIndex: 9, rimSector: sector });
  }

  // Smaller carved basins occupy the best open gaps between branches.
  const pockets: { x: number; z: number; gap: number; score: number }[] = [];
  for (let x = minX + .44; x < maxX - .36; x += .62) for (let z = minZ + .44; z < maxZ - .36; z += .62) {
    const gap = clearance(x, z);
    if (gap > (cliffFalls ? 1.21 : 1.48)) {
      const towardCamera = dragon ? -.04 * ((x - cx) / rx + (z - cz) / rz) : 0;
      pockets.push({ x, z, gap, score: Math.min(dragon || canyon ? 3.35 : 2.68, gap) + .15 * hash(x * 9 + z * 13 + seed) + towardCamera });
    }
  }
  pockets.sort((a, b) => b.score - a.score);
  if (cliffFalls) islandCatchment(basins, spillways, pockets, elevation?.ground ?? lift, style);
  for (const { x, z, gap } of cliffFalls ? [] : pockets) {
    if (basins.length >= 1) break;
    const radius = Math.min(1.19, (gap - .69) / 1.19);
    if (basins.some((b) => Math.hypot(b.x - x, b.z - z) < radius + b.radius + .64)) continue;
    basins.push({ x, z, radius, yaw: hash(x * 9 + z * 13 + seed) * full, waterY: plainHeight(x, z) - .22 });
  }

  const main = spillways[0];
  if (main && !cliffFalls) {
    const lagoon = basins[0];
    const interior = pockets.find(({ x, z }) => Math.hypot(x - lagoon.x, z - lagoon.z) > 2.4);
    // On Linh Son the river springs from the foot of Ngu Hanh Son (the five-peak hand).
    const spring = style === 'journey' ? journeySites(board, spacing).find(({ id }) => id === 'five-peaks') : undefined;
    const origin: Plane = spring
      ? (() => {
        const [sx, , sz] = spring.point;
        const away = Math.hypot(lagoon.x - sx, lagoon.z - sz) || 1;
        const offset = Math.min(away * .5, 1.05 * spring.scale);
        return [sx + (lagoon.x - sx) / away * offset, sz + (lagoon.z - sz) / away * offset];
      })()
      : interior ? [interior.x, interior.z] : [cx, cz];
    const dx = lagoon.x - origin[0], dz = lagoon.z - origin[1];
    const span = Math.hypot(dx, dz) || 1;
    const steps = Math.max(8, Math.ceil(span / .47));
    const upstream = Array.from({ length: steps }, (_, i): Plane => {
      const t = i / steps;
      const curve = Math.sin(t * Math.PI) * .67 - Math.sin(t * full) * .42;
      return [blend(origin[0], lagoon.x, t) - dz / span * curve, blend(origin[1], lagoon.z, t) + dx / span * curve];
    });
    const level = Math.min(lagoon.waterY, ...upstream.map(([x, z]) => lift(x, z) - .37));
    const adjustment = level - lagoon.waterY;
    lagoon.waterY = level;
    const first = basins.find((basin, index) => index > 0 && Math.hypot(basin.x - origin[0], basin.z - origin[1]) < .35);
    if (first) first.waterY = level + .058;
    spillways[0] = {
      ...main,
      points: [...upstream, ...main.points],
      y: [...upstream.map((_, i) => level + .062 * (1 - i / steps)), ...main.y.map((value) => value + adjustment)],
      rimIndex: main.rimIndex + upstream.length,
    };
  }

  function surface(x: number, z: number): Surface {
    let y = plainHeight(x, z), wet = 0;
    for (const basin of basins) {
      const d = basinDistance(x, z, basin);
      if (d > 1.37) continue;
      const low = basin.waterY - .21 - .12 * Math.max(0, 1 - d);
      y = Math.min(y, blend(low, y, cliffFalls ? smooth((d - .94) / .32) : smooth((d - .77) / .60)));
      wet = Math.max(wet, 1 - smooth((d - .73) / .60));
    }
    for (const spill of spillways) {
      const { distance, level, breadth } = spillwaySite(x, z, spill);
      // The water needs a little room between terrain vertices, especially on wide boards.
      const d = distance / (breadth + (canyon ? .34 : dragon ? .28 : 0));
      if (d > 1.88) continue;
      y = Math.min(y, blend(level - .22, y, cliffFalls ? smooth((d - .95) / .49) : smooth((d - .91) / .97)));
      wet = Math.max(wet, 1 - smooth((distance / breadth - .79) / 1.09));
    }
    return { x, z, y, wet };
  }

  const radial = Array.from({ length: radialLayers + 1 }, (_, row) => {
    const radius = row / radialLayers;
    return Array.from({ length: sectorCount }, (_, i): Point => {
      const angle = i / sectorCount * full;
      const wobble = row && row < radialLayers ? (hash(row * 191 + i * 19 + seed) - .5) * .013 : 0;
      const [x, z] = rimPoint(angle + wobble, radius + Math.sin(row * 3.89 + i * 1.89) * wobble * .53);
      return [x, surface(x, z).y, z];
    });
  });
  const outline = radial[radialLayers];
  const cliffChannels = cliffFalls ? outline.map(([x, , z]) => {
    return Math.max(0, ...spillways.map((spill) => {
      const i = spill.rimSector;
      const [mouthX, , mouthZ] = outline[i];
      const [prevX, , prevZ] = outline[(i + sectorCount - 1) % sectorCount];
      const [nextX, , nextZ] = outline[(i + 1) % sectorCount];
      const padding = Math.max(Math.hypot(mouthX - prevX, mouthZ - prevZ), Math.hypot(mouthX - nextX, mouthZ - nextZ));
      const fromMouth = Math.hypot(x - mouthX, z - mouthZ);
      return 1 - smooth((fromMouth - spill.width - padding) / .86);
    }));
  }) : undefined;
  const terraces = cliffLayers.map(({ spread, drop }, layer) => outline.map(([x, y, z], i): Point => {
    const column = canyon ? i * .5 : i;
    const stripe = Math.sin(column * .38 + layer * .47) * Math.min(drop * .19, canyon ? .095 : .14);
    const crumble = (hash(column * 2.1 + layer * 77) - .5) * Math.min(drop * .14, canyon ? .033 : .104);
    const basalt = volcanic ? (hash(i * 2.1) - .5) * .044 * Math.min(1, drop * 3) : 0;
    const channel = cliffChannels?.[i] ?? 0;
    // Keep a steep, smooth rock bed under each fall and blend back to the fractured rim on either side.
    const setback = 1 - (drop * .12 + drop ** 2 * .014) / Math.hypot(x - cx, z - cz);
    const pillar = canyon ? (.034 * Math.sin(column * 2.81) + .019 * Math.cos(column * 1.7)) * Math.min(1, drop * 2.6) : 0;
    const reach = blend(spread + crumble + basalt + pillar, setback, channel);
    return [blend(cx, x, reach), y - drop + stripe * (1 - channel), blend(cz, z, reach)];
  }));
  // Query the exact rendered top, so fixtures remain seated on the faceted mesh.
  const patchHeight = (x: number, z: number, row: number, i: number) => {
    const a = radial[row], b = radial[row + 1];
    const j = (i + 1) % sectorCount;
    return faceHeight(x, z, a[i], b[j], b[i]) ?? faceHeight(x, z, a[i], a[j], b[j]);
  };
  const surfaceHeight: Height = (x, z) => {
    const dx = x - cx, dz = z - cz;
    const undo = (value: number) => Math.sign(value) * Math.abs(value) ** (1 / .73);
    const angle = (Math.atan2(undo(dz / rz), undo(dx / rx)) + full) % full;
    const rim = rimPoint(angle, 1);
    const ratio = Math.hypot(dx, dz) / Math.hypot(rim[0] - cx, rim[1] - cz);
    if (ratio > 1.02) return NaN;
    const section = Math.floor(angle / full * sectorCount), band = Math.floor(ratio * radialLayers);
    for (let row = Math.max(0, band - 1); row <= Math.min(radialLayers - 1, band + 1); row++) {
      for (let i = section - 1; i <= section + 1; i++) {
        const y = patchHeight(x, z, row, (i + sectorCount) % sectorCount);
        if (y !== undefined) return y;
      }
    }
    for (let row = 0; row < radialLayers; row++) {
      for (let i = 0; i < sectorCount; i++) {
        const y = patchHeight(x, z, row, i);
        if (y !== undefined) return y;
      }
    }
    return NaN;
  };
  const watercourses = spillways.map((spill, index): Spillway => {
    const points: Plane[] = [], y: number[] = [];
    for (let i = 0; i < spill.rimIndex; i++) {
      const [ax, az] = spill.points[i], [bx, bz] = spill.points[i + 1];
      const segments = Math.ceil(Math.hypot(bx - ax, bz - az) / .14);
      for (let j = 0; j < segments; j++) {
        const t = j / segments;
        const point: Plane = [blend(ax, bx, t), blend(az, bz, t)];
        points.push(point);
        const level = blend(spill.y[i], spill.y[i + 1], t);
        const bed = volcanic ? NaN : surfaceHeight(...point);
        y.push(Number.isFinite(bed) ? Math.max(bed + .031, level) : level);
      }
    }
    const rimIndex = points.length;
    if (cliffFalls) {
      const wall = cliffCurtain(spill, terraces, cx, cz, curtainBias(index));
      const center = wall.across.indexOf(0);
      for (const row of wall.rows) {
        const [x, height, z] = row[center];
        points.push([x, z]);
        y.push(height);
      }
      return { ...spill, points, y, rimIndex, wall };
    }
    return { ...spill, points: [...points, ...spill.points.slice(spill.rimIndex)],
      y: [...y, ...spill.y.slice(spill.rimIndex)], rimIndex };
  });
  return {
    style, palette, outline: canyon ? outline.filter((_, i) => i % 2 === 0) : outline,
    cameraBounds: [...outline, ...terraces[terraces.length - 1], ...watercourses.flatMap(({ points, y }) =>
      points.slice(-3).map(([x, z], i): Point => [x, y[y.length - 3 + i], z]))],
    trackHeight: elevation?.track,
    surfaceHeight, isDry: (x, z) => surface(x, z).wet < .14 && Number.isFinite(surfaceHeight(x, z)),
    surface: radial, terraces, scourAt: (x, z) => surface(x, z).wet, basins, spillways: watercourses,
  };
}

function triangle(batch: Batch, a: Point, b: Point, c: Point, color: Color, bc = color, cc = color) {
  batch.vertices.push(...a, ...b, ...c);
  batch.colors.push(color.r, color.g, color.b, bc.r, bc.g, bc.b, cc.r, cc.g, cc.b);
}

function surfaceGeometry({ surface, terraces, scourAt, palette }: CanyonLandscape) {
  const sectors = surface[0].length;
  const { light: sandLight, dark: sandDark, paleRock, pondBed, cliffs: cliffLayers } = palette;
  const data: Batch = { vertices: [], colors: [] };
  const tint = (point: Point, seed: number) => {
    const [x, , z] = point;
    const grain = .54 + .19 * Math.sin(x * .85 - z * 1.18) + .052 * hash(seed);
    const base = sandDark.clone().lerp(sandLight, grain);
    if (palette.meadow && palette.moss) {
      // Soft sunlit clearings and shaded mossy hollows break up the meadow.
      const sun = smooth((Math.sin(x * .37 + 1.3) * Math.cos(z * .43 - .6) + .25 * Math.sin(x * 1.3 + z * .9)) * 1.6 - .25);
      const shade = smooth((Math.cos(x * .29 - z * .31 + 2.1) + .3 * Math.sin(z * 1.1)) * 1.4 - .55);
      base.lerp(palette.meadow, sun * .55).lerp(palette.moss, shade * .45).multiplyScalar(.94 + .1 * hash(seed * 3));
    }
    return base.lerp(pondBed, scourAt(x, z) * .63);
  };
  // Steep plateau risers read as bare rock instead of grass.
  const rockFace = (p: Point, q: Point, r: Point, colors: [Color, Color, Color], seed: number): [Color, Color, Color] => {
    if (!palette.wall) return colors;
    const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const steep = 1 - Math.abs(ny) / (Math.hypot(nx, ny, nz) || 1);
    const amount = smooth((steep - .22) / .2);
    if (amount <= 0) return colors;
    const stone = palette.wall.clone().multiplyScalar(.8 + .35 * hash(seed * 7.1));
    return colors.map((color) => color.clone().lerp(stone, amount)) as [Color, Color, Color];
  };
  for (let row = 0; row < surface.length - 1; row++) {
    const a = surface[row], b = surface[row + 1];
    for (let i = 0; i < sectors; i++) {
      const j = (i + 1) % sectors;
      const seed = row * 77 + i * 13;
      const c0 = tint(a[i], seed), c1 = tint(b[j], seed + 1), c2 = tint(b[i], seed + 2);
      triangle(data, a[i], b[j], b[i], ...rockFace(a[i], b[j], b[i], [c0, c1, c2], seed));
      if (row > 0) triangle(data, a[i], a[j], b[j], ...rockFace(a[i], a[j], b[j], [c0, tint(a[j], seed + 3), tint(b[j], seed + 4)], seed + 5));
    }
  }
  for (let row = 0; row < terraces.length - 1; row++) {
    const a = terraces[row], b = terraces[row + 1];
    for (let i = 0; i < sectors; i++) {
      const j = (i + 1) % sectors;
      const cover = cliffLayers[row].shade.clone().multiplyScalar(.86 + .23 * hash(i * 13 + row * 89));
      const grit = cliffLayers[row + 1].shade.clone().multiplyScalar(.88 + .22 * hash(i * 21 + row * 29));
      triangle(data, a[i], b[i], b[j], cover, grit, grit);
      triangle(data, a[i], b[j], a[j], cover, grit, cover);
      if (row === 1 && i % 5 === 2) {
        const a1 = [blend(a[i][0], a[j][0], .18), blend(a[i][1], a[j][1], .18), blend(a[i][2], a[j][2], .18)] as Point;
        // Tiny lighter fragments stuck to this band suggest broken sandstone fins.
        const tip: Point = [blend(a[i][0], b[i][0], .37), blend(a[i][1], b[i][1], .37), blend(a[i][2], b[i][2], .37)];
        triangle(data, a1, a[j], tip, paleRock);
      }
    }
  }
  const bottom = terraces[terraces.length - 1];
  const center = bottom.reduce<[number, number, number]>((p, v) =>
    [p[0] + v[0] / sectors, p[1] + v[1] / sectors, p[2] + v[2] / sectors], [0, 0, 0]);
  for (let i = 0; i < sectors; i++) triangle(data, center, bottom[i], bottom[(i + 1) % sectors], cliffLayers.at(-1)!.shade);
  return geometry(data);
}

function curtainBias(curtain: number) {
  return .024 + curtain * .008;
}

function liquids({ basins, spillways, surfaceHeight, style }: CanyonLandscape) {
  const cliffFalls = style !== 'journey';
  const water: Batch = { vertices: [], colors: [] }, falls: Batch = { vertices: [], colors: [] };
  const river: Batch = { vertices: [], colors: [] };
  const flowCoordinates: number[] = [], riverCoordinates: number[] = [];
  const deep = new Color('#117587'), shallow = new Color('#41c6c2');
  const blue = new Color('#1c91a9'), gleam = new Color('#82e4d2'), foam = new Color('#d2fff1');
  for (const [index, basin] of basins.entries()) {
    const rim = (i: number, radius: number, rise = 0): Point => {
      const [x, z] = basinPoint(basin, i * full / 30, radius);
      return [x, basin.waterY + rise, z];
    };
    for (let i = 0; i < 30; i++) {
      const j = i + 1;
      const dark = deep.clone().lerp(blue, .25 + hash(i + index * 17) * .29);
      const shore = shallow.clone().lerp(gleam, .24 + .26 * hash(i * 37));
      triangle(water, [basin.x, basin.waterY, basin.z], rim(j, .61), rim(i, .61), deep, dark, dark);
      triangle(water, rim(i, .61), rim(j, .996), rim(i, .996), dark, shore, shore);
      triangle(water, rim(i, .61), rim(j, .61), rim(j, .996), dark, dark, shore);
      if (!cliffFalls && i % 3 === 0) {
        triangle(water, rim(i, .91, .008), rim(j, .95, .008), rim(i + 2, .89, .008), gleam, foam, shallow);
      }
    }
    for (const i of cliffFalls ? [] : [2, 5, 9, 13, 17, 21, 25, 29]) {
      const angle = i / 30 * full;
      const radius = .35 + .45 * hash(i * 17 + index * 25);
      const [x, z] = basinPoint(basin, angle, radius);
      const w = .04 + .12 * hash(i * 31), y = basin.waterY + .013;
      triangle(water, [x - w, y, z], [x + w * .18, y, z + .039], [x + w, y, z + .013], shallow, gleam, foam);
    }
  }
  for (const [curtain, spill] of spillways.entries()) {
    const across = spill.wall?.across ?? streamAcross;
    const cross = spill.points.map(([x, z], i): LayoutLayer => {
      if (spill.wall && i >= spill.rimIndex) return spill.wall.rows[i - spill.rimIndex];
      const a = spill.points[Math.max(0, i - 1)], b = spill.points[Math.min(spill.points.length - 1, i + 1)];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const sx = (a[1] - b[1]) / length, sz = (b[0] - a[0]) / length;
      return across.map((crop, col): Point => {
        const wave = .016 * Math.sin(i * 2.61 + col * 4.4);
        const span = (crop + wave) * spillWidth(spill, i);
        const px = x + sx * span, pz = z + sz * span;
        const bias = cliffFalls ? curtainBias(curtain) : .013;
        const y = spill.y[i] + (i > spill.rimIndex ? .09 * wave : bias);
        const bed = style !== 'ember' && i < spill.rimIndex ? surfaceHeight(px, pz) : NaN;
        return [px, Number.isFinite(bed) ? Math.max(y, bed + .024) : y, pz];
      });
    });
    const downstream = new Array<number>(cross.length).fill(0);
    const along = new Array<number>(cross.length).fill(0);
    for (let i = 1; i < cross.length; i++) {
      const [x, z] = spill.points[i], [ax, az] = spill.points[i - 1];
      along[i] = along[i - 1] + Math.hypot(x - ax, z - az);
    }
    for (let i = spill.rimIndex + (spill.wall ? 1 : 0); i < cross.length; i++) {
      const [x, z] = spill.points[i], [ax, az] = spill.points[i - 1];
      downstream[i] = downstream[i - 1] + Math.hypot(x - ax, z - az, spill.y[i] - spill.y[i - 1]);
    }
    for (let i = 0; i < cross.length - 1; i++) for (let j = 0; j < across.length - 1; j++) {
      const a = cross[i], b = cross[i + 1];
      const inland = i < spill.rimIndex - (spill.wall ? 0 : 1);
      if (inland) {
        // Smooth tint across the channel only; the shader animates the surface.
        const bank = (t: number) => deep.clone().lerp(shallow, .18 + .62 * t ** 2);
        const l = bank(Math.abs(across[j])), r = bank(Math.abs(across[j + 1]));
        triangle(river, a[j], b[j + 1], b[j], l, r, l);
        triangle(river, a[j], a[j + 1], b[j + 1], l, r, r);
        const left = across[j], right = across[j + 1], start = along[i], end = along[i + 1];
        riverCoordinates.push(left, start, curtain, right, end, curtain, left, end, curtain,
          left, start, curtain, right, start, curtain, right, end, curtain);
        continue;
      }
      const tint = inland ? deep.clone().lerp(shallow, j === 0 || j === 6 ? .63 : .21 + .12 * hash(j))
        : j === 1 || j === 4 || j === 6 ? foam.clone().lerp(gleam, .36) : blue.clone().lerp(shallow, .60);
      const edge = inland ? blue.clone().lerp(shallow, .15 + .35 * hash(i * 71 + j * 14))
        : shallow.clone().lerp(gleam, .25 + .5 * hash(i * 71 + j * 14));
      const target = inland ? water : falls;
      triangle(target, a[j], b[j + 1], b[j], tint, edge, edge);
      triangle(target, a[j], a[j + 1], b[j + 1], tint, edge, edge);
      if (!inland) {
        const left = across[j], right = across[j + 1];
        const start = downstream[i], end = downstream[i + 1];
        const total = downstream[downstream.length - 1] || 1, ps = start / total, pe = end / total;
        flowCoordinates.push(left, start, curtain, ps, right, end, curtain, pe, left, end, curtain, pe,
          left, start, curtain, ps, right, start, curtain, ps, right, end, curtain, pe);
      }
    }
  }
  const curtains = geometry(falls);
  curtains.setAttribute('flowCoordinate', new Float32BufferAttribute(flowCoordinates, 4));
  const pondCurrents = style === 'canyon' ? basins.map((basin): Plane => {
    let nearest = Infinity, heading: Plane = [0, -1];
    for (const spill of spillways) for (let i = 0; i < spill.rimIndex; i++) {
      const [x, z] = spill.points[i];
      const distance = Math.hypot(x - basin.x, z - basin.z);
      if (distance >= nearest) continue;
      const [ax, az] = spill.points[Math.max(0, i - 3)];
      const [bx, bz] = spill.points[Math.min(spill.rimIndex, i + 3)];
      const length = Math.hypot(bx - ax, bz - az);
      if (length < .01) continue;
      nearest = distance;
      heading = [(bx - ax) / length, (bz - az) / length];
    }
    return heading;
  }) : undefined;
  // Third component: normalised distance to the nearest basin (1 = rim), so the river
  // and the ponds share one colour/noise field and blend without a seam.
  const addFlowCoordinates = (mesh: BufferGeometry, vertices: number[], coords: number[]) => {
    const current: number[] = [];
    for (let v = 0; v < vertices.length / 3; v++) {
      const x = vertices[v * 3], z = vertices[v * 3 + 2];
      let nearest = 9, basinIndex = 0;
      for (const [index, basin] of basins.entries()) {
        const distance = basinDistance(x, z, basin);
        if (distance >= nearest) continue;
        nearest = distance;
        basinIndex = index;
      }
      coords[v * 3 + 2] = nearest;
      if (pondCurrents) {
        const [dx, dz] = pondCurrents[basinIndex] ?? [0, -1];
        current.push(x * dz - z * dx, x * dx + z * dz);
      }
    }
    mesh.setAttribute('flowCoordinate', new Float32BufferAttribute(coords, 3));
    if (pondCurrents) mesh.setAttribute('pondCurrent', new Float32BufferAttribute(current, 2));
  };
  const stream = geometry(river);
  addFlowCoordinates(stream, river.vertices, riverCoordinates);
  const pools = geometry(water);
  addFlowCoordinates(pools, water.vertices, new Array(water.vertices.length).fill(0));
  return { water: pools, falls: curtains, stream };
}

function geometry(batch: Batch) {
  const mesh = new BufferGeometry();
  mesh.setAttribute('position', new Float32BufferAttribute(batch.vertices, 3));
  mesh.setAttribute('color', new Float32BufferAttribute(batch.colors, 3));
  mesh.computeVertexNormals();
  return mesh;
}

const noiseGlsl = /* glsl */ `
  float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
               mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int k = 0; k < 4; k++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
    return v;
  }
`;

function shadeSandstone(shader: Parameters<MeshStandardMaterial['onBeforeCompile']>[0]) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vRockPosition;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRockPosition = position;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\nvarying vec3 vRockPosition;\n${noiseGlsl}`)
    .replace('#include <color_fragment>', /* glsl */ `
      #include <color_fragment>
      vec3 rockNormal = normalize(cross(dFdx(vRockPosition), dFdy(vRockPosition)));
      float topRock = smoothstep(0.51, 0.90, abs(rockNormal.y));
      vec2 p = vRockPosition.xz;
      vec2 grid = p * 1.62 + vec2(noise(p * 3.1), noise(p * 2.7 + 4.0)) * 0.17;
      vec2 tile = floor(grid);
      float first = 3.0, second = 3.0;
      for (int ix = -1; ix <= 1; ix++) for (int iz = -1; iz <= 1; iz++) {
        vec2 cell = vec2(float(ix), float(iz));
        vec2 key = tile + cell;
        vec2 center = cell + vec2(hash21(key), hash21(key + 12.8)) * 0.72 + 0.14;
        float distanceToCenter = length(center - fract(grid));
        second = min(second, max(first, distanceToCenter));
        first = min(first, distanceToCenter);
      }
      float gap = second - first;
      float crack = (1.0 - smoothstep(0.032, 0.080 + fwidth(gap), gap)) * (0.36 + 0.52 * noise(p * 1.9));
      float bands = sin(vRockPosition.y * 11.0 + noise(p * 1.7) * 1.3);
      float seam = smoothstep(0.48, 0.86, bands);
      vec3 cliffBedding = mix(vec3(0.78, 0.42, 0.29), vec3(1.07, 0.94, 0.78), seam);
      diffuseColor.rgb *= mix(cliffBedding, vec3(1.0 - crack * 0.21), topRock);
    `);
}

function waterfallMaterial(style: IslandStyle) {
  const dragon = style === 'dragon', canyon = style === 'canyon';
  return new ShaderMaterial({
    uniforms: { uFlowTime: { value: 0 } },
    vertexColors: true,
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec4 flowCoordinate;
      varying vec4 vFlow;
      varying vec3 vTint;

      void main() {
        vFlow = flowCoordinate;
        vTint = color;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFlowTime;
      varying vec4 vFlow;
      varying vec3 vTint;
      ${noiseGlsl}

      void main() {
        float across = vFlow.x;
        float y = vFlow.y;
        // Same palette and scroll speed as the river at the lip, then the water accelerates.
        float s = y + 0.45 * y * y;
        float t = uFlowTime;
        float lip = 1.0 - smoothstep(0.0, 0.55, y);
        vec2 rp = vec2(across * 1.4, s * 2.2 - t * 0.85);
        float riverA = fbm(rp);
        float streak = fbm(vec2(across * 7.0, s * 1.2 - t * 1.1));
        float a = mix(streak, riverA, lip);
        vec3 deep = ${style === 'forest' ? 'vec3(0.050, 0.330, 0.470)' : style === 'frost' ? 'vec3(0.090, 0.380, 0.560)' : dragon ? 'vec3(0.035, 0.290, 0.370)' : canyon ? 'vec3(0.035, 0.260, 0.250)' : 'vec3(0.020, 0.200, 0.245)'};
        vec3 shallow = ${style === 'forest' ? 'vec3(0.300, 0.740, 0.860)' : style === 'frost' ? 'vec3(0.420, 0.820, 0.930)' : dragon ? 'vec3(0.180, 0.650, 0.710)' : canyon ? 'vec3(0.110, 0.610, 0.520)' : 'vec3(0.060, 0.560, 0.540)'};
        vec3 col = mix(deep, shallow, 0.15 + 0.7 * across * across) * (0.86 + 0.26 * a);
        // Keep the river's turquoise; only thin streaks of foam, no pale sheet.
        float white = smoothstep(0.3, 2.4, y) * smoothstep(0.55, 0.85, streak);
        float rim = smoothstep(0.85, 1.0, abs(across));
        col = mix(col, vec3(0.70, 0.96, 0.93), clamp(white * ${dragon ? '0.72' : canyon ? '0.90' : '0.45'} + rim * 0.2, 0.0, 1.0));
        ${canyon ? 'col = mix(col, vec3(0.63, 0.88, 0.83), smoothstep(0.31, 0.72, streak) * (1.0 - lip * 0.7) * 0.55);' : ''}
        float progress = vFlow.w;
        // The tail breaks up into mist instead of ending on a hard edge.
        float mist = fbm(vec2(across * 3.0, s * 1.5 - t * 0.9));
        col = mix(col, vec3(0.82, 0.97, 0.98), smoothstep(0.6, 1.0, progress) * 0.5);
        float alpha = (1.0 - smoothstep(0.62, 1.0, progress + (mist - 0.5) * 0.35)) * (1.0 - 0.3 * smoothstep(0.9, 1.0, abs(across)));
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}


function waterMaterial(overlay: boolean, style: IslandStyle) {
  const dragon = style === 'dragon', canyon = style === 'canyon';
  const canyonRiver = canyon && overlay;
  // Project both meshes through the same pond field until the river clears the basin lip.
  const pondBlend = canyonRiver ? '1.0 - smoothstep(1.0, 1.24, d)'
    : canyon ? '1.0' : '1.0 - smoothstep(0.78, 1.04, d)';
  return new ShaderMaterial({
    uniforms: { uFlowTime: { value: 0 } },
    side: DoubleSide,
    polygonOffset: overlay,
    polygonOffsetFactor: overlay ? -2 : 0,
    polygonOffsetUnits: overlay ? -2 : 0,
    vertexShader: /* glsl */ `
      attribute vec3 flowCoordinate;
      varying vec3 vFlow;
      varying vec2 vWorld;
      ${canyon ? 'attribute vec2 pondCurrent; varying vec2 vPondCurrent;' : ''}
      ${canyonRiver ? 'varying float vHeight;' : ''}
      void main() {
        vFlow = flowCoordinate;
        vWorld = position.xz;
        ${canyon ? 'vPondCurrent = pondCurrent;' : ''}
        ${canyonRiver ? 'vHeight = position.y;' : ''}
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFlowTime;
      varying vec3 vFlow;
      varying vec2 vWorld;
      ${canyon ? 'varying vec2 vPondCurrent;' : ''}
      ${canyonRiver ? 'varying float vHeight;' : ''}
      ${noiseGlsl}
      void main() {
        float t = uFlowTime;
        float across = vFlow.x;
        float d = vFlow.z;
        float inside = ${pondBlend};
        float shore = mix(across * across, smoothstep(0.42, 1.0, d), inside);
        // The same directional ripples continue from each pond into the adjoining river.
        vec2 pw = vWorld * 2.4;
        ${canyon ? /* glsl */ `
          vec2 drift = vec2(vPondCurrent.x, vPondCurrent.y - t * 0.55);
          float pondA = fbm(drift * vec2(3.7, 2.3));
          float pondB = fbm(drift * vec2(6.1, 3.6) + pondA);
        ` : /* glsl */ `
          float pondA = fbm(pw + vec2(t * 0.12, t * 0.08));
          float pondB = fbm(pw * 1.7 - vec2(t * 0.09, t * 0.14) + pondA);
        `}
        vec2 rp = vec2(across * 1.4, vFlow.y * 2.2 - t * 0.85);
        float riverA = fbm(rp);
        float riverB = fbm(vec2(across * 2.3 - 4.0, vFlow.y * 3.6 - t * 1.35) + riverA * 0.8);
        float a = mix(riverA, pondA, inside);
        float b = mix(riverB, pondB, inside);
        vec3 deep = ${dragon ? 'vec3(0.018, 0.210, 0.285)' : canyon ? 'vec3(0.023, 0.245, 0.220)' : 'vec3(0.020, 0.200, 0.245)'};
        vec3 shallow = ${dragon ? 'vec3(0.038, 0.495, 0.505)' : canyon ? 'vec3(0.085, 0.560, 0.460)' : 'vec3(0.060, 0.560, 0.540)'};
        vec3 col = mix(deep, shallow, 0.15 + 0.7 * shore) * (0.86 + 0.26 * a);
        float glint = smoothstep(0.58, 0.82, b) * (1.0 - 0.6 * shore);
        col = mix(col, vec3(0.55, 0.92, 0.88), glint * 0.45);
        ${dragon ? /* glsl */ `
          float currentLine = 1.0 - smoothstep(0.026, 0.075, abs(b - 0.53));
          col = mix(col, vec3(0.12, 0.62, 0.69), currentLine * 0.32);
        ` : ''}
        ${canyon ? /* glsl */ `
          float ripple = sin(drift.y * 13.0 + pondA * 4.1 + sin(drift.x * 5.4) * 0.53);
          float crests = smoothstep(0.57, 0.96, ripple) * smoothstep(0.21, 0.57, pondB);
          float reflections = crests * (0.54 + 0.46 * pondA);
          float inland = 1.0 - 0.26 * smoothstep(0.66, 1.0, d);
          col *= 1.0 - 0.17 * smoothstep(0.0, 0.85, -ripple) * inside;
          col = mix(col, vec3(0.42, 0.89, 0.81), reflections * inland * inside * 0.74);
        ` : ''}
        ${canyonRiver ? /* glsl */ `
          vec3 waterPoint = vec3(vWorld.x, vHeight, vWorld.y);
          vec3 normal = normalize(cross(dFdx(waterPoint), dFdy(waterPoint)));
          float eddy = 1.0 - smoothstep(0.06, 0.13, abs(b - 0.48));
          float rapid = (1.0 - smoothstep(0.63, 0.96, abs(normal.y))) * eddy;
          col = mix(col, vec3(0.70, 0.95, 0.86), rapid * 0.65);
        ` : ''}
        float foam = smoothstep(0.80, 1.0, shore) * (0.5 + 0.5 * fbm(pw * 3.0 + vec2(0.0, -t * 0.4)));
        col = mix(col, vec3(0.86, 1.0, 0.97), foam * 0.55);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function lavaMaterial(curtain: boolean, overlay = false) {
  return new ShaderMaterial({
    uniforms: { uFlowTime: { value: 0 } },
    side: DoubleSide,
    transparent: curtain,
    depthWrite: !curtain,
    toneMapped: false,
    polygonOffset: overlay,
    polygonOffsetFactor: overlay ? -2 : 0,
    polygonOffsetUnits: overlay ? -2 : 0,
    vertexShader: /* glsl */ `
      attribute ${curtain ? 'vec4' : 'vec3'} flowCoordinate;
      varying vec4 vFlow;
      varying vec2 vWorld;
      void main() {
        vFlow = ${curtain ? 'flowCoordinate' : 'vec4(flowCoordinate, 0.0)'};
        vWorld = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFlowTime;
      varying vec4 vFlow;
      varying vec2 vWorld;
      ${noiseGlsl}
      float lavaField(vec2 point) {
        float curl = fbm(point * 1.3);
        return fbm(point * 2.25 + vec2(curl * 1.9, curl * 2.8));
      }
      void main() {
        float t = uFlowTime * 0.54;
        float across = vFlow.x;
        float y = vFlow.y;
        vec2 pool = vWorld * 1.7 + vec2(t * 0.16, -t * 0.09);
        vec2 stream = vec2(across * 1.9, y * 1.45 - t * 0.74);
        ${curtain ? /* glsl */ `
          stream.y -= y * y * 0.27 + t * 0.36;
          float lava = lavaField(vec2(stream.x * 2.7, stream.y * 0.73));
        ` : overlay ? /* glsl */ `
          float lake = 1.0 - smoothstep(0.77, 1.06, vFlow.z);
          float lava = mix(lavaField(stream), lavaField(pool), lake);
          float bank = mix(smoothstep(0.69, 1.0, abs(across)), smoothstep(0.63, 1.0, vFlow.z), lake);
        ` : /* glsl */ `
          float lava = lavaField(pool);
          float bank = smoothstep(0.63, 1.0, vFlow.z);
        `}
        float seams = 1.0 - smoothstep(0.025, 0.115, abs(lava - 0.49));
        float hot = smoothstep(0.37, 0.64, lava);
        vec3 crust = vec3(0.46, 0.025, 0.003);
        vec3 molten = vec3(1.0, 0.18, 0.005);
        vec3 liquidGold = vec3(1.0, 0.64, 0.065);
        vec3 color = mix(crust, molten, 0.34 + hot * 0.66);
        color = mix(color, liquidGold, seams * 0.81 + hot * 0.13);
        ${curtain ? /* glsl */ `
          float bands = smoothstep(0.36, 0.58, fbm(vec2(across * 8.1, stream.y * 0.48)));
          color = mix(color, liquidGold, bands * 0.68);
          float alpha = (1.0 - smoothstep(0.80, 1.02, vFlow.w + (lava - 0.5) * 0.23))
            * (1.0 - 0.26 * smoothstep(0.8, 1.0, abs(across)));
        ` : /* glsl */ `
          color = mix(color, crust, bank * 0.49);
          float alpha = 1.0;
        `}
        gl_FragColor = vec4(color, alpha);
        #include <colorspace_fragment>
      }
    `,
  });
}

export function CanyonIsland({ landscape, animate }: { landscape: CanyonLandscape; animate: boolean }) {
  const land = useMemo(() => surfaceGeometry(landscape), [landscape]);
  const { water, falls, stream } = useMemo(() => liquids(landscape), [landscape]);
  const { style } = landscape;
  const volcanic = style === 'ember', dragon = style === 'dragon';
  const curtain = useMemo(() => volcanic ? lavaMaterial(true) : waterfallMaterial(style), [volcanic, style]);
  const current = useMemo(() => volcanic ? lavaMaterial(false, true) : waterMaterial(true, style), [volcanic, style]);
  const pond = useMemo(() => volcanic ? lavaMaterial(false) : waterMaterial(false, style), [volcanic, style]);
  useEffect(() => () => { land.dispose(); water.dispose(); falls.dispose(); stream.dispose(); }, [land, water, falls, stream]);
  useEffect(() => () => { curtain.dispose(); current.dispose(); pond.dispose(); }, [curtain, current, pond]);
  useFrame((_, delta) => {
    if (!animate) return;
    const step = Math.min(delta, .085);
    for (const material of [curtain, current, pond]) material.uniforms.uFlowTime.value += step;
  });
  return <>
    <mesh name={volcanic ? "ember-island" : dragon ? "dragon-island" : style === 'frost' ? "frost-island" : style === 'forest' ? "forest-island" : "canyon-island"} geometry={land} receiveShadow>
      <meshStandardMaterial key={style} vertexColors side={DoubleSide} roughness={.91}
        onBeforeCompile={style === 'canyon' ? shadeSandstone : undefined} />
    </mesh>
    <mesh name={volcanic ? "ember-lava-pools" : dragon ? "dragon-lotus-lakes" : "canyon-water"} geometry={water} material={pond} />
    <mesh name={volcanic ? "ember-lava-channels" : dragon ? "dragon-river" : "canyon-river"} geometry={stream} material={current} />
    <mesh name={volcanic ? "ember-lava-falls" : dragon ? "dragon-waterfalls" : "canyon-waterfalls"} geometry={falls} material={curtain} />
  </>;
}
