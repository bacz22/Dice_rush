import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, ShaderMaterial } from 'three';
import type { Board } from '@dice-rush/shared-types';
import { createBoardClearance } from './forest-world';
import { journeySites } from './journey-sites';

type Point = readonly [number, number, number];
type Plane = readonly [number, number];
type Height = (x: number, z: number) => number;
type RockLayer = { spread: number; drop: number; shade: Color };
type Basin = { x: number; z: number; radius: number; yaw: number; waterY: number };
type Spillway = { points: readonly Plane[]; y: readonly number[]; width: number; rimIndex: number };
type LayoutLayer = readonly Point[];
type Batch = { vertices: number[]; colors: number[] };
type Surface = { x: number; z: number; y: number; wet: number };

export type IslandStyle = 'canyon' | 'journey';
type IslandPalette = { light: Color; dark: Color; paleRock: Color; pondBed: Color; cliffs: readonly RockLayer[]; meadow?: Color; moss?: Color };

export type CanyonLandscape = {
  style: IslandStyle;
  palette: IslandPalette;
  outline: LayoutLayer;
  cameraBounds: LayoutLayer;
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
  { spread: 1, drop: 0, shade: new Color('#bd7952') },
  { spread: 1.017, drop: .27, shade: new Color('#b77350') },
  { spread: .997, drop: .49, shade: new Color('#804439') },
  { spread: 1.001, drop: .64, shade: new Color('#e2a074') },
  { spread: .986, drop: .86, shade: new Color('#96513a') },
  { spread: .982, drop: 1.25, shade: new Color('#ac6044') },
  { spread: .965, drop: 1.35, shade: new Color('#783b38') },
  { spread: .964, drop: 1.57, shade: new Color('#bc7450') },
  { spread: .933, drop: 1.88, shade: new Color('#834339') },
  { spread: .891, drop: 2.25, shade: new Color('#653137') },
  { spread: .799, drop: 2.57, shade: new Color('#4c3037') },
  { spread: .602, drop: 2.85, shade: new Color('#352938') },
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
const palettes: Record<IslandStyle, IslandPalette> = {
  canyon: { light: new Color('#d4a074'), dark: new Color('#a7613e'), paleRock: new Color('#dfae78'), pondBed: new Color('#957456'), cliffs: canyonCliffs },
  journey: { light: new Color('#8fbf5a'), dark: new Color('#4f8738'), paleRock: new Color('#c4b393'), pondBed: new Color('#7f8f5c'), cliffs: journeyCliffs, meadow: new Color('#c2c96f'), moss: new Color('#3f7434') },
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

export function createCanyonLandscape(board: Board, spacing: number, lift: Height, style: IslandStyle = 'canyon'): CanyonLandscape | undefined {
  const palette = palettes[style];
  const cliffLayers = palette.cliffs;
  if (!board.nodes.length) return undefined;
  const xs = board.nodes.map(({ x }) => x * spacing), zs = board.nodes.map(({ y }) => y * spacing);
  const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const cx = (minX + maxX) * .5, cz = (minZ + maxZ) * .5;
  const rx = Math.max(2.2, (maxX - minX) * .5) + 2.73, rz = Math.max(2.2, (maxZ - minZ) * .5) + 2.72;
  const seed = board.seed ?? 0;
  const clearance = createBoardClearance(board, spacing);
  const plainHeight = (x: number, z: number) => {
    const away = smooth((clearance(x, z) - .45) / 1.21);
    const texture = .12 * Math.sin(x * .51 + z * .81) + .067 * Math.cos(z * 1.48 - x * 1.3);
    return lift(x, z) - .14 + away * (texture - .15);
  };
  const rimPoint = (angle: number, radius: number): Plane => {
    const taper = 1 + .048 * Math.sin(angle * 3 - 1.3)
      + .025 * Math.cos(angle * 5 + .1) + .018 * Math.sin(angle * 12 + .9);
    const dim = (n: number) => Math.sign(n) * Math.abs(n) ** .73;
    const dx = rx * dim(Math.cos(angle)), dz = rz * dim(Math.sin(angle));
    const cover = Math.min(((maxX - minX) * .5 + 1.05) / Math.abs(dx), ((maxZ - minZ) * .5 + 1.05) / Math.abs(dz));
    const reach = radius * Math.max(taper, cover);
    return [cx + dx * reach, cz + dz * reach];
  };

  const basins: Basin[] = [], spillways: Spillway[] = [];
  // Start on the camera-facing shelves. A graded outlet carries the lagoon
  // over the cliff, while sampled clearance keeps both water and lips off lanes.
  outer: for (const shelf of [.80, .86, .90]) for (const sector of [40, 44, 36, 47, 52, 33, 55, 59, 27, 19, 8, 4, 1, 63, 23, 12]) {
    // Linh Son keeps a single cascade: the main river's outlet.
    if (spillways.length === (style === 'journey' ? 1 : 2)) break outer;
    const angle = sector / sectors * full;
    const center = rimPoint(angle, shelf);
    const radius = (spillways.length ? .96 : 1.28) - (shelf - .80) * 3.1;
    if (clearance(...center) < radius * 1.18 + .61
      || basins.some((b) => Math.hypot(b.x - center[0], b.z - center[1]) < radius + b.radius + 1.6)) continue;
    const waterY = plainHeight(...center) - .22;
    const width = spillways.length ? .30 : .61;
    const direction: Plane = [Math.cos(angle + Math.PI / 2), Math.sin(angle + Math.PI / 2)];
    const points = Array.from({ length: 10 }, (_, i): Plane => {
      const t = i / 9;
      const [x, z] = rimPoint(angle, blend(shelf, 1.025, t));
      const bend = Math.sin(t * Math.PI) * .21;
      return [x + direction[0] * bend, z + direction[1] * bend];
    });
    if (points.some((p) => clearance(...p) < width + .60)) continue;
    const y = points.map((_, i) => waterY - .16 * (i / 9) ** 1.45);
    // Smooth ballistic curtain: water arcs out past the lip, then drops ever faster.
    for (let k = 1; k <= 10; k++) {
      const u = k / 10;
      points.push(rimPoint(angle, 1.025 + .062 * (1 - (1 - u) ** 2.2)));
      y.push(waterY - .16 - 2.5 * u ** 1.7);
    }
    basins.push({ x: center[0], z: center[1], radius, yaw: angle + .62, waterY });
    spillways.push({ points, width, y, rimIndex: 9 });
  }

  // Smaller carved basins occupy the best open gaps between branches.
  const pockets: { x: number; z: number; gap: number; score: number }[] = [];
  for (let x = minX + .44; x < maxX - .36; x += .62) for (let z = minZ + .44; z < maxZ - .36; z += .62) {
    const gap = clearance(x, z);
    if (gap > 1.48) pockets.push({ x, z, gap, score: Math.min(2.68, gap) + .15 * hash(x * 9 + z * 13 + seed) });
  }
  pockets.sort((a, b) => b.score - a.score);
  for (const { x, z, gap } of pockets) {
    if (basins.length >= (style === 'journey' ? 1 : 4)) break;
    const radius = Math.min(1.19, (gap - .69) / 1.19);
    if (basins.some((b) => Math.hypot(b.x - x, b.z - z) < radius + b.radius + .64)) continue;
    basins.push({ x, z, radius, yaw: hash(x * 9 + z * 13 + seed) * full, waterY: plainHeight(x, z) - .22 });
  }

  const main = spillways[0];
  if (main) {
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
      y = Math.min(y, blend(low, y, smooth((d - .77) / .60)));
      wet = Math.max(wet, 1 - smooth((d - .73) / .60));
    }
    for (const spill of spillways) {
      const { distance, level, breadth } = spillwaySite(x, z, spill);
      const d = distance / breadth;
      if (d > 1.88) continue;
      y = Math.min(y, blend(level - .22, y, smooth((d - .91) / .97)));
      wet = Math.max(wet, 1 - smooth((d - .79) / 1.09));
    }
    return { x, z, y, wet };
  }

  const radial = Array.from({ length: layers + 1 }, (_, row) => {
    const radius = row / layers;
    return Array.from({ length: sectors }, (_, i): Point => {
      const angle = i / sectors * full;
      const wobble = row && row < layers ? (hash(row * 191 + i * 19 + seed) - .5) * .013 : 0;
      const [x, z] = rimPoint(angle + wobble, radius + Math.sin(row * 3.89 + i * 1.89) * wobble * .53);
      return [x, surface(x, z).y, z];
    });
  });
  const outline = radial[layers];
  const terraces = cliffLayers.map(({ spread, drop }, layer) => outline.map(([x, y, z], i): Point => {
    const stripe = Math.sin(i * .38 + layer * .47) * Math.min(drop * .19, .14);
    const crumble = (hash(i * 2.1 + layer * 77) - .5) * Math.min(drop * .14, .104);
    return [blend(cx, x, spread + crumble), y - drop + stripe, blend(cz, z, spread + crumble)];
  }));
  // Query the exact rendered top, so fixtures remain seated on the faceted mesh.
  const patchHeight = (x: number, z: number, row: number, i: number) => {
    const a = radial[row], b = radial[row + 1];
    const j = (i + 1) % sectors;
    return faceHeight(x, z, a[i], b[j], b[i]) ?? faceHeight(x, z, a[i], a[j], b[j]);
  };
  const surfaceHeight: Height = (x, z) => {
    const dx = x - cx, dz = z - cz;
    const undo = (value: number) => Math.sign(value) * Math.abs(value) ** (1 / .73);
    const angle = (Math.atan2(undo(dz / rz), undo(dx / rx)) + full) % full;
    const rim = rimPoint(angle, 1);
    const ratio = Math.hypot(dx, dz) / Math.hypot(rim[0] - cx, rim[1] - cz);
    if (ratio > 1.02) return NaN;
    const section = Math.floor(angle / full * sectors), band = Math.floor(ratio * layers);
    for (let row = Math.max(0, band - 1); row <= Math.min(layers - 1, band + 1); row++) {
      for (let i = section - 1; i <= section + 1; i++) {
        const y = patchHeight(x, z, row, (i + sectors) % sectors);
        if (y !== undefined) return y;
      }
    }
    for (let row = 0; row < layers; row++) {
      for (let i = 0; i < sectors; i++) {
        const y = patchHeight(x, z, row, i);
        if (y !== undefined) return y;
      }
    }
    return NaN;
  };
  const watercourses = spillways.map((spill): Spillway => {
    const points: Plane[] = [], y: number[] = [];
    for (let i = 0; i < spill.rimIndex; i++) {
      const [ax, az] = spill.points[i], [bx, bz] = spill.points[i + 1];
      const segments = Math.ceil(Math.hypot(bx - ax, bz - az) / .14);
      for (let j = 0; j < segments; j++) {
        const t = j / segments;
        const point: Plane = [blend(ax, bx, t), blend(az, bz, t)];
        const bed = surfaceHeight(...point);
        points.push(point);
        const level = blend(spill.y[i], spill.y[i + 1], t);
        y.push(Number.isFinite(bed) ? Math.max(bed + .031, level) : level);
      }
    }
    const rimIndex = points.length;
    return { width: spill.width, points: [...points, ...spill.points.slice(spill.rimIndex)],
      y: [...y, ...spill.y.slice(spill.rimIndex)], rimIndex };
  });
  return {
    style, palette, outline, cameraBounds: [...outline, ...terraces[terraces.length - 1], ...watercourses.flatMap(({ points, y }) =>
      points.slice(-3).map(([x, z], i): Point => [x, y[y.length - 3 + i], z]))],
    surfaceHeight, isDry: (x, z) => surface(x, z).wet < .14 && Number.isFinite(surfaceHeight(x, z)),
    surface: radial, terraces, scourAt: (x, z) => surface(x, z).wet, basins, spillways: watercourses,
  };
}

function triangle(batch: Batch, a: Point, b: Point, c: Point, color: Color, bc = color, cc = color) {
  batch.vertices.push(...a, ...b, ...c);
  batch.colors.push(color.r, color.g, color.b, bc.r, bc.g, bc.b, cc.r, cc.g, cc.b);
}

function surfaceGeometry({ surface, terraces, scourAt, palette }: CanyonLandscape) {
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
  for (let row = 0; row < surface.length - 1; row++) {
    const a = surface[row], b = surface[row + 1];
    for (let i = 0; i < sectors; i++) {
      const j = (i + 1) % sectors;
      const seed = row * 77 + i * 13;
      const c0 = tint(a[i], seed), c1 = tint(b[j], seed + 1), c2 = tint(b[i], seed + 2);
      triangle(data, a[i], b[j], b[i], c0, c1, c2);
      if (row > 0) triangle(data, a[i], a[j], b[j], c0, tint(a[j], seed + 3), tint(b[j], seed + 4));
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

function liquids({ basins, spillways, surfaceHeight }: CanyonLandscape) {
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
      if (i % 3 === 0) {
        triangle(water, rim(i, .91, .008), rim(j, .95, .008), rim(i + 2, .89, .008), gleam, foam, shallow);
      }
    }
    for (const i of [2, 5, 9, 13, 17, 21, 25, 29]) {
      const angle = i / 30 * full;
      const radius = .35 + .45 * hash(i * 17 + index * 25);
      const [x, z] = basinPoint(basin, angle, radius);
      const w = .04 + .12 * hash(i * 31), y = basin.waterY + .013;
      triangle(water, [x - w, y, z], [x + w * .18, y, z + .039], [x + w, y, z + .013], shallow, gleam, foam);
    }
  }
  for (const [curtain, spill] of spillways.entries()) {
    const across = [-1, -.68, -.34, -.07, .22, .53, .80, 1];
    const cross = spill.points.map(([x, z], i) => {
      const a = spill.points[Math.max(0, i - 1)], b = spill.points[Math.min(spill.points.length - 1, i + 1)];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const sx = (a[1] - b[1]) / length, sz = (b[0] - a[0]) / length;
      return across.map((crop, col): Point => {
        const wave = .016 * Math.sin(i * 2.61 + col * 4.4);
        const span = (crop + wave) * spillWidth(spill, i);
        const px = x + sx * span, pz = z + sz * span;
        const y = spill.y[i] + (i > spill.rimIndex ? .09 * wave : .013);
        const bed = i < spill.rimIndex ? surfaceHeight(px, pz) : NaN;
        return [px, Number.isFinite(bed) ? Math.max(y, bed + .024) : y, pz];
      });
    });
    const downstream = new Array<number>(cross.length).fill(0);
    const along = new Array<number>(cross.length).fill(0);
    for (let i = 1; i < cross.length; i++) {
      const [x, z] = spill.points[i], [ax, az] = spill.points[i - 1];
      along[i] = along[i - 1] + Math.hypot(x - ax, z - az);
    }
    for (let i = spill.rimIndex; i < cross.length; i++) {
      const [x, z] = spill.points[i], [ax, az] = spill.points[i - 1];
      downstream[i] = downstream[i - 1] + Math.hypot(x - ax, z - az, spill.y[i] - spill.y[i - 1]);
    }
    for (let i = 0; i < cross.length - 1; i++) for (let j = 0; j < across.length - 1; j++) {
      const a = cross[i], b = cross[i + 1];
      const inland = i < spill.rimIndex - 1;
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
  // Third component: normalised distance to the nearest basin (1 = rim), so the river
  // and the ponds share one colour/noise field and blend without a seam.
  const poolDistance = (vertices: number[], coords: number[]) => {
    for (let v = 0; v < vertices.length / 3; v++) {
      const x = vertices[v * 3], z = vertices[v * 3 + 2];
      coords[v * 3 + 2] = Math.min(9, ...basins.map((basin) => basinDistance(x, z, basin)));
    }
    return new Float32BufferAttribute(coords, 3);
  };
  const stream = geometry(river);
  stream.setAttribute('flowCoordinate', poolDistance(river.vertices, riverCoordinates));
  const pools = geometry(water);
  pools.setAttribute('flowCoordinate', poolDistance(water.vertices, new Array(water.vertices.length).fill(0)));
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

function waterfallMaterial() {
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
        vec3 deep = vec3(0.020, 0.200, 0.245);
        vec3 shallow = vec3(0.060, 0.560, 0.540);
        vec3 col = mix(deep, shallow, 0.15 + 0.7 * across * across) * (0.86 + 0.26 * a);
        // Keep the river's turquoise; only thin streaks of foam, no pale sheet.
        float white = smoothstep(0.3, 2.4, y) * smoothstep(0.55, 0.85, streak);
        float rim = smoothstep(0.85, 1.0, abs(across));
        col = mix(col, vec3(0.70, 0.96, 0.93), clamp(white * 0.45 + rim * 0.2, 0.0, 1.0));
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


function waterMaterial(overlay: boolean) {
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
      void main() {
        vFlow = flowCoordinate;
        vWorld = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFlowTime;
      varying vec3 vFlow;
      varying vec2 vWorld;
      ${noiseGlsl}
      void main() {
        float t = uFlowTime;
        float across = vFlow.x;
        float d = vFlow.z;
        float inside = 1.0 - smoothstep(0.78, 1.04, d);
        float shore = mix(across * across, smoothstep(0.42, 1.0, d), inside);
        // Ponds: slow world-space drift. River: noise scrolls downstream. Same field inside ponds.
        vec2 pw = vWorld * 2.4;
        float pondA = fbm(pw + vec2(t * 0.12, t * 0.08));
        float pondB = fbm(pw * 1.7 - vec2(t * 0.09, t * 0.14) + pondA);
        vec2 rp = vec2(across * 1.4, vFlow.y * 2.2 - t * 0.85);
        float riverA = fbm(rp);
        float riverB = fbm(vec2(across * 2.3 - 4.0, vFlow.y * 3.6 - t * 1.35) + riverA * 0.8);
        float a = mix(riverA, pondA, inside);
        float b = mix(riverB, pondB, inside);
        vec3 deep = vec3(0.020, 0.200, 0.245);
        vec3 shallow = vec3(0.060, 0.560, 0.540);
        vec3 col = mix(deep, shallow, 0.15 + 0.7 * shore) * (0.86 + 0.26 * a);
        float glint = smoothstep(0.58, 0.82, b) * (1.0 - 0.6 * shore);
        col = mix(col, vec3(0.55, 0.92, 0.88), glint * 0.45);
        float foam = smoothstep(0.80, 1.0, shore) * (0.5 + 0.5 * fbm(pw * 3.0 + vec2(0.0, -t * 0.4)));
        col = mix(col, vec3(0.86, 1.0, 0.97), foam * 0.55);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

export function CanyonIsland({ landscape, animate }: { landscape: CanyonLandscape; animate: boolean }) {
  const land = useMemo(() => surfaceGeometry(landscape), [landscape]);
  const { water, falls, stream } = useMemo(() => liquids(landscape), [landscape]);
  const curtain = useMemo(waterfallMaterial, []);
  const current = useMemo(() => waterMaterial(true), []);
  const pond = useMemo(() => waterMaterial(false), []);
  useEffect(() => () => { land.dispose(); water.dispose(); falls.dispose(); stream.dispose(); }, [land, water, falls, stream]);
  useEffect(() => () => { curtain.dispose(); current.dispose(); pond.dispose(); }, [curtain, current, pond]);
  useFrame((_, delta) => {
    if (!animate) return;
    const step = Math.min(delta, .085);
    for (const material of [curtain, current, pond]) material.uniforms.uFlowTime.value += step;
  });
  return <>
    <mesh name="canyon-island" geometry={land} receiveShadow>
      <meshStandardMaterial vertexColors side={DoubleSide} roughness={.91} />
    </mesh>
    <mesh name="canyon-water" geometry={water} material={pond} />
    <mesh name="canyon-river" geometry={stream} material={current} />
    <mesh name="canyon-waterfalls" geometry={falls} material={curtain} />
  </>;
}
