import { useEffect, useMemo } from 'react';
import { BufferGeometry, CatmullRomCurve3, Color, Float32BufferAttribute, Vector3 } from 'three';
import type { Board } from '@dice-rush/shared-types';
import { computeForestIslandBounds, createBoardClearance, forestIslandOrganic } from './forest-world';
import type { FrostLayout } from './frost-terrain';
import { FrostYeti } from './FrostYeti';

type Vertex = readonly [number, number, number];
type Ridge = { x: number; z: number; y: number; radius: number; height: number; seed: number };
type Batch = { position: number[]; color: number[] };
export type FrostWorld = ReturnType<typeof createFrostWorld>;

const fullTurn = 2 * Math.PI;
const snow = new Color('#d9eff4');
const drift = new Color('#9bc3d7');
const ice = new Color('#4e85ad');
const shale = new Color('#304967');
const basalt = new Color('#182942');
const pine = new Color('#285466');
const peakSnow = new Color('#eef9fa');
const brightIce = new Color('#71e8fd');
const glowBlue = new Color('#39bddc');

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const between = (a: Vertex, b: Vertex, t: number): Vertex => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
function sample(seed: number) {
  const value = Math.sin(seed * 75.271 + 1.82) * 33451.361;
  return value - Math.floor(value);
}

function distanceToTrail(x: number, z: number, points: readonly Vertex[], loop = false) {
  let nearest = Infinity;
  const segments = loop ? points.length : points.length - 1;
  for (let i = 0; i < segments; i++) {
    const [ax, , az] = points[i], [bx, , bz] = points[(i + 1) % points.length];
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    nearest = Math.min(nearest, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return nearest;
}

function triangleHeight(x: number, z: number, a: Vertex, b: Vertex, c: Vertex) {
  const bx = b[0] - a[0], bz = b[2] - a[2], cx = c[0] - a[0], cz = c[2] - a[2];
  const area = bx * cz - bz * cx;
  if (Math.abs(area) < 1e-6) return undefined;
  const px = x - a[0], pz = z - a[2];
  const u = (px * cz - pz * cx) / area, v = (bx * pz - bz * px) / area;
  if (u < -1e-5 || v < -1e-5 || u + v > 1.00001) return undefined;
  return a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]);
}

function planYetiPatrol(shore: Vertex[], terrace: Vertex[], rim: Vertex[], canWalk: (x: number, z: number) => boolean) {
  const count = rim.length;
  const heightAt = (x: number, z: number) => {
    for (const [a, b] of [[shore, terrace], [terrace, rim]]) {
      for (let i = 0; i < count; i++) {
        const j = (i + 1) % count;
        const y = triangleHeight(x, z, a[i], b[j], b[i]) ?? triangleHeight(x, z, a[i], a[j], b[j]);
        if (y !== undefined) return y;
      }
    }
    return undefined;
  };

  const fitPath = (samples: readonly { x: number; z: number }[]) => {
    const patrol: Vertex[] = [];
    for (const { x, z } of samples) {
      const y = canWalk(x, z) ? heightAt(x, z) : undefined;
      if (y === undefined) return [];
      patrol.push([x, y - .012, z]);
    }
    return patrol;
  };

  // Try a broad circuit on the visible shore first, then shorter loops if a
  // generated route, the citadel or the frozen spillway occupies the bank.
  const starts = [12, 14, 11, 16, 10, 18, 9, 20, 7, 23, 27, 3, 0];
  for (const span of [9, 7, 5, 4, 3]) {
    for (const start of starts) {
      const indexes = Array.from({ length: span + 1 }, (_, i) => Math.round((start + i) * count / 32) % count);
      const outer = indexes.map((i) => between(terrace[i], rim[i], .76));
      const inner = indexes.slice(1, -1).reverse().map((i) => between(terrace[i], rim[i], .13));
      const controls = [...outer, ...inner];
      if (!controls.every(([x, , z]) => canWalk(x, z))) continue;
      const curve = new CatmullRomCurve3(controls.map((point) => new Vector3(...point)), true);
      const segments = Math.min(176, Math.max(36, Math.ceil(curve.getLength() / .13)));
      const patrol = fitPath(curve.getSpacedPoints(segments).slice(0, -1));
      if (patrol.length) return patrol;
    }
  }

  for (const start of starts) {
    const i = Math.round(start * count / 32) % count;
    const [x, , z] = between(terrace[i], rim[i], .48);
    if (!canWalk(x, z)) continue;
    const dx = rim[i][0] - terrace[i][0], dz = rim[i][2] - terrace[i][2];
    const width = Math.hypot(dx, dz) || 1;
    const across = Math.min(.46, width * .31);
    for (const along of [1.22, .81, .49]) {
      const patrol = fitPath(Array.from({ length: 48 }, (_, k) => {
        const angle = k / 48 * fullTurn;
        const outer = across * Math.sin(angle) / width, tangent = along * Math.cos(angle) / width;
        return { x: x + dx * outer - dz * tangent, z: z + dz * outer + dx * tangent };
      }));
      if (patrol.length) return patrol;
    }
  }
  return [];
}

export function createFrostWorld(board: Board, spacing: number, layout: FrostLayout) {
  const { islandWide, islandTall } = computeForestIslandBounds(board, spacing);
  const { center: [cx, cz], outline, lakeY, surfaceHeight, citadel } = layout;
  const count = outline.length;
  const [castleX, , castleZ] = citadel.position;
  const inner: Vertex[] = [], shore: Vertex[] = [], terrace: Vertex[] = [], rim: Vertex[] = [];
  for (let i = 0; i < count; i++) {
    const angle = fullTurn * i / count;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const organic = forestIslandOrganic(angle) * (1 + .047 * Math.sin(angle * 7 - .8));
    const rise = Math.max(0, (cos + sin) / Math.SQRT2);
    const snowLine = lakeY + .15 + .11 * Math.cos(5 * angle + .4);
    const [x, z] = outline[i];
    const insetX = mix(cx, x, .957), insetZ = mix(cz, z, .957);
    const inset: Vertex = [insetX, surfaceHeight(insetX, insetZ) - .035, insetZ];
    const edge: Vertex = [
      cx + Math.sign(cos) * Math.abs(cos) ** .78 * (islandWide + .28) * organic,
      lakeY + .10 + .09 * Math.sin(3 * angle - .7),
      cz + Math.sign(sin) * Math.abs(sin) ** .78 * (islandTall + .28) * organic,
    ];
    const bank = between(inset, edge, .24);
    const shelf = between(inset, edge, .63);
    inner.push(inset);
    const shoreHeight = surfaceHeight(bank[0], bank[2]) - .035;
    const snowBank = Math.min(shoreHeight, mix(Math.min(snowLine, lakeY + .20), shoreHeight, .83));
    shore.push([bank[0], snowBank, bank[2]]);
    const shelfY = lakeY + .14 + .11 * rise + .09 * Math.sin(angle * 6);
    terrace.push([shelf[0], Math.min(shelfY, lakeY + .20), shelf[2]]);
    rim.push(edge);
  }

  const clearOfCastle = (x: number, z: number, radius: number) => Math.hypot(x - castleX, z - castleZ) > radius + 1.27 * citadel.scale;
  const clearance = createBoardClearance(board, spacing);
  const streamSite = [24, 22, 26, 20].map((i) => Math.round(i * count / 32) % count).find((i) => {
    const [x, , z] = inner[i];
    return clearance(x, z) > .75 && clearOfCastle(x, z, .65);
  });
  const icefall: Vertex[] = [];
  if (streamSite !== undefined) {
    const i = streamSite;
    const start = between(inner[i], shore[i], .02);
    const bend = between(shore[i], shore[(i + 1) % count], .39);
    const channel = between(terrace[i], terrace[(i - 1 + count) % count], .14);
    const [x, edgeY, z] = rim[i];
    icefall.push([start[0], Math.max(start[1] + .043, surfaceHeight(start[0], start[2]) + .018), start[2]], [bend[0], bend[1] + .05, bend[2]],
      [channel[0], channel[1] + .05, channel[2]], [x, edgeY + .041, z],
      [mix(cx, x, 1.032), edgeY - .33, mix(cz, z, 1.032)],
      [mix(cx, x, 1.006), lakeY - 1.13, mix(cz, z, 1.006)]);
  }
  const ridges: Ridge[] = [];
  for (const [index, offset, h] of [[1, .33, 1.34], [3, .38, 2.03], [5, .22, 1.75], [7, .44, 2.24], [9, .24, 1.39], [30, .56, 1.19]] as const) {
    const i = Math.round(index / 32 * count), j = (i + 1) % count;
    const [x, y, z] = between(between(terrace[i], rim[i], .24), between(terrace[j], rim[j], .3), offset);
    const radius = .67 + h * .27;
    if (clearance(x, z) > radius * 1.2 + .45 && clearOfCastle(x, z, radius)) {
      ridges.push({ x, y: y - .10, z, radius, height: h, seed: index * 15 });
    }
  }

  const canWalk = (x: number, z: number) => clearance(x, z) > 1.28 && clearOfCastle(x, z, .90)
    && !ridges.some((p) => Math.hypot(x - p.x, z - p.z) < p.radius * 1.2 + .72)
    && distanceToTrail(x, z, icefall) > .78;
  const patrol = planYetiPatrol(shore, terrace, rim, canWalk);
  const yetiSites = [14, 16, 12, 18, 10, 20, 23, 25]
    .map((i) => Math.round(i / 32 * count) % count)
    .map((i) => between(terrace[i], rim[i], .38));
  const yeti = patrol[0] ?? yetiSites.find(([x, , z]) => canWalk(x, z));
  const groves: Ridge[] = [];
  for (let i = 0; i < count * 2; i++) {
    const k = (i * 11 + Math.floor(sample(i * 17 + 9) * 4)) % count, next = (k + 1) % count;
    const towardRim = i < count ? .12 + .63 * sample(i * 13) : .61 + .35 * sample(i * 11);
    const west = i < count ? shore : terrace;
    const east = i < count ? terrace : rim;
    const [x, y, z] = between(between(west[k], west[next], .2 + .65 * sample(i * 9)), between(east[k], east[next], .6), towardRim);
    const radius = .12 + .12 * sample(i * 29 + 3);
    const height = .41 + .54 * sample(i * 31 + 4);
    if (clearance(x, z) < radius + .42 || !clearOfCastle(x, z, radius + .28)
      || (yeti && Math.hypot(x - yeti[0], z - yeti[2]) < radius + .88)
      || distanceToTrail(x, z, patrol, true) < radius + .73
      || ridges.some((p) => Math.hypot(x - p.x, z - p.z) < p.radius * .68)
      || icefall.some(([fx, , fz]) => Math.hypot(x - fx, z - fz) < .45)
      || groves.some((p) => Math.hypot(x - p.x, z - p.z) < p.radius + radius)) continue;
    groves.push({ x, y: y - .04, z, radius, height, seed: i * 11 });
  }
  return { center: layout.center, lakeY, inner, shore, terrace, rim, ridges, groves, icefall, yeti, patrol };
}

function face(out: Batch, a: Vertex, b: Vertex, c: Vertex, tint: Color, low = tint) {
  out.position.push(...a, ...b, ...c);
  out.color.push(tint.r, tint.g, tint.b, tint.r, tint.g, tint.b, low.r, low.g, low.b);
}

function geometry({ position, color }: Batch) {
  const mesh = new BufferGeometry();
  mesh.setAttribute('position', new Float32BufferAttribute(position, 3));
  mesh.setAttribute('color', new Float32BufferAttribute(color, 3));
  mesh.computeVertexNormals();
  return mesh;
}

function buildWorld({ center: [cx, cz], lakeY, inner, shore, terrace, rim, ridges, groves, icefall }: FrostWorld) {
  const land: Batch = { position: [], color: [] }, details: Batch = { position: [], color: [] };
  const veins: Batch = { position: [], color: [] };
  const bevel: Vertex[] = rim.map(([x, y, z], i) => [mix(cx, x, 1.012), y - .29 - .13 * sample(i), mix(cz, z, 1.012)]);
  const rock: Vertex[] = rim.map(([x, , z], i) => [mix(cx, x, .973), lakeY - .88 - .21 * sample(i + 19), mix(cz, z, .973)]);
  const bottom: Vertex[] = rim.map(([x, , z], i) => [mix(cx, x, .84), lakeY - 1.44 - .16 * sample(i + 13), mix(cz, z, .84)]);
  const bands = [inner, shore, terrace, rim, bevel, rock, bottom];
  const palette = [drift, snow, snow, drift, ice, shale, basalt];
  for (let i = 0; i < rim.length; i++) {
    const j = (i + 1) % rim.length;
    for (let k = 0; k < bands.length - 1; k++) {
      const innerBand = bands[k], outerBand = bands[k + 1];
      const light = palette[k].clone().multiplyScalar(.94 + .07 * sample(i * 19 + k * 41));
      const shade = palette[k + 1].clone().multiplyScalar(.92 + .10 * sample(i * 31 + k * 17));
      face(land, innerBand[i], outerBand[j], outerBand[i], light, shade);
      face(land, innerBand[i], innerBand[j], outerBand[j], light, shade);
    }
    // Hang uneven ice teeth from the outside of the existing cliff profile.
    for (const [index, t] of [.29, .72].entries()) {
      const key = i * 19 + index * 71;
      if (sample(key + 12) < .18) continue;
      const source = between(rim[i], rim[j], t);
      const dx = rim[j][0] - rim[i][0], dz = rim[j][2] - rim[i][2];
      const length = Math.hypot(dx, dz) || 1;
      const tx = dx / length, tz = dz / length;
      const nx = tz, nz = -tx;
      const radius = Math.min(.13 + .10 * sample(key), length * .16);
      const reach = .68 + .98 * sample(key + 8);
      const point = (edge: number, outside: number, down: number): Vertex =>
        [source[0] + tx * edge + nx * outside, source[1] - down, source[2] + tz * edge + nz * outside];
      const center = point(0, .12, .09);
      const a = point(-radius, .023, .024), b = point(radius, .035, .045);
      const tip = point((sample(key + 7) - .5) * radius, .082, reach);
      face(land, a, center, tip, peakSnow, brightIce);
      face(land, center, b, tip, drift, ice);
      if (sample(key + 25) > .48) {
        const glowTip = point((sample(key + 7) - .5) * radius, .101, reach - .07);
        face(veins, point(-radius * .25, .10, .27), point(radius * .26, .10, .38), glowTip, brightIce, glowBlue);
      }
    }
  }

  if (icefall.length) {
    const first = icefall[0], mouth = icefall[3];
    const dx = mouth[0] - first[0], dz = mouth[2] - first[2];
    const length = Math.hypot(dx, dz) || 1;
    const surface = new Color('#79e7fa'), shadow = new Color('#3b86ae');
    const banks = [-1, -.65, -.16, .23, .61, 1];
    const sheets = icefall.map(([x, y, z], i) => banks.map((s, j): Vertex => {
      const widths = [.22, .25, .33, .37, .34, .29];
      const w = widths[i] * s;
      const tip = i === icefall.length - 1 ? .18 * sample(j * 9) : 0;
      return [x - dz / length * w, y - tip, z + dx / length * w];
    }));
    for (let row = 0; row < sheets.length - 1; row++) {
      const a = sheets[row], b = sheets[row + 1];
      for (let i = 0; i < banks.length - 1; i++) {
        const tint = i === 1 || i === 3 ? surface : shadow;
        const shade = row > 2 ? tint.clone().lerp(peakSnow, .28) : tint;
        face(details, a[i], b[i + 1], b[i], tint, shade);
        face(details, a[i], a[i + 1], b[i + 1], tint, shade);
      }
    }
  }

  for (const { x, y, z, radius, height, seed } of ridges) {
    const layers = [[1, 0], [.71, .28], [.49, .56], [.34, .77], [.16, .94], [0, 1]] as const;
    const stages = layers.map(([spread, rise], level) => Array.from({ length: 7 }, (_, i): Vertex => {
      const a = fullTurn * i / 7 + sample(seed) * .71;
      const uneven = .77 + .42 * sample(seed + i * 19);
      const radiusAtLevel = radius * spread * uneven;
      const offsets = [.29, .12, .024, .09, .03, 0];
      return [x + Math.cos(a) * radiusAtLevel + radius * rise * .25,
        y + height * (rise - offsets[level] * sample(seed + i)), z + Math.sin(a) * radiusAtLevel + .15 * rise];
    }));
    for (let i = 0; i < 7; i++) {
      const j = (i + 1) % 7;
      for (let row = 0; row < stages.length - 1; row++) {
        const current = stages[row], next = stages[row + 1];
        const light = sample(seed + i * 13);
        const frozenCap = row >= 3 || (row === 2 && light > .66);
        const surface = frozenCap ? peakSnow.clone().lerp(drift, light * .49) : basalt.clone().lerp(ice, .22 + light * .64);
        const fold = frozenCap ? drift : shale;
        face(details, current[i], next[i], current[j], surface, fold);
        if (row !== stages.length - 2) face(details, next[i], next[j], current[j], surface, fold);
        if (row < 3 && light > .54 && light < .82) {
          const project = (p: Vertex): Vertex => [p[0] + (p[0] - x) * .009, p[1], p[2] + (p[2] - z) * .009];
          const edgeStart = between(current[i], current[j], .29), edgeEnd = between(current[i], current[j], .41);
          face(veins, project(edgeStart), project(next[i]), project(edgeEnd), glowBlue, brightIce);
        }
      }
    }
  }

  for (const { x, y, z, radius, height, seed } of groves) {
    for (let tier = 0; tier < 3; tier++) {
      const base = y + height * (.09 + tier * .20), tip = base + height * .49;
      const r = radius * (1 - tier * .18);
      const turn = seed * .57 + tier * .47;
      const apex: Vertex = [x + r * .13, tip, z];
      for (let i = 0; i < 6; i++) {
        const a = turn + fullTurn * i / 6, b = a + fullTurn / 6;
        const left: Vertex = [x + r * Math.cos(a), base, z + r * Math.sin(a)];
        const right: Vertex = [x + r * Math.cos(b), base, z + r * Math.sin(b)];
        const snowLeft = between(left, apex, .32 + .14 * sample(seed + i));
        const snowRight = between(right, apex, .32 + .14 * sample(seed + i + 1));
        const tint = (tier === 2 ? peakSnow : drift).clone().lerp(ice, sample(i + seed) * .20);
        face(details, left, snowLeft, right, pine);
        face(details, snowLeft, snowRight, right, pine);
        face(details, snowLeft, apex, snowRight, tint);
      }
    }
  }
  return { land: geometry(land), details: geometry(details), veins: geometry(veins) };
}

export function FrostOutlands({ world, animateYeti }: { world: FrostWorld; animateYeti: boolean }) {
  const { land, details, veins } = useMemo(() => buildWorld(world), [world]);
  useEffect(() => () => { land.dispose(); details.dispose(); veins.dispose(); }, [land, details, veins]);
  return <group name="frost-outlands">
    <mesh name="frost-snowfield" geometry={land} receiveShadow>
      <meshStandardMaterial vertexColors roughness={.86} />
    </mesh>
    <mesh name="frost-ridges-and-groves" geometry={details} castShadow receiveShadow>
      <meshStandardMaterial vertexColors roughness={.77} />
    </mesh>
    <mesh name="frost-glacial-veins" geometry={veins}>
      <meshBasicMaterial vertexColors toneMapped={false} />
    </mesh>
    {world.yeti && <FrostYeti position={world.yeti} yaw={.61} patrol={world.patrol} animated={animateYeti} />}
  </group>;
}
