import { useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DodecahedronGeometry, DoubleSide, Float32BufferAttribute,
  IcosahedronGeometry, Quaternion, ShaderMaterial, Vector3, type Group,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Board } from '@dice-rush/shared-types';
import type { AtmospherePoint } from './BoardAtmosphere';
import type { CanyonLandscape } from './CanyonIsland';
import { createBoardClearance } from './forest-world';
import type { StartHousePlacement } from './StartHouseLandmark';
import type { TileSceneryPlacement } from './tile-scenery';

type Point = [number, number, number];
type Site = { point: Point; radius: number };
type Batch = { positions: number[]; colors: number[] };
/** Vent position plus a size factor for its smoke column. */
type Plume = [number, number, number, number];
// Charcoal basalt, from near-black to ashen grey.
const stone = ['#3a3639', '#47423f', '#544e4d', '#322e31', '#635b59', '#403a3c'];
const wood = ['#5a3b26', '#6e4a2f', '#4a2f20', '#7d5636'];
const tau = Math.PI * 2;
/** Palette lookup that tolerates negative or fractional keys (an undefined colour would render white). */
const pick = (palette: readonly string[], key: number) => palette[((Math.floor(key) % palette.length) + palette.length) % palette.length];
const up = new Vector3(0, 1, 0);

function noise(seed: number) {
  const n = Math.sin(seed * 29.731 + 1.7) * 43758.55;
  return n - Math.floor(n);
}

function face(batch: Batch, a: Point, b: Point, c: Point, tint: Color) {
  batch.positions.push(...a, ...b, ...c);
  for (let i = 0; i < 3; i++) batch.colors.push(tint.r, tint.g, tint.b);
}

function meshData({ positions, colors }: Batch) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** Ash cone with ridged flanks, lava runnels down the sides and a molten crater. */
function volcano(radius: number, height: number, key: number) {
  const rock: Batch = { positions: [], colors: [] };
  const heat: Batch = { positions: [], colors: [] };
  const sides = 16;
  const profile = [[1, -.09], [.86, .12], [.68, .36], [.48, .70], [.34, .98], [.27, 1.0], [.22, .80]];
  const contour = profile.map(([size, level], row) => Array.from({ length: sides }, (_, i): Point => {
    const a = i * tau / sides;
    const ridge = i % 2 ? .9 : 1.08;
    const r = radius * size * ridge * (.82 + .26 * noise(key + i * 41) + .12 * noise(i * 7 + row));
    return [Math.cos(a) * r + .05 * radius * level, (level + (noise(key + i * 5) - .5) * .1) * height, Math.sin(a) * r];
  }));
  for (let row = 0; row < contour.length - 1; row++) for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const [a, b] = [contour[row][i], contour[row][j]];
    const [c, d] = [contour[row + 1][i], contour[row + 1][j]];
    const tint = new Color(pick(stone, row + i * 7)).multiplyScalar(.85 + noise(key + i) * .3 + (row > 3 ? .12 : 0));
    face(rock, a, c, b, tint);
    face(rock, b, c, d, tint.clone().multiplyScalar(.8 + .22 * noise(i * 17 + row)));
    if (row > 4 || (i + key) % 3 !== 0) continue;
    // Glowing runnel on the flank, just proud of the rock.
    const vein = (u: number, v: number): Point => [
      a[0] + (c[0] - a[0]) * u + (b[0] - a[0]) * v + Math.cos(i * tau / sides) * .012,
      a[1] + (c[1] - a[1]) * u + (b[1] - a[1]) * v + .006,
      a[2] + (c[2] - a[2]) * u + (b[2] - a[2]) * v + Math.sin(i * tau / sides) * .012];
    face(heat, vein(0, .1), vein(0, .32), vein(1, .12), new Color('#c8380f'));
    face(heat, vein(0, .17), vein(0, .25), vein(1, .14), new Color(row > 2 ? '#ffb43a' : '#ff6f1c'));
  }
  const floor = height * .84;
  for (let i = 0; i < sides; i++) {
    const a = contour[6][i], b = contour[6][(i + 1) % sides];
    const aRim: Point = [a[0] * 1.22, floor, a[2] * 1.22], bRim: Point = [b[0] * 1.22, floor, b[2] * 1.22];
    const aCore: Point = [a[0] * .6, floor + .008, a[2] * .6], bCore: Point = [b[0] * .6, floor + .008, b[2] * .6];
    face(heat, [radius * .05, floor + .013, 0], aCore, bCore, new Color(i % 3 ? '#ffd255' : '#fff493'));
    face(heat, aCore, aRim, bRim, new Color(i % 3 ? '#fd6c0b' : '#ffad22'));
    face(heat, aCore, bRim, bCore, new Color(i % 2 ? '#ea5011' : '#ff9830'));
  }
  return { rock: meshData(rock), heat: meshData(heat) };
}

function scenery(
  board: Board, spacing: number, landscape: CanyonLandscape, placements: readonly TileSceneryPlacement[],
  crater: Site | undefined, cottage: StartHousePlacement | null,
) {
  const rock: BufferGeometry[] = [], glow: BufferGeometry[] = [], mist: BufferGeometry[] = [];
  const clearTrack = createBoardClearance(board, spacing);
  const occupied: Site[] = crater ? [crater] : [];
  if (cottage) occupied.push({ point: cottage.position, radius: .65 });
  const finish = board.nodes.find((node) => node.id === board.finishNodeId);
  if (finish) occupied.push({ point: [finish.x * spacing + .36, 0, finish.y * spacing + .46], radius: .7 });
  const seed = board.seed ?? 0;
  const rim = landscape.outline;
  const [cx, cz] = rim.reduce(([x, z], [px, , pz]) => [x + px / rim.length, z + pz / rim.length], [0, 0]);
  const plumes: Plume[] = [], fires: Point[] = [];
  const nearFall = (i: number) => landscape.spillways.some(({ rimSector }) => {
    const gap = Math.abs(rimSector - i);
    return Math.min(gap, rim.length - gap) <= 2;
  });

  function add(shape: BufferGeometry, point: Point, color: string, yaw = 0, batch = rock, vary = .24) {
    const mesh = shape.index ? shape.toNonIndexed() : shape;
    if (mesh !== shape) shape.dispose();
    mesh.deleteAttribute('uv');
    mesh.rotateY(yaw).translate(...point);
    const tint = new Color(color);
    const count = mesh.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const variation = 1 - vary / 2 + vary * noise(Math.floor(i / 3) + point[0] * 3 + point[2] * 11);
      colors.set([tint.r * variation, tint.g * variation, tint.b * variation], i * 3);
    }
    mesh.setAttribute('color', new Float32BufferAttribute(colors, 3));
    batch.push(mesh);
  }

  const blocked = (x: number, z: number, radius: number) =>
    occupied.some(({ point, radius: r }) => Math.hypot(x - point[0], z - point[2]) < radius + r + .08)
    || placements.some(({ position, radius: r }) => Math.hypot(x - position[0], z - position[2]) < radius + r + .1);

  function reserve(x: number, z: number, radius: number, margin: number, maxSlope = .43): Point | undefined {
    if (clearTrack(x, z) < radius + margin || blocked(x, z, radius)) return;
    const footprint = [[x, z], [x - radius, z], [x + radius, z], [x, z - radius], [x, z + radius]];
    if (footprint.some(([px, pz]) => !landscape.isDry(px, pz))) return;
    const heights = footprint.map(([px, pz]) => landscape.surfaceHeight(px, pz));
    const low = Math.min(...heights);
    if (Math.max(...heights) - low > maxSlope) return;
    const point: Point = [x, low - .035, z];
    occupied.push({ point, radius });
    return point;
  }

  function rimPoint(index: number, inset: number) {
    const [x, , z] = rim[((index % rim.length) + rim.length) % rim.length];
    return [cx + (x - cx) * inset, cz + (z - cz) * inset] as const;
  }

  function limb(from: Point, to: Point, width: number, tint: string, batch = rock) {
    const end = new Vector3(...to), start = new Vector3(...from), axis = end.clone().sub(start);
    const center = start.clone().lerp(end, .5);
    add(new CylinderGeometry(width * .8, width, axis.length(), 5).applyQuaternion(new Quaternion().setFromUnitVectors(up, axis.normalize())),
      [center.x, center.y, center.z], tint, 0, batch);
  }

  /** Hexagonal basalt column with a slightly tilted cap, like the island's columnar cliffs. */
  function column([x, y, z]: Point, radius: number, height: number, index: number) {
    const yaw = index * .83, tip = (noise(index * 29) - .5) * .12;
    add(new CylinderGeometry(radius * .94, radius, height, 6), [x, y + height / 2, z], pick(stone, index + 1), yaw);
    add(new CylinderGeometry(radius * .8, radius * .94, radius * .5, 6).rotateX(tip), [x, y + height + radius * .2, z], pick(stone, index + 4), yaw, rock, .14);
  }

  /** Cluster of jagged obsidian shards. */
  function spires([x, y, z]: Point, size: number, key: number) {
    const shards = 3 + Math.floor(noise(key * 7) * 3);
    for (let k = 0; k < shards; k++) {
      const a = key + k * 2.3, d = k ? size * (.35 + .25 * noise(key + k)) : 0;
      const h = size * (k ? 1.2 + noise(key * 3 + k) : 2.4 + noise(key * 5));
      const r = size * (k ? .22 : .32);
      const lean = (noise(key + k * 11) - .5) * .35;
      add(new ConeGeometry(r, h, 5).translate(0, h / 2, 0).rotateZ(lean).rotateX(lean * .7),
        [x + Math.cos(a) * d, y - .02, z + Math.sin(a) * d], pick(stone, key + k), a, rock, .3);
    }
    for (let k = 0; k < 5; k++) {
      const a = key * 2 + k * 1.3;
      add(new DodecahedronGeometry(size * .13, 0), [x + Math.cos(a) * size * .7, y + .02, z + Math.sin(a) * size * .7], pick(stone, k), a);
    }
  }

  /** Thin zigzag of glowing lava running through cracked ground. */
  function crack(x: number, z: number, key: number) {
    let px = x, pz = z, heading = noise(key) * tau;
    for (let s = 0; s < 4; s++) {
      heading += (noise(key * 3 + s) - .5) * 1.6;
      const len = .14 + .14 * noise(key + s * 7);
      const nx = px + Math.cos(heading) * len, nz = pz + Math.sin(heading) * len;
      if (!landscape.isDry(nx, nz) || clearTrack(nx, nz) < .28) break;
      const y = Math.max(landscape.surfaceHeight(px, pz), landscape.surfaceHeight(nx, nz)) + .008;
      add(new BoxGeometry(len, .012, .026 - s * .004), [(px + nx) / 2, y, (pz + nz) / 2], s ? '#ff7a1e' : '#ffb340', -heading, glow, .2);
      add(new BoxGeometry(len * 1.05, .008, .05), [(px + nx) / 2, y - .004, (pz + nz) / 2], '#8c2a12', -heading, glow, .1);
      px = nx; pz = nz;
    }
  }

  function torch([x, y, z]: Point, key: number) {
    add(new CylinderGeometry(.06, .075, .05, 6), [x, y + .025, z], stone[2], key);
    add(new CylinderGeometry(.022, .028, .34, 5), [x, y + .2, z], pick(wood, key), key);
    add(new CylinderGeometry(.06, .035, .06, 6), [x, y + .39, z], '#2a2224', key);
    add(new ConeGeometry(.045, .13, 6), [x, y + .48, z], '#ff8a2a', key, glow, .1);
    add(new ConeGeometry(.024, .09, 6), [x, y + .48, z], '#ffe27a', key, glow, .1);
  }

  function campfire([x, y, z]: Point, key: number) {
    for (let j = 0; j < 7; j++) {
      const a = j * tau / 7;
      add(new IcosahedronGeometry(.05, 0).scale(1, .7, 1), [x + Math.cos(a) * .13, y + .03, z + Math.sin(a) * .13], pick(stone, j), a);
    }
    for (let j = 0; j < 3; j++) add(new CylinderGeometry(.02, .02, .22, 5).rotateZ(Math.PI / 2 - .3), [x, y + .05, z], pick(wood, j), key + j * 1.05);
    add(new ConeGeometry(.08, .22, 6), [x, y + .15, z], '#ff6b19', key, glow, .1);
    add(new ConeGeometry(.045, .15, 6), [x + .02, y + .17, z], '#ffd568', key, glow, .1);
    fires.push([x, y + .3, z]);
  }

  function signpost([x, y, z]: Point, yaw: number) {
    add(new BoxGeometry(.04, .4, .04), [x, y + .2, z], wood[2], yaw);
    add(new BoxGeometry(.26, .11, .025).translate(.06, 0, 0), [x, y + .32, z], wood[3], yaw);
    add(new DodecahedronGeometry(.05, 0), [x + .04, y + .02, z + .04], stone[1], yaw);
  }

  function bench([x, y, z]: Point, yaw: number) {
    add(new BoxGeometry(.3, .03, .09), [x, y + .1, z], wood[1], yaw);
    for (const s of [-1, 1]) add(new BoxGeometry(.03, .1, .08), [x + Math.cos(yaw) * s * .12, y + .05, z - Math.sin(yaw) * s * .12], wood[2], yaw);
  }

  // 1. Small volcanoes ringing the far rim, each with a smoke plume.
  const order = [...rim.keys()].sort((a, b) => ((rim[b][0] - cx) + (rim[b][2] - cz)) - ((rim[a][0] - cx) + (rim[a][2] - cz)));
  const cones: Point[] = [];
  for (const sector of order) {
    if (cones.length >= 6) break;
    if (nearFall(sector) || cones.some(([x, , z]) => Math.hypot(x - rimPoint(sector, .84)[0], z - rimPoint(sector, .84)[1]) < 2.2)) continue;
    const [x, z] = rimPoint(sector, .82 + .06 * noise(sector + seed));
    const radius = .55 + .3 * noise(seed + sector * 23);
    const vent = reserve(x, z, radius * .85, .45, .7);
    if (!vent) continue;
    const height = radius * (1.3 + .45 * noise(sector * 3));
    const { rock: shell, heat } = volcano(radius, height, sector * 9);
    rock.push(shell.translate(...vent));
    glow.push(heat.translate(...vent));
    plumes.push([vent[0], vent[1] + height * .9, vent[2], .65 + .5 * radius]);
    cones.push(vent);
  }

  // 2. Columnar basalt cliffs: rows of hexagonal columns hugging the island wall.
  for (let i = 0; i < rim.length; i++) {
    const [rx, ry, rz] = rim[i], [nx, , nz] = rim[(i + 1) % rim.length];
    if (nearFall(i) || landscape.scourAt(rx, rz) > .15) continue;
    const ox = (rx - cx), oz = (rz - cz), ol = Math.hypot(ox, oz) || 1;
    for (let k = 0; k < 3; k++) {
      const t = k / 3 + .12 * noise(i * 5 + k);
      const radius = .16 + .08 * noise(i * 31 + k);
      const px = rx + (nx - rx) * t - ox / ol * radius * .55, pz = rz + (nz - rz) * t - oz / ol * radius * .55;
      const top = ry - .04 - .28 * noise(i + k * 9);
      const height = 1.6 + 1.5 * noise(i * 6 + k + seed);
      column([px, top - height, pz], radius, height, i * 3 + k);
    }
  }

  // 2a. Plateau walls: dress each tier riser in basalt columns and pool lava in the gorge at its foot.
  {
    const xs = rim.map(([x]) => x), zs = rim.map(([, , z]) => z);
    const step = .17;
    let gorge = 0;
    for (let x = Math.min(...xs); x < Math.max(...xs); x += step) for (let z = Math.min(...zs); z < Math.max(...zs); z += step) {
      const jx = x + (noise(x * 13 + z * 7) - .5) * .08, jz = z + (noise(x * 5 + z * 17) - .5) * .08;
      if (!landscape.isDry(jx, jz) || clearTrack(jx, jz) < .4 || blocked(jx, jz, .05)) continue;
      const h = landscape.surfaceHeight(jx, jz);
      let low = h, lx = jx, lz = jz, high = h;
      for (let k = 0; k < 8; k++) {
        const a = k * tau / 8, px = jx + Math.cos(a) * .24, pz = jz + Math.sin(a) * .24;
        const ph = landscape.surfaceHeight(px, pz);
        if (!Number.isFinite(ph)) continue;
        if (ph < low) { low = ph; lx = px; lz = pz; }
        high = Math.max(high, ph);
      }
      if (high - low < .32) continue;
      const key = Math.floor(x * 31 + z * 57);
      // Column from the gorge floor up to just under the shelf lip.
      const r = .075 + .05 * noise(key);
      const top = high - .04 - .1 * noise(key * 3);
      if (top - low > .12) column([jx, low - .08, jz], r, top - low + .04, key);
      // Lava gathers at the foot of the taller risers.
      if (high - low > .55 && clearTrack(lx, lz) > .42 && landscape.isDry(lx, lz) && gorge < 160 && noise(key * 7) > .35) {
        const size = .12 + .1 * noise(key * 11);
        add(new CylinderGeometry(size, size * 1.1, .03, 7).scale(1.3, 1, .8), [lx, low + .012, lz], noise(key) > .5 ? '#ff6a14' : '#ff8f2a', key, glow, .25);
        add(new CylinderGeometry(size * .5, size * .55, .034, 6).scale(1.3, 1, .8), [lx, low + .016, lz], '#ffd15a', key + 1, glow, .2);
        gorge++;
      }
    }
  }

  // 2b. Raised basalt mesas: tight packs of flat-topped hexagonal columns, like stepped plateaus.
  let mesas = 0;
  for (let i = 0; i < 400 && mesas < 12; i++) {
    const [x, z] = rimPoint(Math.floor(noise(i * 61 + seed) * rim.length), .25 + .65 * noise(i * 43 + seed));
    const size = .32 + .22 * noise(i * 7);
    const point = reserve(x, z, size, .32, .3);
    if (!point) continue;
    const base = .2 + .35 * noise(i * 11);
    const r = size * .34;
    column([point[0], point[1] - .05, point[2]], r, base + .05, i * 7);
    for (let k = 0; k < 6; k++) {
      const a = k * tau / 6 + i;
      const h = base * (.55 + .5 * noise(i * 13 + k)) + .05;
      column([point[0] + Math.cos(a) * r * 1.7, point[1] - .05, point[2] + Math.sin(a) * r * 1.7], r * (.8 + .25 * noise(k + i)), h, i * 7 + k + 1);
    }
    if (i % 3 === 0) add(new BoxGeometry(size * .9, .01, .03), [point[0], point[1] + base + .06, point[2]], '#ff7a1e', i, glow, .1);
    mesas++;
  }

  // 3. Jagged spires along the rim, rubble at the lip.
  for (let i = 0; i < rim.length; i += 2) {
    if (nearFall(i)) continue;
    const [x, z] = rimPoint(i, .9 + .05 * noise(seed + i * 5));
    const size = .14 + .16 * noise(seed + i * 17);
    const point = reserve(x, z, size * .8, .38, .5);
    if (point) spires(point, size * (i % 6 < 3 ? 1.5 : 1), i);
  }
  for (let i = 0; i < rim.length; i++) {
    if (nearFall(i)) continue;
    const [x, z] = rimPoint(i, .97);
    if (clearTrack(x, z) < .3 || blocked(x, z, .05)) continue;
    const y = rim[i][1];
    add(new DodecahedronGeometry(.05 + .05 * noise(i * 3), 0).scale(1, .7, 1), [x, y + .02, z], pick(stone, i), i);
  }

  // 4. Torches lining the lanes, campfires, signposts and benches.
  let torches = 0;
  for (let i = 0; i < 900 && torches < 22; i++) {
    const [x, z] = rimPoint(Math.floor(noise(i * 37 + seed) * rim.length), .1 + .82 * noise(i * 53 + seed));
    const gap = clearTrack(x, z);
    if (gap < .34 || gap > .5) continue;
    const point = reserve(x, z, .07, .26, .2);
    if (!point) continue;
    torch(point, i);
    if (torches % 4 === 0) fires.push([point[0], point[1] + .55, point[2]]);
    torches++;
  }
  const props: [string, number, number][] = [['fire', .2, .35], ['fire', .2, .35], ['fire', .2, .35], ['fire', .2, .35], ['sign', .13, .28], ['sign', .13, .28], ['sign', .13, .28], ['bench', .17, .28], ['bench', .17, .28]];
  props.forEach(([kind, radius, margin], k) => {
    for (let tries = 0; tries < 80; tries++) {
      const [x, z] = rimPoint(Math.floor(noise(k * 53 + tries * 7 + seed) * rim.length), .15 + .75 * noise(k * 17 + tries * 3 + seed));
      const point = reserve(x, z, radius, margin, .2);
      if (!point) continue;
      const yaw = noise(k + tries) * tau;
      if (kind === 'fire') campfire(point, k);
      else if (kind === 'sign') signpost(point, yaw);
      else bench(point, yaw);
      break;
    }
  });

  // 5. Boulders, flat slabs, pebbles and glowing ground cracks.
  for (let i = 0; i < 1100; i++) {
    const [x, z] = rimPoint(Math.floor(noise(i * 93 + seed) * rim.length), .08 + .86 * noise(i * 71 + seed));
    const roll = noise(i * 13 + seed);
    if (roll < .16) {
      const size = .09 + noise(i * 103 + seed) * .16;
      const point = reserve(x, z, size, .26);
      if (!point) continue;
      const [px, y, pz] = point;
      add(new DodecahedronGeometry(size, 0).scale(1.1, .7 + .4 * noise(i), .9), [px, y + size * .45, pz], pick(stone, i), i * .51);
      add(new DodecahedronGeometry(size * .5, 0), [px + size * .8, y + size * .2, pz - size * .3], pick(stone, i + 3), i);
      continue;
    }
    if (!landscape.isDry(x, z) || clearTrack(x, z) < .34 || blocked(x, z, .1)) continue;
    const y = landscape.surfaceHeight(x, z);
    if (roll < .3) crack(x, z, i);
    else if (roll < .55) {
      add(new IcosahedronGeometry(.03 + .03 * noise(i), 0).scale(1, .6, 1), [x, y + .01, z], pick(stone, i), i);
      add(new IcosahedronGeometry(.022, 0), [x + .05, y + .01, z + .03], pick(stone, i + 2), i + 1);
    } else if (roll < .62) {
      // Ember-lit pebble.
      add(new IcosahedronGeometry(.02, 0), [x, y + .012, z], '#ff7d2a', i, glow, .2);
    }
  }

  // 6. Floating rock shards with glowing seams, and dark smoke banks below the island.
  for (let i = 0; i < 9; i++) {
    const sector = Math.floor((i + .4) / 9 * rim.length + noise(i + seed) * 3);
    const [x, z] = rimPoint(sector, 1.13 + .18 * noise(i * 3));
    const y = rim[sector % rim.length][1] - .9 - 2.2 * noise(i * 5);
    const r = .13 + .2 * noise(i * 9);
    add(new ConeGeometry(r, r * 2.4, 6).rotateX(Math.PI), [x, y - r * .7, z], pick(stone, i), i);
    add(new DodecahedronGeometry(r * .95, 0).scale(1, .45, 1), [x, y + r * .4, z], pick(stone, i + 2), i);
    if (i % 2) add(new BoxGeometry(r * 1.4, .012, .025), [x, y + r * .6, z], '#ff7a1e', i, glow, .1);
  }
  for (let i = 0; i < rim.length * 1.2; i++) {
    const sector = Math.floor(i / 1.2);
    const [x, z] = rimPoint(sector, 1.08 + .5 * noise(i * 3 + seed));
    const y = rim[sector % rim.length][1] - 5 - 1.3 * noise(i * 7);
    for (let k = 0; k < 4; k++) {
      const a = i + k * 1.4, r = (.55 + .5 * noise(i * 5 + k)) * (k ? .75 : 1.1);
      const lit = nearFall(sector) && k === 0 && i % 3 === 0;
      add(new IcosahedronGeometry(r, 1).scale(1.5, .55, 1.25),
        [x + Math.cos(a) * r * .85 * Math.min(k, 1), y + (k ? r * .2 : r * .35), z + Math.sin(a) * r * .85 * Math.min(k, 1)],
        lit ? '#4d3236' : k % 2 ? '#2f2935' : '#3a3240', a, mist, .15);
    }
  }


  function merge(pieces: BufferGeometry[]) {
    const result = pieces.length ? mergeGeometries(pieces) : null;
    pieces.forEach((piece) => piece.dispose());
    return result;
  }
  return { basalt: merge(rock), vents: merge(glow), smokeBank: merge(mist), plumes, fires: fires.slice(0, 6) };
}

const PUFFS = 26;
const smokeVertex = /* glsl */ `
  attribute float aAge;
  attribute float aSeed;
  attribute float aSize;
  uniform float uPixels;
  varying float vAge;
  varying float vSeed;
  void main() {
    vAge = aAge;
    vSeed = aSeed;
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * view;
    // Orthographic camera: world size times the vertical projection scale gives framebuffer pixels.
    gl_PointSize = aSize * projectionMatrix[1][1] * uPixels;
  }
`;
const smokeFragment = /* glsl */ `
  varying float vAge;
  varying float vSeed;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
    return v;
  }
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    uv.y = -uv.y;
    // Rotate each puff so the billows never line up.
    float r = vSeed * 6.2831;
    uv = mat2(cos(r), -sin(r), sin(r), cos(r)) * uv;
    float billow = fbm(uv * 3.2 + vSeed * 17.0 + vAge * 1.4);
    float d = length(uv) * 2.0 + (billow - 0.5) * 0.75;
    float body = 1.0 - smoothstep(0.35, 1.0, d);
    if (body <= 0.01) discard;
    // Young smoke is dark ash lit orange from the crater; it greys and thins as it rises.
    vec3 ash = vec3(0.025, 0.02, 0.025), grey = vec3(0.17, 0.155, 0.16), ember = vec3(0.9, 0.22, 0.04);
    vec3 color = mix(ash, grey, smoothstep(0.05, 0.7, vAge));
    color = mix(color, ember, (1.0 - smoothstep(0.0, 0.22, vAge)) * 0.55 * (0.4 + 0.6 * (1.0 - uv.y - 0.5)));
    // Soft top light and a shaded underside give each puff volume.
    color *= 0.72 + 0.5 * smoothstep(-0.5, 0.5, uv.y + uv.x * 0.3) + 0.25 * (billow - 0.5);
    float fade = smoothstep(0.0, 0.08, vAge) * (1.0 - smoothstep(0.45, 1.0, vAge));
    gl_FragColor = vec4(color, body * fade * 0.78);
    #include <colorspace_fragment>
  }
`;

/** Soft, billowing smoke columns: dark ash glowing at the crater, greying and drifting downwind as it fades. */
function SmokePlumes({ plumes, animate }: { plumes: readonly Plume[]; animate: boolean }) {
  const { gl, size } = useThree();
  const count = plumes.length * PUFFS;
  const geometry = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute('aAge', new Float32BufferAttribute(new Float32Array(count), 1));
    g.setAttribute('aSize', new Float32BufferAttribute(new Float32Array(count), 1));
    g.setAttribute('aSeed', new Float32BufferAttribute(Float32Array.from({ length: count }, (_, i) => noise(i * 7.3)), 1));
    return g;
  }, [count]);
  const material = useMemo(() => new ShaderMaterial({
    uniforms: { uPixels: { value: 1 } }, vertexShader: smokeVertex, fragmentShader: smokeFragment,
    transparent: true, depthWrite: false,
  }), []);
  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  material.uniforms.uPixels.value = size.height * gl.getPixelRatio() * .5;
  const place = (t: number) => {
    const position = geometry.getAttribute('position') as Float32BufferAttribute;
    const ages = geometry.getAttribute('aAge') as Float32BufferAttribute;
    const sizes = geometry.getAttribute('aSize') as Float32BufferAttribute;
    plumes.forEach(([x, y, z, scale], p) => {
      for (let k = 0; k < PUFFS; k++) {
        const i = p * PUFFS + k, seed = noise(i * 3.1);
        const age = (t * (.055 + .02 * seed) / Math.sqrt(scale) + k / PUFFS + p * .37) % 1;
        // Fast at the vent, slowing as the column spreads; the wind bends it toward the camera's right.
        const rise = (1 - (1 - age) ** 1.7) * 2.4 * scale;
        const wind = age ** 1.6 * scale;
        const swirl = Math.sin(t * .7 + i * 1.7) * .09 * scale * age + (seed - .5) * .16 * scale * Math.sqrt(age);
        position.setXYZ(i,
          x - .85 * wind + swirl,
          y + rise + .05 * Math.sin(t * 1.3 + i) * age,
          z + .55 * wind + (noise(i * 5.7) - .5) * .18 * scale * Math.sqrt(age));
        ages.setX(i, age);
        sizes.setX(i, (.24 + 1.35 * age ** .7) * scale * (.8 + .4 * seed));
      }
    });
    position.needsUpdate = ages.needsUpdate = sizes.needsUpdate = true;
  };
  useLayoutEffect(() => place(0));
  useFrame(({ clock }) => { if (animate) place(clock.getElapsedTime()); });
  if (!plumes.length) return null;
  return <points name="ember-smoke" geometry={geometry} material={material} frustumCulled={false} renderOrder={2} />;
}

export function EmberScenery({ board, spacing, landscape, placements, cottage, vent, animate = true }: {
  board: Board; spacing: number; landscape: CanyonLandscape; placements: readonly TileSceneryPlacement[];
  cottage: StartHousePlacement | null; vent: MutableRefObject<AtmospherePoint | null>; animate?: boolean;
}) {
  const crater = useMemo(() => {
    const lake = landscape.basins[0];
    if (!lake) return undefined;
    const radius = lake.radius * .78, height = Math.min(1.82, 1.1 + .36 * radius);
    return {
      point: [lake.x, lake.waterY - .26, lake.z] as Point,
      radius, height, ...volcano(radius, height, 2),
    };
  }, [landscape]);
  const { basalt, vents, smokeBank, plumes, fires } = useMemo(() => scenery(board, spacing, landscape, placements, crater, cottage),
    [board, spacing, landscape, placements, crater, cottage]);
  const allPlumes = useMemo(() => crater ? [...plumes, [crater.point[0], crater.point[1] + crater.height * .95, crater.point[2], 1.5] as Plume] : plumes, [plumes, crater]);
  useLayoutEffect(() => {
    vent.current = crater ? [crater.point[0], crater.point[1] + crater.height * .87, crater.point[2]] : null;
    return () => { vent.current = null; };
  }, [crater, vent]);
  useEffect(() => () => { crater?.rock.dispose(); crater?.heat.dispose(); }, [crater]);
  useEffect(() => () => { basalt?.dispose(); vents?.dispose(); smokeBank?.dispose(); }, [basalt, vents, smokeBank]);
  const flicker = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (!animate || !flicker.current) return;
    const t = clock.getElapsedTime();
    flicker.current.children.forEach((light, i) => { (light as unknown as { intensity: number }).intensity = 1.1 + .4 * Math.sin(t * 9 + i * 2) + .2 * Math.sin(t * 14 + i); });
  });
  return <>
    {crater && <group name="ember-main-crater" position={crater.point}>
      <mesh geometry={crater.rock} castShadow receiveShadow>
        <meshStandardMaterial vertexColors side={DoubleSide} roughness={.95} flatShading />
      </mesh>
      <mesh geometry={crater.heat}><meshBasicMaterial vertexColors side={DoubleSide} toneMapped={false} /></mesh>
      <pointLight position={[0, crater.height + .12, 0]} color="#fb6a2d" intensity={2.7} distance={3.1} />
    </group>}
    {basalt && <mesh name="ember-basalts" geometry={basalt} castShadow receiveShadow>
      <meshStandardMaterial vertexColors side={DoubleSide} roughness={.96} flatShading />
    </mesh>}
    {vents && <mesh name="ember-glowing-vents" geometry={vents}><meshBasicMaterial vertexColors side={DoubleSide} toneMapped={false} /></mesh>}
    {smokeBank && <mesh name="ember-smoke-bank" geometry={smokeBank}><meshStandardMaterial vertexColors flatShading roughness={1} /></mesh>}
    <SmokePlumes plumes={allPlumes} animate={animate} />
    <group ref={flicker}>{fires.map((p, i) => <pointLight key={i} position={p} color="#ff8a3c" intensity={1.1} distance={1.6} />)}</group>
  </>;
}

/** Red torii finish gate on a basalt plinth, with braziers and a fluttering finish flag. */
export function EmberToriiGate({ foundation = 0, animate = true }: { foundation?: number; animate?: boolean }) {
  const flag = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (!animate || !flag.current) return;
    const t = clock.getElapsedTime();
    flag.current.rotation.y = .25 * Math.sin(t * 2.4);
    flag.current.scale.x = 1 - .08 * Math.sin(t * 4.1);
  });
  const red = '#c3352a', black = '#1e1a1c', basalt = '#3b3638';
  return <group rotation={[0, Math.PI / 5, 0]} name="ember-torii-gate">
    {foundation > 0 && <mesh name="ember-finish-foundation" position={[0, -foundation / 2 - .009, -.13]} castShadow receiveShadow>
      <cylinderGeometry args={[.6, .68, foundation, 8]} />
      <meshStandardMaterial color="#363133" roughness={.94} flatShading />
    </mesh>}
    <mesh position={[0, .02, -.23]} receiveShadow><boxGeometry args={[1.08, .05, .42]} /><meshStandardMaterial color={basalt} roughness={.95} flatShading /></mesh>
    {[-.36, .36].map((x) => <group key={x} position={[x, 0, -.23]}>
      <mesh position={[0, .08, 0]} castShadow><cylinderGeometry args={[.08, .09, .08, 8]} /><meshStandardMaterial color={black} roughness={.8} /></mesh>
      <mesh position={[0, .38, 0]} castShadow><cylinderGeometry args={[.05, .058, .62, 10]} /><meshStandardMaterial color={red} roughness={.7} /></mesh>
    </group>)}
    {/* Nuki tie beam, shimaki and the upswept black kasagi on top. */}
    <mesh position={[0, .5, -.23]} castShadow><boxGeometry args={[.94, .05, .06]} /><meshStandardMaterial color={red} roughness={.7} /></mesh>
    <mesh position={[0, .64, -.23]} castShadow><boxGeometry args={[1.02, .05, .09]} /><meshStandardMaterial color={red} roughness={.7} /></mesh>
    <mesh position={[0, .69, -.23]} castShadow><boxGeometry args={[1.08, .05, .11]} /><meshStandardMaterial color={black} roughness={.6} /></mesh>
    {[-1, 1].map((s) => <mesh key={s} position={[s * .58, .715, -.23]} rotation={[0, 0, s * .35]} castShadow><boxGeometry args={[.14, .045, .11]} /><meshStandardMaterial color={black} roughness={.6} /></mesh>)}
    <mesh position={[0, .57, -.26]}><boxGeometry args={[.1, .11, .02]} /><meshStandardMaterial color="#e2b14a" metalness={.4} roughness={.4} /></mesh>
    {/* Braziers flanking the gate. */}
    {[-.52, .52].map((x) => <group key={x} position={[x, .04, -.42]}>
      <mesh position={[0, .08, 0]}><cylinderGeometry args={[.02, .03, .16, 6]} /><meshStandardMaterial color={black} /></mesh>
      <mesh position={[0, .17, 0]}><cylinderGeometry args={[.06, .035, .05, 8]} /><meshStandardMaterial color="#2a2224" /></mesh>
      <mesh position={[0, .24, 0]}><coneGeometry args={[.045, .12, 6]} /><meshBasicMaterial color="#ff8a2a" toneMapped={false} /></mesh>
    </group>)}
    <pointLight position={[0, .4, -.5]} color="#ff7a32" intensity={1.4} distance={2.2} />
    {/* Finish flag on a pole behind the gate. */}
    <group position={[.2, .04, .05]}>
      <mesh position={[0, .55, 0]} castShadow><cylinderGeometry args={[.012, .014, 1.1, 6]} /><meshStandardMaterial color="#2b2526" /></mesh>
      <group ref={flag} position={[0, 1, 0]}>
        <mesh position={[.13, 0, 0]} castShadow><boxGeometry args={[.26, .17, .008]} /><meshStandardMaterial color="#f3efe6" side={DoubleSide} roughness={.8} /></mesh>
        <mesh position={[.13, 0, -.006]}><boxGeometry args={[.07, .1, .006]} /><meshStandardMaterial color="#1e1a1c" /></mesh>
        <mesh position={[.13, 0, .006]}><boxGeometry args={[.07, .1, .006]} /><meshStandardMaterial color="#1e1a1c" /></mesh>
      </group>
    </group>
  </group>;
}
