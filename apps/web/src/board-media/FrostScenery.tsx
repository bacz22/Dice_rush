import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, Float32BufferAttribute,
  IcosahedronGeometry, Quaternion, SphereGeometry, Vector3, type Group,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Board } from '@dice-rush/shared-types';
import type { CanyonLandscape } from './CanyonIsland';
import { createBoardClearance } from './forest-world';
import { IceCastle, WavingYeti } from './FrostLandmarks';
import type { TileSceneryPlacement } from './tile-scenery';

type Point = [number, number, number];
type Site = { point: Point; radius: number };
type Landmark = { point: Point; scale: number };
const tau = Math.PI * 2;
const up = new Vector3(0, 1, 0);
const snow = ['#f6f9fc', '#eaf1f8', '#dde8f3', '#ffffff'];
const needles = ['#2c5a4c', '#356555', '#244c42', '#3f7060', '#2f5f57'];
const rocks = ['#7d8796', '#97a1ae', '#646f7e', '#adb6c1', '#58616f'];
const ices = ['#7fb7e6', '#9fd0f2', '#5f9fd6', '#c3e5fa', '#6aaee6'];
const wood = ['#6d4c33', '#80593a', '#5a3e2b'];

function random(seed: number) {
  const value = Math.sin(seed * 29.731 + 1.7) * 43758.55;
  return value - Math.floor(value);
}

/** Pick open, dry ground for the three big landmarks, each pulled toward its side of the island as in the concept art. */
function findLandmarks(board: Board, spacing: number, landscape: CanyonLandscape, placements: readonly TileSceneryPlacement[]) {
  const clear = createBoardClearance(board, spacing);
  const outline = landscape.outline;
  const xs = outline.map(([x]) => x), zs = outline.map(([, , z]) => z);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  const rx = (Math.max(...xs) - Math.min(...xs)) / 2, rz = (Math.max(...zs) - Math.min(...zs)) / 2;
  const finish = board.nodes.find((node) => node.id === board.finishNodeId);
  const taken: Site[] = finish ? [{ point: [finish.x * spacing + .36, 0, finish.y * spacing + .46], radius: 1 }] : [];
  const candidates: { x: number; z: number; room: number; u: number; v: number }[] = [];
  for (let x = cx - rx; x <= cx + rx; x += .3) for (let z = cz - rz; z <= cz + rz; z += .3) {
    const room = Math.min(clear(x, z) - .4, 1.8);
    if (room < .55) continue;
    const ring = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [x + Math.cos(k * tau / 8) * room * .85, z + Math.sin(k * tau / 8) * room * .85]);
    if (!landscape.isDry(x, z) || ring.some(([px, pz]) => !landscape.isDry(px, pz))) continue;
    const heights = ring.map(([px, pz]) => landscape.surfaceHeight(px, pz));
    if (Math.max(...heights) - Math.min(...heights) > .5) continue;
    if (placements.some(({ position, radius }) => Math.hypot(position[0] - x, position[2] - z) < room + radius)) continue;
    candidates.push({ x, z, room, u: (x - cx) / rx, v: (z - cz) / rz });
  }
  // Camera looks toward +x/+z; screen right is (-x, +z).
  const pick = (base: number, size: number, score: (c: typeof candidates[number]) => number): Landmark | undefined => {
    let best: typeof candidates[number] | undefined, top = -Infinity;
    for (const c of candidates) {
      const scale = Math.min(1, c.room / base);
      if (scale < .42) continue;
      if (taken.some(({ point, radius }) => Math.hypot(point[0] - c.x, point[2] - c.z) < radius + base * scale)) continue;
      const s = score(c) + scale * size;
      if (s > top) { top = s; best = c; }
    }
    if (!best) return undefined;
    const scale = Math.min(1, best.room / base);
    const point: Point = [best.x, landscape.surfaceHeight(best.x, best.z) - .04, best.z];
    taken.push({ point, radius: base * scale });
    return { point, scale };
  };
  const castle = pick(1.35, 2.2, (c) => .9 * c.v + .5 * c.u);
  const yeti = pick(.55, .4, (c) => .9 * (c.v - c.u) - .4 * (c.u + c.v));
  return { castle, yeti };
}

function buildScenery(board: Board, spacing: number, landscape: CanyonLandscape, placements: readonly TileSceneryPlacement[], landmarks: Site[]) {
  const land: BufferGeometry[] = [], frozen: BufferGeometry[] = [], lights: BufferGeometry[] = [], mist: BufferGeometry[] = [];
  const clearTrack = createBoardClearance(board, spacing);
  const occupied: Site[] = [...landmarks];
  const finish = board.nodes.find((node) => node.id === board.finishNodeId);
  if (finish) occupied.push({ point: [finish.x * spacing + .36, 0, finish.y * spacing + .46], radius: .95 });
  const outline = landscape.outline;
  const [cx, cz] = outline.reduce(([x, z], [px, , pz]) => [x + px / outline.length, z + pz / outline.length], [0, 0]);
  const seed = board.seed ?? 0;
  const fires: Point[] = [];

  function add(shape: BufferGeometry, point: Point, color: string, yaw = 0, batch = land, vary = .2) {
    const mesh = shape.index ? shape.toNonIndexed() : shape;
    if (mesh !== shape) shape.dispose();
    mesh.deleteAttribute('uv');
    mesh.rotateY(yaw).translate(...point);
    const tint = new Color(color);
    const count = mesh.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const shade = 1 - vary / 2 + vary * random(Math.floor(i / 3) + point[0] * 11 + point[2] * 21);
      colors.set([tint.r * shade, tint.g * shade, tint.b * shade], i * 3);
    }
    mesh.setAttribute('color', new Float32BufferAttribute(colors, 3));
    batch.push(mesh);
  }

  const blocked = (x: number, z: number, pad = 0) => occupied.some(({ point, radius }) => Math.hypot(x - point[0], z - point[2]) < radius + pad)
    || placements.some(({ position, radius }) => Math.hypot(x - position[0], z - position[2]) < radius + pad);

  function reserve(x: number, z: number, radius: number, margin: number, slope = .45): Point | undefined {
    if (clearTrack(x, z) < radius + margin || blocked(x, z, radius + .1)) return;
    const footprint = [[x, z], [x - radius, z], [x + radius, z], [x, z - radius], [x, z + radius]];
    if (footprint.some(([px, pz]) => !landscape.isDry(px, pz))) return;
    const heights = footprint.map(([px, pz]) => landscape.surfaceHeight(px, pz));
    const low = Math.min(...heights);
    if (Math.max(...heights) - low > slope) return;
    const point: Point = [x, low - .036, z];
    occupied.push({ point, radius });
    return point;
  }

  function rim(index: number, inset: number) {
    const [x, , z] = outline[((index % outline.length) + outline.length) % outline.length];
    return [cx + (x - cx) * inset, cz + (z - cz) * inset] as const;
  }

  function limb(from: Point, to: Point, width: number, color: string, batch = land) {
    const start = new Vector3(...from), end = new Vector3(...to), axis = end.clone().sub(start);
    const center = start.clone().lerp(end, .5);
    add(new CylinderGeometry(width * .7, width, axis.length(), 6).applyQuaternion(new Quaternion().setFromUnitVectors(up, axis.normalize())),
      [center.x, center.y, center.z], color, 0, batch);
  }

  /** Snow-laden fir: short trunk, four needle tiers, each with a snow mantle and a few drooping clumps. */
  function pine([x, y, z]: Point, scale: number, key: number) {
    const lean = (random(key * 7) - .5) * .08;
    add(new CylinderGeometry(.04 * scale, .06 * scale, .22 * scale, 6), [x, y + .1 * scale, z], wood[key % 3]);
    const tiers = 4;
    for (let t = 0; t < tiers; t++) {
      const f = t / tiers, r = (.36 - f * .24) * scale, h = (.42 - f * .1) * scale, base = y + (.16 + f * .5) * scale;
      add(new ConeGeometry(r, h, 7).rotateZ(lean), [x + lean * f, base + h / 2, z], needles[(key + t) % needles.length], key + t * 1.3, land, .26);
      // Snow mantle on the upper slope of each tier and a few clumps on the branch tips.
      add(new ConeGeometry(r * .78, h * .52, 7).rotateZ(lean), [x + lean * f, base + h * .74, z], snow[t % snow.length], key + t * 1.3 + .2, land, .08);
      for (let k = 0; k < 3; k++) {
        const a = key + t * 2.1 + k * tau / 3;
        add(new IcosahedronGeometry(.05 * scale, 0).scale(1.3, .55, 1), [x + Math.cos(a) * r * .8, base + .03 * scale, z + Math.sin(a) * r * .8], snow[(k + t) % snow.length], a, land, .06);
      }
    }
    add(new ConeGeometry(.05 * scale, .14 * scale, 6), [x + lean * .9, y + (.16 + .5 + .32) * scale, z], snow[0]);
    // Snow drift around the roots.
    add(new IcosahedronGeometry(.22 * scale, 1).scale(1.3, .22, 1.2), [x, y + .02, z], snow[1], key, land, .06);
  }

  /** Faceted glacier peak with ice faces, a snow cap and snow streaks running down the ridges. */
  function mountain([x, y, z]: Point, radius: number, height: number, key: number) {
    const faces = [ices[2], ices[0], '#4f8cc6', ices[1]];
    add(new ConeGeometry(radius, height, 5).rotateY(key), [x, y + height / 2, z], faces[key % faces.length], key, land, .3);
    for (let i = 0; i < 3; i++) {
      const a = key * 1.7 + i * tau / 3, r = radius * (.5 + .15 * random(key + i)), h = height * (.48 + .2 * random(key * 3 + i));
      add(new ConeGeometry(r, h, 5).rotateY(a), [x + Math.cos(a) * radius * .55, y + h / 2, z + Math.sin(a) * radius * .55], faces[(key + i + 1) % faces.length], a, land, .3);
      add(new ConeGeometry(r * .45, h * .34, 5).rotateY(a), [x + Math.cos(a) * radius * .55, y + h * .84, z + Math.sin(a) * radius * .55], snow[i % snow.length], a, land, .05);
    }
    add(new ConeGeometry(radius * .46, height * .36, 5).rotateY(key), [x, y + height * .83, z], snow[0], key, land, .05);
    for (let i = 0; i < 5; i++) {
      const a = key + i * tau / 5;
      add(new BoxGeometry(.05, height * .32, .02).rotateX(-.42), [x + Math.cos(a) * radius * .38, y + height * .55, z + Math.sin(a) * radius * .38], snow[2], -a + Math.PI / 2, land, .05);
    }
    add(new IcosahedronGeometry(radius * .95, 1).scale(1.2, .18, 1.2), [x, y + .02, z], snow[1], key, land, .05);
    for (let i = 0; i < 4; i++) {
      const a = key * 2 + i * 1.6;
      add(new IcosahedronGeometry(radius * .18, 0).scale(1, .7, 1), [x + Math.cos(a) * radius * 1.05, y + .05, z + Math.sin(a) * radius * 1.05], rocks[i % rocks.length], a);
    }
  }

  function crystals([x, y, z]: Point, scale: number, key: number, batch = frozen) {
    for (let i = 0; i < 6; i++) {
      const a = key + i * 1.9, d = i ? .1 * scale : 0, h = (i ? .22 + .2 * random(key + i) : .55) * scale, r = (.05 + h * .12);
      const lean = i ? .35 : .05;
      const shard = new CylinderGeometry(r * .9, r, h, 6).translate(0, h / 2, 0);
      add(shard.rotateZ(lean).rotateY(a), [x + Math.cos(a) * d, y, z + Math.sin(a) * d], ices[(key + i) % ices.length], 0, batch, .12);
      add(new ConeGeometry(r, r * 2.4, 6).translate(0, h + r * 1.2, 0).rotateZ(lean).rotateY(a), [x + Math.cos(a) * d, y, z + Math.sin(a) * d], ices[3], 0, batch, .08);
    }
    add(new IcosahedronGeometry(.16 * scale, 1).scale(1.2, .3, 1.2), [x, y + .02, z], snow[0], key, land, .05);
  }

  function boulder([x, y, z]: Point, r: number, key: number) {
    add(new IcosahedronGeometry(r, 0).scale(1, .72, .9), [x, y + r * .5, z], rocks[key % rocks.length], key);
    add(new IcosahedronGeometry(r * .55, 0).scale(1, .7, 1), [x + r * .75, y + r * .25, z - r * .3], rocks[(key + 2) % rocks.length], key + 1);
    add(new IcosahedronGeometry(r * .9, 1).scale(1.05, .32, .95), [x, y + r * .92, z], snow[key % snow.length], key, land, .05);
    add(new IcosahedronGeometry(r * .45, 1).scale(1, .35, 1), [x + r * .75, y + r * .52, z - r * .3], snow[0], key, land, .05);
    for (let i = 0; i < 3; i++) {
      const a = key + i * 2.2;
      add(new IcosahedronGeometry(r * .18, 0), [x + Math.cos(a) * r * 1.25, y + r * .08, z + Math.sin(a) * r * 1.25], rocks[(key + i) % rocks.length], a);
    }
  }

  function igloo([x, y, z]: Point, scale: number, yaw: number) {
    add(new SphereGeometry(.42 * scale, 14, 8, 0, tau, 0, Math.PI / 2), [x, y, z], '#eef5fb', yaw, land, .14);
    // Ice-block courses as slightly darker rings.
    for (let k = 1; k < 4; k++) {
      const h = k * .1 * scale, r = Math.sqrt((.42 * scale) ** 2 - h * h) + .004;
      add(new CylinderGeometry(r, r, .012, 14, 1, true), [x, y + h, z], '#c8dbec', 0, land, .04);
    }
    const dx = -Math.sin(yaw + Math.PI / 4), dz = -Math.cos(yaw + Math.PI / 4);
    add(new CylinderGeometry(.17 * scale, .17 * scale, .3 * scale, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.atan2(dx, dz) + Math.PI / 2),
      [x + dx * .38 * scale, y, z + dz * .38 * scale], '#e4eef7', 0, land, .1);
    add(new CylinderGeometry(.11 * scale, .11 * scale, .02, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.atan2(dx, dz) + Math.PI / 2),
      [x + dx * .54 * scale, y, z + dz * .54 * scale], '#26374d', 0, land, 0);
  }

  function tent([x, y, z]: Point, scale: number, yaw: number) {
    add(new ConeGeometry(.34 * scale, .42 * scale, 4), [x, y + .21 * scale, z], '#d8c39a', yaw, land, .12);
    add(new BoxGeometry(.03, .5 * scale, .03), [x, y + .25 * scale, z], wood[0]);
    add(new ConeGeometry(.12 * scale, .3 * scale, 3).rotateX(.2), [x - Math.sin(yaw + .78) * .22 * scale, y + .12 * scale, z - Math.cos(yaw + .78) * .22 * scale], '#5a4632', yaw);
    add(new IcosahedronGeometry(.3 * scale, 1).scale(1.3, .14, 1.2), [x, y + .01, z], snow[1], yaw, land, .05);
  }

  function campfire([x, y, z]: Point, scale: number, key: number) {
    for (let i = 0; i < 7; i++) {
      const a = i * tau / 7;
      add(new IcosahedronGeometry(.045 * scale, 0), [x + Math.cos(a) * .13 * scale, y + .03, z + Math.sin(a) * .13 * scale], rocks[i % rocks.length], a);
    }
    for (let i = 0; i < 3; i++) add(new CylinderGeometry(.022 * scale, .022 * scale, .22 * scale, 6).rotateZ(Math.PI / 2 - .3), [x, y + .05, z], wood[i % 3], key + i * 1.05);
    add(new ConeGeometry(.07 * scale, .2 * scale, 6), [x, y + .15 * scale, z], '#ff9a3c', key, lights, .1);
    add(new ConeGeometry(.04 * scale, .14 * scale, 6), [x + .02, y + .18 * scale, z], '#ffe07a', key, lights, .1);
    add(new IcosahedronGeometry(.2 * scale, 1).scale(1.3, .1, 1.3), [x, y + .005, z], '#5c5a5c', key, land, .1);
    fires.push([x, y + .3 * scale, z]);
  }

  function signpost([x, y, z]: Point, scale: number, yaw: number) {
    add(new BoxGeometry(.04 * scale, .42 * scale, .04 * scale), [x, y + .21 * scale, z], wood[0], yaw);
    add(new BoxGeometry(.26 * scale, .1 * scale, .025 * scale).translate(.06 * scale, 0, 0), [x, y + .34 * scale, z], wood[1], yaw);
    add(new BoxGeometry(.22 * scale, .08 * scale, .025 * scale).translate(-.05 * scale, 0, 0), [x, y + .22 * scale, z], wood[2], yaw + .4);
    add(new BoxGeometry(.27 * scale, .03 * scale, .05 * scale).translate(.06 * scale, 0, 0), [x, y + .405 * scale, z], snow[0], yaw, land, .04);
  }

  function snowman([x, y, z]: Point, scale: number, key: number) {
    add(new IcosahedronGeometry(.13 * scale, 2), [x, y + .12 * scale, z], snow[0], key, land, .05);
    add(new IcosahedronGeometry(.09 * scale, 2), [x, y + .3 * scale, z], snow[3], key, land, .05);
    add(new ConeGeometry(.018 * scale, .08 * scale, 5).rotateX(-Math.PI / 2).rotateY(Math.PI / 4 + Math.PI), [x - .07 * scale, y + .3 * scale, z - .07 * scale], '#f08a3a', 0);
    add(new CylinderGeometry(.05 * scale, .055 * scale, .07 * scale, 8), [x, y + .41 * scale, z], '#2b2f3a');
    add(new CylinderGeometry(.11 * scale, .11 * scale, .012, 10), [x, y + .375 * scale, z], '#2b2f3a');
    add(new BoxGeometry(.2 * scale, .03 * scale, .04 * scale), [x, y + .225 * scale, z], '#c23a37', Math.PI / 4);
  }

  // 1. Glacier peaks along the far rim, the tallest at the back as in the concept.
  const back = [...Array(outline.length).keys()].map((i) => ({ i, d: (outline[i][0] - cx) + (outline[i][2] - cz) })).sort((a, b) => b.d - a.d);
  let peaks = 0;
  for (const { i } of back) {
    if (peaks >= 10) break;
    for (const inset of [.84, .76, .9, .68]) {
      const [x, z] = rim(i, inset);
      const size = .95 + .4 * random(i + seed) - peaks * .04;
      const site = reserve(x, z, size * .8, .5, 1.2);
      if (!site) continue;
      mountain(site, size, size * (2.2 + .7 * random(i * 3 + seed)), i);
      peaks++;
      break;
    }
  }
  // Smaller ice hills on the side edges.
  for (let i = 0; i < 90 && peaks < 18; i++) {
    const sector = Math.floor(random(i * 31 + seed) * outline.length);
    const [x, z] = rim(sector, .8 + .1 * random(i * 7));
    const size = .5 + .25 * random(i * 13 + seed);
    const site = reserve(x, z, size * .8, .45, 1);
    if (site) { mountain(site, size, size * 2.1, sector + 40); peaks++; }
  }

  // 2. Camp: igloo, tent, campfires, signposts and a snowman in open snowfields.
  const props: [string, number, number][] = [['igloo', .5, .55], ['tent', .38, .45], ['fire', .22, .4], ['fire', .22, .4], ['fire', .22, .4], ['sign', .14, .32], ['sign', .14, .32], ['sign', .14, .32], ['snowman', .2, .35], ['snowman', .2, .35]];
  props.forEach(([kind, radius, margin], k) => {
    for (let tries = 0; tries < 60; tries++) {
      const sector = Math.floor(random(k * 53 + tries * 7 + seed) * outline.length);
      const [x, z] = rim(sector, .3 + .6 * random(k * 17 + tries * 3 + seed));
      const site = reserve(x, z, radius, margin);
      if (!site) continue;
      const yaw = random(k + tries) * tau;
      if (kind === 'igloo') igloo(site, 1, yaw);
      else if (kind === 'tent') tent(site, 1, yaw);
      else if (kind === 'fire') campfire(site, 1, k);
      else if (kind === 'sign') signpost(site, 1, yaw);
      else snowman(site, 1, k);
      break;
    }
  });

  // 3. Pine groves of three to five trees.
  for (let g = 0; g < 170; g++) {
    const sector = Math.floor(random(g * 41 + seed) * outline.length);
    const [gx, gz] = rim(sector, .18 + .78 * random(g * 19 + seed));
    const count = 3 + Math.floor(random(g * 5) * 3);
    for (let k = 0; k < count; k++) {
      const a = g + k * 2.4, d = k ? .3 + .2 * random(g + k) : 0;
      const size = (.85 + .5 * random(g * 9 + k)) * (k ? .85 : 1.1);
      const site = reserve(gx + Math.cos(a) * d, gz + Math.sin(a) * d, size * .3, .24, .5);
      if (site) pine(site, size, g * 7 + k);
    }
  }

  // 4. Crystal outcrops, the larger ones near the back.
  for (let i = 0; i < 30; i++) {
    const sector = Math.floor(random(i * 61 + seed) * outline.length);
    const [x, z] = rim(sector, .4 + .52 * random(i * 23 + seed));
    const scale = .7 + .6 * random(i * 3);
    const site = reserve(x, z, .2 * scale, .3);
    if (site) crystals(site, scale, i);
  }

  // 5. Snowy boulders and small ground detail.
  for (let i = 0; i < 1600; i++) {
    const sector = Math.floor(random(i * 67 + seed) * outline.length);
    const [x, z] = rim(sector, .12 + .84 * random(i * 97 + seed));
    const roll = random(i * 13 + seed);
    if (roll < .14) {
      const r = .09 + .12 * random(i * 5);
      const site = reserve(x, z, r * 1.2, .22);
      if (site) boulder(site, r, i);
      continue;
    }
    if (!landscape.isDry(x, z) || clearTrack(x, z) < .38 || blocked(x, z, .15)) continue;
    const y = landscape.surfaceHeight(x, z);
    if (roll < .55) {
      // Soft snow drift.
      add(new IcosahedronGeometry(.08 + .1 * random(i), 1).scale(1.6, .25, 1.1), [x, y + .01, z], snow[i % snow.length], i, land, .05);
    } else if (roll < .72) {
      // Frozen grass tuft poking through the snow.
      for (let j = 0; j < 5; j++) {
        const tilt = j * .14 - .28, blade = .07 + random(i * 5 + j) * .09;
        add(new ConeGeometry(.018, blade, 3).rotateZ(tilt), [x + tilt * .1, y + blade * .5, z + (random(j + i) - .5) * .1], j % 2 ? '#a7b98f' : '#c9d4b8', i + j, land, .1);
      }
    } else if (roll < .86) {
      // Pebble pair.
      add(new IcosahedronGeometry(.035 + .03 * random(i), 0), [x, y + .02, z], rocks[i % rocks.length], i);
      add(new IcosahedronGeometry(.025, 0), [x + .05, y + .015, z + .03], rocks[(i + 2) % rocks.length], i + 1);
    } else {
      // Tiny ice shard.
      add(new ConeGeometry(.025, .12 + .08 * random(i * 3), 5).rotateZ((random(i) - .5) * .6), [x, y + .06, z], ices[i % ices.length], i, frozen, .1);
    }
  }

  // 6. Island lip: snow cornice on top and icicles hanging over the cliff.
  for (let i = 0; i < outline.length; i++) {
    const [ox, oy, oz] = outline[i], [nx, ny, nz] = outline[(i + 1) % outline.length];
    if (landscape.spillways.some((spill) => Math.abs(spill.rimSector - i) <= 1)) continue;
    const mx = (ox + nx) / 2, mz = (oz + nz) / 2, my = (oy + ny) / 2;
    const ax = mx - cx, az = mz - cz, al = Math.hypot(ax, az) || 1;
    const out: [number, number] = [ax / al, az / al];
    add(new IcosahedronGeometry(.2, 1).scale(1.4, .3, .9), [mx - out[0] * .06, my + .04, mz - out[1] * .06], snow[i % snow.length], Math.atan2(out[0], out[1]), land, .05);
    for (let k = 0; k < 3; k++) {
      const t = (k + .5) / 3, px = ox + (nx - ox) * t + out[0] * .05, pz = oz + (nz - oz) * t + out[1] * .05, py = oy + (ny - oy) * t;
      const len = .1 + .45 * random(i * 7 + k + seed) ** 2;
      add(new ConeGeometry(.03 + len * .06, len, 5).rotateX(Math.PI), [px, py - len / 2 - .02, pz], ices[(i + k) % ices.length], i + k, frozen, .12);
    }
    // Longer icicles further down the cliff band.
    if (i % 3 === 0) {
      const len = .3 + .5 * random(i * 11 + seed);
      add(new ConeGeometry(.05, len, 5).rotateX(Math.PI), [ox + out[0] * .1, oy - .55 - len / 2, oz + out[1] * .1], ices[1], i, frozen, .1);
    }
  }

  // 7. Floating ice rocks off the island and the cloud sea beneath it.
  for (let i = 0; i < 6; i++) {
    const sector = Math.floor((i + .3) / 6 * outline.length + random(i + seed) * 4);
    const [x, z] = rim(sector, 1.16 + .12 * random(i * 3));
    const y = outline[sector % outline.length][1] - 1.2 - 1.5 * random(i * 5);
    const r = .18 + .18 * random(i * 9);
    add(new ConeGeometry(r, r * 2.2, 5).rotateX(Math.PI), [x, y - r * .6, z], rocks[i % rocks.length], i);
    add(new IcosahedronGeometry(r * 1.05, 1).scale(1, .3, 1), [x, y + r * .45, z], snow[0], i, land, .05);
  }
  for (let i = 0; i < outline.length * 1.3; i++) {
    const [x, z] = rim(Math.floor(i / 1.3), 1.12 + .5 * random(i * 3 + seed));
    const y = outline[Math.floor(i / 1.3) % outline.length][1] - 4.3 - 1.2 * random(i * 7);
    for (let k = 0; k < 5; k++) {
      const a = i + k * 1.3, r = (.6 + .5 * random(i * 5 + k)) * (k ? .7 : 1.1);
      add(new IcosahedronGeometry(r, 2).scale(1.25, .8, 1.1), [x + Math.cos(a) * r * .9 * Math.min(k, 1), y + (k ? r * .2 : r * .35), z + Math.sin(a) * r * .9 * Math.min(k, 1)],
        k % 2 ? '#e7f0f8' : '#fbfdff', a, mist, .1);
    }
  }

  const merge = (pieces: BufferGeometry[]) => {
    const result = pieces.length ? mergeGeometries(pieces) : null;
    pieces.forEach((piece) => piece.dispose());
    return result;
  };
  return { snowfield: merge(land), ice: merge(frozen), flames: merge(lights), clouds: merge(mist), fires: fires.slice(0, 3) };
}

export function FrostScenery({ board, spacing, landscape, placements, animate }: {
  board: Board; spacing: number; landscape: CanyonLandscape; placements: readonly TileSceneryPlacement[]; animate: boolean;
}) {
  const sites = useMemo(() => findLandmarks(board, spacing, landscape, placements), [board, spacing, landscape, placements]);
  const { snowfield, ice, flames, clouds, fires } = useMemo(() => {
    const reserved: Site[] = [];
    if (sites.castle) reserved.push({ point: sites.castle.point, radius: 1.3 * sites.castle.scale });
    if (sites.yeti) reserved.push({ point: sites.yeti.point, radius: .5 * sites.yeti.scale });
    return buildScenery(board, spacing, landscape, placements, reserved);
  }, [board, spacing, landscape, placements, sites]);
  useEffect(() => () => { snowfield?.dispose(); ice?.dispose(); flames?.dispose(); clouds?.dispose(); }, [snowfield, ice, flames, clouds]);
  const flicker = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (!animate || !flicker.current) return;
    const t = clock.getElapsedTime();
    flicker.current.children.forEach((light, i) => { (light as unknown as { intensity: number }).intensity = 1 + .35 * Math.sin(t * 9 + i * 2) + .2 * Math.sin(t * 13 + i); });
  });
  return <>
    {snowfield && <mesh name="frost-snowfield" geometry={snowfield} castShadow receiveShadow>
      <meshStandardMaterial vertexColors flatShading roughness={.92} />
    </mesh>}
    {ice && <mesh name="frost-ice-crystals" geometry={ice} castShadow>
      <meshStandardMaterial vertexColors flatShading roughness={.15} metalness={.12} emissive="#1d5a86" emissiveIntensity={.35} />
    </mesh>}
    {flames && <mesh name="frost-campfires" geometry={flames}><meshBasicMaterial vertexColors toneMapped={false} /></mesh>}
    {clouds && <mesh name="frost-cloud-sea" geometry={clouds}>
      <meshStandardMaterial vertexColors flatShading roughness={1} />
    </mesh>}
    <group ref={flicker}>{fires.map((p, i) => <pointLight key={i} position={p} color="#ffad5c" intensity={1} distance={1.8} />)}</group>
    {sites.castle && <IceCastle position={sites.castle.point} scale={sites.castle.scale} animate={animate} />}
    {sites.yeti && <WavingYeti position={sites.yeti.point} scale={sites.yeti.scale} animate={animate} />}
  </>;
}
