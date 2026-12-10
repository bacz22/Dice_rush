import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  AdditiveBlending, BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, Float32BufferAttribute,
  IcosahedronGeometry, InstancedMesh, Object3D, Quaternion, SphereGeometry, TorusGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Board } from '@dice-rush/shared-types';
import type { CanyonLandscape } from './CanyonIsland';
import { createBoardClearance } from './forest-world';
import type { TileSceneryPlacement } from './tile-scenery';

/** Tết festival isle: red-roofed halls, a stone pagoda, a torii gate, a drum stage, blossoming mai and đào,
 *  kumquat pots, lanterns, firecrackers and festive food on autumn-orange terraces, with fireworks overhead. */
type Point = [number, number, number];
type Site = { point: Point; radius: number };
const tau = Math.PI * 2;
const up = new Vector3(0, 1, 0);
const lacquer = '#c22d24', gold = '#e9b84f', roofRed = '#b8302a', roofDark = '#8e1f1e';
const grass = ['#d9803a', '#c8642e', '#e89a48', '#b4502a', '#f0b25a'];
const maple = ['#c8352a', '#de4a30', '#a82822', '#ef6a3a', '#b83c26'];
const stones = ['#8f8a84', '#a29c94', '#7a756f', '#b3ada4', '#6c6762'];
const plinth = ['#9a7c62', '#a98a6e', '#8a6c54'];
const bark = ['#5a3a28', '#6b4a32', '#4a3022'];
const pick = (palette: readonly string[], key: number) => palette[((Math.floor(key) % palette.length) + palette.length) % palette.length];

function random(seed: number) {
  const value = Math.sin(seed * 37.719 + 5.1) * 43758.5453;
  return value - Math.floor(value);
}

type Burst = { center: Vector3; color: Color; period: number; offset: number; size: number };
type SkyLantern = { x: number; z: number; y0: number; speed: number; offset: number };

function buildFestival(board: Board, spacing: number, landscape: CanyonLandscape, placements: readonly TileSceneryPlacement[]) {
  const solid: BufferGeometry[] = [], glow: BufferGeometry[] = [], clouds: BufferGeometry[] = [];
  const clearTrack = createBoardClearance(board, spacing);
  const outline = landscape.outline, count = outline.length;
  const [cx, cz] = outline.reduce(([x, z], [px, , pz]) => [x + px / count, z + pz / count], [0, 0]);
  const rimTop = Math.max(...outline.map(([, y]) => y));
  const seed = board.seed ?? 0;
  const occupied: Site[] = [];
  const node = (id: string) => {
    const n = board.nodes.find((candidate) => candidate.id === id);
    return n ? { x: n.x * spacing, z: n.y * spacing } : undefined;
  };
  const start = node(board.startNodeId), finish = node(board.finishNodeId);
  if (finish) occupied.push({ point: [finish.x + .36, 0, finish.z + .46], radius: .9 });
  const back = (x: number, z: number) => (x - cx) * .415 + (z - cz) * .533;
  const side = (x: number, z: number) => -(x - cx) * .8 + (z - cz) * .6;
  const facing = .66;

  function add(shape: BufferGeometry, point: Point, color: string, yaw = 0, batch = solid, vary = .14) {
    const mesh = shape.index ? shape.toNonIndexed() : shape;
    if (mesh !== shape) shape.dispose();
    mesh.deleteAttribute('uv');
    mesh.rotateY(yaw).translate(...point);
    const tint = new Color(color);
    const total = mesh.getAttribute('position').count;
    const colors = new Float32Array(total * 3);
    for (let i = 0; i < total; i++) {
      const shade = 1 - vary / 2 + vary * random(Math.floor(i / 3) + point[0] * 13 + point[2] * 7);
      colors.set([tint.r * shade, tint.g * shade, tint.b * shade], i * 3);
    }
    mesh.setAttribute('color', new Float32BufferAttribute(colors, 3));
    batch.push(mesh);
  }
  function limb(from: Point, to: Point, width: number, color: string, batch = solid) {
    const a = new Vector3(...from), b = new Vector3(...to), axis = b.clone().sub(a), span = axis.length();
    const pose = new Quaternion().setFromUnitVectors(up, axis.normalize());
    const mid = a.lerp(b, .5);
    add(new CylinderGeometry(width * .75, width, span, 6).applyQuaternion(pose), [mid.x, mid.y, mid.z], color, 0, batch, .08);
  }
  /** Claims a dry footprint off the track; returns the lowest and highest ground under it. */
  function reserve(x: number, z: number, radius: number, margin: number, slope = .3) {
    if (clearTrack(x, z) < radius + margin
      || occupied.some(({ point, radius: r }) => Math.hypot(x - point[0], z - point[2]) < radius + r + .08)
      || placements.some(({ position, radius: r }) => Math.hypot(x - position[0], z - position[2]) < radius + r + .08)) return;
    const footprint = [[x, z], [x - radius, z], [x + radius, z], [x, z - radius], [x, z + radius],
      [x - radius * .7, z - radius * .7], [x + radius * .7, z + radius * .7], [x - radius * .7, z + radius * .7], [x + radius * .7, z - radius * .7]];
    if (footprint.some(([px, pz]) => !landscape.isDry(px, pz))) return;
    const heights = footprint.map(([px, pz]) => landscape.surfaceHeight(px, pz));
    if (heights.some((h) => !Number.isFinite(h))) return;
    const low = Math.min(...heights), high = Math.max(...heights);
    if (high - low > slope) return;
    const point: Point = [x, low - .03, z];
    occupied.push({ point, radius });
    return { point, high };
  }
  const xs = outline.map(([x]) => x), zs = outline.map(([, , z]) => z);
  const grid: [number, number][] = [];
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += .26) for (let z = Math.min(...zs); z <= Math.max(...zs); z += .26) grid.push([x, z]);
  function findSpot(radii: readonly number[], margin: number, score: (x: number, z: number) => number, slope: number) {
    const ranked = [...grid].sort((a, b) => score(b[0], b[1]) - score(a[0], a[1]));
    for (const radius of radii) for (const [x, z] of ranked) {
      const spot = reserve(x, z, radius, margin, slope);
      if (spot) return { ...spot, radius };
    }
    return undefined;
  }
  function rim(index: number, inset: number) {
    const [x, , z] = outline[((Math.floor(index) % count) + count) % count];
    return [cx + (x - cx) * inset, cz + (z - cz) * inset] as const;
  }
  const frame = (x: number, y: number, z: number, yaw: number) => {
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    return (u: number, h: number, v: number): Point => [x + cos * u + sin * v, y + h, z - sin * u + cos * v];
  };

  // ——— Small festive props ———
  function pot(x: number, y: number, z: number, s: number) {
    add(new CylinderGeometry(.11 * s, .075 * s, .13 * s, 10), [x, y + .065 * s, z], '#eef1f6', 0, solid, .05);
    add(new CylinderGeometry(.112 * s, .1 * s, .035 * s, 10), [x, y + .085 * s, z], '#3c6fb5', 0, solid, .05);
    add(new CylinderGeometry(.115 * s, .115 * s, .02 * s, 10), [x, y + .135 * s, z], '#d9dfe8', 0, solid, .05);
    add(new CylinderGeometry(.1 * s, .1 * s, .01, 10), [x, y + .14 * s, z], '#4a2f22');
  }
  function kumquat(x: number, y: number, z: number, s: number, key: number) {
    pot(x, y, z, s);
    limb([x, y + .14 * s, z], [x, y + .3 * s, z], .02 * s, '#6b4a2e');
    const r = .17 * s, cy = y + .38 * s;
    add(new IcosahedronGeometry(r, 1).scale(1, 1.1, 1), [x, cy, z], '#3d8a3a', key);
    add(new IcosahedronGeometry(r * .7, 1), [x + .05 * s, cy + .08 * s, z - .04 * s], '#55a446', key);
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4 + key, t = .2 + .75 * random(key + i);
      const px = x + Math.cos(a) * r * Math.sin(t * Math.PI) * 1.02, pz = z + Math.sin(a) * r * Math.sin(t * Math.PI) * 1.02;
      add(new SphereGeometry(.022 * s, 6, 5), [px, cy + Math.cos(t * Math.PI) * r * 1.05, pz], '#ff9a1f', 0, solid, .1);
    }
  }
  /** Mai (yellow) or đào (pink) blossom tree, potted or rooted in the ground. */
  function blossomTree(x: number, y: number, z: number, s: number, key: number, pink: boolean, potted: boolean) {
    if (potted) pot(x, y, z, s);
    const base = y + (potted ? .14 : 0) * s;
    const tones = pink ? ['#f59bbf', '#f7b6cf', '#e87aa6', '#ffd2e2'] : ['#ffd23f', '#ffe27a', '#f4b82a', '#fff0a8'];
    const lean = (random(key) - .5) * .16 * s;
    const fork: Point = [x + lean, base + (potted ? .3 : .42) * s, z + (random(key * 3) - .5) * .1 * s];
    limb([x, base - .02, z], fork, (potted ? .03 : .05) * s, pick(bark, key));
    const branches = potted ? 4 : 5;
    for (let b = 0; b < branches; b++) {
      const a = b * tau / branches + key, reach = (potted ? .15 : .26) * s;
      const tip: Point = [fork[0] + Math.cos(a) * reach, fork[1] + (.08 + .12 * random(key + b)) * s, fork[2] + Math.sin(a) * reach];
      limb(fork, tip, (potted ? .015 : .024) * s, pick(bark, key + b));
      const clumps = potted ? 4 : 6;
      for (let k = 0; k < clumps; k++) {
        add(new IcosahedronGeometry((potted ? .05 : .075) * s, 0),
          [tip[0] + (random(key * 3 + b * 5 + k) - .5) * .14 * s, tip[1] + (random(k + b) - .2) * .08 * s, tip[2] + (random(key * 7 + b + k) - .5) * .14 * s],
          pick(tones, key + b + k), k, solid, .1);
      }
    }
    add(new IcosahedronGeometry((potted ? .07 : .11) * s, 0), [fork[0], fork[1] + .12 * s, fork[2]], pick(tones, key), key, solid, .1);
    if (!potted) for (let k = 0; k < 6; k++) {
      const a = k * 1.9 + key, r = (.15 + .2 * random(key + k)) * s;
      add(new CylinderGeometry(.018, .018, .006, 5), [x + Math.cos(a) * r, y + .01, z + Math.sin(a) * r], pick(tones, k), a);
    }
  }
  /** Red autumn bonsai-maple with layered, flat crowns. */
  function mapleTree(x: number, y: number, z: number, s: number, key: number) {
    const lean = (random(key * 5) - .5) * .3 * s;
    const bend: Point = [x + lean, y + .35 * s, z + (random(key) - .5) * .15 * s];
    const crown: Point = [x + lean * .4, y + .7 * s, z];
    limb([x, y - .02, z], bend, .07 * s, pick(bark, key));
    limb(bend, crown, .045 * s, pick(bark, key + 1));
    const heads: Point[] = [crown];
    for (let i = 0; i < 3; i++) {
      const a = key + i * 2.1;
      const tip: Point = [bend[0] + Math.cos(a) * .3 * s, bend[1] + (.12 + .08 * i) * s, bend[2] + Math.sin(a) * .26 * s];
      limb(bend, tip, .03 * s, pick(bark, i));
      heads.push(tip);
    }
    for (const [i, [hx, hy, hz]] of heads.entries()) {
      const r = (.2 + .06 * random(key + i)) * s;
      add(new IcosahedronGeometry(r, 1).scale(1.25, .4, 1), [hx, hy, hz], pick(maple, key + i), i, solid, .12);
      for (let j = 0; j < 3; j++) {
        const a = j * tau / 3 + key;
        add(new IcosahedronGeometry(r * .55, 0).scale(1.2, .7, 1), [hx + Math.cos(a) * r * .5, hy + r * .2, hz + Math.sin(a) * r * .5], pick(maple, key + i + j + 1), a, solid, .12);
      }
    }
  }
  function bamboo(x: number, y: number, z: number, s: number, key: number, potted: boolean) {
    if (potted) pot(x, y, z, s * .9);
    const base = y + (potted ? .12 * s : 0);
    for (let c = 0; c < (potted ? 4 : 6); c++) {
      const px = x + (c % 3 - 1) * .05 * s, pz = z + (Math.floor(c / 3) - .5) * .06 * s, h = (.4 + .3 * random(key + c)) * s;
      limb([px, base, pz], [px + (random(c + key) - .5) * .06, base + h, pz], .014 * s, '#7fb04a');
      for (let l = 0; l < 4; l++) add(new ConeGeometry(.022 * s, .14 * s, 3).rotateZ(1.25), [px + .04 * s, base + h * (.5 + .14 * l), pz], l % 2 ? '#5f9a3a' : '#79b84a', l * 2.1 + c);
    }
  }
  function lantern(x: number, y: number, z: number, s: number) {
    add(new SphereGeometry(.075 * s, 10, 8).scale(1, .85, 1), [x, y, z], '#e8342a', 0, glow, .05);
    add(new CylinderGeometry(.04 * s, .045 * s, .02 * s, 8), [x, y + .065 * s, z], gold, 0, solid, .05);
    add(new CylinderGeometry(.045 * s, .04 * s, .02 * s, 8), [x, y - .065 * s, z], gold, 0, solid, .05);
    add(new CylinderGeometry(.006 * s, .006 * s, .06 * s, 4), [x, y - .1 * s, z], '#ffcf4a', 0, solid, .05);
  }
  function lanternPost(x: number, y: number, z: number, s: number) {
    add(new BoxGeometry(.08 * s, .04 * s, .08 * s), [x, y + .02 * s, z], '#3a2420');
    limb([x, y, z], [x, y + .62 * s, z], .02 * s, '#7a2a1e');
    limb([x, y + .6 * s, z], [x + .12 * s, y + .62 * s, z], .012 * s, '#7a2a1e');
    lantern(x + .12 * s, y + .5 * s, z, s);
  }
  function lanternString(a: Point, b: Point) {
    for (const p of [a, b]) {
      limb(p, [p[0], p[1] + .62, p[2]], .022, '#7a2a1e');
      add(new ConeGeometry(.04, .06, 4), [p[0], p[1] + .65, p[2]], gold, Math.PI / 4);
    }
    const sag = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + .58 - Math.sin(t * Math.PI) * .12 + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    for (let k = 0; k < 8; k++) limb(sag(k / 8), sag((k + 1) / 8), .005, '#3a2420');
    for (let k = 1; k < 5; k++) { const p = sag(k / 5); lantern(p[0], p[1] - .08, p[2], .7); }
  }
  function firecrackers(x: number, y: number, z: number, key: number) {
    limb([x, y, z], [x, y + .62, z], .016, '#6b4a2e');
    limb([x, y + .6, z], [x + .1, y + .64, z], .01, '#6b4a2e');
    for (let k = 0; k < 9; k++) {
      const py = y + .56 - k * .045;
      for (const lr of [-1, 1]) add(new CylinderGeometry(.012, .012, .05, 6).rotateZ(lr * .7), [x + .1 + lr * .02, py, z], k % 3 === 0 ? gold : '#d9271f', key);
    }
    add(new SphereGeometry(.03, 6, 5), [x + .1, y + .14, z], '#ffcf4a', 0, glow, .05);
  }
  function banhChung(x: number, y: number, z: number, key: number) {
    add(new BoxGeometry(.3, .02, .22), [x + .03, y + .01, z], lacquer, key);
    for (let k = 0; k < 3; k++) {
      const px = x + (k === 2 ? .04 : (k - .5) * .12), pz = z + (k === 2 ? .02 : 0), py = y + (k === 2 ? .12 : .06);
      add(new BoxGeometry(.11, .07, .11), [px, py, pz], '#3f8a3a', key + k * .4, solid, .08);
      add(new BoxGeometry(.115, .072, .012), [px, py, pz], '#d8cf9a', key + k * .4, solid, .05);
      add(new BoxGeometry(.012, .072, .115), [px, py, pz], '#d8cf9a', key + k * .4, solid, .05);
    }
  }
  function watermelon(x: number, y: number, z: number, key: number) {
    add(new SphereGeometry(.1, 12, 8).scale(1.15, .9, 1), [x, y + .085, z], '#2f7a32', key, solid, .1);
    for (let k = 0; k < 6; k++) add(new TorusGeometry(.098, .006, 3, 16, Math.PI).rotateY(k * Math.PI / 6).scale(1.17, .92, 1.02), [x, y + .085, z], '#1d4f22', key);
    add(new SphereGeometry(.085, 10, 6, 0, tau, 0, Math.PI / 2).rotateX(Math.PI / 2 + .3), [x + .17, y + .07, z + .02], '#2f7a32', key);
    add(new CylinderGeometry(.078, .078, .01, 14).rotateX(Math.PI / 2 + .3), [x + .17, y + .07, z + .01], '#e7473f', key, solid, .05);
  }
  function ingots(x: number, y: number, z: number, key: number) {
    for (let k = 0; k < 4; k++) {
      const px = x + (k % 2 - .5) * .1, pz = z + (Math.floor(k / 2) - .5) * .08, py = y + (k === 3 ? .07 : .03);
      add(new CylinderGeometry(.05, .035, .04, 8).scale(1.4, 1, .8), [px, py, pz], gold, key + k, solid, .1);
      add(new SphereGeometry(.022, 6, 4), [px, py + .03, pz], '#ffd76a', 0, solid, .05);
    }
  }
  function coins(x: number, y: number, z: number, key: number) {
    for (let k = 0; k < 5; k++) {
      const a = k * 2.3 + key, r = .05 * random(key + k);
      add(new CylinderGeometry(.035, .035, .012, 10), [x + Math.cos(a) * r, y + .008 + (k > 2 ? .012 : 0), z + Math.sin(a) * r], '#f2c14e', a, solid, .1);
    }
  }
  function envelopes(x: number, y: number, z: number, key: number) {
    for (let k = 0; k < 3; k++) {
      add(new BoxGeometry(.08, .012, .12), [x + k * .03, y + .008 + k * .012, z + k * .02], '#d9271f', key + k * .5);
      add(new BoxGeometry(.03, .013, .03), [x + k * .03, y + .009 + k * .012, z + k * .02], gold, key + k * .5);
    }
  }
  function fruitTray(x: number, y: number, z: number, key: number) {
    add(new CylinderGeometry(.13, .1, .04, 12), [x, y + .02, z], gold, 0, solid, .06);
    const fruit = ['#ff9a1f', '#f6d24f', '#7fbf3f', '#e7473f', '#ffb347'];
    for (let k = 0; k < 7; k++) {
      const a = k * tau / 6, r = k === 6 ? 0 : .065;
      add(new SphereGeometry(.035, 8, 6), [x + Math.cos(a) * r, y + .06 + (k === 6 ? .04 : 0), z + Math.sin(a) * r], pick(fruit, key + k));
    }
  }
  function brazier(x: number, y: number, z: number, s: number) {
    for (let k = 0; k < 3; k++) {
      const a = k * tau / 3;
      limb([x + Math.cos(a) * .07 * s, y, z + Math.sin(a) * .07 * s], [x, y + .2 * s, z], .012 * s, '#3a2a20');
    }
    add(new CylinderGeometry(.1 * s, .06 * s, .08 * s, 8), [x, y + .22 * s, z], '#5a4a3a');
    add(new ConeGeometry(.07 * s, .16 * s, 6), [x, y + .33 * s, z], '#ff9a2a', 0, glow, .1);
    add(new ConeGeometry(.035 * s, .1 * s, 5), [x, y + .37 * s, z], '#ffe07a', 0, glow, .05);
  }
  function drum(x: number, y: number, z: number, s = 1) {
    for (const lr of [-1, 1]) limb([x + lr * .1 * s, y, z - .05 * s], [x + lr * .08 * s, y + .18 * s, z], .012 * s, '#5a3a28');
    add(new CylinderGeometry(.12 * s, .12 * s, .14 * s, 14).rotateX(Math.PI / 2), [x, y + .22 * s, z], lacquer);
    for (const lr of [-1, 1]) add(new CylinderGeometry(.115 * s, .115 * s, .01, 14).rotateX(Math.PI / 2), [x, y + .22 * s, z + lr * .072 * s], '#efe2c2');
    add(new TorusGeometry(.121 * s, .008 * s, 4, 18), [x, y + .22 * s, z + .06 * s], gold);
  }
  function stoneStack(x: number, y: number, z: number, h: number, key: number) {
    let cursor = y;
    for (let k = 0; cursor < y + h; k++) {
      const r = (.13 - k * .008) * (.8 + .4 * random(key + k)), t = .12 + .08 * random(key * 3 + k);
      add(new CylinderGeometry(r * .9, r, t, 6).rotateZ((random(key + k * 7) - .5) * .12), [x + (random(k + key) - .5) * .03, cursor + t / 2, z], pick(stones, key + k), k * 1.3, solid, .16);
      cursor += t;
    }
    add(new IcosahedronGeometry(.06, 0), [x, cursor + .03, z], pick(stones, key), key);
    add(new IcosahedronGeometry(.05, 0).scale(1.6, .4, 1.4), [x + .04, cursor - .25, z + .02], '#6f8a3c', key);
  }
  function tuft(x: number, y: number, z: number, key: number, s = 1) {
    const blades = 5 + Math.floor(random(key) * 4);
    for (let i = 0; i < blades; i++) {
      const a = i * tau / blades + key, h = (.08 + .12 * random(key + i)) * s;
      add(new ConeGeometry(.018 * s, h, 3).translate(0, h / 2, 0).rotateZ(.35 * Math.cos(a)).rotateX(.35 * Math.sin(a)),
        [x + Math.cos(a) * .02, y, z + Math.sin(a) * .02], pick(grass, key + i), a, solid, .16);
    }
  }

  // ——— Landmarks ———
  function podium(x: number, z: number, low: number, top: number, r: number, key: number, stepsToward?: [number, number]) {
    add(new CylinderGeometry(r * 1.05, r * 1.12, top - low + .2, 4).rotateY(Math.PI / 4), [x, (top + low - .2) / 2, z], pick(plinth, key), facing, solid, .1);
    for (let k = 1; k * .14 < top - low + .1; k++) add(new CylinderGeometry(r * 1.06 + k * .002, r * 1.06 + k * .002, .015, 4).rotateY(Math.PI / 4), [x, top - k * .14, z], '#7a604c', facing, solid, .05);
    add(new CylinderGeometry(r * 1.1, r * 1.1, .05, 4).rotateY(Math.PI / 4), [x, top, z], '#c9b08f', facing, solid, .06);
    // Red balustrade with gold caps.
    const at = frame(x, top, z, facing), edge = r * 1.02;
    const corners: [number, number][] = [[-edge, -edge], [edge, -edge], [edge, edge], [-edge, edge]];
    let gapSide = -1;
    if (stepsToward) {
      const [tx, tz] = stepsToward, cos = Math.cos(facing), sin = Math.sin(facing);
      const u = (tx - x) * cos - (tz - z) * sin, v = (tx - x) * sin + (tz - z) * cos;
      gapSide = Math.abs(u) > Math.abs(v) ? (u > 0 ? 1 : 3) : (v > 0 ? 2 : 0);
    }
    for (let k = 0; k < 4; k++) {
      const [u0, v0] = corners[k], [u1, v1] = corners[(k + 1) % 4];
      for (let j = 0; j <= 6; j++) {
        const t = j / 6;
        if (k === gapSide && t > .3 && t < .7) continue;
        const p = at(u0 + (u1 - u0) * t, .09, v0 + (v1 - v0) * t);
        add(new BoxGeometry(.03, .18, .03), p, lacquer, facing);
        add(new BoxGeometry(.04, .02, .04), [p[0], p[1] + .1, p[2]], gold, facing);
      }
      const rails = k === gapSide ? [[0, .3], [.7, 1]] : [[0, 1]];
      for (const [a, b] of rails) limb(at(u0 + (u1 - u0) * a, .15, v0 + (v1 - v0) * a), at(u0 + (u1 - u0) * b, .15, v0 + (v1 - v0) * b), .013, lacquer);
    }
    if (stepsToward) {
      const [tx, tz] = stepsToward, len = Math.hypot(tx - x, tz - z) || 1, dx = (tx - x) / len, dz = (tz - z) / len;
      const from: Point = [x + dx * r * 1.1, top, z + dz * r * 1.1];
      const reachOut = Math.min(.9, Math.max(.35, (top - low) * 1.1));
      const endX = from[0] + dx * reachOut, endZ = from[2] + dz * reachOut;
      const ground = landscape.surfaceHeight(endX, endZ);
      const to: Point = [endX, Number.isFinite(ground) ? ground : low, endZ];
      const steps = Math.max(3, Math.round((from[1] - to[1]) / .08));
      const yaw = Math.atan2(dx, dz);
      for (let s = 0; s <= steps; s++) {
        const t = s / steps, h = from[1] + (to[1] - from[1]) * t;
        const px = from[0] + (to[0] - from[0]) * t, pz = from[2] + (to[2] - from[2]) * t;
        add(new BoxGeometry(.36, Math.max(.06, h - to[1] + .06), .1), [px, (h + to[1] - .06) / 2, pz], s % 2 ? '#b89c80' : '#a88c70', yaw, solid, .06);
      }
      for (const lr of [-1, 1]) {
        const ox = dz * lr * .2, oz = -dx * lr * .2;
        limb([from[0] + ox, from[1] + .16, from[2] + oz], [to[0] + ox, to[1] + .16, to[2] + oz], .014, lacquer);
        add(new BoxGeometry(.04, .2, .04), [to[0] + ox, to[1] + .1, to[2] + oz], lacquer, yaw);
      }
    }
  }
  /** Hip roof: square pyramid frustum with gold trim and upturned corner tips. */
  function roof(at: (u: number, h: number, v: number) => Point, h: number, w: number, d: number, rise: number, color: string, yaw: number, topW = .12) {
    add(new CylinderGeometry(topW, 1, rise, 4).rotateY(Math.PI / 4).scale(w / Math.SQRT2 * 1.0, 1, d / Math.SQRT2), at(0, h + rise / 2, 0), color, yaw, solid, .1);
    add(new CylinderGeometry(1, 1, .025, 4).rotateY(Math.PI / 4).scale(w / Math.SQRT2 * 1.01, 1, d / Math.SQRT2 * 1.01), at(0, h, 0), gold, yaw, solid, .05);
    add(new BoxGeometry(w * topW * 1.4, .05, .05), at(0, h + rise + .02, 0), gold, yaw);
    for (const u of [-1, 1]) for (const v of [-1, 1]) {
      add(new ConeGeometry(.03, .16, 4).rotateX(v * -.9).rotateZ(u * -.9), at(u * w * .52, h + .05, v * d * .52), roofDark, yaw);
      add(new SphereGeometry(.022, 5, 4), at(u * w * .56, h + .1, v * d * .56), gold, yaw);
    }
  }
  function hall(x: number, y: number, z: number, s: number) {
    const yaw = facing, at = frame(x, y, z, yaw);
    add(new BoxGeometry(1.1 * s, .08 * s, .84 * s), at(0, .04 * s, 0), '#c9b08f', yaw, solid, .05);
    for (const u of [-.46, -.16, .16, .46]) for (const v of [-.34, .34]) add(new CylinderGeometry(.035 * s, .04 * s, .5 * s, 8), at(u * s, .33 * s, v * s), lacquer, yaw);
    add(new BoxGeometry(.82 * s, .42 * s, .52 * s), at(0, .29 * s, .03 * s), '#8a2a22', yaw, solid, .06);
    add(new BoxGeometry(.2 * s, .3 * s, .01), at(0, .23 * s, -.235 * s), '#5a1a16', yaw);
    add(new BoxGeometry(.24 * s, .34 * s, .008), at(0, .25 * s, -.232 * s), gold, yaw);
    for (const u of [-.27, .27]) {
      add(new BoxGeometry(.16 * s, .16 * s, .01), at(u * s, .3 * s, -.236 * s), '#ffcf6a', yaw, glow, .05);
      for (const t of [-1, 0, 1]) add(new BoxGeometry(.008, .16 * s, .012), at((u + t * .05) * s, .3 * s, -.24 * s), '#7a2a1e', yaw);
    }
    add(new BoxGeometry(1.05 * s, .05 * s, .8 * s), at(0, .58 * s, 0), '#6a1c18', yaw);
    roof(at, .6 * s, 1.35 * s, 1.05 * s, .2 * s, roofRed, yaw, .55);
    add(new BoxGeometry(.6 * s, .24 * s, .42 * s), at(0, .9 * s, 0), lacquer, yaw);
    for (const u of [-.18, 0, .18]) add(new BoxGeometry(.1 * s, .12 * s, .01), at(u * s, .9 * s, -.215 * s), '#ffcf6a', yaw, glow, .05);
    roof(at, 1.02 * s, .95 * s, .74 * s, .3 * s, roofRed, yaw);
    add(new ConeGeometry(.03 * s, .12 * s, 6), at(0, 1.38 * s, 0), gold, yaw);
    for (const u of [-1, 1]) for (const v of [-1, 1]) { const p = at(u * .5 * s, .42 * s, v * .4 * s); lantern(p[0], p[1], p[2], s * .8); }
  }
  function pagoda(x: number, y: number, z: number, s: number) {
    let cursor = y;
    add(new CylinderGeometry(.6 * s, .66 * s, .14 * s, 8), [x, cursor + .07 * s, z], '#8a7766', Math.PI / 8, solid, .08);
    cursor += .14 * s;
    for (let k = 0; k < 7; k++) {
      const w = (.48 - k * .045) * s, h = (.3 - k * .016) * s;
      add(new CylinderGeometry(w * .92, w, h, 8), [x, cursor + h / 2, z], k % 2 ? '#a08a74' : '#958070', Math.PI / 8, solid, .08);
      const front = frame(x, cursor, z, facing);
      add(new BoxGeometry(w * .45, h * .5, .01), front(0, h * .5, -w * .93), '#ffcf6a', facing, glow, .05);
      cursor += h;
      add(new CylinderGeometry(w * .7, w * 1.42, .12 * s, 8), [x, cursor + .05 * s, z], '#4b3e3a', Math.PI / 8, solid, .1);
      add(new CylinderGeometry(w * 1.43, w * 1.43, .02 * s, 8), [x, cursor - .005, z], '#6e5e52', Math.PI / 8, solid, .05);
      for (let c = 0; c < 8; c++) {
        const a = c * tau / 8 + Math.PI / 8;
        add(new ConeGeometry(.022 * s, .1 * s, 4).rotateZ(-.9), [x + Math.cos(a) * w * 1.45, cursor + .03 * s, z + Math.sin(a) * w * 1.45], gold, -a);
      }
      if (k % 2 === 0) for (const lr of [-1, 1]) { const p = front(lr * w * 1.1, h + .02 * s, -w * .9); lantern(p[0], p[1] - .06 * s, p[2], s * .55); }
      cursor += .1 * s;
    }
    add(new ConeGeometry(.12 * s, .3 * s, 8), [x, cursor + .15 * s, z], '#4b3e3a');
    for (let k = 0; k < 4; k++) add(new SphereGeometry((.045 - k * .006) * s, 8, 6), [x, cursor + (.32 + k * .07) * s, z], gold, 0, solid, .05);
    limb([x, cursor + .3 * s, z], [x, cursor + .7 * s, z], .012 * s, gold);
  }
  function gate(x: number, y: number, z: number, s: number, yaw: number) {
    const at = frame(x, y, z, yaw);
    for (const u of [-.36, .36]) {
      add(new CylinderGeometry(.05 * s, .06 * s, .95 * s, 8), at(u * s, .475 * s, 0), lacquer, yaw);
      add(new BoxGeometry(.14 * s, .1 * s, .14 * s), at(u * s, .05 * s, 0), '#3a2420', yaw);
    }
    add(new BoxGeometry(.92 * s, .07 * s, .08 * s), at(0, .74 * s, 0), lacquer, yaw);
    add(new BoxGeometry(1.14 * s, .08 * s, .14 * s), at(0, .93 * s, 0), lacquer, yaw);
    add(new BoxGeometry(1.2 * s, .04 * s, .17 * s), at(0, .99 * s, 0), '#2a1c18', yaw);
    for (const u of [-1, 1]) add(new BoxGeometry(.22 * s, .05 * s, .16 * s).rotateZ(u * -.25), at(u * .62 * s, 1.0 * s, 0), '#2a1c18', yaw);
    add(new BoxGeometry(.2 * s, .14 * s, .02), at(0, .84 * s, -.05 * s), gold, yaw);
    for (const u of [-1, 1]) {
      const pole = at(u * .7 * s, 0, .05 * s);
      limb(pole, [pole[0], pole[1] + 1.25 * s, pole[2]], .014 * s, '#6b4a2e');
      add(new SphereGeometry(.025 * s, 6, 4), [pole[0], pole[1] + 1.27 * s, pole[2]], gold);
      const flag = at(u * .7 * s, 1.08 * s, .05 * s + .14 * s);
      add(new BoxGeometry(.012, .26 * s, .26 * s), flag, u < 0 ? lacquer : '#e8b030', yaw + Math.PI / 2);
      add(new BoxGeometry(.014, .1 * s, .1 * s), flag, u < 0 ? '#ffd45a' : lacquer, yaw + Math.PI / 2);
      const f = at(u * .45 * s, 0, -.32 * s);
      brazier(f[0], f[1], f[2], s);
    }
  }
  function stage(x: number, y: number, z: number, s: number) {
    const yaw = facing, at = frame(x, y, z, yaw);
    add(new BoxGeometry(1.0 * s, .16 * s, .72 * s), at(0, .08 * s, 0), '#7a4a2e', yaw);
    add(new BoxGeometry(.86 * s, .012, .58 * s), at(0, .166 * s, 0), lacquer, yaw, solid, .05);
    add(new BoxGeometry(.7 * s, .013, .44 * s), at(0, .168 * s, 0), '#e9c46a', yaw, solid, .05);
    add(new BoxGeometry(.62 * s, .014, .36 * s), at(0, .17 * s, 0), '#d6402e', yaw, solid, .05);
    for (const u of [-.44, .44]) for (const v of [-.3, .3]) add(new CylinderGeometry(.03 * s, .035 * s, .6 * s, 8), at(u * s, .46 * s, v * s), lacquer, yaw);
    add(new BoxGeometry(1.0 * s, .07 * s, .7 * s), at(0, .78 * s, 0), '#6a1c18', yaw);
    roof(at, .8 * s, 1.24 * s, .94 * s, .26 * s, roofRed, yaw, .6);
    for (const u of [-.3, 0, .3]) { const p = at(u * s, .66 * s, -.32 * s); lantern(p[0], p[1], p[2], s * .8); }
    add(new BoxGeometry(.5 * s, .1 * s, .012), at(0, .72 * s, -.355 * s), gold, yaw);
    const d = at(.62 * s, 0, -.1 * s);
    drum(d[0], d[1], d[2], s * 1.2);
    for (const u of [-1, 1]) { const f = at(u * .52 * s, .16 * s, -.4 * s); add(new BoxGeometry(.012, .3 * s, .08 * s), [f[0], f[1] + .15 * s, f[2]], u < 0 ? lacquer : gold, yaw); }
  }
  function stall(x: number, y: number, z: number) {
    const yaw = facing, at = frame(x, y, z, yaw);
    add(new BoxGeometry(.56, .18, .26), at(0, .09, 0), '#8a5a36', yaw);
    for (const u of [-.26, .26]) for (const v of [-.12, .12]) add(new BoxGeometry(.025, .46, .025), at(u, .23, v), '#6b4a2e', yaw);
    for (let k = 0; k < 6; k++) add(new BoxGeometry(.1, .015, .38).rotateX(-.25), at(-.25 + k * .1, .47, -.05), k % 2 ? '#f4efe2' : '#d8482a', yaw);
    fruitTray(...at(-.14, .18, 0), 3);
    fruitTray(...at(.14, .18, 0), 9);
    watermelon(...at(.36, 0, -.08), 2);
  }
  function ruin(x: number, y: number, z: number, s: number, yaw: number) {
    const at = frame(x, y, z, yaw);
    add(new BoxGeometry(.9 * s, .08 * s, .4 * s), at(0, .04 * s, 0), '#9c968c', yaw);
    for (const [u, h] of [[-.32, .75], [.32, .6]] as const) {
      add(new BoxGeometry(.16 * s, h * s, .18 * s), at(u * s, h / 2 * s + .08 * s, 0), '#a9a398', yaw, solid, .16);
      add(new BoxGeometry(.2 * s, .06 * s, .22 * s), at(u * s, (h + .1) * s, 0), '#8f897f', yaw);
    }
    add(new TorusGeometry(.32 * s, .07 * s, 4, 10, Math.PI * .7).rotateZ(.1), at(0, .78 * s, 0), '#a29c90', yaw, solid, .16);
    for (let k = 0; k < 5; k++) add(new IcosahedronGeometry((.06 + .04 * random(k)) * s, 0), at((random(k * 3) - .3) * .9 * s, .05 * s, (random(k * 5) - .5) * .5 * s), pick(stones, k), k);
    add(new IcosahedronGeometry(.08 * s, 0).scale(1.6, .4, 1.4), at(-.32 * s, .8 * s, 0), '#6f8a3c', yaw);
  }
  function peak(x: number, z: number, r: number, h: number, key: number) {
    const base = -4.6;
    for (let k = 0; k < 7; k++) {
      const t = k / 6, w = r * (1 - .45 * t);
      add(new IcosahedronGeometry(w, 0).scale(1, (h / 6) / w * 1.25, 1), [x + Math.sin(k + key) * .1 * r, base + t * h, z + Math.cos(k * 1.3 + key) * .1 * r], pick(['#7a6252', '#8a705c', '#6a5446', '#957a64'], key + k), k + key, solid, .14);
    }
    const top = base + h + .1;
    add(new IcosahedronGeometry(r * .85, 1).scale(1.15, .32, 1.1), [x, top - .05, z], '#c05a2c', key, solid, .12);
    for (let k = 0; k < 5; k++) tuft(x + (random(key + k) - .5) * r * .8, top + .05, z + (random(key * 3 + k) - .5) * r * .8, key + k, 1.4);
    mapleTree(x, top + .05, z, .9, key);
    for (let k = 0; k < 6; k++) {
      const a = k * tau / 6 + key, len = .5 + 1.2 * random(key + k);
      add(new ConeGeometry(.03, len, 3).rotateX(Math.PI), [x + Math.cos(a) * r * .6, top - len / 2, z + Math.sin(a) * r * .6], '#4d5a2e', a);
    }
  }

  // 1. Big landmarks, from the back of the island forward.
  const centre = (x: number, z: number) => -Math.hypot(x - cx, z - cz);
  const pagodaSite = findSpot([.6, .5, .42], .42, (x, z) => .55 * back(x, z) + side(x, z), .7);
  if (pagodaSite) {
    const { point, high, radius } = pagodaSite, top = high + .06;
    podium(point[0], point[2], point[1], top, radius * .95, 1);
    pagoda(point[0], top, point[2], radius / .6 * 1.1);
  }
  const halls = [findSpot([.78, .66, .55], .4, (x, z) => back(x, z) - .7 * side(x, z), .7),
    findSpot([.74, .62, .52], .4, (x, z) => .4 * back(x, z) + side(x, z), .7)];
  for (const [k, site] of halls.entries()) {
    if (!site) continue;
    const { point, high, radius } = site, top = high + .14;
    podium(point[0], point[2], point[1], top, radius * .92, k + 2, [cx, cz]);
    hall(point[0], top, point[2], radius / .78 * 1.15);
    const at = frame(point[0], top, point[2], facing);
    for (const [u, v] of [[-.78, -.72], [.78, -.72]] as const) {
      const p = at(u * radius, 0, v * radius);
      if (k === 0) kumquat(p[0], p[1], p[2], .9, k * 7 + u); else blossomTree(p[0], p[1], p[2], .9, k * 5 + u, u > 0, true);
    }
  }
  if (finish) {
    const site = findSpot([.48, .4], .3, (x, z) => -Math.hypot(x - finish.x, z - finish.z) + .2 * back(x, z), .4);
    if (site) {
      const { point, high } = site, top = high + .05;
      podium(point[0], point[2], point[1], top, site.radius * .9, 7);
      gate(point[0], top, point[2], site.radius / .48 * .9, Math.atan2(finish.x - point[0], finish.z - point[2]) + Math.PI / 2);
    }
  }
  const stageSite = findSpot([.62, .52, .44], .32, (x, z) => -back(x, z) * .8 + .5 * centre(x, z), .35);
  if (stageSite) {
    const { point, high, radius } = stageSite;
    add(new CylinderGeometry(radius * 1.05, radius * 1.1, high - point[1] + .2, 6), [point[0], (high + point[1] - .2) / 2 + .02, point[2]], '#9a7c62', facing);
    stage(point[0], high + .03, point[2], radius / .62);
  }
  if (start) {
    const site = findSpot([.34], .26, (x, z) => -Math.hypot(x - start.x, z - start.z), .2);
    if (site) stall(site.point[0], site.point[1], site.point[2]);
  }
  const pond = [...landscape.basins].sort((a, b) => b.radius - a.radius)[0];
  if (pond) for (let k = 0; k < 16; k++) {
    const a = k * tau / 16 + pond.yaw, r = pond.radius + .45;
    const site = reserve(pond.x + Math.cos(a) * r, pond.z + Math.sin(a) * r, .38, .3, .3);
    if (!site) continue;
    ruin(site.point[0], site.point[1], site.point[2], 1, a + Math.PI / 2);
    break;
  }

  // 2. Rock rims around the ponds and red footbridges across the streams.
  for (const basin of landscape.basins) {
    for (let k = 0; k < 22; k++) {
      const a = k * tau / 22 + basin.yaw, r = basin.radius * (.96 + .1 * random(k + basin.x));
      const x = basin.x + Math.cos(a) * r, z = basin.z + Math.sin(a) * r;
      if (clearTrack(x, z) < .42) continue;
      const h = landscape.surfaceHeight(x, z);
      if (!Number.isFinite(h)) continue;
      add(new IcosahedronGeometry(.08 + .07 * random(k * 3 + basin.z), 0).scale(1.3, .7, 1.1), [x, Math.max(h, basin.waterY) - .01, z], pick(stones, k), a, solid, .16);
    }
  }
  for (const spill of landscape.spillways) {
    const i = Math.floor(spill.rimIndex * .55);
    if (i < 2 || i >= spill.points.length - 1) continue;
    const [ax, az] = spill.points[i], [bx, bz] = spill.points[i + 1];
    if (clearTrack(ax, az) < .7) continue;
    const len = Math.hypot(bx - ax, bz - az) || 1, sx = -(bz - az) / len, sz = (bx - ax) / len;
    const span = spill.width * .75 + .2, yaw = Math.atan2(sx, sz), base = spill.y[i] + .05;
    for (let k = 0; k <= 8; k++) {
      const t = k / 8 - .5, h = base + .2 * Math.cos(t * Math.PI);
      const p: Point = [ax + sx * t * span * 2, h, az + sz * t * span * 2];
      add(new BoxGeometry(.3, .03, span * 2 / 8 + .02), p, '#b83228', yaw, solid, .08);
      for (const lr of [-1, 1]) {
        const q: Point = [p[0] + sz * lr * .14, h + .09, p[2] - sx * lr * .14];
        if (k % 2 === 0) add(new BoxGeometry(.02, .16, .02), q, lacquer, yaw);
      }
    }
    for (const lr of [-1, 1]) {
      const rail = (t: number): Point => [ax + sx * t * span * 2 + sz * lr * .14, base + .2 * Math.cos(t * Math.PI) + .17, az + sz * t * span * 2 - sx * lr * .14];
      for (let k = 0; k < 8; k++) limb(rail(k / 8 - .5), rail((k + 1) / 8 - .5), .012, lacquer);
    }
  }

  // 3. Festive props on the verges beside the track.
  const kinds = ['kumquat', 'mai', 'dao', 'lanternPost', 'banhChung', 'watermelon', 'ingots', 'envelopes', 'firecrackers', 'bamboo', 'fruit', 'lanternPost', 'coins', 'brazier'];
  for (const [i, n] of board.nodes.entries()) {
    if (n.id === board.startNodeId) continue;
    const nx = n.x * spacing, nz = n.y * spacing;
    let placed = 0;
    for (let k = 0; k < 12 && placed < 2; k++) {
      const a = k * tau / 12 + i * 1.3, r = .58 + .2 * random(i + k);
      const site = reserve(nx + Math.cos(a) * r, nz + Math.sin(a) * r, .14, .2, .2);
      if (!site) continue;
      const [x, y, z] = site.point;
      const kind = kinds[Math.floor(random(i * 7.3 + k + seed) * kinds.length)];
      if (kind === 'kumquat') kumquat(x, y, z, 1, i);
      else if (kind === 'mai') blossomTree(x, y, z, 1, i, false, true);
      else if (kind === 'dao') blossomTree(x, y, z, 1, i, true, true);
      else if (kind === 'lanternPost') lanternPost(x, y, z, 1);
      else if (kind === 'banhChung') banhChung(x, y, z, i);
      else if (kind === 'watermelon') watermelon(x, y, z, i);
      else if (kind === 'ingots') ingots(x, y, z, i);
      else if (kind === 'envelopes') envelopes(x, y, z, i);
      else if (kind === 'firecrackers') firecrackers(x, y, z, i);
      else if (kind === 'bamboo') bamboo(x, y, z, 1, i, true);
      else if (kind === 'coins') coins(x, y, z, i);
      else if (kind === 'brazier') brazier(x, y, z, 1);
      else fruitTray(x, y, z, i);
      placed++;
    }
  }
  let strings = 0;
  for (const [e, edge] of board.edges.entries()) {
    if (strings >= 7 || random(e * 13 + seed) > .4) continue;
    const a = node(edge.from), b = node(edge.to);
    if (!a || !b) continue;
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1, nx = -dz / len, nz = dx / len;
    for (const lr of [1, -1]) {
      const p = reserve(a.x + nx * lr * .52, a.z + nz * lr * .52, .05, .3, .5);
      if (!p) continue;
      const q = reserve(b.x + nx * lr * .52, b.z + nz * lr * .52, .05, .3, .5);
      if (!q) { occupied.pop(); continue; }
      lanternString(p.point, q.point);
      strings++;
      break;
    }
  }

  // 4. Trees in clusters: red maples, mai, đào and bamboo groves.
  for (let c = 0; c < 40; c++) {
    const [x0, z0] = rim(Math.floor(random(c * 3.1 + seed) * count), .2 + .72 * random(c * 5.7 + seed));
    const type = c % 5;
    for (let t = 0; t < 3; t++) {
      const a = t * 2.4 + c, r = t ? .32 + .12 * random(c + t) : 0;
      const kind = t === 2 ? (type + 2) % 5 : type;
      const size = kind === 0 ? .26 : kind === 3 ? .12 : .2;
      const site = reserve(x0 + Math.cos(a) * r, z0 + Math.sin(a) * r, size, .24, .3);
      if (!site) continue;
      const [x, y, z] = site.point, s = .85 + .35 * random(c * 7 + t);
      if (kind === 0 || kind === 4) mapleTree(x, y, z, s, c * 3 + t);
      else if (kind === 1) blossomTree(x, y, z, s, c * 3 + t, false, false);
      else if (kind === 2) blossomTree(x, y, z, s, c * 3 + t, true, false);
      else bamboo(x, y, z, s * 1.2, c + t, false);
    }
  }

  // 5. Stone stacks, grass, fallen leaves and gold coins on the ground.
  for (let k = 0; k < 14; k++) {
    const [x, z] = rim(Math.floor(k * count / 14 + random(k) * 3), .9);
    const site = reserve(x, z, .14, .3, .3);
    if (site) stoneStack(site.point[0], site.point[1], site.point[2], .45 + .45 * random(k * 3), k);
  }
  for (let k = 0; k < 1500; k++) {
    const [x, z] = rim(Math.floor(random(k * 1.37 + seed) * count), .08 + .9 * random(k * 2.71 + seed));
    if (!landscape.isDry(x, z) || clearTrack(x, z) < .36) continue;
    if (occupied.some(({ point, radius }) => Math.hypot(point[0] - x, point[2] - z) < radius + .04)) continue;
    const y = landscape.surfaceHeight(x, z);
    if (!Number.isFinite(y)) continue;
    const roll = random(k * 9.1);
    if (roll < .5) tuft(x, y, z, k);
    else if (roll < .68) add(new CylinderGeometry(.06 + .05 * random(k), .07, .008, 6), [x, y + .005, z], pick(maple, k), k, solid, .2);
    else if (roll < .8) add(new IcosahedronGeometry(.05 + .06 * random(k * 3), 0).scale(1.3, .6, 1), [x, y + .01, z], pick(stones, k), k, solid, .16);
    else if (roll < .86) coins(x, y, z, k);
    else if (roll < .95) {
      for (let j = 0; j < 4; j++) add(new IcosahedronGeometry(.045, 0).scale(1, .8, 1), [x + (j % 2) * .05, y + .04 + (j > 1 ? .04 : 0), z + (j > 1 ? .03 : 0)], pick(maple, k + j), j, solid, .12);
    } else add(new BoxGeometry(.06, .01, .09), [x, y + .006, z], '#d9271f', k);
  }

  // 6. Rim: grass lip, hanging red ribbons and vines down the cliffs.
  for (let i = 0; i < count; i++) {
    const [ox, oy, oz] = outline[i];
    const out = Math.hypot(ox - cx, oz - cz) || 1, ux = (ox - cx) / out, uz = (oz - cz) / out;
    for (let k = 0; k < 2; k++) {
      const [x, z] = rim(i + k * .5, .955 + .02 * k);
      if (clearTrack(x, z) > .34 && landscape.isDry(x, z)) tuft(x, landscape.surfaceHeight(x, z), z, i * 3 + k, 1.2);
    }
    if (back(ox, oz) > 1.5) continue;
    if (i % 5 === 1) {
      const hang = .6 + .7 * random(i);
      for (let k = 0; k < 7; k++) {
        const t = k / 7;
        add(new BoxGeometry(.07, hang / 7 + .02, .012), [ox + ux * (.06 + .05 * t), oy - .1 - t * hang, oz + uz * (.06 + .05 * t)], '#c8231c', Math.atan2(ux, uz) + Math.sin(k) * .3, solid, .1);
      }
    } else if (i % 3 === 0) {
      const len = .3 + .7 * random(i * 3);
      add(new ConeGeometry(.025, len, 3).rotateX(Math.PI), [ox + ux * .05, oy - len / 2 - .05, oz + uz * .05], '#4d5a2e', i);
    }
  }

  // 7. Tall rock spires beside the island and clouds around its base.
  const width = Math.max(...outline.map(([x, , z]) => Math.abs(side(x, z)))) + 1;
  const spires = Array.from({ length: count }, (_, i) => i).filter((i) => {
    const [x, z] = rim(i, 1.4);
    return back(x, z) > 0 && Math.abs(side(x, z)) > width * .55;
  });
  for (let i = 0; i < 2 && spires.length; i++) {
    const step = spires[Math.floor((i + .5) / 2 * spires.length)];
    const [x, z] = rim(step, 1.32 + .2 * random(i * 9));
    const r = 1.1 + .4 * random(i * 4);
    peak(x, z, r, rimTop + 4.6 + .2 + .8 * random(i), 100 + i);
    for (let k = 0; k < 3; k++) add(new IcosahedronGeometry(r * (.9 + .4 * random(i + k)), 1).scale(1.7, .42, 1.2),
      [x + (k - 1) * r * .9, -3.6 + .3 * random(i * 3 + k), z + (random(i * 7 + k) - .5) * r], '#f7e3dc', i + k, clouds, .05);
  }
  for (let i = 0; i < 26; i++) {
    const [x, z] = rim(Math.floor(i * count / 26), .9 + .2 * random(i * 5));
    const s = .7 + .5 * random(i * 11);
    add(new IcosahedronGeometry(s, 1).scale(1.7, .45, 1.2), [x, -1.9 - .8 * random(i * 3), z], random(i) > .5 ? '#f8e6df' : '#f2cfc6', i, clouds, .05);
  }

  // 8. Fireworks and sky lanterns above the back of the island.
  const bursts: Burst[] = [];
  const palette = ['#ffd45a', '#ff5fa2', '#59f08a', '#ff4a3a', '#6fb8ff', '#ffffff', '#ffa43a'];
  for (let k = 0; k < 10; k++) {
    const across = (k / 9 - .5) * 2 * width, depth = 1.5 + 2.5 * random(k * 3);
    bursts.push({
      center: new Vector3(cx - .8 * across + .415 * depth * 1.6, rimTop + 3.6 + 2.4 * random(k * 5), cz + .6 * across + .533 * depth * 1.6),
      color: new Color(pick(palette, k * 3 + seed)), period: 2.6 + 1.6 * random(k * 7), offset: random(k * 11) * 4, size: 1.1 + .8 * random(k * 2),
    });
  }
  const skyLanterns: SkyLantern[] = Array.from({ length: 18 }, (_, k) => {
    const [x, z] = rim(Math.floor(random(k * 3.3) * count), 1.15 + .9 * random(k * 5.1));
    return { x, z, y0: rimTop - 1 + 3 * random(k), speed: .12 + .08 * random(k * 2), offset: random(k * 9) * 8 };
  });

  const merge = (pieces: BufferGeometry[]) => {
    const result = pieces.length ? mergeGeometries(pieces) : null;
    pieces.forEach((piece) => piece.dispose());
    return result;
  };
  return { solid: merge(solid), glow: merge(glow), mist: merge(clouds), bursts, skyLanterns };
}

const SPARKS = 48;
function Fireworks({ bursts, animate }: { bursts: readonly Burst[]; animate: boolean }) {
  const mesh = useRef<InstancedMesh>(null);
  const dirs = useMemo(() => Array.from({ length: SPARKS }, (_, i) => {
    const y = 1 - (i + .5) / SPARKS * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996;
    return new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  }), []);
  const dummy = useMemo(() => new Object3D(), []);
  const color = useMemo(() => new Color(), []);
  const place = (time: number) => {
    const target = mesh.current;
    if (!target) return;
    let index = 0;
    for (const burst of bursts) {
      const t = ((time + burst.offset) % burst.period) / burst.period;
      const spread = burst.size * (1 - (1 - Math.min(1, t * 1.6)) ** 3);
      const fade = t < .7 ? 1 : 1 - (t - .7) / .3;
      for (const dir of dirs) {
        dummy.position.copy(burst.center).addScaledVector(dir, spread);
        dummy.position.y -= t * t * .5;
        const s = .05 * fade * (t < .05 ? 0 : 1);
        dummy.scale.set(s, s * 2.2, s);
        dummy.lookAt(burst.center);
        dummy.updateMatrix();
        target.setMatrixAt(index, dummy.matrix);
        target.setColorAt(index, color.copy(burst.color).multiplyScalar(.6 + .8 * fade));
        index++;
      }
    }
    target.instanceMatrix.needsUpdate = true;
    if (target.instanceColor) target.instanceColor.needsUpdate = true;
  };
  useEffect(() => { place(1.1); });
  useFrame(({ clock }) => { if (animate) place(clock.getElapsedTime()); });
  return <instancedMesh ref={mesh} name="tet-fireworks" args={[undefined, undefined, bursts.length * SPARKS]} frustumCulled={false}>
    <sphereGeometry args={[1, 5, 4]} />
    <meshBasicMaterial toneMapped={false} transparent opacity={.95} blending={AdditiveBlending} depthWrite={false} />
  </instancedMesh>;
}

function SkyLanterns({ lanterns, animate }: { lanterns: readonly SkyLantern[]; animate: boolean }) {
  const mesh = useRef<InstancedMesh>(null);
  const dummy = useMemo(() => new Object3D(), []);
  const place = (time: number) => {
    const target = mesh.current;
    if (!target) return;
    for (const [i, l] of lanterns.entries()) {
      const y = l.y0 + ((time * l.speed + l.offset) % 7);
      dummy.position.set(l.x + Math.sin(time * .4 + i) * .15, y, l.z);
      dummy.rotation.set(0, i, Math.sin(time + i) * .1);
      dummy.updateMatrix();
      target.setMatrixAt(i, dummy.matrix);
    }
    target.instanceMatrix.needsUpdate = true;
  };
  useEffect(() => { place(0); });
  useFrame(({ clock }) => { if (animate) place(clock.getElapsedTime()); });
  return <instancedMesh ref={mesh} name="tet-sky-lanterns" args={[undefined, undefined, lanterns.length]} frustumCulled={false}>
    <cylinderGeometry args={[.1, .075, .17, 8]} />
    <meshBasicMaterial color="#ffb050" toneMapped={false} />
  </instancedMesh>;
}

export function TetScenery({ board, spacing, landscape, placements, animate = true }: {
  board: Board; spacing: number; landscape: CanyonLandscape; placements: readonly TileSceneryPlacement[]; animate?: boolean;
}) {
  const { solid, glow, mist, bursts, skyLanterns } = useMemo(() => buildFestival(board, spacing, landscape, placements), [board, spacing, landscape, placements]);
  useEffect(() => () => { solid?.dispose(); glow?.dispose(); mist?.dispose(); }, [solid, glow, mist]);
  return <group name="tet-festival">
    {solid && <mesh name="tet-decor" geometry={solid} castShadow receiveShadow>
      <meshStandardMaterial vertexColors flatShading roughness={.8} />
    </mesh>}
    {glow && <mesh name="tet-lights" geometry={glow}>
      <meshBasicMaterial vertexColors toneMapped={false} />
    </mesh>}
    {mist && <mesh name="tet-cloud-sea" geometry={mist}>
      <meshStandardMaterial vertexColors roughness={1} transparent opacity={.92} depthWrite={false} />
    </mesh>}
    <Fireworks bursts={bursts} animate={animate} />
    <SkyLanterns lanterns={skyLanterns} animate={animate} />
  </group>;
}
