import { Color } from 'three';
import type { Board } from '@dice-rush/shared-types';
import { createBoardClearance } from './forest-world';
import type { ThemeId } from './style-catalog';

type Point = readonly [number, number];
type Vertex = readonly [number, number, number];
type GeometryData = { xyz: number[]; rgb: number[] };
type Height = (x: number, z: number) => number;

export type FrostLayout = {
  center: Point;
  outline: readonly Point[];
  lakeY: number;
  surfaceHeight: Height;
  citadel: { position: Vertex; scale: number; yaw: number; shore: boolean };
};

const TAU = Math.PI * 2;
const hash = (seed: number) => {
  const value = Math.sin(seed * 12.9898 + 2.19) * 43758.5453;
  return value - Math.floor(value);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const toward = ([x, z]: Point, [px, pz]: Point, amount: number): Point => [mix(x, px, amount), mix(z, pz, amount)];
const at = ([x, z]: Point, y: number): Vertex => [x, y, z];
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const smooth = (value: number) => { const t = clamp(value); return t * t * (3 - 2 * t); };

const snow = new Color('#d4e7f0');
const blueSnow = new Color('#9ebed2');
const lightIce = new Color('#467eab');
const middleIce = new Color('#29476c');
const deepIce = new Color('#192940');

export function isStandaloneFrost(board: Board, theme: ThemeId) {
  return theme === 'frost' && board.nodes.length > 0
    && (board.nodes.every((node) => node.journeyMap === undefined)
      || board.nodes.every((node) => node.journeyMap === 2));
}

export function createFrostLayout(board: Board, spacing: number, height: Height): FrostLayout | undefined {
  if (!board.nodes.length) return undefined;
  const points = new Map(board.nodes.map((node) => [node.id, [node.x * spacing, node.y * spacing] as Point]));
  const nodes = [...points.values()];
  const xs = nodes.map(([x]) => x), zs = nodes.map(([, z]) => z);
  const [left, right, back, front] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const center: Point = [(left + right) / 2, (back + front) / 2];
  const [cx, cz] = center;
  const trackClearance = createBoardClearance(board, spacing);
  const clearance = (x: number, z: number) => Math.min(trackClearance(x, z), ...nodes.map(([nx, nz]) => Math.hypot(nx - x, nz - z)));
  const elevations = nodes.map(([x, z]) => height(x, z));
  let floor = Math.min(...elevations);
  for (const { from, to } of board.edges) {
    const a = points.get(from), b = points.get(to);
    if (!a || !b) continue;
    for (let i = 1; i < 9; i++) floor = Math.min(floor, height(...toward(a, b, i / 9)));
  }
  const lakeY = Math.min(-.74, floor - .26);
  // Keep the snowy crust just under the unchanged lanes, while the cliff toes
  // and outside island remain anchored to the original, deeper foundation.
  const crustHeight = (x: number, z: number) => height(x, z) - .196 + .021 * Math.sin(x * 1.8 + z * .77) * Math.cos(z * 1.38 - x * .61);

  function score(x: number, z: number, scale: number) {
    // Estimate silhouette overlap in the default isometric camera. Give priority to
    // clear route gaps, especially those on the far side of the board.
    let overlap = 0;
    for (const [index, [nx, nz]] of nodes.entries()) {
      const dx = nx - x, dz = nz - z;
      const lateral = Math.abs(-.79 * dx + .62 * dz);
      const forward = .62 * dx + .79 * dz;
      const vertical = .43 * dx + .55 * dz + .71 * (elevations[index] - lakeY);
      if (forward > .44 && lateral < scale * 1.23 + .27 && vertical > -.35 && vertical < scale * 1.86) overlap++;
    }
    return scale * 4 - overlap * 4 - .055 * Math.hypot(x - cx, z - cz) + .024 * (x - cx + z - cz);
  }

  const candidates: { x: number; z: number; scale: number; value: number; shore: boolean }[] = [];
  for (let x = left + .42; x <= right - .42; x += .61) {
    for (let z = back + .42; z <= front - .42; z += .61) {
      const gap = clearance(x, z);
      if (gap < 1.65) continue;
      const scale = Math.min(1.04, (gap - .55) / 1.52);
      candidates.push({ x, z, scale, value: score(x, z, scale) + .08 * hash(x + z * 9), shore: false });
    }
  }
  if (!candidates.length || candidates.every(({ value }) => value < 0)) {
    // A compact or coil-shaped route may have no buildable clearing. Use the far shore,
    // where the platform remains detached from lanes and behind the signs in overview.
    for (const [x, z] of [[right + 1.68, cz], [cx, front + 1.68], [right + 1.14, front + 1.4], [right + 1.68, back], [left, front + 1.68]]) {
      const scale = Math.min(.82, (clearance(x, z) - .55) / 1.52);
      candidates.push({ x, z, scale, value: score(x, z, scale), shore: true });
    }
  }
  candidates.sort((a, b) => b.value - a.value);
  const site = candidates[0];
  const rx = Math.max(1.72, (right - left) / 2 + 1.02);
  const rz = Math.max(1.72, (front - back) / 2 + 1.02);
  const outline = Array.from({ length: 32 }, (_, i): Point => {
    const a = TAU * i / 32;
    const scallop = 1 + .025 * Math.sin(a * 3 - .74) + .022 * Math.cos(a * 5 + .3);
    const p = (n: number) => Math.sign(n) * Math.abs(n) ** .73 * scallop;
    return [cx + rx * p(Math.cos(a)), cz + rz * p(Math.sin(a))];
  });
  const radius = site.scale * 1.26;
  const plinthY = site.shore ? lakeY + .275 : Math.min(crustHeight(site.x, site.z), ...Array.from({ length: 8 }, (_, i) => {
    const angle = TAU * i / 8;
    return crustHeight(site.x + Math.cos(angle) * radius, site.z + Math.sin(angle) * radius);
  }));
  const surfaceHeight: Height = (x, z) => {
    const ground = crustHeight(x, z);
    const toSanctuary = Math.hypot(x - site.x, z - site.z);
    // Leave the relief plinth on a shelf that blends back into the surrounding crust.
    const level = site.shore ? Math.min(plinthY, ground) : plinthY;
    return mix(level, ground, smooth((toSanctuary - radius) / .33));
  };
  const citadel = { position: [site.x, plinthY - .036, site.z] as Vertex, scale: site.scale, yaw: .62, shore: site.shore };
  return { outline, center, lakeY, surfaceHeight, citadel };
}

function triangle(target: GeometryData, a: Vertex, b: Vertex, c: Vertex, tint: Color, bTint = tint, cTint = tint) {
  target.xyz.push(...a, ...b, ...c);
  target.rgb.push(tint.r, tint.g, tint.b, bTint.r, bTint.g, bTint.b, cTint.r, cTint.g, cTint.b);
}

function quad(target: GeometryData, a: Vertex, b: Vertex, c: Vertex, d: Vertex, tint: Color, lower = tint) {
  triangle(target, a, b, c, tint, tint, lower);
  triangle(target, a, c, d, tint, lower, lower);
}

function clipCell(polygon: readonly Point[], site: Point, other: Point) {
  const dx = other[0] - site[0], dz = other[1] - site[1];
  const center = toward(site, other, .5);
  const side = ([x, z]: Point) => (x - center[0]) * dx + (z - center[1]) * dz;
  const clipped: Point[] = [];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i], b = polygon[(i + 1) % polygon.length];
    const sideA = side(a), sideB = side(b);
    if (sideA <= 0) clipped.push(a);
    if ((sideA <= 0) !== (sideB <= 0)) clipped.push(toward(a, b, sideA / (sideA - sideB)));
  }
  return clipped;
}

export function buildFrozenLake(water: GeometryData, land: GeometryData, layout: FrostLayout, clearance: (x: number, z: number) => number) {
  const { outline, center, lakeY, surfaceHeight, citadel } = layout;
  const xs = outline.map(([x]) => x), zs = outline.map(([, z]) => z);
  const [minX, minZ] = [Math.min(...xs), Math.min(...zs)];
  const width = Math.max(...xs) - minX, depth = Math.max(...zs) - minZ;
  const columns = Math.max(3, Math.min(15, Math.round(width / .94)));
  const rows = Math.max(3, Math.min(15, Math.round(depth / .94)));
  const sites = Array.from({ length: columns * rows }, (_, i): Point => [
    minX + (i % columns + .15 + .70 * hash(i * 43 + 3)) * width / columns,
    minZ + (Math.floor(i / columns) + .13 + .74 * hash(i * 47 + 32)) * depth / rows,
  ]);
  const iceBlue = new Color('#9fc5dc');
  const powderedSnow = new Color('#ebf4f7');
  const darkFracture = new Color('#4789aa');
  const paleFracture = new Color('#e4fbff');
  const icyVein = new Color('#6aabc5');
  const shoreSnow = (point: Point) => {
    const [x, z] = point;
    const snowDrift = .52 + .19 * Math.sin(x * .77 + z * 1.15) + .16 * Math.cos(x * 1.30 - z * .92);
    return iceBlue.clone().lerp(powderedSnow, snowDrift);
  };
  sites.forEach((site, i) => {
    const cell = sites.reduce<readonly Point[]>((poly, other) => other === site ? poly : clipCell(poly, site, other), outline);
    if (cell.length < 3) return;
    const mid: Point = [
      cell.reduce((sum, p) => sum + p[0], 0) / cell.length,
      cell.reduce((sum, p) => sum + p[1], 0) / cell.length,
    ];
    const tint = shoreSnow(mid);
    const rift = Math.abs(mid[1] - center[1] - .24 * (mid[0] - center[0]) - .39 * Math.sin(mid[0] * .70));
    const lightUnderIce = Math.max(0, 1 - rift / 1.68);
    tint.lerp(icyVein, lightUnderIce * .28 + .07 * hash(i * 17));
    const midVertex = at(mid, surfaceHeight(...mid));
    for (let j = 0; j < cell.length; j++) {
      const a = cell[j], b = cell[(j + 1) % cell.length];
      const vertexA = at(a, surfaceHeight(...a)), vertexB = at(b, surfaceHeight(...b));
      const facet = tint.clone().multiplyScalar(.98 + .06 * hash(i * 19 + j));
      // Lay the decorative fractures on the very same facets, so they hug the
      // surface even where the crust slopes down beside a road.
      const raised = (wa: number, wb: number, offset: number): Vertex => {
        const wm = 1 - wa - wb;
        return [a[0] * wa + b[0] * wb + mid[0] * wm,
          vertexA[1] * wa + vertexB[1] * wb + midVertex[1] * wm + offset,
          a[1] * wa + b[1] * wb + mid[1] * wm];
      };
      triangle(water, midVertex, vertexB, vertexA, facet, tint, facet);
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < .17) continue;
      const seam = tint.clone().lerp(darkFracture, .24 + .31 * hash(i + j * 17));
      const inset = .035 + .039 * hash(i * 7 + j * 31);
      quad(water, raised(1, 0, .005), raised(0, 1, .005),
        raised(0, 1 - inset, .005), raised(1 - inset, 0, .005), seam, facet);
      const branch = hash(i * 31 + j * 11);
      if (branch > .89) {
        triangle(water, raised(.50, .50, .011), raised(.48, .52, .011),
          raised(.23, .38, .011), seam, seam, tint.clone().lerp(paleFracture, .24));
      }
    }
  });

  const [castleX, castleY, castleZ] = citadel.position;
  // A tight sub-base follows the plinth. Its lower edge sinks into the island
  // even when a generated layout places part of the sanctuary across the bank.
  const run = [1.18, 1.23, 1.15, .87];
  const levels = [castleY + .007, castleY - .095, Math.min(castleY - .18, lakeY - .13), Math.min(castleY - .29, lakeY - .41)];
  const ring = (index: number, level: number): Vertex => {
    const angle = TAU * index / 8 + Math.PI / 8 + citadel.yaw;
    const radius = citadel.scale * run[level] * (.97 + .045 * hash(index * 15));
    return [castleX + radius * Math.cos(angle), levels[level], castleZ + radius * Math.sin(angle)];
  };
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    triangle(land, [castleX, levels[0], castleZ], ring(j, 0), ring(i, 0), snow);
    quad(land, ring(i, 0), ring(j, 0), ring(j, 1), ring(i, 1), snow, blueSnow);
    quad(land, ring(i, 1), ring(j, 1), ring(j, 2), ring(i, 2), blueSnow, lightIce);
    quad(land, ring(i, 2), ring(j, 2), ring(j, 3), ring(i, 3), lightIce, middleIce);
  }
  let clusters = 0;
  for (let i = 0; i < outline.length && clusters < 8; i += 2) {
    const [x, z] = toward(center, outline[i], .89);
    if (clearance(x, z) < 1.02 || Math.hypot(x - castleX, z - castleZ) < 1.54 * citadel.scale + .54) continue;
    const yaw = TAU * i / outline.length;
    const rear = x + z > center[0] + center[1];
    const scale = (rear ? 1.02 : .68) * (.75 + .35 * hash(i * 9 + 24));
    const shard = (px: number, pz: number, radius: number, height: number, angle: number, lean: number) =>
      frostShard(land, px, surfaceHeight(px, pz) - .042, pz, radius, height, angle, lean);
    shard(x, z, scale * .35, scale * 1.25, yaw, .25);
    shard(x + .30 * Math.cos(yaw + 1), z + .30 * Math.sin(yaw + 1), scale * .24, scale * .79, yaw + 1.8, -.19);
    shard(x - .23 * Math.cos(yaw + .7), z - .23 * Math.sin(yaw + .7), scale * .21, scale * .41, yaw - 1, .11);
    clusters++;
  }
}

function frostShard(target: GeometryData, x: number, y: number, z: number, radius: number, height: number, yaw: number, lean: number) {
  const count = 5;
  const ring = (level: number, spread: number) => Array.from({ length: count }, (_, i): Vertex => {
    const a = yaw + TAU * i / count;
    return [x + radius * spread * Math.cos(a) + lean * height * level, y + level * height, z + radius * spread * Math.sin(a)];
  });
  const base = ring(0, .95), shoulder = ring(.58, 1), crown = ring(.81, .68);
  const tip: Vertex = [x + lean * height, y + height, z - radius * .21];
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count;
    const tint = middleIce.clone().lerp(lightIce, hash(i * 21 + yaw));
    quad(target, shoulder[i], shoulder[j], base[j], base[i], tint, deepIce);
    quad(target, crown[i], crown[j], shoulder[j], shoulder[i], blueSnow.clone().lerp(tint,.37), tint);
    triangle(target, crown[i], tip, crown[j], lightIce.clone().lerp(snow,.48), snow, blueSnow);
  }
}

export function buildFrostNode(target: GeometryData, x: number, z: number, seed: number, radius: number, lakeY: number, height: Height) {
  const count = 11;
  const point = (index: number, spread: number, lower: number): Vertex => {
    const a = TAU * index / count + hash(seed) * .5;
    const r = radius * spread * (.86 + .21 * hash(seed * 17 + index * 47));
    const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    return [px, lower === 0 ? height(px, pz) - .018 : mix(height(px, pz), lakeY - .16, lower), pz];
  };
  const upper = Array.from({ length: count }, (_, i) => point(i, .87, 0));
  const rim = Array.from({ length: count }, (_, i) => point(i, 1, .13));
  const foot = Array.from({ length: count }, (_, i) => point(i, .67 + .22 * hash(seed + i * 17), .69));
  const base = Array.from({ length: count }, (_, i) => point(i, .61, 1));
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count;
    const tint = snow.clone().lerp(blueSnow, .31 + .52 * hash(seed * 31 + i));
    triangle(target, [x, height(x, z), z], upper[j], upper[i], tint);
    quad(target, upper[i], upper[j], rim[j], rim[i], tint, lightIce);
    const shade = lightIce.clone().lerp(middleIce, .24 + .41 * hash(seed * 7 + i * 17));
    quad(target, rim[i], rim[j], foot[j], foot[i], shade, middleIce);
    quad(target, foot[i], foot[j], base[j], base[i], middleIce, deepIce);
  }
}

export function buildFrostSpan(target: GeometryData, from: Point, to: Point, seed: number, lakeY: number, height: Height) {
  const distance = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const sx = (from[1] - to[1]) / distance, sz = (to[0] - from[0]) / distance;
  const width = (index: number) => .51 + .10 * hash(seed + index * 18);
  const point = (index: number, side: number, spread: number, below: number): Vertex => {
    const [x, z] = toward(from, to, index / 9);
    const w = side * width(index) * spread;
    const px = x + sx * w, pz = z + sz * w;
    return [px, mix(height(px, pz) - .047, lakeY - .12, below), pz];
  };
  for (let i = 0; i < 9; i++) {
    const j = i + 1;
    const crust = snow.clone().lerp(blueSnow, hash(seed * 3 + i * 19) * .74);
    quad(target, point(i, -1, 1, 0), point(i, 1, 1, 0), point(j, 1, 1, 0), point(j, -1, 1, 0), crust);
    for (const side of [-1, 1]) {
      const face = lightIce.clone().lerp(middleIce, .4 + .4 * hash(seed * 13 + i * 11 + side));
      quad(target, point(i, side, 1, 0), point(j, side, 1, 0), point(j, side, .87, .47), point(i, side, .87, .47), blueSnow, face);
      quad(target, point(i, side, .87, .47), point(j, side, .87, .47), point(j, side, .55, 1), point(i, side, .55, 1), face, deepIce);
    }
  }
}
