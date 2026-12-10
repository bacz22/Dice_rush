import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DodecahedronGeometry, Float32BufferAttribute,
  IcosahedronGeometry, Quaternion, SphereGeometry, Vector3, type Group,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Board } from '@dice-rush/shared-types';
import type { CanyonLandscape } from './CanyonIsland';
import { createBoardClearance } from './forest-world';
import type { StartHousePlacement } from './StartHouseLandmark';
import type { TileSceneryPlacement } from './tile-scenery';

type Point = [number, number, number];
type Site = { point: Point; radius: number };
type Mill = { point: Point; yaw: number };
const tau = Math.PI * 2;
const up = new Vector3(0, 1, 0);
const needles = ['#2f6a3a', '#3b7a40', '#285c35', '#468747', '#336f3f'];
const leaves = ['#5a9e3c', '#6cb043', '#4c8c36', '#7dbd4c', '#3f7d33'];
const rocks = ['#8f8f8a', '#a3a29c', '#7a7a76', '#b6b4ac', '#6b6b68'];
const wood = ['#6d4c33', '#80593a', '#5a3e2b', '#93693f'];
const grass = ['#5f9e37', '#75b343', '#4f8b31', '#8dc252', '#6aa83c'];
const blooms = ['#f2d24a', '#ffffff', '#e2574c', '#b48ae6', '#f29ac2'];
const roofs = ['#c4452e', '#b83c2a', '#d0573a', '#3f6fa8'];

function random(seed: number) {
  const value = Math.sin(seed * 29.731 + 1.7) * 43758.55;
  return value - Math.floor(value);
}

function buildScenery(board: Board, spacing: number, landscape: CanyonLandscape, placements: readonly TileSceneryPlacement[], cottage: StartHousePlacement | null) {
  const land: BufferGeometry[] = [], lights: BufferGeometry[] = [], mist: BufferGeometry[] = [];
  const clearTrack = createBoardClearance(board, spacing);
  const occupied: Site[] = [];
  if (cottage) occupied.push({ point: cottage.position, radius: .8 });
  const finish = board.nodes.find((node) => node.id === board.finishNodeId);
  if (finish) occupied.push({ point: [finish.x * spacing + .36, 0, finish.y * spacing + .46], radius: .95 });
  const outline = landscape.outline;
  const [cx, cz] = outline.reduce(([x, z], [px, , pz]) => [x + px / outline.length, z + pz / outline.length], [0, 0]);
  const seed = board.seed ?? 0;
  const fires: Point[] = [];
  const mills: Mill[] = [];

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

  function limb(from: Point, to: Point, width: number, color: string) {
    const start = new Vector3(...from), end = new Vector3(...to), axis = end.clone().sub(start);
    const center = start.clone().lerp(end, .5);
    add(new CylinderGeometry(width * .7, width, axis.length(), 6).applyQuaternion(new Quaternion().setFromUnitVectors(up, axis.normalize())),
      [center.x, center.y, center.z], color);
  }

  function tuft(x: number, y: number, z: number, key: number, size = 1) {
    const blades = 5 + Math.floor(random(key) * 4);
    for (let j = 0; j < blades; j++) {
      const a = key + j * 2.4, tilt = (random(key * 3 + j) - .5) * .7, h = (.07 + .1 * random(key + j * 7)) * size;
      add(new ConeGeometry(.016 * size, h, 3).translate(0, h / 2, 0).rotateZ(tilt).rotateX(tilt * .6),
        [x + Math.cos(a) * .03 * size, y, z + Math.sin(a) * .03 * size], grass[(key + j) % grass.length], a, land, .14);
    }
  }

  /** Fir with three needle tiers and a short trunk. */
  function pine([x, y, z]: Point, scale: number, key: number) {
    add(new CylinderGeometry(.04 * scale, .06 * scale, .24 * scale, 6), [x, y + .11 * scale, z], wood[key % 3]);
    for (let t = 0; t < 3; t++) {
      const f = t / 3, r = (.34 - f * .2) * scale, h = (.46 - f * .08) * scale;
      add(new ConeGeometry(r, h, 7), [x, y + (.2 + f * .38) * scale + h / 2, z], needles[(key + t) % needles.length], key + t, land, .26);
    }
    tuft(x + .1 * scale, y + .03, z - .05, key);
  }

  /** Round broadleaf tree: forked trunk and a crown of leafy puffs with light tops. */
  function oak([x, y, z]: Point, scale: number, key: number) {
    const lean = (random(key * 13) - .5) * .2 * scale;
    const top: Point = [x + lean, y + .55 * scale, z];
    limb([x, y, z], top, .07 * scale, wood[key % 3]);
    for (let i = 0; i < 3; i++) {
      const a = key + i * 2.1;
      limb([top[0], top[1] - .12 * scale, top[2]], [top[0] + Math.cos(a) * .2 * scale, top[1] + .12 * scale, top[2] + Math.sin(a) * .2 * scale], .035 * scale, wood[1]);
      add(new ConeGeometry(.03 * scale, .12 * scale, 4).rotateZ(Math.PI / 2), [x + Math.cos(a) * .08 * scale, y + .03, z + Math.sin(a) * .08 * scale], wood[2], a);
    }
    const crown = .34 * scale;
    add(new IcosahedronGeometry(crown, 1).scale(1.15, .85, 1.1), [top[0], top[1] + crown * .55, top[2]], leaves[key % leaves.length], key, land, .24);
    for (let i = 0; i < 7; i++) {
      const a = key + i * tau / 7, d = crown * (.55 + .2 * random(key + i));
      add(new IcosahedronGeometry(crown * (.45 + .15 * random(i + key * 3)), 1), [top[0] + Math.cos(a) * d, top[1] + crown * (.35 + .4 * random(i * 5 + key)), top[2] + Math.sin(a) * d], leaves[(key + i) % leaves.length], a, land, .24);
    }
    for (let i = 0; i < 4; i++) {
      const a = key * 2 + i * 1.6;
      add(new IcosahedronGeometry(crown * .3, 1), [top[0] + Math.cos(a) * crown * .35, top[1] + crown * 1.05, top[2] + Math.sin(a) * crown * .35], '#9ccd5c', a, land, .12);
    }
  }

  /** Grey crag: stacked faceted lumps tapering to a peak, grassy ledges and small firs clinging to it. */
  function crag([x, y, z]: Point, radius: number, height: number, key: number, cave = false) {
    const lumps = 6;
    for (let i = 0; i < lumps; i++) {
      const t = i / (lumps - 1), r = radius * (1 - .7 * t ** 1.1);
      const ox = Math.sin(key + i * 1.3) * radius * .15, oz = Math.cos(key * 2 + i) * radius * .12;
      add(new DodecahedronGeometry(r, 0).scale(1, height / lumps / r * 1.25, .9), [x + ox, y + t * height * .86 + r * .2, z + oz], rocks[(key + i) % rocks.length], key + i, land, .22);
      if (i > 0 && i < lumps - 1 && random(key + i * 7) > .35) {
        const a = key + i * 2.3;
        add(new IcosahedronGeometry(r * .45, 1).scale(1.3, .22, 1), [x + ox + Math.cos(a) * r * .65, y + t * height * .86 + r * .55, z + oz + Math.sin(a) * r * .65], grass[i % grass.length], a, land, .15);
        if (random(key * 3 + i) > .5) pine([x + ox + Math.cos(a) * r * .7, y + t * height * .86 + r * .55, z + oz + Math.sin(a) * r * .7], .45, key + i);
      }
    }
    // Side spurs and scree.
    for (let i = 0; i < 3; i++) {
      const a = key * 1.7 + i * tau / 3, r = radius * .5;
      add(new DodecahedronGeometry(r, 0).scale(1, 1.4, .9), [x + Math.cos(a) * radius * .85, y + r * .9, z + Math.sin(a) * radius * .85], rocks[(key + i + 2) % rocks.length], a, land, .22);
    }
    for (let i = 0; i < 6; i++) {
      const a = key + i * 1.1;
      add(new IcosahedronGeometry(radius * .12, 0), [x + Math.cos(a) * radius * 1.25, y + .04, z + Math.sin(a) * radius * 1.25], rocks[i % rocks.length], a);
      tuft(x + Math.cos(a + .4) * radius * 1.3, y, z + Math.sin(a + .4) * radius * 1.3, key + i);
    }
    if (cave) {
      // Dark cave mouth facing the camera (-x, -z), framed by a stone lintel.
      const dx = -Math.SQRT1_2, dz = -Math.SQRT1_2, face = Math.atan2(dx, dz);
      const mx = x + dx * radius * .78, mz = z + dz * radius * .78;
      add(new SphereGeometry(radius * .42, 12, 8, 0, tau, 0, Math.PI / 2).scale(1, 1.1, .45), [mx, y, mz], '#1c1a1a', face, land, .05);
      add(new BoxGeometry(radius * 1.05, radius * .18, radius * .3), [mx - dx * .02, y + radius * .5, mz - dz * .02], rocks[1], face);
      for (const s of [-1, 1]) add(new BoxGeometry(radius * .18, radius * .5, radius * .3), [mx + Math.cos(face) * s * radius * .45, y + radius * .22, mz - Math.sin(face) * s * radius * .45], rocks[3], face);
    }
  }

  function boulder([x, y, z]: Point, r: number, key: number) {
    add(new DodecahedronGeometry(r, 0).scale(1.1, .75, .9), [x, y + r * .5, z], rocks[key % rocks.length], key);
    add(new DodecahedronGeometry(r * .55, 0).scale(1, .8, 1), [x + r * .8, y + r * .25, z - r * .25], rocks[(key + 2) % rocks.length], key + 1);
    add(new IcosahedronGeometry(r * .55, 1).scale(1.2, .25, 1), [x - r * .1, y + r * .88, z], grass[key % grass.length], key, land, .12);
    tuft(x - r * .9, y, z + r * .3, key);
    tuft(x + r * .4, y, z - r * .9, key + 3);
  }

  function shrub([x, y, z]: Point, scale: number, key: number) {
    for (let i = 0; i < 5; i++) {
      const a = key + i * 1.3, d = i ? .08 * scale : 0;
      add(new IcosahedronGeometry((.1 + .04 * random(key + i)) * scale, 1), [x + Math.cos(a) * d, y + .08 * scale, z + Math.sin(a) * d], leaves[(key + i) % leaves.length], a, land, .2);
    }
    for (let i = 0; i < 4; i++) {
      const a = key * 3 + i * 1.7;
      add(new IcosahedronGeometry(.022 * scale, 0), [x + Math.cos(a) * .12 * scale, y + .12 * scale, z + Math.sin(a) * .12 * scale], key % 2 ? '#e0453c' : '#f4e06a', a, land, .1);
    }
  }

  function flowers(x: number, y: number, z: number, key: number) {
    for (let j = 0; j < 4; j++) {
      const a = key + j * 1.6, px = x + Math.cos(a) * .05, pz = z + Math.sin(a) * .05, h = .06 + .05 * random(key + j);
      add(new CylinderGeometry(.005, .005, h, 3), [px, y + h / 2, pz], '#4f8a37', 0, land, .1);
      add(new IcosahedronGeometry(.022, 0), [px, y + h, pz], blooms[(key + j) % blooms.length], a, land, .1);
    }
  }

  function mushroom(x: number, y: number, z: number, key: number) {
    for (let j = 0; j < 3; j++) {
      const a = key + j * 2, s = .7 + .5 * random(key + j), px = x + Math.cos(a) * .05, pz = z + Math.sin(a) * .05;
      add(new CylinderGeometry(.012 * s, .016 * s, .05 * s, 6), [px, y + .025 * s, pz], '#f2ead8', 0, land, .05);
      add(new SphereGeometry(.035 * s, 8, 5, 0, tau, 0, Math.PI / 2), [px, y + .045 * s, pz], '#d6392f', a, land, .1);
      add(new IcosahedronGeometry(.007 * s, 0), [px + .015 * s, y + .07 * s, pz], '#ffffff', 0, land, 0);
    }
  }

  /** Village cottage: stone footing, timber-framed walls, steep red roof, chimney, door and lit windows. */
  function house([x, y, z]: Point, scale: number, yaw: number, key: number, roof = roofs[key % roofs.length]) {
    const w = .5 * scale, d = .4 * scale, h = .32 * scale;
    const at = (lx: number, ly: number, lz: number): Point => [x + lx * Math.cos(yaw) + lz * Math.sin(yaw), y + ly, z - lx * Math.sin(yaw) + lz * Math.cos(yaw)];
    add(new BoxGeometry(w + .04, .07 * scale, d + .04), at(0, .035 * scale, 0), rocks[1], yaw, land, .2);
    add(new BoxGeometry(w, h, d), at(0, .07 * scale + h / 2, 0), '#ecdcbc', yaw, land, .08);
    // Timber frame: corner posts, mid rail and diagonal braces on the front.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(new BoxGeometry(.035 * scale, h, .035 * scale), at(sx * w / 2, .07 * scale + h / 2, sz * d / 2), wood[2], yaw);
    add(new BoxGeometry(w + .01, .03 * scale, d + .01), at(0, .07 * scale + h * .55, 0), wood[0], yaw);
    for (const s of [-1, 1]) add(new BoxGeometry(.025 * scale, h * .6, .012).rotateZ(s * .6), at(s * w * .3, .07 * scale + h * .3, -d / 2 - .006), wood[0], yaw);
    // Gable roof as two slabs plus gable ends.
    const roofY = .07 * scale + h, span = Math.hypot(w / 2 + .06 * scale, .26 * scale);
    for (const s of [-1, 1]) add(new BoxGeometry(span, .05 * scale, d + .14 * scale).rotateZ(s * -Math.atan2(.26, .31)), at(s * (w / 4 + .02 * scale), roofY + .13 * scale, 0), roof, yaw, land, .14);
    // Gable ends: a triangular prism under the roof slabs (apex up, extruded along the depth).
    const gr = .25 * scale / 1.5;
    add(new CylinderGeometry(gr, gr, d * .98, 3).rotateX(-Math.PI / 2).scale((w / 2) / (.866 * gr), 1, 1), at(0, roofY + gr / 2, 0), '#e4d1ab', yaw, land, .06);
    add(new BoxGeometry(.07 * scale, .2 * scale, .07 * scale), at(w * .28, roofY + .22 * scale, d * .2), rocks[2], yaw);
    add(new BoxGeometry(.085 * scale, .03 * scale, .085 * scale), at(w * .28, roofY + .32 * scale, d * .2), rocks[4], yaw);
    // Door and glowing windows on the front (-z local).
    add(new BoxGeometry(.1 * scale, .16 * scale, .012), at(-w * .18, .07 * scale + .08 * scale, -d / 2 - .008), '#5a3a26', yaw);
    for (const lx of [w * .2, -w * .42 + .08 * scale]) add(new BoxGeometry(.07 * scale, .07 * scale, .01), at(lx + (lx > 0 ? 0 : .3 * scale), .07 * scale + h * .72, -d / 2 - .009), '#ffd27a', yaw, lights, .05);
    add(new BoxGeometry(.08 * scale, .08 * scale, .01), at(w / 2 + .008, .07 * scale + h * .62, 0).map((v, i) => i === 1 ? v : v) as Point, '#ffd27a', yaw + Math.PI / 2, lights, .05);
    // Yard: picket fence on two sides, a crate and a barrel.
    for (let i = 0; i < 6; i++) add(new BoxGeometry(.022, .1 * scale, .022), at(-w * .7 + i * .1 * scale, .05 * scale, -d * 1.05), '#d9c3a0', yaw);
    add(new BoxGeometry(.6 * scale, .02 * scale, .015), at(-w * .45, .08 * scale, -d * 1.05), '#d9c3a0', yaw);
    add(new BoxGeometry(.08 * scale, .08 * scale, .08 * scale), at(w * .62, .04 * scale, -d * .3), wood[3], yaw + .3);
    add(new CylinderGeometry(.04 * scale, .045 * scale, .1 * scale, 8), at(w * .62, .05 * scale, d * .1), wood[1], yaw);
    shrub(at(-w * .62, 0, d * .2), .7, key);
  }

  function campfire([x, y, z]: Point, key: number) {
    for (let i = 0; i < 7; i++) {
      const a = i * tau / 7;
      add(new IcosahedronGeometry(.045, 0), [x + Math.cos(a) * .13, y + .03, z + Math.sin(a) * .13], rocks[i % rocks.length], a);
    }
    for (let i = 0; i < 3; i++) add(new CylinderGeometry(.022, .022, .22, 6).rotateZ(Math.PI / 2 - .3), [x, y + .05, z], wood[i % 3], key + i * 1.05);
    add(new ConeGeometry(.07, .2, 6), [x, y + .15, z], '#ff9a3c', key, lights, .1);
    add(new ConeGeometry(.04, .14, 6), [x + .02, y + .18, z], '#ffe07a', key, lights, .1);
    for (const s of [-1, 1]) add(new CylinderGeometry(.03, .03, .2, 6).rotateZ(Math.PI / 2), [x + s * .26, y + .04, z + .1], wood[1], key + s);
    fires.push([x, y + .3, z]);
  }

  function tent([x, y, z]: Point, yaw: number) {
    add(new ConeGeometry(.3, .36, 4), [x, y + .18, z], '#dccaa0', yaw, land, .12);
    add(new BoxGeometry(.025, .44, .025), [x, y + .22, z], wood[0]);
    add(new ConeGeometry(.1, .26, 3).rotateX(.2), [x - Math.sin(yaw + .78) * .2, y + .1, z - Math.cos(yaw + .78) * .2], '#5a4632', yaw);
  }

  function signpost([x, y, z]: Point, yaw: number) {
    add(new BoxGeometry(.04, .42, .04), [x, y + .21, z], wood[0], yaw);
    add(new BoxGeometry(.26, .1, .025).translate(.06, 0, 0), [x, y + .34, z], wood[3], yaw);
    add(new BoxGeometry(.22, .08, .025).translate(-.05, 0, 0), [x, y + .22, z], wood[1], yaw + .4);
    tuft(x + .05, y, z + .05, Math.floor(yaw * 10));
  }

  function crates([x, y, z]: Point, key: number) {
    add(new BoxGeometry(.13, .13, .13), [x, y + .065, z], wood[3], key);
    add(new BoxGeometry(.1, .1, .1), [x + .12, y + .05, z + .04], wood[1], key + 1);
    add(new BoxGeometry(.09, .09, .09), [x + .03, y + .175, z + .01], wood[0], key + 2);
    add(new CylinderGeometry(.05, .055, .13, 8), [x - .12, y + .065, z + .06], wood[2], key);
  }

  // 1. Grey crags along the far rim; the tallest one carries the cave.
  const back = [...Array(outline.length).keys()].map((i) => ({ i, d: (outline[i][0] - cx) + (outline[i][2] - cz) })).sort((a, b) => b.d - a.d);
  let crags = 0;
  for (const { i } of back) {
    if (crags >= 7) break;
    for (const inset of [.82, .74, .88, .66]) {
      const [x, z] = rim(i, inset);
      const size = .78 + .32 * random(i + seed) - crags * .04;
      const site = reserve(x, z, size * .85, .5, 1.2);
      if (!site) continue;
      crag(site, size, size * (2.4 + .8 * random(i * 3 + seed)), i, crags === 0);
      crags++;
      break;
    }
  }
  for (let i = 0; i < 80 && crags < 12; i++) {
    const sector = Math.floor(random(i * 31 + seed) * outline.length);
    const [x, z] = rim(sector, .78 + .12 * random(i * 7));
    const size = .45 + .2 * random(i * 13 + seed);
    const site = reserve(x, z, size * .8, .45, 1);
    if (site) { crag(site, size, size * 2.2, sector + 40); crags++; }
  }

  // 2. Water mill on a river bank, then village cottages around open meadows.
  for (const spill of landscape.spillways) {
    if (mills.length) break;
    for (let i = 2; i < Math.min(spill.rimIndex, spill.points.length - 1) && !mills.length; i += 2) {
      const [px, pz] = spill.points[i], [qx, qz] = spill.points[i + 1];
      const len = Math.hypot(qx - px, qz - pz) || 1;
      for (const side of [1, -1]) {
        const nx = -(qz - pz) / len * side, nz = (qx - px) / len * side;
        const hx = px + nx * (spill.width + .78), hz = pz + nz * (spill.width + .78);
        const site = reserve(hx, hz, .42, .32, .4);
        if (!site) continue;
        const yaw = Math.atan2(nx, nz);
        house(site, 1.05, yaw, 7, roofs[0]);
        mills.push({ point: [px + nx * (spill.width - .02), site[1] + .14, pz + nz * (spill.width - .02)], yaw });
        break;
      }
    }
  }
  let houses = 0;
  for (let i = 0; i < 160 && houses < 6; i++) {
    const sector = Math.floor(random(i * 59 + seed) * outline.length);
    const [x, z] = rim(sector, .3 + .62 * random(i * 17 + seed));
    const scale = .9 + .25 * random(i * 3);
    const site = reserve(x, z, .4 * scale, .34, .35);
    if (!site) continue;
    // Face roughly toward the nearest lane.
    let best = 0, bestGap = Infinity;
    for (let k = 0; k < 8; k++) {
      const a = k * tau / 8, g = clearTrack(x + Math.sin(a) * .6, z + Math.cos(a) * .6);
      if (g < bestGap) { bestGap = g; best = a; }
    }
    house(site, scale, best + Math.PI, houses + 1);
    houses++;
  }

  // 3. Camp props: tent, campfires, signposts and crates.
  const props: [string, number, number][] = [['tent', .32, .4], ['fire', .22, .38], ['fire', .22, .38], ['fire', .22, .38], ['sign', .14, .3], ['sign', .14, .3], ['sign', .14, .3], ['sign', .14, .3], ['crates', .2, .3], ['crates', .2, .3]];
  props.forEach(([kind, radius, margin], k) => {
    for (let tries = 0; tries < 60; tries++) {
      const sector = Math.floor(random(k * 53 + tries * 7 + seed) * outline.length);
      const [x, z] = rim(sector, .25 + .65 * random(k * 17 + tries * 3 + seed));
      const site = reserve(x, z, radius, margin);
      if (!site) continue;
      const yaw = random(k + tries) * tau;
      if (kind === 'tent') tent(site, yaw);
      else if (kind === 'fire') campfire(site, k);
      else if (kind === 'sign') signpost(site, yaw);
      else crates(site, k);
      break;
    }
  });

  // 4. Groves: firs near the crags and rim, round trees in the meadows.
  for (let g = 0; g < 150; g++) {
    const sector = Math.floor(random(g * 41 + seed) * outline.length);
    const inset = .18 + .78 * random(g * 19 + seed);
    const [gx, gz] = rim(sector, inset);
    const firs = inset > .66 || random(g * 3) > .55;
    const count = 2 + Math.floor(random(g * 5) * 3);
    for (let k = 0; k < count; k++) {
      const a = g + k * 2.4, d = k ? .3 + .2 * random(g + k) : 0;
      const size = (.85 + .45 * random(g * 9 + k)) * (k ? .85 : 1.05);
      const site = reserve(gx + Math.cos(a) * d, gz + Math.sin(a) * d, size * .3, .24, .5);
      if (!site) continue;
      if (firs) pine(site, size, g * 7 + k); else oak(site, size, g * 7 + k);
    }
  }

  // 5. Fences along some meadow edges near the rim.
  for (let i = 0; i < outline.length; i += 2) {
    if (i % 7 > 2) continue;
    const a = rim(i, .9), b = rim(i + 1, .9);
    const x = (a[0] + b[0]) * .5, z = (a[1] + b[1]) * .5;
    const site = reserve(x, z, Math.hypot(a[0] - b[0], a[1] - b[1]) * .49, .15, .3);
    if (!site) continue;
    const y = site[1];
    for (const [px, pz] of [a, b]) add(new BoxGeometry(.05, .24, .05), [px, y + .12, pz], wood[0], .3);
    for (const high of [.08, .18]) limb([a[0], y + high, a[1]], [b[0], y + high, b[1]], .022, wood[3]);
  }

  // 6. Boulders, shrubs and ground detail.
  for (let i = 0; i < 1800; i++) {
    const sector = Math.floor(random(i * 67 + seed) * outline.length);
    const [x, z] = rim(sector, .1 + .86 * random(i * 97 + seed));
    const roll = random(i * 13 + seed);
    if (roll < .1) {
      const r = .1 + .12 * random(i * 5);
      const site = reserve(x, z, r * 1.2, .22);
      if (site) boulder(site, r, i);
      continue;
    }
    if (roll < .2) {
      const site = reserve(x, z, .14, .24);
      if (site) shrub(site, .9 + .4 * random(i), i);
      continue;
    }
    if (!landscape.isDry(x, z) || clearTrack(x, z) < .36 || blocked(x, z, .12)) continue;
    const y = landscape.surfaceHeight(x, z);
    if (roll < .66) tuft(x, y, z, i);
    else if (roll < .84) flowers(x, y, z, i);
    else if (roll < .9) mushroom(x, y, z, i);
    else {
      add(new IcosahedronGeometry(.035 + .03 * random(i), 0), [x, y + .02, z], rocks[i % rocks.length], i);
      add(new IcosahedronGeometry(.025, 0), [x + .05, y + .015, z + .03], rocks[(i + 2) % rocks.length], i + 1);
    }
  }

  // 7. Island lip: grass fringe and roots or vines hanging over the cliff.
  for (let i = 0; i < outline.length; i++) {
    const [ox, oy, oz] = outline[i], [nx, ny, nz] = outline[(i + 1) % outline.length];
    if (landscape.spillways.some((spill) => Math.abs(spill.rimSector - i) <= 1)) continue;
    const ax = (ox + nx) / 2 - cx, az = (oz + nz) / 2 - cz, al = Math.hypot(ax, az) || 1;
    for (let k = 0; k < 3; k++) {
      const t = (k + .5) / 3;
      tuft(ox + (nx - ox) * t - ax / al * .05, oy + (ny - oy) * t, oz + (nz - oz) * t - az / al * .05, i * 3 + k, 1.2);
    }
    if (i % 2 === 0) {
      const len = .15 + .4 * random(i * 7 + seed);
      add(new ConeGeometry(.025, len, 4).rotateX(Math.PI), [ox + ax / al * .04, oy - len / 2 - .05, oz + az / al * .04], i % 4 ? '#4e8a33' : wood[2], i, land, .15);
    }
  }

  // 8. Floating rocks around the island and cumulus clouds below it.
  for (let i = 0; i < 8; i++) {
    const sector = Math.floor((i + .3) / 8 * outline.length + random(i + seed) * 4);
    const [x, z] = rim(sector, 1.14 + .14 * random(i * 3));
    const y = outline[sector % outline.length][1] - 1 - 1.6 * random(i * 5);
    const r = .14 + .16 * random(i * 9);
    add(new ConeGeometry(r, r * 2.2, 5).rotateX(Math.PI), [x, y - r * .6, z], wood[2], i);
    add(new IcosahedronGeometry(r * 1.05, 1).scale(1, .35, 1), [x, y + r * .45, z], grass[i % grass.length], i, land, .1);
  }
  for (let i = 0; i < outline.length * 1.3; i++) {
    const [x, z] = rim(Math.floor(i / 1.3), 1.12 + .5 * random(i * 3 + seed));
    const y = outline[Math.floor(i / 1.3) % outline.length][1] - 4.3 - 1.2 * random(i * 7);
    for (let k = 0; k < 5; k++) {
      const a = i + k * 1.3, r = (.6 + .5 * random(i * 5 + k)) * (k ? .7 : 1.1);
      add(new IcosahedronGeometry(r, 2).scale(1.25, .8, 1.1), [x + Math.cos(a) * r * .9 * Math.min(k, 1), y + (k ? r * .2 : r * .35), z + Math.sin(a) * r * .9 * Math.min(k, 1)],
        k % 2 ? '#eef3f6' : '#ffffff', a, mist, .1);
    }
  }

  const merge = (pieces: BufferGeometry[]) => {
    const result = pieces.length ? mergeGeometries(pieces) : null;
    pieces.forEach((piece) => piece.dispose());
    return result;
  };
  return { meadow: merge(land), glow: merge(lights), clouds: merge(mist), fires: fires.slice(0, 3), mills };
}

/** Wooden water wheel turning beside the mill house; its axle points from the river to the house. */
function WaterWheel({ point, yaw, animate }: Mill & { animate: boolean }) {
  const wheel = useRef<Group>(null);
  useFrame((_, delta) => { if (animate && wheel.current) wheel.current.rotation.z -= Math.min(delta, .05) * 1.2; });
  return <group position={point} rotation={[0, yaw, 0]} name="forest-water-wheel">
    <group ref={wheel}>
      {[-.05, .05].map((z) => <mesh key={z} position={[0, 0, z]} castShadow><torusGeometry args={[.28, .022, 6, 20]} /><meshStandardMaterial color="#6d4c33" roughness={.85} /></mesh>)}
      <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[.05, .05, .16, 8]} /><meshStandardMaterial color="#5a3e2b" /></mesh>
      {Array.from({ length: 8 }, (_, i) => <group key={i} rotation={[0, 0, i * Math.PI / 4]}>
        <mesh position={[0, .15, 0]}><boxGeometry args={[.02, .28, .02]} /><meshStandardMaterial color="#80593a" /></mesh>
        <mesh position={[0, .29, 0]} castShadow><boxGeometry args={[.09, .03, .14]} /><meshStandardMaterial color="#93693f" /></mesh>
      </group>)}
    </group>
    <mesh position={[0, 0, .34]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[.018, .018, .68, 6]} /><meshStandardMaterial color="#3f2c1f" /></mesh>
    <mesh position={[0, -.08, .5]}><boxGeometry args={[.06, .26, .06]} /><meshStandardMaterial color="#5a3e2b" /></mesh>
  </group>;
}

export function ForestScenery({ board, spacing, landscape, placements, cottage, animate }: {
  board: Board; spacing: number; landscape: CanyonLandscape; placements: readonly TileSceneryPlacement[]; cottage: StartHousePlacement | null; animate: boolean;
}) {
  const { meadow, glow, clouds, fires, mills } = useMemo(() => buildScenery(board, spacing, landscape, placements, cottage),
    [board, spacing, landscape, placements, cottage]);
  useEffect(() => () => { meadow?.dispose(); glow?.dispose(); clouds?.dispose(); }, [meadow, glow, clouds]);
  const flicker = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (!animate || !flicker.current) return;
    const t = clock.getElapsedTime();
    flicker.current.children.forEach((light, i) => { (light as unknown as { intensity: number }).intensity = 1 + .35 * Math.sin(t * 9 + i * 2) + .2 * Math.sin(t * 13 + i); });
  });
  return <>
    {meadow && <mesh name="forest-meadow-scenery" geometry={meadow} castShadow receiveShadow>
      <meshStandardMaterial vertexColors flatShading roughness={.9} />
    </mesh>}
    {glow && <mesh name="forest-village-lights" geometry={glow}><meshBasicMaterial vertexColors toneMapped={false} /></mesh>}
    {clouds && <mesh name="forest-cloud-sea" geometry={clouds}><meshStandardMaterial vertexColors flatShading roughness={1} /></mesh>}
    <group ref={flicker}>{fires.map((p, i) => <pointLight key={i} position={p} color="#ffad5c" intensity={1} distance={1.8} />)}</group>
    {mills.map((mill, i) => <WaterWheel key={i} {...mill} animate={animate} />)}
  </>;
}
