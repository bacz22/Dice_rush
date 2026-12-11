import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { BoxGeometry, ConeGeometry, CylinderGeometry, DodecahedronGeometry, DoubleSide, IcosahedronGeometry, SphereGeometry, TorusGeometry, type BufferGeometry, type Group, type Mesh, type MeshBasicMaterial } from 'three';
import type { Board } from '@dice-rush/shared-types';
import type { CanyonLandscape } from './CanyonIsland';
import { createBoardClearance } from './forest-world';
import type { TileSceneryPlacement } from './tile-scenery';
import { createKit, limb, local, membrane, noise, type Point, type Put } from './dino-kit';
import { hatchling, pterosaurBody, pterosaurWing, raptor, sauropodBody, sauropodNeck, stegosaurus, triceratops, tyrannosaurBody, tyrannosaurJaw, tyrannosaurSkull } from './dino-models';

type Site = { x: number; y: number; z: number; radius: number };
type Actor = { x: number; y: number; z: number; yaw: number; scale: number };
const tau = Math.PI * 2;
// The overview camera sits at (-x, +y, -z) and looks along +x/+z.
const view = { x: .617, z: .787 };
const earth = ['#8a5e3c', '#a87348', '#7a4f33', '#9a6843', '#6c452e', '#b08257'];
const bark = ['#6b4a32', '#7d5838', '#5a3d29'];
const palmBark = ['#8c6a44', '#a07a4c', '#755636'];
const leaf = ['#3f7f2c', '#4e9233', '#5fa53c', '#2f6b26'];
const thatch = ['#c99a52', '#b5853f', '#d9ad62'];
const plank = ['#8a5a34', '#9c6a3e', '#7a4e2c'];
const mesaRock = ['#8a5e3c', '#97683f', '#7f5536', '#a2744a', '#86593a'];

/** Prehistoric floating isle: palms, jungle trees, stilt huts, a watchtower, a fossil pen,
 *  egg nests, stacked-stone totems, distant mesas, cloud banks and roaming dinosaurs. */
function buildScenery(board: Board, spacing: number, landscape: CanyonLandscape, placements: readonly TileSceneryPlacement[]) {
  const solid = createKit(), mist = createKit();
  const add = solid.add;
  const clearTrack = createBoardClearance(board, spacing);
  const placed: Site[] = [];
  const count = landscape.outline.length;
  const centerX = landscape.outline.reduce((sum, p) => sum + p[0], 0) / count;
  const centerZ = landscape.outline.reduce((sum, p) => sum + p[2], 0) / count;
  const reach = Math.max(...landscape.outline.map(([x, , z]) => Math.hypot(x - centerX, z - centerZ)));
  const actors: { sauropod?: Actor; tyrant?: Actor; volcano?: Actor; flyers: Actor[] } = { flyers: [] };

  const goal = board.nodes.find(({ id }) => id === board.finishNodeId);
  const start = board.nodes.find(({ id }) => id === board.startNodeId);
  const keepOut = [
    ...(goal ? [{ x: goal.x * spacing + .57, z: goal.y * spacing + .75, r: .95 }] : []),
    ...(start ? [{ x: start.x * spacing, z: start.y * spacing, r: .7 }] : []),
  ];
  const blocked = (x: number, z: number, radius: number) => keepOut.some((k) => Math.hypot(x - k.x, z - k.z) < k.r + radius);
  /** +1 at the far (back) side of the island, -1 nearest the camera. */
  const depth = (x: number, z: number) => ((x - centerX) * view.x + (z - centerZ) * view.z) / reach;
  /** +1 at screen right, -1 at screen left. */
  const across = (x: number, z: number) => ((x - centerX) * -view.z + (z - centerZ) * view.x) / reach;
  const toCamera = Math.atan2(view.z, -view.x);
  /** Builders keep doors and stairs on local -x, so this yaw turns them toward the camera. */
  const awayFromCamera = toCamera + Math.PI;

  function reserve(x: number, z: number, radius: number, margin = .3, slope = .42): Site | undefined {
    if (blocked(x, z, radius) || clearTrack(x, z) < radius + margin
      || placements.some(({ position, radius: r }) => Math.hypot(x - position[0], z - position[2]) < radius + r + .1)
      || placed.some((p) => Math.hypot(p.x - x, p.z - z) < p.radius + radius + .08)) return undefined;
    const offsets = [[0, 0], [radius, 0], [-radius, 0], [0, radius], [0, -radius]];
    if (offsets.some(([dx, dz]) => !landscape.isDry(x + dx, z + dz))) return undefined;
    const heights = offsets.map(([dx, dz]) => landscape.surfaceHeight(x + dx, z + dz));
    if (heights.some((h) => !Number.isFinite(h)) || Math.max(...heights) - Math.min(...heights) > slope) return undefined;
    const site = { x, y: Math.min(...heights) - .04, z, radius };
    placed.push(site);
    return site;
  }

  function atRim(index: number, inset: number) {
    const [x, , z] = landscape.outline[((index % count) + count) % count];
    return [centerX + (x - centerX) * inset, centerZ + (z - centerZ) * inset] as const;
  }

  /** Best reservable site by a scoring preference, sampled deterministically. */
  function findSite(key: number, radius: number, margin: number, slope: number, score: (x: number, z: number) => number, shrink = .7) {
    const candidates: { x: number; z: number; s: number }[] = [];
    for (let i = 0; i < 520; i++) {
      const [x, z] = atRim(Math.floor(noise(key * 13 + i * 1.91) * count), .12 + .8 * noise(key * 7 + i * 3.37));
      if (!landscape.isDry(x, z)) continue;
      candidates.push({ x, z, s: score(x, z) + .25 * Math.min(1.5, clearTrack(x, z)) });
    }
    candidates.sort((a, b) => b.s - a.s);
    for (const r of [radius, radius * shrink]) for (const c of candidates) {
      const site = reserve(c.x, c.z, r, margin, slope);
      if (site) return site;
    }
    return undefined;
  }

  // ---------- ground cover ----------
  function tuft(x: number, y: number, z: number, key: number) {
    const tones = ['#4a8a2e', '#5a9a36', '#72ae44', '#8cc251', '#a5c95e'];
    const blades = 6 + Math.floor(noise(key * 2) * 4);
    for (let k = 0; k < blades; k++) {
      const a = key + k * (tau / blades) + noise(key + k) * .5;
      const h = .08 + .13 * noise(key * 5 + k);
      const blade = new ConeGeometry(.014 + .006 * noise(k), h, 3);
      blade.translate(0, h / 2, 0).rotateZ((noise(key * 3 + k) - .5) * .9).rotateX((noise(key * 7 + k) - .5) * .6);
      const d = .015 + .03 * noise(key * 11 + k);
      add(blade, [x + Math.cos(a) * d, y, z + Math.sin(a) * d], tones[(key + k) % tones.length], a, .08);
    }
  }

  function fern(x: number, y: number, z: number, key: number, size = 1) {
    const tones = ['#2f7a2c', '#3f8f34', '#58a63e'];
    const fronds = 7 + Math.floor(noise(key) * 3);
    for (let k = 0; k < fronds; k++) {
      const a = key + k * tau / fronds;
      const len = (.18 + .1 * noise(key * 3 + k)) * size;
      const frond = new ConeGeometry(.045 * size, len, 3).scale(1, 1, .25);
      frond.translate(0, len / 2, 0).rotateZ(-1.0 - .3 * noise(key + k));
      add(frond, [x, y + .02, z], tones[(k + key) % 3], a, .1);
    }
    add(new IcosahedronGeometry(.04 * size, 0), [x, y + .03, z], '#2a5e22', key, .08);
  }

  function shrub(x: number, y: number, z: number, key: number, size = 1) {
    for (let k = 0; k < 6; k++) {
      const a = k * 1.05 + key, r = (.05 + .035 * noise(key + k)) * size;
      add(new IcosahedronGeometry(r, 1).scale(1, .75, 1), [x + Math.cos(a) * .065 * size, y + r * .6 + .02 * (k % 2), z + Math.sin(a) * .055 * size], leaf[(k + key) % 4], a, .12);
    }
    add(new IcosahedronGeometry(.065 * size, 1).scale(1, .8, 1), [x, y + .085 * size, z], leaf[key % 4], key, .1);
    for (let k = 0; k < 4; k++) {
      const a = k * 1.57 + key * .3;
      add(new IcosahedronGeometry(.015 * size, 0), [x + Math.cos(a) * .07 * size, y + .1 * size, z + Math.sin(a) * .06 * size], key % 2 ? '#e0483a' : '#f6d24f', 0, .05);
    }
  }

  function flowers(x: number, y: number, z: number, key: number) {
    const hues = ['#f6d24f', '#ff7a5c', '#ffffff', '#f49ad0', '#ffb347'];
    for (let k = 0; k < 5; k++) {
      const a = key + k * 1.26, r = .05 + .07 * noise(key * 5 + k);
      add(new CylinderGeometry(.006, .006, .07, 3), [x + Math.cos(a) * r, y + .035, z + Math.sin(a) * r], '#4a8a2e');
      add(new IcosahedronGeometry(.026, 0), [x + Math.cos(a) * r, y + .075, z + Math.sin(a) * r], hues[(key + k) % hues.length], 0, .05);
    }
  }

  function boulder(x: number, y: number, z: number, r: number, key: number, mossy = true) {
    const yaw = key * 1.7;
    add(new IcosahedronGeometry(r, 0).scale(1, .62 + .2 * noise(key), .85), [x, y + r * .3, z], earth[key % earth.length], yaw, .12);
    add(new IcosahedronGeometry(r * .55, 0).scale(1, .7, .9), [x + Math.cos(yaw) * r * .9, y + r * .15, z + Math.sin(yaw) * r * .7], earth[(key + 2) % earth.length], yaw + 1, .12);
    add(new DodecahedronGeometry(r * .32, 0).scale(1, .6, 1), [x - Math.sin(yaw) * r * .8, y + r * .08, z + Math.cos(yaw) * r * .9], earth[(key + 4) % earth.length], yaw, .1);
    for (let k = 0; k < 3; k++) {
      const a = yaw + k * 2.1 + .5;
      add(new IcosahedronGeometry(r * .13, 0), [x + Math.cos(a) * r * 1.35, y + .01, z + Math.sin(a) * r * 1.2], '#b89a72', a, .1);
    }
    add(new BoxGeometry(r * 1.3, r * .05, r * .02), [x, y + r * .42, z - r * .7], '#c9a982', 0, .05);
    if (mossy) {
      add(new IcosahedronGeometry(r * .75, 1).scale(1, .28, .82), [x + r * .08, y + r * .66, z], '#5a9a36', key + 1, .14);
      add(new IcosahedronGeometry(r * .3, 0).scale(1, .9, .6), [x + r * .55, y + r * .42, z - r * .3], '#46822c', key + 2, .12);
    }
    tuft(x + Math.cos(yaw + 3) * r * 1.05, y, z + Math.sin(yaw + 3) * r, key + 7);
  }

  // ---------- trees ----------
  /** Coconut palm: ringed, curving trunk; drooping fronds with leaflets; a coconut cluster. */
  function palm(site: Site, key: number) {
    const { x, y, z } = site, s = site.radius / .3;
    const lean = (noise(key) - .5) * .7 * s, sway = (noise(key * 3) - .5) * .7 * s;
    const height = (1.05 + .35 * noise(key * 5)) * s;
    let prev: Point = [x, y - .02, z];
    for (let i = 1; i <= 7; i++) {
      const t = i / 7;
      const next: Point = [x + lean * t * t, y + height * t, z + sway * t * t];
      limb((g, at, c, v) => add(g, at, c, 0, v), prev, next, (.06 - t * .022) * s, palmBark[i % 3], .9);
      add(new CylinderGeometry((.064 - t * .022) * s, (.064 - t * .022) * s, .018 * s, 7), next, '#5e452c', 0, .05);
      prev = next;
    }
    const [tx, ty, tz] = prev;
    const fronds = 8;
    for (let f = 0; f < fronds; f++) {
      const a = key + f * tau / fronds + noise(key + f) * .3;
      const len = (.5 + .16 * noise(key * 7 + f)) * s;
      const droop = .55 + .35 * noise(key * 11 + f);
      let px = tx, py = ty, pz = tz;
      for (let seg = 0; seg < 4; seg++) {
        const t = (seg + 1) / 4;
        const nx = tx + Math.cos(a) * len * t, nz = tz + Math.sin(a) * len * t;
        const ny = ty + (.1 * t - droop * t * t * .55) * s;
        limb((g, at, c, v) => add(g, at, c, 0, v), [px, py, pz], [nx, ny, nz], .012 * s, '#5f8a2e', .8, 4);
        const w = (.15 - .03 * seg) * s;
        const blade = membrane([[0, 0, 0], [-.02 * s, -.03 * s, w], [len / 4, -.02 * s, w * .6], [len / 4 + .02 * s, 0, 0], [len / 4, -.02 * s, -w * .6], [-.02 * s, -.03 * s, -w]]);
        const pitch = Math.atan2(ny - py, len / 4);
        blade.rotateZ(pitch);
        add(blade, [px, py, pz], leaf[(f + seg) % 4], -a, .1);
        px = nx; py = ny; pz = nz;
      }
    }
    for (let c = 0; c < 4; c++) {
      const a = key + c * 1.6;
      add(new IcosahedronGeometry(.045 * s, 1), [tx + Math.cos(a) * .06 * s, ty - .06 * s, tz + Math.sin(a) * .06 * s], c % 2 ? '#6b4a22' : '#8a6a2e', 0, .06);
    }
    tuft(x + .1, y, z, key);
  }

  /** Broadleaf jungle tree: forked trunk with layered umbrella crowns. */
  function jungleTree(site: Site, key: number) {
    const { x, y, z } = site, s = site.radius / .32;
    const put = (g: BufferGeometry, at: Point, c: string, v?: number) => add(g, at, c, 0, v);
    const fork: Point = [x + (noise(key) - .5) * .12 * s, y + .42 * s, z + (noise(key * 2) - .5) * .1 * s];
    limb(put, [x, y - .02, z], fork, .08 * s, bark[key % 3]);
    for (let r = 0; r < 4; r++) add(new ConeGeometry(.04 * s, .16 * s, 5).rotateZ(.6), [x + Math.cos(r * 1.6) * .07 * s, y + .03, z + Math.sin(r * 1.6) * .07 * s], bark[2], r * 1.6, .05);
    const heads: Point[] = [[fork[0], fork[1] + .45 * s, fork[2]]];
    for (let b = 0; b < 3; b++) {
      const a = key + b * 2.1;
      const tip: Point = [fork[0] + Math.cos(a) * .3 * s, fork[1] + (.22 + .08 * b) * s, fork[2] + Math.sin(a) * .26 * s];
      limb(put, fork, tip, .045 * s, bark[(b + 1) % 3]);
      heads.push(tip);
    }
    for (const [h, [hx, hy, hz]] of heads.entries()) {
      const r = (h === 0 ? .3 : .24) * s;
      add(new IcosahedronGeometry(r, 1).scale(1.3, .32, 1.2), [hx, hy - .02 * s, hz], '#2a5e22', key + h, .08);
      for (let k = 0; k < 6; k++) {
        const a = k * 1.05 + key + h;
        add(new IcosahedronGeometry(r * (.55 - k * .04), 1).scale(1.25, .5, 1.1), [hx + Math.cos(a) * r * .45, hy + (.04 + .02 * k) * s, hz + Math.sin(a) * r * .4], leaf[(key + k + h) % 4], a, .12);
      }
      for (let k = 0; k < 4; k++) {
        const a = k * 1.57 + h;
        add(new IcosahedronGeometry(r * .22, 0).scale(1.2, .55, 1), [hx + Math.cos(a) * r * .35, hy + .13 * s, hz + Math.sin(a) * r * .3], '#7cc04e', a, .1);
      }
    }
  }

  function bamboo(site: Site, key: number) {
    const put = (g: BufferGeometry, at: Point, c: string, v?: number) => add(g, at, c, 0, v);
    for (let c = 0; c < 6; c++) {
      const a = c * 2.4 + key, d = site.radius * .55 * noise(key * 3 + c);
      const x = site.x + Math.cos(a) * d, z = site.z + Math.sin(a) * d;
      const h = .6 + .45 * noise(key * 7 + c), lean = (noise(key + c * 5) - .5) * .12;
      const tone = c % 3 === 0 ? '#9cbf4a' : c % 3 === 1 ? '#7aa83e' : '#5f9036';
      for (let j = 0; j < 4; j++) {
        const y0 = site.y + j * h / 4, y1 = y0 + h / 4;
        limb(put, [x + lean * j / 4, y0, z], [x + lean * (j + 1) / 4, y1, z], .022, tone);
        add(new CylinderGeometry(.026, .026, .012, 6), [x + lean * (j + 1) / 4, y1, z], '#c9d27a');
      }
      for (let l = 0; l < 4; l++) {
        const la = l * tau / 4 + c, tx = x + lean, ty = site.y + h * (.82 + .06 * l);
        add(new ConeGeometry(.03, .2, 3).rotateZ(Math.PI / 2 + .5).scale(1, 1, .35), [tx + Math.cos(la) * .08, ty, z + Math.sin(la) * .08], '#6fae4c', la, .1);
      }
    }
  }

  // ---------- props ----------
  function torch(x: number, y: number, z: number, key: number) {
    add(new CylinderGeometry(.018, .024, .36, 5), [x, y + .18, z], bark[key % 3], key, .08);
    add(new CylinderGeometry(.05, .03, .06, 6), [x, y + .38, z], '#4a3220', key, .05);
    add(new ConeGeometry(.04, .1, 5), [x, y + .45, z], '#ff9a2e', key, .04);
    add(new ConeGeometry(.022, .07, 5), [x, y + .47, z], '#ffe07a', key, .03);
    for (let k = 0; k < 3; k++) add(new BoxGeometry(.05, .012, .012), [x, y + .1 + k * .08, z], '#3f2a1a', k, .05);
  }

  function totem(x: number, y: number, z: number, key: number, height = 1) {
    let h = y;
    const stones = 4 + Math.floor(noise(key) * 3);
    for (let i = 0; i < stones; i++) {
      const r = (.13 - i * .012) * height * (.85 + .3 * noise(key + i));
      const t = r * (.75 + .3 * noise(key * 3 + i));
      add(new DodecahedronGeometry(1, 0).scale(r, t, r * .9), [x + (noise(key * 5 + i) - .5) * .04, h + t * .8, z + (noise(key * 7 + i) - .5) * .04], ['#9a9384', '#7f786c', '#b0a896', '#8c8676'][(i + key) % 4], key + i, .12);
      if (i % 2) add(new IcosahedronGeometry(r * .7, 0).scale(1.1, .2, 1), [x, h + t * 1.5, z], '#5a9a36', key, .12);
      h += t * 1.45;
    }
    add(new IcosahedronGeometry(.06 * height, 0), [x, h + .03, z], '#6fae4c', key, .1);
    tuft(x + .12, y, z, key * 3);
  }

  function nest(x: number, y: number, z: number, key: number, eggs = 3) {
    for (let k = 0; k < 14; k++) {
      const a = k * tau / 14 + key;
      add(new CylinderGeometry(.012, .012, .2, 4).rotateZ(Math.PI / 2).rotateY(a + .9), [x + Math.cos(a) * .14, y + .04 + .02 * (k % 2), z + Math.sin(a) * .14], ['#9a7444', '#7a5832', '#b08a52'][k % 3], 0, .1);
    }
    add(new CylinderGeometry(.15, .12, .05, 10), [x, y + .02, z], '#6b4f2e', key, .1);
    add(new TorusGeometry(.15, .045, 5, 12).rotateX(Math.PI / 2), [x, y + .05, z], '#a07a48', key, .12);
    for (let e = 0; e < eggs; e++) {
      const a = key + e * tau / eggs;
      add(new SphereGeometry(.055, 8, 6).scale(1, 1.3, 1), [x + Math.cos(a) * .055, y + .1, z + Math.sin(a) * .055], e % 2 ? '#f4ecd2' : '#e8f0d8', 0, .04);
      for (let d = 0; d < 3; d++) add(new IcosahedronGeometry(.012, 0), [x + Math.cos(a) * .055 + Math.cos(d * 2 + a) * .045, y + .1 + (d - 1) * .03, z + Math.sin(a) * .055 + Math.sin(d * 2 + a) * .045], '#8fa86a', 0, .04);
    }
  }

  function sign(x: number, y: number, z: number, yaw: number, warning: boolean) {
    const put = local(add, [x, y, z], yaw);
    for (const u of warning ? [0] : [-.1, .1]) put(new CylinderGeometry(.016, .02, .38, 5), [0, .19, u], bark[0]);
    if (warning) {
      put(new CylinderGeometry(.13, .13, .02, 3).rotateZ(Math.PI / 2).rotateX(Math.PI / 2), [-.015, .38, 0], '#f2c14e', .04);
      put(new BoxGeometry(.01, .07, .015), [-.03, .39, 0], '#2a2018', .02);
    } else {
      put(new BoxGeometry(.02, .16, .28), [-.02, .32, 0], '#b08a5a', .06);
      put(new BoxGeometry(.022, .03, .2), [-.03, .34, 0], '#5a3d29', .03);
      put(new BoxGeometry(.022, .02, .14), [-.03, .29, 0], '#5a3d29', .03);
    }
  }

  function drum(x: number, y: number, z: number) {
    add(new CylinderGeometry(.09, .08, .14, 10), [x, y + .07, z], '#b8452e', 0, .05);
    add(new CylinderGeometry(.092, .092, .012, 10), [x, y + .145, z], '#efe0bc', 0, .03);
    add(new TorusGeometry(.088, .01, 4, 10).rotateX(Math.PI / 2), [x, y + .03, z], '#f2c14e', 0, .03);
  }

  function thatchRoof(put: Put, w: number, base: number, height: number) {
    put(new ConeGeometry(w, height, 4).rotateY(Math.PI / 4), [0, base + height / 2, 0], thatch[0], .1);
    put(new ConeGeometry(w * 1.08, height * .35, 4, 1, true).rotateY(Math.PI / 4), [0, base + height * .1, 0], thatch[1], .12);
    for (let k = 0; k < 16; k++) {
      const a = k * tau / 16;
      const r = w * .74 * (1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))));
      put(new ConeGeometry(.02, .08, 3).rotateX(Math.PI), [Math.cos(a) * Math.min(r, w * 1.02) * .98, base - .04, Math.sin(a) * Math.min(r, w * 1.02) * .98], thatch[k % 3], .1);
    }
    put(new CylinderGeometry(.03, .03, .08, 5), [0, base + height + .03, 0], '#7a5838', .05);
  }

  /** Stilt hut: log posts, plank deck with railing, plank walls, door, thatched roof and stairs. */
  function stiltHut(site: Site, yaw: number, key: number, dish = false) {
    const k = site.radius / .48;
    const put: Put = (g, at, c, v) => local(add, [site.x, site.y, site.z], yaw)(g.scale(k, k, k), [at[0] * k, at[1] * k, at[2] * k], c, v);
    const deck = .34;
    for (const u of [-.3, .3]) for (const w of [-.3, .3]) put(new CylinderGeometry(.035, .045, deck + .05, 6), [u, deck / 2, w], bark[(u + w > 0 ? 1 : 0)]);
    for (const u of [-.3, .3]) put(new BoxGeometry(.02, .02, .62).rotateX(.5), [u, deck * .5, 0], bark[2]);
    for (let p = 0; p < 7; p++) put(new BoxGeometry(.72, .03, .1), [0, deck, -.31 + p * .104], plank[p % 3], .08);
    for (let p = 0; p < 9; p++) {
      const t = -.34 + p * .085;
      put(new CylinderGeometry(.012, .012, .12, 4), [t, deck + .07, -.36], bark[1]);
      put(new CylinderGeometry(.012, .012, .12, 4), [t, deck + .07, .36], bark[1]);
    }
    put(new BoxGeometry(.72, .02, .02), [0, deck + .13, -.36], bark[0]);
    put(new BoxGeometry(.72, .02, .02), [0, deck + .13, .36], bark[0]);
    for (let p = 0; p < 6; p++) {
      const t = -.2 + p * .08;
      put(new BoxGeometry(.075, .32, .02), [t, deck + .18, -.2], plank[p % 3], .1);
      put(new BoxGeometry(.075, .32, .02), [t, deck + .18, .2], plank[(p + 1) % 3], .1);
      put(new BoxGeometry(.02, .32, .075), [-.22, deck + .18, -.2 + p * .08], plank[(p + 2) % 3], .1);
      put(new BoxGeometry(.02, .32, .075), [.22, deck + .18, -.2 + p * .08], plank[p % 3], .1);
    }
    put(new BoxGeometry(.03, .2, .11), [-.23, deck + .12, 0], '#3a2618', .03);
    put(new BoxGeometry(.03, .08, .08), [-.23, deck + .26, -.12], '#ffd27a', .02);
    thatchRoof(put, .42, deck + .32, .34);
    for (let st = 0; st < 5; st++) put(new BoxGeometry(.08, .02, .18), [-.4 - st * .06, deck - (st + 1) * .065, 0], plank[st % 3], .06);
    put(new BoxGeometry(.02, .02, .4).rotateZ(.85).rotateY(Math.PI / 2), [-.5, deck * .55, -.1], bark[0]);
    put(new BoxGeometry(.02, .02, .4).rotateZ(.85).rotateY(Math.PI / 2), [-.5, deck * .55, .1], bark[0]);
    if (dish) {
      put(new CylinderGeometry(.01, .01, .16, 4), [.1, deck + .72, .1], '#8a8a8a');
      put(new SphereGeometry(.08, 8, 4, 0, tau, 0, Math.PI / 2.4).rotateZ(-.9), [.12, deck + .8, .1], '#c9c9c4', .04);
    }
    put(new BoxGeometry(.1, .08, .1), [.28, deck + .055, .26], '#7a5232', .06);
    put(new BoxGeometry(.08, .06, .08), [.3, deck + .055, .14], '#8a6238', .06);
  }

  /** Tall lookout tower on braced legs with a thatched cabin. */
  function watchtower(site: Site, yaw: number) {
    const k = site.radius / .32;
    const put: Put = (g, at, c, v) => local(add, [site.x, site.y, site.z], yaw)(g.scale(k, k, k), [at[0] * k, at[1] * k, at[2] * k], c, v);
    const top = 1.05;
    for (const u of [-.18, .18]) for (const w of [-.18, .18]) limb(put, [u * 1.3, 0, w * 1.3], [u, top, w], .03, bark[1], .8);
    for (let lv = 0; lv < 3; lv++) {
      const h = .2 + lv * .3, r = .18 * (1.3 - .3 * h / top);
      for (const [a, b] of [[[-r, -r], [r, -r]], [[r, -r], [r, r]], [[r, r], [-r, r]], [[-r, r], [-r, -r]]] as const) {
        limb(put, [a[0], h, a[1]], [b[0], h + .26, b[1]], .012, bark[2], 1, 4);
        limb(put, [b[0], h, b[1]], [a[0], h + .26, a[1]], .012, bark[2], 1, 4);
      }
    }
    for (let p = 0; p < 5; p++) put(new BoxGeometry(.5, .025, .1), [0, top, -.2 + p * .1], plank[p % 3], .08);
    for (const w of [-.24, .24]) put(new BoxGeometry(.5, .1, .015), [0, top + .07, w], plank[1], .08);
    for (const u of [-.24, .24]) put(new BoxGeometry(.015, .1, .5), [u, top + .07, 0], plank[2], .08);
    for (const u of [-.2, .2]) for (const w of [-.2, .2]) put(new CylinderGeometry(.015, .015, .3, 4), [u, top + .15, w], bark[0]);
    thatchRoof(put, .34, top + .3, .3);
    for (let r = 0; r < 9; r++) put(new BoxGeometry(.02, .01, .09), [-.26, .1 + r * .1, 0], bark[2]);
    for (const w of [-.05, .05]) limb(put, [-.3, 0, w], [-.22, top, w], .01, bark[0], 1, 4);
  }

  /** Fenced fossil dig with a T-rex skeleton on sand. */
  function fossilPen(site: Site, yaw: number) {
    const k = site.radius / .7;
    const put: Put = (g, at, c, v) => local(add, [site.x, site.y, site.z], yaw)(g.scale(k, k, k), [at[0] * k, at[1] * k, at[2] * k], c, v);
    put(new CylinderGeometry(.68, .72, .1, 12).scale(1.15, 1, .85), [0, .06, 0], '#d6b47c', .08);
    for (let i = 0; i < 9; i++) put(new IcosahedronGeometry(.05 + .03 * noise(i), 0).scale(1, .4, 1), [Math.cos(i * 2.2) * .55, .05, Math.sin(i * 2.2) * .4], '#c29a62', .1);
    const posts = 30;
    for (let i = 0; i < posts; i++) {
      const a = i * tau / posts;
      if (Math.abs(Math.sin(a)) < .2 && Math.cos(a) < 0) continue;
      const px = Math.cos(a) * .82, pz = Math.sin(a) * .62, h = .26 + .06 * noise(i);
      put(new CylinderGeometry(.03, .035, h, 5), [px, h / 2, pz], plank[i % 3], .1);
      put(new ConeGeometry(.032, .07, 5), [px, h + .035, pz], plank[(i + 1) % 3], .08);
    }
    for (let i = 0; i < posts; i++) {
      const a = (i + .5) * tau / posts;
      if (Math.abs(Math.sin(a)) < .2 && Math.cos(a) < 0) continue;
      put(new BoxGeometry(.18, .025, .02).rotateY(-a + Math.PI / 2), [Math.cos(a) * .82, .14, Math.sin(a) * .62], bark[2], .06);
    }
    for (const w of [-.14, .14]) {
      put(new CylinderGeometry(.04, .045, .42, 6), [-.82, .21, w], bark[0]);
      put(new ConeGeometry(.04, .07, 6), [-.82, .45, w], bark[1]);
    }
    put(new BoxGeometry(.04, .03, .34), [-.82, .4, 0], bark[1]);
    // Skeleton: skull, spine, ribs, legs and tail in bone white.
    const bone = '#f1e6c8', shade = '#d8c9a2';
    put(new IcosahedronGeometry(1, 1).scale(.17, .09, .08), [.45, .42, 0], bone, .05);
    put(new BoxGeometry(.12, .03, .1), [.48, .34, 0], shade, .05);
    for (let t = 0; t < 6; t++) put(new ConeGeometry(.01, .04, 3).rotateX(Math.PI), [.4 + t * .035, .36, .04], bone, .02);
    for (const w of [-.05, .05]) put(new IcosahedronGeometry(.025, 0), [.45, .45, w * 1.2], '#4a3a2a', .02);
    let prev: Point = [.3, .4, 0];
    for (let i = 0; i < 16; i++) {
      const t = i / 15;
      const next: Point = [.3 - t * 1.1, .4 + .08 * Math.sin(t * 2.6) - t * t * .3, 0];
      limb(put, prev, next, .025 * (1 - t * .6), bone, .9, 5);
      put(new BoxGeometry(.02, .06 * (1 - t * .5), .02), [next[0], next[1] + .04, 0], shade, .04);
      prev = next;
    }
    for (let r = 0; r < 7; r++) {
      const x = .2 - r * .07, h = .16 - r * .01;
      for (const side of [-1, 1]) put(new TorusGeometry(h, .01, 4, 8, Math.PI * .9).rotateZ(Math.PI / 2 + .1).rotateY(side * .15), [x, .42 - h, 0], bone, .04);
    }
    for (const w of [-.08, .08]) {
      limb(put, [-.05, .36, w], [.02, .18, w], .025, bone, .8, 5);
      limb(put, [.02, .18, w], [-.02, .05, w], .02, bone, .8, 5);
      put(new BoxGeometry(.08, .02, .03), [.02, .045, w], bone, .04);
    }
    put(new BoxGeometry(.06, .06, .06), [.6, .06, .3], '#a07a48', .06);
    put(new CylinderGeometry(.005, .005, .2, 3).rotateZ(.5), [.62, .1, -.32], '#7a5838');
  }

  /** Thatched market stall with a striped awning and crates. */
  function stall(site: Site, yaw: number) {
    const k = site.radius / .32;
    const put: Put = (g, at, c, v) => local(add, [site.x, site.y, site.z], yaw)(g.scale(k, k, k), [at[0] * k, at[1] * k, at[2] * k], c, v);
    for (const u of [-.16, .16]) for (const w of [-.22, .22]) put(new CylinderGeometry(.015, .018, .44, 5), [u, .22, w], bark[1]);
    put(new BoxGeometry(.34, .14, .5), [-.08, .09, 0], plank[0], .08);
    put(new BoxGeometry(.36, .02, .52), [-.08, .17, 0], plank[2], .06);
    for (let i = 0; i < 6; i++) put(new BoxGeometry(.4, .02, .09).rotateZ(.3), [-.02, .47, -.225 + i * .09], i % 2 ? '#f2ead2' : '#d8492e', .05);
    for (let i = 0; i < 6; i++) put(new ConeGeometry(.025, .05, 3).rotateX(Math.PI), [-.21, .39, -.225 + i * .09], i % 2 ? '#f2ead2' : '#d8492e', .05);
    for (let i = 0; i < 5; i++) put(new IcosahedronGeometry(.03, 0), [-.12, .2, -.18 + i * .09], ['#f2c14e', '#e0483a', '#8fc35a', '#ff9a2e', '#f4ecd2'][i], .05);
    put(new BoxGeometry(.12, .1, .12), [.08, .05, .32], '#8a6238', .06);
    put(new BoxGeometry(.1, .08, .1), [.24, .04, .28], '#7a5232', .06);
  }

  /** Raised wooden deck for the T-rex lookout. */
  function deck(site: Site, yaw: number) {
    const k = site.radius / .55;
    const put: Put = (g, at, c, v) => local(add, [site.x, site.y, site.z], yaw)(g.scale(k, k, k), [at[0] * k, at[1] * k, at[2] * k], c, v);
    const corners = 8;
    for (let i = 0; i < corners; i++) {
      const a = i * tau / corners + Math.PI / 8;
      put(new CylinderGeometry(.03, .035, .2, 5), [Math.cos(a) * .52, .1, Math.sin(a) * .52], bark[i % 3]);
    }
    for (let p = 0; p < 10; p++) put(new BoxGeometry(1.06, .03, .1).scale(Math.sqrt(Math.max(.15, 1 - ((p - 4.5) / 5) ** 2)), 1, 1), [0, .19, -.47 + p * .105], plank[p % 3], .08);
    for (let i = 0; i < corners; i++) {
      const a = i * tau / corners + Math.PI / 8, b = (i + 1) * tau / corners + Math.PI / 8;
      if (i === 4) continue;
      put(new CylinderGeometry(.015, .015, .14, 4), [Math.cos(a) * .52, .27, Math.sin(a) * .52], bark[0]);
      limb(put, [Math.cos(a) * .52, .33, Math.sin(a) * .52], [Math.cos(b) * .52, .33, Math.sin(b) * .52], .014, bark[1], 1, 4);
    }
    for (let st = 0; st < 3; st++) put(new BoxGeometry(.1, .02, .22), [-.58 - st * .07, .14 - st * .055, 0], plank[st % 3], .06);
  }

  /** Giant tusks / rib bones arching beside the finish. */
  function ribs(x: number, y: number, z: number, yaw: number) {
    const put = local(add, [x, y, z], yaw);
    for (let i = 0; i < 5; i++) {
      const u = -.4 + i * .2, h = .55 + .2 * Math.sin(i / 4 * Math.PI);
      let prev: Point = [0, 0, u];
      for (let j = 1; j <= 5; j++) {
        const t = j / 5;
        const next: Point = [Math.sin(t * 1.6) * .28, h * t, u];
        limb(put, prev, next, .05 * (1 - t * .55), j % 2 ? '#f1e6c8' : '#e2d4b0', .9, 6);
        prev = next;
      }
      put(new IcosahedronGeometry(.07, 0).scale(1, .6, 1), [0, .02, u], '#8a6a4a', .1);
    }
  }

  function hangingRoots() {
    const base = landscape.terraces[landscape.terraces.length - 1];
    const lip = landscape.terraces[Math.min(3, landscape.terraces.length - 1)];
    if (!base) return;
    for (let i = 0; i < base.length; i++) {
      const [x, y, z] = base[i];
      if (i % 2 === 0) {
        const len = .4 + 1.2 * noise(i * 7);
        let prev: Point = [x, y + .05, z];
        for (let j = 1; j <= 3; j++) {
          const next: Point = [x + (noise(i * 3 + j) - .5) * .25, y - len * j / 3, z + (noise(i * 5 + j) - .5) * .25];
          limb((g, at, c, v) => add(g, at, c, 0, v), prev, next, .045 * (1 - j * .25), j % 2 ? '#4b3123' : '#5c3d2a', .7, 4);
          prev = next;
        }
      }
      if (i % 3 === 0) add(new IcosahedronGeometry(.18 + .14 * noise(i), 0).scale(1, 1.4, 1), [x, y - .05, z], '#3d281e', i, .1);
    }
    if (lip) for (let i = 0; i < lip.length; i += 2) {
      const [x, y, z] = lip[i];
      const len = .25 + .55 * noise(i * 13);
      const vine = new ConeGeometry(.03, len, 4).rotateX(Math.PI);
      add(vine, [centerX + (x - centerX) * 1.01, y - len / 2, centerZ + (z - centerZ) * 1.01], noise(i) > .5 ? '#3f7a2c' : '#2f6b26', i, .12);
    }
  }

  /** Flat-topped brown mesa standing in the clouds, with strata, vines, ferns and a palm. */
  function mesa(x: number, z: number, radius: number, top: number, key: number) {
    const bottom = -5.2, bands = 9;
    for (let i = 0; i < bands; i++) {
      const t0 = i / bands, t1 = (i + 1) / bands;
      const r0 = radius * (.55 + .45 * t0 ** .6) * (.95 + .1 * noise(key + i)), r1 = radius * (.55 + .45 * t1 ** .6);
      const h = (top - bottom) / bands;
      add(new CylinderGeometry(r1, r0, h, 8), [x + (noise(key * 3 + i) - .5) * .12, bottom + h * (i + .5), z], mesaRock[(i + key) % mesaRock.length], key + i * .7, .14);
      for (let k = 0; k < 3; k++) {
        const a = key + i * 1.9 + k * 2.1, r = (r0 + r1) / 2;
        add(new DodecahedronGeometry(r * (.22 + .12 * noise(key + i * 3 + k)), 0).scale(1, 1.4, 1), [x + Math.cos(a) * r * .92, bottom + h * (i + noise(i + k)), z + Math.sin(a) * r * .92], mesaRock[(i + k + 1) % mesaRock.length], a, .12);
        if (i > bands - 4 && k === 0) add(new IcosahedronGeometry(r * .3, 0).scale(1, .5, 1), [x + Math.cos(a) * r * .95, bottom + h * (i + .8), z + Math.sin(a) * r * .95], '#4f8a2e', a, .12);
      }
    }
    add(new CylinderGeometry(radius * 1.04, radius * .98, .14, 9), [x, top + .02, z], '#5f9a35', key, .1);
    add(new IcosahedronGeometry(radius * .9, 1).scale(1.1, .22, 1.1), [x, top + .1, z], '#4f8a2e', key, .12);
    for (let k = 0; k < 10; k++) {
      const a = k * tau / 10 + key, len = .3 + .9 * noise(key * 5 + k);
      add(new ConeGeometry(.04, len, 4).rotateX(Math.PI), [x + Math.cos(a) * radius * 1.02, top - len / 2, z + Math.sin(a) * radius * 1.02], k % 2 ? '#3f7a2c' : '#2f6b26', a, .12);
    }
    for (let k = 0; k < 4; k++) {
      const a = k * 1.7 + key;
      shrub(x + Math.cos(a) * radius * .6, top + .1, z + Math.sin(a) * radius * .6, key + k, 1.6);
    }
    palm({ x: x + radius * .2, y: top + .1, z: z - radius * .15, radius: .34 }, key);
    if (key % 2) palm({ x: x - radius * .3, y: top + .1, z: z + radius * .2, radius: .28 }, key + 5);
  }

  // ================= placement =================
  // Big set pieces first, so they win the open ground.
  const huts = [
    findSite(11, .48, .5, .32, (x, z) => depth(x, z) * 2 - Math.abs(across(x, z) + .45)),
    findSite(23, .44, .5, .32, (x, z) => depth(x, z) * 1.6 - Math.abs(across(x, z) - .55)),
  ];
  huts.forEach((site, i) => site && stiltHut(site, awayFromCamera + (i ? .45 : -.45), i, i === 1));
  const tower = findSite(37, .32, .45, .32, (x, z) => depth(x, z) * 2.2 + across(x, z) * .4);
  if (tower) watchtower(tower, awayFromCamera + .3);
  const pen = findSite(41, .7, .45, .3, (x, z) => depth(x, z) * .8 + across(x, z) * 1.6);
  if (pen) fossilPen(pen, awayFromCamera - .4);
  const shop = findSite(53, .32, .4, .3, (x, z) => across(x, z) * 1.2 + depth(x, z) * .2);
  if (shop) stall(shop, awayFromCamera + .2);

  const tyrantSite = findSite(61, .55, .42, .3, (x, z) => -depth(x, z) * 1.3 - Math.abs(across(x, z) - .25));
  if (tyrantSite) {
    deck(tyrantSite, awayFromCamera);
    actors.tyrant = { x: tyrantSite.x, y: tyrantSite.y + .2 * tyrantSite.radius / .55, z: tyrantSite.z, yaw: toCamera + .9, scale: 1.05 * tyrantSite.radius / .55 };
    drum(tyrantSite.x + Math.cos(toCamera) * .5, tyrantSite.y, tyrantSite.z - Math.sin(toCamera) * .5);
  }
  const sauropodSite = findSite(71, .6, .38, .38, (x, z) => -Math.abs(depth(x, z) + .05) * 1.2 - Math.abs(across(x, z) + .1), .75);
  if (sauropodSite) actors.sauropod = { x: sauropodSite.x, y: sauropodSite.y, z: sauropodSite.z, yaw: toCamera - 1.3, scale: sauropodSite.radius / .6 };

  // Grazing herd and nests.
  const herd: [(put: Put, s: number) => void, number, number, (x: number, z: number) => number][] = [
    [triceratops, .34, 81, (x, z) => -depth(x, z) * 1.4 - across(x, z) * 1.2],
    [stegosaurus, .36, 83, (x, z) => -depth(x, z) * .4 + across(x, z) * .6],
    [triceratops, .26, 85, (x, z) => depth(x, z) * .3 - across(x, z) * 1.4],
    [stegosaurus, .3, 87, (x, z) => depth(x, z) * .5 - across(x, z) * .2],
  ];
  for (const [i, [build, radius, key, score]] of herd.entries()) {
    const site = findSite(key, radius, .3, .3, score);
    if (!site) continue;
    const yaw = toCamera + (i % 2 ? -1.1 : 1.2) + (noise(key) - .5) * .5;
    build(local(add, [site.x, site.y + .02, site.z], yaw), site.radius / .36);
  }
  for (let r = 0; r < 4; r++) {
    const site = findSite(91 + r * 3, .2, .3, .3, (x, z) => (r % 2 ? 1 : -1) * across(x, z) + depth(x, z) * .4);
    if (!site) continue;
    const yaw = toCamera + 1.4 + r * .3;
    raptor(local(add, [site.x, site.y + .02, site.z], yaw), site.radius / .2 * .95, r % 2 ? '#6c9a3e' : '#7aa84a');
    if (r < 2) raptor(local(add, [site.x + Math.cos(yaw + 1.6) * .12, site.y + .02, site.z - Math.sin(yaw + 1.6) * .12], yaw - .3), site.radius / .2 * .85);
  }
  for (let n = 0; n < 5; n++) {
    const site = findSite(111 + n * 5, .2, .3, .25, (x, z) => (n % 2 ? -1 : 1) * across(x, z) * .8 - depth(x, z) * (n < 2 ? .8 : -.4));
    if (!site) continue;
    nest(site.x, site.y + .02, site.z, n * 3, 2 + (n % 2));
    if (n % 2 === 0) hatchling(local(add, [site.x + .13, site.y + .02, site.z + .1], toCamera + 1.5), 1.2);
  }

  // Stacked-stone totems and tiki torches.
  for (let t = 0; t < 7; t++) {
    const site = findSite(131 + t * 3, .14, .32, .4, (x, z) => (t % 2 ? -1 : 1) * across(x, z) + (t < 3 ? .5 : -.4) * depth(x, z));
    if (site) totem(site.x, site.y, site.z, t * 7, .9 + .5 * noise(t));
  }
  let torches = 0;
  for (const node of board.nodes) {
    if (torches >= 14 || node.id === board.startNodeId) continue;
    if (noise(node.x * 3 + node.y * 5) > .4) continue;
    for (let k = 0; k < 6; k++) {
      const a = k * tau / 6 + node.x;
      const x = node.x * spacing + Math.cos(a) * .58, z = node.y * spacing + Math.sin(a) * .58;
      const site = reserve(x, z, .07, .33, .3);
      if (site) { torch(x, site.y + .04, z, torches); torches++; break; }
    }
  }
  for (let s = 0; s < 3; s++) {
    const site = findSite(151 + s * 7, .12, .3, .3, (x, z) => -depth(x, z) + (s - 1) * across(x, z));
    if (site) sign(site.x, site.y, site.z, toCamera + Math.PI + (s - 1) * .4, s !== 1);
  }
  if (goal) {
    const gx = goal.x * spacing + .57, gz = goal.y * spacing + .75;
    for (const side of [-1, 1]) {
      const a = Math.atan2(gz - centerZ, gx - centerX) + side * .9;
      const x = gx + Math.cos(a) * 1.15, z = gz + Math.sin(a) * 1.15;
      if (landscape.isDry(x, z) && clearTrack(x, z) > .45) {
        const y = landscape.surfaceHeight(x, z) - .03;
        ribs(x, y, z, Math.atan2(-(gz - z), gx - x) + Math.PI / 2);
        torch(x + .25, y, z + .2, 30 + side);
        placed.push({ x, y, z, radius: .4 });
      }
    }
  }

  // Groves: palms and broadleaf trees in clusters.
  for (let g = 0; g < 44; g++) {
    const [gx, gz] = atRim(Math.floor(g * count / 44 + noise(g) * 4), .2 + .74 * noise(g * 26));
    const kind = g % 5;
    for (let t = 0; t < 4; t++) {
      const a = noise(g * 9 + t) * tau, d = t === 0 ? 0 : .35 + .25 * noise(g * 3 + t);
      const x = gx + Math.cos(a) * d, z = gz + Math.sin(a) * d;
      const radius = (t === 0 ? .34 : .26) + .08 * noise(g * 40 + t);
      const site = reserve(x, z, radius, .3);
      if (!site) continue;
      const pick = (kind + (t === 3 ? 2 : 0)) % 5;
      if (pick < 2) palm(site, g * 4 + t);
      else if (pick < 4) jungleTree(site, g * 4 + t);
      else bamboo(site, g * 4 + t);
    }
  }

  // Riser boulders on the stepped plateaus.
  {
    const xs = landscape.outline.map(([x]) => x), zs = landscape.outline.map(([, , z]) => z);
    for (let x = Math.min(...xs); x < Math.max(...xs); x += .4) for (let z = Math.min(...zs); z < Math.max(...zs); z += .4) {
      const jx = x + (noise(x * 13 + z * 7) - .5) * .16, jz = z + (noise(x * 5 + z * 17) - .5) * .16;
      if (!landscape.isDry(jx, jz) || clearTrack(jx, jz) < .45 || blocked(jx, jz, .1)) continue;
      const h = landscape.surfaceHeight(jx, jz);
      let low = h, high = h;
      for (let k = 0; k < 6; k++) {
        const a = k * tau / 6, ph = landscape.surfaceHeight(jx + Math.cos(a) * .3, jz + Math.sin(a) * .3);
        if (Number.isFinite(ph)) { low = Math.min(low, ph); high = Math.max(high, ph); }
      }
      if (high - low < .5 || noise(x * 3.3 + z * 9.1) > .5) continue;
      const key = Math.floor(x * 31 + z * 57), r = .12 + .1 * noise(key);
      add(new IcosahedronGeometry(r, 0).scale(1.25, .85 + .4 * noise(key * 3), 1), [jx, h - r * .2, jz], earth[key % earth.length], key, .1);
      if (noise(key * 7) > .4) add(new IcosahedronGeometry(r * .8, 1).scale(1.3, .25, 1.2), [jx, h + r * .5, jz], '#5a9a36', key, .1);
    }
  }

  // Ground cover.
  for (let i = 0; i < 1800; i++) {
    const [x, z] = atRim(Math.floor(noise(i * 1.37) * count), .08 + .88 * noise(i * 5.3));
    if (!landscape.isDry(x, z) || clearTrack(x, z) < .36 || blocked(x, z, .05)) continue;
    if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < p.radius * .9)) continue;
    const y = landscape.surfaceHeight(x, z) - .01;
    if (!Number.isFinite(y)) continue;
    const roll = noise(i * 7.1);
    if (roll < .42) tuft(x, y, z, i);
    else if (roll < .6) fern(x, y, z, i, .8 + .5 * noise(i * 3));
    else if (roll < .72) flowers(x, y, z, i);
    else if (roll < .86) shrub(x, y, z, i);
    else boulder(x, y, z, .05 + .08 * noise(i * 3), i, roll > .92);
  }

  // Island lip: grass fringe, then roots and vines hanging off the cliffs.
  for (let i = 0; i < count; i++) {
    const [ox, , oz] = landscape.outline[i];
    const [nx, , nz] = landscape.outline[(i + 1) % count];
    for (let k = 0; k < 3; k++) {
      const t = k / 3, x = ox + (nx - ox) * t, z = oz + (nz - oz) * t;
      const inward = .94 + .03 * noise(i * 3 + k);
      const ix = centerX + (x - centerX) * inward, iz = centerZ + (z - centerZ) * inward;
      const y = landscape.surfaceHeight(ix, iz);
      if (Number.isFinite(y) && clearTrack(ix, iz) > .4 && !blocked(ix, iz, .05)) (k % 2 ? fern : tuft)(ix, y - .01, iz, i * 3 + k, .8);
    }
  }
  hangingRoots();

  // Pond dressing: reeds and lily pads.
  for (const [b, basin] of landscape.basins.entries()) {
    for (let k = 0; k < 8; k++) {
      const a = k * tau / 8 + b, r = basin.radius * (.3 + .45 * noise(b * 13 + k));
      const x = basin.x + Math.cos(a) * r, z = basin.z + Math.sin(a) * r * .78;
      if (clearTrack(x, z) < .5) continue;
      add(new CylinderGeometry(.09, .09, .012, 9), [x, basin.waterY + .02, z], '#4f9442', a, .1);
      if (k % 3 === 0) add(new IcosahedronGeometry(.025, 0), [x, basin.waterY + .05, z], '#ffffff');
    }
    for (let k = 0; k < 10; k++) {
      const a = k * tau / 10 + b * 2, x = basin.x + Math.cos(a) * basin.radius * 1.02, z = basin.z + Math.sin(a) * basin.radius * .82;
      if (!landscape.isDry(x, z) || clearTrack(x, z) < .4) continue;
      const y = landscape.surfaceHeight(x, z);
      for (let r = 0; r < 4; r++) add(new CylinderGeometry(.006, .01, .24 + .1 * noise(k + r), 3).rotateZ((r - 1.5) * .12), [x + r * .02, y + .12, z], r % 2 ? '#6f9a3c' : '#8aae4a', a, .08);
      add(new CylinderGeometry(.014, .014, .06, 5), [x + .02, y + .26, z], '#6b4a22', 0, .05);
    }
  }

  /** Cumulus puff: a flat base with rounded heads, shaded lighter on top. */
  function cloud(x: number, y: number, z: number, size: number, key: number) {
    mist.add(new IcosahedronGeometry(size, 1).scale(1.7, .38, 1.2), [x, y, z], '#e9f1f6', key, .03);
    for (let k = 0; k < 5; k++) {
      const a = key + k * 1.3, d = size * (.35 + .55 * noise(key * 3 + k));
      const r = size * (.45 + .3 * noise(key + k));
      mist.add(new IcosahedronGeometry(r, 1).scale(1.1, .85, 1), [x + Math.cos(a) * d * 1.3, y + r * .45, z + Math.sin(a) * d], k % 2 ? '#ffffff' : '#f6fafc', key + k, .03);
    }
  }

  // Outer world: two tall mesas at the sides, smaller ones further out, volcano behind, cloud sea.
  const outerAt = (dirX: number, dirZ: number, distance: number) => {
    let best = 0, score = -Infinity;
    for (let i = 0; i < count; i++) {
      const [x, , z] = landscape.outline[i];
      const len = Math.hypot(x - centerX, z - centerZ) || 1;
      const s = ((x - centerX) * dirX + (z - centerZ) * dirZ) / len;
      if (s > score) { score = s; best = i; }
    }
    return atRim(best, distance);
  };
  const left = { x: view.z * .8 - view.x * .3, z: -view.x * .8 - view.z * .3 };
  const right = { x: -view.z * .8 - view.x * .1, z: view.x * .8 - view.z * .1 };
  for (const [i, [dir, dist, radius, top]] of ([
    [left, 1.28, 1.0, 1.6], [right, 1.3, .85, 1.2],
    [{ x: left.x + view.x * 1.2, z: left.z + view.z * 1.2 }, 1.55, .9, .9],
    [{ x: right.x - view.x * .9, z: right.z - view.z * .9 }, 1.45, .6, -.6],
  ] as const).entries()) {
    const [x, z] = outerAt(dir.x, dir.z, dist);
    mesa(x, z, radius, top, 200 + i);
    for (let k = 0; k < 3; k++) cloud(x + (k - 1) * radius * 1.1, -3.6 + .4 * noise(i * 3 + k), z + (noise(i * 7 + k) - .5) * radius, radius * (.6 + .3 * noise(i + k)), i * 5 + k);
  }
  {
    // Behind the island's back-right shoulder, where the rim sits lower on screen, the cone's
    // upper slopes and crater rise into open sky without growing past the camera frame.
    const [x, z] = outerAt(view.x * .75 - view.z * .66, view.z * .75 + view.x * .66, 1.6);
    const rim = Math.max(...landscape.outline.map(([ox, oy, oz]) => oy + (ox - centerX) * view.x + (oz - centerZ) * view.z));
    const scale = .8 * Math.max(1, reach / 7);
    const top = rim + .5 * scale - ((x - centerX) * view.x + (z - centerZ) * view.z);
    actors.volcano = { x, y: top - volcanoHeight * scale, z, yaw: 0, scale };
    actors.flyers.push(
      { x: centerX + view.x * reach * .3 - view.z * reach * .25, y: 2.3, z: centerZ + view.z * reach * .3 + view.x * reach * .25, yaw: 0, scale: 1 },
      { x: centerX + view.x * reach * .2 + view.z * reach * .35, y: 1.9, z: centerZ + view.z * reach * .2 - view.x * reach * .35, yaw: 2.1, scale: .85 });
  }
  for (let i = 0; i < 36; i++) {
    const [x, z] = atRim(Math.floor(i * count / 36), 1.0 + .3 * noise(i * 5));
    cloud(x, -3 - 1.4 * noise(i * 3), z, .35 + .4 * noise(i * 11), 40 + i);
  }
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * tau;
    const [x, z] = outerAt(Math.cos(a), Math.sin(a), 1.5 + .4 * noise(i));
    cloud(x, -2.4 - 1.2 * noise(i * 9), z, .55 + .4 * noise(i * 2), 90 + i);
  }

  return { solid: solid.merge(), mist: mist.merge(), actors };
}

// ================= animated actors =================
function useParts<T>(build: () => T, dispose: (parts: T) => void) {
  const parts = useMemo(build, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => dispose(parts), [parts]); // eslint-disable-line react-hooks/exhaustive-deps
  return parts;
}

const built = (fn: (put: Put) => void) => {
  const kit = createKit();
  fn(local(kit.add, [0, 0, 0], 0));
  return kit.merge();
};

function Skin({ geometry, double = false }: { geometry?: BufferGeometry; double?: boolean }) {
  return geometry ? <mesh geometry={geometry} castShadow receiveShadow>
    <meshStandardMaterial vertexColors roughness={.82} flatShading side={double ? DoubleSide : undefined} />
  </mesh> : null;
}

function Tyrannosaur({ actor, animate }: { actor: Actor; animate: boolean }) {
  const parts = useParts(() => ({
    body: built((put) => tyrannosaurBody(put, 1)), skull: built((put) => tyrannosaurSkull(put, 1)), jaw: built((put) => tyrannosaurJaw(put, 1)),
  }), (p) => { p.body?.dispose(); p.skull?.dispose(); p.jaw?.dispose(); });
  const head = useRef<Group>(null), jaw = useRef<Group>(null), tail = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (!animate || !head.current || !jaw.current) return;
    const t = clock.elapsedTime;
    head.current.rotation.y = .4 * Math.sin(t * .5);
    head.current.rotation.z = .06 * Math.sin(t * 1.1);
    const roar = Math.max(0, Math.sin(t * .7)) ** 6;
    jaw.current.rotation.z = -.55 * roar;
    head.current.rotation.z += .18 * roar;
  });
  return <group name="dino-tyrannosaur" position={[actor.x, actor.y, actor.z]} rotation-y={actor.yaw} scale={actor.scale}>
    <group ref={tail}><Skin geometry={parts.body} /></group>
    <group ref={head} position={[.34, .92, 0]}>
      <Skin geometry={parts.skull} />
      <group ref={jaw} position={[.02, -.02, 0]}><Skin geometry={parts.jaw} /></group>
    </group>
  </group>;
}

function Sauropod({ actor, animate }: { actor: Actor; animate: boolean }) {
  const parts = useParts(() => ({ body: built((put) => sauropodBody(put, 1)), neck: built((put) => sauropodNeck(put, 1)) }),
    (p) => { p.body?.dispose(); p.neck?.dispose(); });
  const neck = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (!animate || !neck.current) return;
    const t = clock.elapsedTime;
    neck.current.rotation.y = .3 * Math.sin(t * .35);
    neck.current.rotation.z = .08 * Math.sin(t * .6) - .04;
  });
  return <group name="dino-sauropod" position={[actor.x, actor.y, actor.z]} rotation-y={actor.yaw} scale={actor.scale}>
    <Skin geometry={parts.body} />
    <group ref={neck} position={[.4, 1.0, 0]}><Skin geometry={parts.neck} /></group>
  </group>;
}

function Pterosaur({ actor, animate, phase }: { actor: Actor; animate: boolean; phase: number }) {
  const parts = useParts(() => ({
    body: built((put) => pterosaurBody(put, 1)), right: built((put) => pterosaurWing(put, 1, 1)), left: built((put) => pterosaurWing(put, 1, -1)),
  }), (p) => { p.body?.dispose(); p.right?.dispose(); p.left?.dispose(); });
  const root = useRef<Group>(null), right = useRef<Group>(null), left = useRef<Group>(null);
  const pose = (time: number) => {
    if (!root.current || !right.current || !left.current) return;
    const a = time * .22 + phase, r = 1.6 + .4 * Math.sin(phase);
    root.current.position.set(actor.x + Math.cos(a) * r, actor.y + .35 * Math.sin(a * 2), actor.z + Math.sin(a) * r * .7);
    root.current.rotation.y = Math.atan2(-Math.cos(a) * .7, -Math.sin(a));
    root.current.rotation.x = .25;
    const flap = .55 * Math.sin(time * 3.2 + phase * 4);
    right.current.rotation.x = flap;
    left.current.rotation.x = -flap;
  };
  useEffect(() => pose(0));
  useFrame(({ clock }) => { if (animate) pose(clock.elapsedTime); });
  return <group ref={root} name="dino-pterosaur" scale={actor.scale * 2.6}>
    <Skin geometry={parts.body} double />
    <group ref={right} position={[.02, .02, .03]}><Skin geometry={parts.right} double /></group>
    <group ref={left} position={[.02, .02, -.03]}><Skin geometry={parts.left} double /></group>
  </group>;
}

const smokePuffs = 8;
const volcanoHeight = 7.4;
function Volcano({ actor, animate }: { actor: Actor; animate: boolean }) {
  const height = volcanoHeight, crater = .75, base = 3.4;
  const radius = (t: number) => crater + (base - crater) * (1 - t) ** 1.7;
  const parts = useParts(() => {
    const rock = createKit(), glow = createKit();
    const put = local(rock.add, [0, 0, 0], 0);
    const strata = ['#5a4638', '#6e5444', '#4c3c32', '#7a5e4a', '#5e4a3c', '#3e322c', '#4a3a30'];
    const bands = 10;
    for (let i = 0; i < bands; i++) {
      const t0 = i / bands, t1 = (i + 1) / bands;
      put(new CylinderGeometry(radius(t1), radius(t0), height / bands, 16, 1), [0, height * (t0 + t1) / 2, 0], i < 2 ? (i ? '#4f8a2e' : '#3f7a28') : strata[i % strata.length], .12);
    }
    for (let k = 0; k < 18; k++) {
      const a = k * tau / 18, t = .08 + .12 * noise(k);
      put(new IcosahedronGeometry(.22 + .16 * noise(k * 3), 1).scale(1.2, .7, 1), [Math.cos(a) * radius(t), height * t, Math.sin(a) * radius(t)], k % 2 ? '#3f7a28' : '#4f8a2e', .12);
      put(new DodecahedronGeometry(.3 + .3 * noise(k * 7), 0), [Math.cos(a + .2) * radius(t + .15), height * (t + .15), Math.sin(a + .2) * radius(t + .15)], strata[k % strata.length], .12);
    }
    for (let k = 0; k < 12; k++) {
      const a = k * tau / 12;
      put(new DodecahedronGeometry(.22 + .1 * noise(k), 0).scale(1, .8, 1), [Math.cos(a) * crater * 1.05, height + .05, Math.sin(a) * crater * 1.05], strata[(k + 2) % strata.length], .1);
    }
    put(new CylinderGeometry(crater * .9, crater * .5, .3, 14), [0, height - .1, 0], '#2a1e1a', .05);
    const lava = local(glow.add, [0, 0, 0], 0);
    lava(new CylinderGeometry(crater * .8, crater * .8, .05, 14), [0, height + .09, 0], '#ff7a2a', .1);
    // Lava streaks run down the camera-facing slope.
    for (const [k, a] of [Math.PI + .95, Math.PI + 1.35, Math.PI + .55].entries()) {
      let prev: Point = [Math.cos(a) * crater * .95, height, Math.sin(a) * crater * .95];
      const length = .6 - .15 * k;
      for (let j = 1; j <= 6; j++) {
        const t = 1 - length * j / 6, wobble = Math.sin(j * 1.7 + k) * .08;
        const next: Point = [Math.cos(a + wobble) * (radius(t) + .02), height * t, Math.sin(a + wobble) * (radius(t) + .02)];
        limb(lava, prev, next, .09 - j * .008, j % 2 ? '#ff6a1a' : '#ff9a3a', 1, 5);
        prev = next;
      }
    }
    return { rock: rock.merge(), glow: glow.merge() };
  }, (p) => { p.rock?.dispose(); p.glow?.dispose(); });
  const puffs = useRef<(Mesh | null)[]>([]);
  const mats = useRef<(MeshBasicMaterial | null)[]>([]);
  const ember = useRef<Mesh>(null);
  const pose = (time: number) => {
    for (let i = 0; i < smokePuffs; i++) {
      const puff = puffs.current[i], mat = mats.current[i];
      if (!puff || !mat) continue;
      const p = (time * .07 + i / smokePuffs) % 1;
      puff.position.set(p * .7 + Math.sin(i * 2.1) * .15, height + .25 + p * 2.6, p * .9 + Math.cos(i * 1.7) * .15);
      puff.scale.setScalar(.45 + p * 1.3);
      mat.opacity = .82 * (1 - p) ** .8;
    }
    if (ember.current) ember.current.scale.setScalar(1 + .12 * Math.sin(time * 2.4));
  };
  useEffect(() => pose(0));
  useFrame(({ clock }) => { if (animate) pose(clock.elapsedTime); });
  return <group name="dino-volcano" position={[actor.x, actor.y, actor.z]} scale={actor.scale}>
    <Skin geometry={parts.rock} />
    {parts.glow && <mesh geometry={parts.glow}><meshBasicMaterial vertexColors toneMapped={false} /></mesh>}
    <mesh ref={ember} position={[0, height + .12, 0]}>
      <icosahedronGeometry args={[crater * .55, 1]} />
      <meshBasicMaterial color="#ffb347" toneMapped={false} transparent opacity={.55} />
    </mesh>
    <pointLight position={[0, height + .6, 0]} color="#ff8a3a" intensity={2.2} distance={3} />
    {Array.from({ length: smokePuffs }, (_, i) => <mesh key={i} ref={(m) => { puffs.current[i] = m; }}>
      <icosahedronGeometry args={[.55, 1]} />
      <meshBasicMaterial ref={(m) => { mats.current[i] = m; }} color={i % 2 ? '#d9d4cf' : '#b8b1aa'} transparent depthWrite={false} />
    </mesh>)}
  </group>;
}

export function DinoScenery({ board, spacing, landscape, placements, animate }: {
  board: Board; spacing: number; landscape: CanyonLandscape; placements: readonly TileSceneryPlacement[]; animate: boolean;
}) {
  const { solid, mist, actors } = useMemo(() => buildScenery(board, spacing, landscape, placements), [board, spacing, landscape, placements]);
  useEffect(() => () => { solid?.dispose(); mist?.dispose(); }, [solid, mist]);
  return <>
    {solid && <mesh name="dino-isle-scenery" geometry={solid} castShadow receiveShadow>
      <meshStandardMaterial vertexColors roughness={.86} flatShading side={DoubleSide} />
    </mesh>}
    {mist && <mesh name="dino-cloud-sea" geometry={mist}>
      <meshStandardMaterial vertexColors roughness={1} transparent opacity={.92} depthWrite={false} />
    </mesh>}
    {actors.volcano && <Volcano actor={actors.volcano} animate={animate} />}
    {actors.tyrant && <Tyrannosaur actor={actors.tyrant} animate={animate} />}
    {actors.sauropod && <Sauropod actor={actors.sauropod} animate={animate} />}
    {actors.flyers.map((actor, i) => <Pterosaur key={i} actor={actor} animate={animate} phase={i * 2.6} />)}
  </>;
}
