import { useEffect, useMemo } from 'react';
import { BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DodecahedronGeometry, Float32BufferAttribute, IcosahedronGeometry, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Board } from '@dice-rush/shared-types';
import type { CanyonLandscape } from './CanyonIsland';
import { findPilgrimSite } from './JourneyPilgrims';
import { createBoardClearance } from './forest-world';
import { journeySites } from './journey-sites';
import type { TileSceneryPlacement } from './tile-scenery';

type Point = readonly [number, number, number];
type Site = { x: number; y: number; z: number; radius: number };
const up = new Vector3(0, 1, 0);
const tau = 2 * Math.PI;
const karst = ['#8b8577', '#a39c8b', '#7a7468', '#b4ad9a', '#6f6a60', '#99927f'];

function noise(seed: number) {
  const wave = Math.sin(seed * 29.731 + 1.7) * 43758.55;
  return wave - Math.floor(wave);
}

/** Scenery for the Linh Son floating isle: karst peaks, bonsai pines, blossom and peach trees,
 *  a giant stone palm, a stone pagoda, a pavilion, lotus ponds and a ring of clouds. */
function buildScenery(board: Board, spacing: number, landscape: CanyonLandscape, placements: readonly TileSceneryPlacement[]) {
  const pilgrims = findPilgrimSite(board, spacing, landscape);
  const pieces: BufferGeometry[] = [];
  const clouds: BufferGeometry[] = [];
  const clearTrack = createBoardClearance(board, spacing);
  const placed: Site[] = [];
  const count = landscape.outline.length;
  const centerX = landscape.outline.reduce((sum, p) => sum + p[0], 0) / count;
  const centerZ = landscape.outline.reduce((sum, p) => sum + p[2], 0) / count;

  function add(shape: BufferGeometry, [x, y, z]: Point, color: string, yaw = 0, variation = .05, target = pieces) {
    const mesh = shape.index ? shape.toNonIndexed() : shape;
    if (mesh !== shape) shape.dispose();
    mesh.rotateY(yaw).translate(x, y, z);
    mesh.deleteAttribute('uv');
    const tint = new Color(color);
    const total = mesh.getAttribute('position').count;
    const colors = new Float32Array(total * 3);
    for (let i = 0; i < total; i++) {
      const gain = 1 - variation + 2 * variation * noise(Math.floor(i / 3) + x * 2 + z * 3);
      colors.set([tint.r * gain, tint.g * gain, tint.b * gain], i * 3);
    }
    mesh.setAttribute('color', new Float32BufferAttribute(colors, 3));
    target.push(mesh);
  }

  // Keep the trial dioramas and the Linh Son temple clear of trees.
  const goal = board.nodes.find(({ id }) => id === board.finishNodeId);
  const keepOut = [
    ...journeySites(board, spacing).map(({ point, scale }) => ({ x: point[0], z: point[2], r: 1.55 * scale })),
    ...(goal ? [{ x: goal.x * spacing + .57, z: goal.y * spacing + .75, r: .95 }] : []),
    ...(pilgrims ? [{ x: pilgrims.point[0], z: pilgrims.point[2], r: pilgrims.radius }] : []),
  ];

  const blocked = (x: number, z: number, radius: number) => keepOut.some((k) => Math.hypot(x - k.x, z - k.z) < k.r + radius);

  function reserve(x: number, z: number, radius: number, margin = .72, slope = .42): Site | undefined {
    if (blocked(x, z, radius) || clearTrack(x, z) < radius + margin
      || placements.some(({ position, radius: r }) => Math.hypot(x - position[0], z - position[2]) < radius + r + .1)
      || placed.some((p) => Math.hypot(p.x - x, p.z - z) < p.radius + radius + .08)) return undefined;
    const offsets = [[0, 0], [radius, 0], [-radius, 0], [0, radius], [0, -radius]];
    if (offsets.some(([dx, dz]) => !landscape.isDry(x + dx, z + dz))) return undefined;
    const heights = offsets.map(([dx, dz]) => landscape.surfaceHeight(x + dx, z + dz));
    if (Math.max(...heights) - Math.min(...heights) > slope) return undefined;
    const site = { x, y: Math.min(...heights) - .04, z, radius };
    placed.push(site);
    return site;
  }

  function atRim(index: number, inset: number) {
    const [x, , z] = landscape.outline[((index % count) + count) % count];
    return [centerX + (x - centerX) * inset, centerZ + (z - centerZ) * inset] as const;
  }

  function limb(from: Point, to: Point, width: number, tint: string) {
    const a = new Vector3(...from), b = new Vector3(...to), axis = b.clone().sub(a);
    const span = axis.length();
    const pose = new Quaternion().setFromUnitVectors(up, axis.normalize());
    const center = a.lerp(b, .5);
    add(new CylinderGeometry(width * .66, width, span, 6).applyQuaternion(pose), [center.x, center.y, center.z], tint);
  }

  // Karst peak: faceted rock blobs that taper and lean, with moss ledges and a pine crown.
  function peak(x: number, y: number, z: number, radius: number, height: number, key: number, target = pieces) {
    const lumps = 7;
    let lean = 0, drift = 0, top = y;
    for (let i = 0; i < lumps; i++) {
      const t = i / (lumps - 1);
      const r = radius * (1 - .62 * t ** 1.1) * (.9 + .2 * noise(key * 5 + i));
      const h = height / lumps * 1.55;
      lean += (noise(key * 7 + i) - .5) * radius * .22;
      drift += (noise(key * 11 + i) - .5) * radius * .16;
      top = y + height * t + h * .25;
      add(new IcosahedronGeometry(1, 0).scale(r, h * .62, r * (.78 + .2 * noise(key + i))),
        [x + lean, top, z + drift], karst[(i + key) % karst.length], key * .7 + i * 1.3, .1, target);
      if (i % 2 === 1 || i === lumps - 1) add(new IcosahedronGeometry(1, 0).scale(r * .78, h * .16, r * .7),
        [x + lean + r * .18, top + h * .28, z + drift], i === lumps - 1 ? '#4f8a3a' : '#6a9a48', key + i, .12, target);
    }
    add(new IcosahedronGeometry(radius * .34, 0).scale(1.2, .7, 1), [x + lean, top + height / lumps * .7, z + drift], '#3f7a36', key, .12, target);
  }

  const bark = ['#5e4230', '#6e4b37', '#4f3a2c'];
  const pine = ['#2f6b3a', '#3b7b40', '#4a8a45', '#295f37'];

  // Bonsai pine: twisting trunk, side branches and tiers of flat needle pads.
  function bonsai(site: Site, key: number) {
    const { x, y, z } = site, s = site.radius / .3;
    const lean = (noise(key) - .5) * .5 * s, sway = (noise(key * 3) - .5) * .4 * s;
    const p1: Point = [x + lean * .4, y + .28 * s, z + sway * .3];
    const p2: Point = [x + lean, y + .55 * s, z + sway * .6];
    const p3: Point = [x + lean * .6, y + .82 * s, z + sway];
    limb([x, y - .02, z], p1, .085 * s, bark[key % 3]);
    limb(p1, p2, .065 * s, bark[(key + 1) % 3]);
    limb(p2, p3, .045 * s, bark[key % 3]);
    for (let r = 0; r < 4; r++) add(new ConeGeometry(.035 * s, .14 * s, 5), [x + Math.cos(r * 1.6) * .08 * s, y + .03, z + Math.sin(r * 1.6) * .08 * s], bark[2], r, .05);
    const pads: [Point, number][] = [[p3, .3]];
    for (let b = 0; b < 4; b++) {
      const a = key + b * 1.7, from = b < 2 ? p1 : p2;
      const reach = (.32 + .12 * noise(key + b)) * s;
      const tip: Point = [from[0] + Math.cos(a) * reach, from[1] + (.12 + .08 * b) * s, from[2] + Math.sin(a) * reach];
      limb(from, tip, .028 * s, bark[b % 3]);
      pads.push([tip, .22 + .06 * noise(key * 2 + b)]);
    }
    for (const [n, [[px, py, pz], r]] of pads.entries()) {
      add(new IcosahedronGeometry(r * s * .92, 1).scale(1.4, .22, 1.15), [px, py - .01 * s, pz], '#1f4a2c', key + n, .08);
      for (let k = 0; k < 5; k++) {
        const a = k * 1.26 + key + n;
        add(new IcosahedronGeometry(r * s * (.62 - k * .06), 1).scale(1.3, .36, 1.1),
          [px + Math.cos(a) * r * .42 * s, py + (.03 + k * .025) * s, pz + Math.sin(a) * r * .36 * s], pine[(key + k + n) % 4], a, .14);
      }
      for (let k = 0; k < 4; k++) {
        const a = k * 1.57 + n;
        add(new IcosahedronGeometry(r * s * .2, 0).scale(1.2, .5, 1), [px + Math.cos(a) * r * .3 * s, py + .1 * s, pz + Math.sin(a) * r * .26 * s], '#6fae55', a, .1);
      }
      // Needle tips poking out of the pad edge.
      for (let k = 0; k < 6; k++) {
        const a = k * 1.05 + key;
        const needle = new ConeGeometry(.018 * s, .09 * s, 3);
        needle.rotateZ(Math.PI / 2).rotateY(-a);
        add(needle, [px + Math.cos(a) * r * .85 * s, py + .02 * s, pz + Math.sin(a) * r * .7 * s], '#3b7b40', 0, .1);
      }
    }
  }

  // Blossom or peach tree: forked trunk, clustered crown, fruit or fallen petals.
  function blossom(site: Site, key: number, peach: boolean) {
    const { x, y, z } = site, s = site.radius / .32;
    const fork: Point = [x + (noise(key) - .5) * .12 * s, y + .36 * s, z];
    limb([x, y - .02, z], fork, .075 * s, bark[key % 3]);
    const crown = peach ? ['#4f8d3e', '#5f9d45', '#6fae4c'] : ['#f4a9c4', '#f9c4d6', '#ec8fb2', '#ffd9e5'];
    const heads: Point[] = [];
    for (let b = 0; b < 3; b++) {
      const a = key + b * 2.1;
      const tip: Point = [fork[0] + Math.cos(a) * .26 * s, fork[1] + (.2 + .08 * b) * s, fork[2] + Math.sin(a) * .22 * s];
      limb(fork, tip, .04 * s, bark[(b + 1) % 3]);
      heads.push(tip);
    }
    heads.push([fork[0], fork[1] + .38 * s, fork[2]]);
    const inner = peach ? '#3c7232' : '#d77a9f', glint = peach ? '#8ccc63' : '#fff0f5';
    for (const [h, [hx, hy, hz]] of heads.entries()) {
      add(new IcosahedronGeometry(.15 * s, 1), [hx, hy, hz], inner, h, .06);
      for (let k = 0; k < 7; k++) {
        const a = k * .9 + h + key, lift = Math.sin(k * 1.9) * .06;
        add(new IcosahedronGeometry((.08 + .05 * noise(key + h * 7 + k)) * s, 1),
          [hx + Math.cos(a) * .14 * s, hy + (.05 + lift) * s, hz + Math.sin(a) * .12 * s], crown[(h + k) % crown.length], a, .07);
      }
      for (let k = 0; k < 4; k++) {
        const a = k * 1.57 + h * .7;
        add(new IcosahedronGeometry(.028 * s, 0), [hx + Math.cos(a) * .1 * s, hy + .14 * s, hz + Math.sin(a) * .09 * s], glint, a, .04);
      }
    }
    if (peach) for (let i = 0; i < 9; i++) {
      const [hx, hy, hz] = heads[i % heads.length], a = i * 2.3 + key;
      add(new IcosahedronGeometry(.045 * s, 1), [hx + Math.cos(a) * .19 * s, hy - .04 * s, hz + Math.sin(a) * .17 * s], i % 3 ? '#ffaa6a' : '#ff8f73', 0, .05);
    }
    else for (let i = 0; i < 10; i++) {
      const a = i * 2.4 + key, r = (.25 + .35 * noise(key * 7 + i)) * s;
      add(new CylinderGeometry(.03 * s, .03 * s, .006, 5), [x + Math.cos(a) * r, y + .045, z + Math.sin(a) * r], '#f7b5cc', a, .06);
    }
  }

  function boulder(x: number, y: number, z: number, r: number, key: number, mossy = true) {
    const yaw = key * 1.7;
    add(new IcosahedronGeometry(r, 0).scale(1, .62 + .2 * noise(key), .85), [x, y + r * .3, z], karst[key % karst.length], yaw, .12);
    add(new IcosahedronGeometry(r * .55, 0).scale(1, .7, .9), [x + Math.cos(yaw) * r * .9, y + r * .15, z + Math.sin(yaw) * r * .7], karst[(key + 2) % karst.length], yaw + 1, .12);
    add(new DodecahedronGeometry(r * .32, 0).scale(1, .6, 1), [x - Math.sin(yaw) * r * .8, y + r * .08, z + Math.cos(yaw) * r * .9], karst[(key + 4) % karst.length], yaw, .1);
    for (let k = 0; k < 3; k++) {
      const a = yaw + k * 2.1 + .5;
      add(new IcosahedronGeometry(r * .13, 0), [x + Math.cos(a) * r * 1.35, y + .01, z + Math.sin(a) * r * 1.2], '#a7a08f', a, .1);
    }
    // A pale strata line across the face.
    add(new BoxGeometry(r * 1.3, r * .05, r * .02), [x, y + r * .42, z - r * .7], '#c5bfae', yaw * 0, .05);
    if (mossy) {
      add(new IcosahedronGeometry(r * .75, 1).scale(1, .28, .82), [x + r * .08, y + r * .66, z], '#5f9444', key + 1, .14);
      add(new IcosahedronGeometry(r * .3, 0).scale(1, .9, .6), [x + r * .55, y + r * .42, z - r * .3], '#4c8239', key + 2, .12);
    }
    tuft(x + Math.cos(yaw + 3) * r * 1.05, y, z + Math.sin(yaw + 3) * r, key + 7);
  }

  function tuft(x: number, y: number, z: number, key: number) {
    const tones = ['#4f8a37', '#5d9a3f', '#78b04d', '#8fc45a', '#a7c96a'];
    const blades = 6 + Math.floor(noise(key * 2) * 4);
    for (let k = 0; k < blades; k++) {
      const a = key + k * (tau / blades) + noise(key + k) * .5;
      const h = .08 + .12 * noise(key * 5 + k);
      const blade = new ConeGeometry(.013 + .006 * noise(k), h, 3);
      blade.translate(0, h / 2, 0).rotateZ((noise(key * 3 + k) - .5) * .9).rotateX((noise(key * 7 + k) - .5) * .6);
      const reach = .015 + .03 * noise(key * 11 + k);
      add(blade, [x + Math.cos(a) * reach, y, z + Math.sin(a) * reach], tones[(key + k) % tones.length], a, .08);
    }
  }

  // Low leafy shrub with a few berries or buds.
  function shrub(x: number, y: number, z: number, key: number) {
    const leaf = ['#3f7a36', '#4c8a3d', '#5f9c47'];
    for (let k = 0; k < 5; k++) {
      const a = k * 1.26 + key, r = .05 + .03 * noise(key + k);
      add(new IcosahedronGeometry(r, 1).scale(1, .75, 1), [x + Math.cos(a) * .06, y + r * .6 + .02 * (k % 2), z + Math.sin(a) * .05], leaf[(k + key) % 3], a, .12);
    }
    add(new IcosahedronGeometry(.06, 1).scale(1, .8, 1), [x, y + .08, z], leaf[key % 3], key, .1);
    for (let k = 0; k < 4; k++) {
      const a = k * 1.57 + key * .3;
      add(new IcosahedronGeometry(.014, 0), [x + Math.cos(a) * .07, y + .1, z + Math.sin(a) * .06], key % 2 ? '#d6403a' : '#f6e27a', 0, .05);
    }
  }

  function flowers(x: number, y: number, z: number, key: number) {
    const hues = ['#f6d24f', '#e98bd0', '#ffffff', '#ff9a73', '#b79cf5'];
    for (let k = 0; k < 5; k++) {
      const a = key + k * 1.26, r = .05 + .07 * noise(key * 5 + k);
      add(new CylinderGeometry(.006, .006, .07, 3), [x + Math.cos(a) * r, y + .035, z + Math.sin(a) * r], '#4f8a3a');
      add(new IcosahedronGeometry(.024, 0), [x + Math.cos(a) * r, y + .075, z + Math.sin(a) * r], hues[(key + k) % hues.length], 0, .05);
    }
  }

  // Stone lantern beside the trail.
  function lantern(x: number, y: number, z: number, key: number) {
    const stone = '#b8b2a2';
    add(new CylinderGeometry(.07, .09, .05, 6), [x, y + .025, z], '#9a9485', key);
    add(new CylinderGeometry(.03, .035, .16, 6), [x, y + .13, z], stone, key);
    add(new BoxGeometry(.13, .1, .13), [x, y + .26, z], '#d9cfae', key);
    add(new BoxGeometry(.06, .05, .135), [x, y + .26, z], '#ffd27a', key, .02);
    add(new ConeGeometry(.13, .08, 4), [x, y + .35, z], '#7e786c', key + Math.PI / 4);
    add(new IcosahedronGeometry(.025, 0), [x, y + .4, z], stone);
  }

  // Rim of karst spires, tallest at the back so the board stays readable.
  for (const [i, step48] of [2, 5, 9, 13, 18, 22, 27, 31, 36, 40, 44, 47].entries()) {
    const step = Math.round(step48 * count / 48);
    const back = Math.sin(step48 / 48 * tau);
    for (let band = 0; band < (i % 3 === 0 ? 2 : 1); band++) {
      const [x, z] = atRim(step + band * 2, [.86, .74][band]);
      const radius = (.34 + .12 * noise(i * 19 + band)) * [1, .7][band];
      const site = reserve(x, z, radius, .65, .55);
      if (!site) continue;
      const height = (1.0 + .9 * noise(i * 5) + (back < 0 ? .8 : 0)) * [1, .65][band];
      peak(x, site.y, z, radius, height, i * 3 + band);
      if (i % 2 === 0) bonsai({ x: x + radius * .2, y: site.y + height * 1.08, z, radius: radius * .55 }, i + 50);
      for (let k = 0; k < 3; k++) {
        const a = k * 2.1 + i, h = site.y + height * (.3 + .22 * k);
        shrub(x + Math.cos(a) * radius * (.85 - .15 * k), h, z + Math.sin(a) * radius * (.7 - .12 * k), i * 3 + k);
      }
      for (let k = 0; k < 4; k++) {
        const a = k * 1.7 + i;
        boulder(x + Math.cos(a) * radius * 1.25, site.y, z + Math.sin(a) * radius * 1.1, radius * (.22 + .15 * noise(i + k)), i + k);
      }
    }
  }

  // Giant stone palm in the widest open meadow.
  let palm: { x: number; z: number; gap: number } | undefined;
  for (let i = 0; i < 600; i++) {
    const [x, z] = atRim(Math.floor(noise(i * 3.1) * count), .1 + .65 * noise(i * 7.7));
    const gap = clearTrack(x, z);
    if (landscape.isDry(x, z) && (!palm || gap > palm.gap)) palm = { x, z, gap };
  }
  if (palm && palm.gap > .6) {
    const size = Math.max(.7, Math.min(1.3, (palm.gap - .3) / .9));
    const site = reserve(palm.x, palm.z, .45 * size, .1, .9);
    if (site) {
      const { x, y, z } = site, yaw = Math.atan2(centerX - x, centerZ - z);
      const right = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      const fwd = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      const stone = '#aaa595', dark = '#8a8678';
      add(new IcosahedronGeometry(.6 * size, 1).scale(1.1, .35, .9), [x, y + .08, z], '#7f8a62', yaw, .1);
      add(new BoxGeometry(.7 * size, .5 * size, .3 * size), [x, y + .35 * size, z], dark, yaw, .06);
      add(new BoxGeometry(.66 * size, .3 * size, .27 * size), [x, y + .72 * size, z], stone, yaw, .06);
      for (const [off, h] of [[-.24, .55], [-.08, .68], [.08, .64], [.24, .5]] as const) {
        const fx = x + right.x * off * size, fz = z + right.z * off * size;
        for (let j = 0; j < 3; j++) {
          add(new CylinderGeometry(.068 * size, .074 * size, h / 3 * size, 7), [fx, y + (.88 + h / 3 * (j + .5)) * size, fz], j % 2 ? stone : '#b7b2a3', yaw, .06);
          add(new CylinderGeometry(.075 * size, .075 * size, .015 * size, 7), [fx, y + (.88 + h / 3 * j) * size, fz], dark, yaw);
        }
        add(new IcosahedronGeometry(.07 * size, 1).scale(1, .8, 1), [fx, y + (.88 + h) * size, fz], stone, yaw, .06);
      }
      limb([x - right.x * .3 * size, y + .5 * size, z - right.z * .3 * size],
        [x - right.x * .48 * size + fwd.x * .1 * size, y + .95 * size, z - right.z * .48 * size + fwd.z * .1 * size], .085 * size, '#a29e90');
      // Golden seal plate and vines over the knuckles.
      add(new BoxGeometry(.2 * size, .2 * size, .02), [x + fwd.x * .16 * size, y + .45 * size, z + fwd.z * .16 * size], '#c9a15a', yaw, .03);
      for (let k = 0; k < 6; k++) add(new IcosahedronGeometry(.05 * size, 0), [x + right.x * (k - 2.5) * .11 * size + fwd.x * .15 * size, y + (.6 + .2 * noise(k)) * size, z + right.z * (k - 2.5) * .11 * size + fwd.z * .15 * size], '#4e8a3c', k, .1);
      for (let k = 0; k < 12; k++) {
        const a = k * tau / 12;
        if (k % 3 === 0) boulder(x + Math.cos(a) * .62 * size, y, z + Math.sin(a) * .55 * size, .09 * size, k);
        else flowers(x + Math.cos(a) * .6 * size, y, z + Math.sin(a) * .52 * size, k);
      }
    }
  }

  // Stone pagoda: plinth, seven tiers with flared eaves, golden spire.
  const tower = (() => {
    for (let i = 0; i < 48; i++) {
      const [x, z] = atRim(Math.round((10 + i * 7) % 48 * count / 48), .62 + .1 * noise(i));
      const site = reserve(x, z, .42, .5, .3);
      if (site) return site;
    }
  })();
  if (tower) {
    const { x, y, z } = tower, k = 1.45;
    add(new CylinderGeometry(.38 * k, .42 * k, .08 * k, 8), [x, y + .04 * k, z], '#8c877a');
    add(new CylinderGeometry(.3 * k, .34 * k, .08 * k, 8), [x, y + .12 * k, z], '#a39d8e');
    for (let t = 0; t < 7; t++) {
      const r = (.2 - t * .02) * k, h = y + (.16 + t * .19) * k;
      add(new CylinderGeometry(r, r * 1.04, .12 * k, 8), [x, h + .06 * k, z], t % 2 ? '#cfc8b6' : '#c3bca9', t * .2, .04);
      add(new BoxGeometry(r * .5, .06 * k, .01), [x, h + .06 * k, z + r * 1.01], '#4a443c');
      add(new CylinderGeometry(r * 1.15, r * 1.75, .05 * k, 8), [x, h + .145 * k, z], '#6c6a62', t * .2, .05);
      add(new CylinderGeometry(r * 1.78, r * 1.82, .02 * k, 8), [x, h + .118 * k, z], '#8f8b80', t * .2, .03);
    }
    for (let j = 0; j < 4; j++) add(new CylinderGeometry(.03 * k, .04 * k, .06 * k, 6), [x, y + (1.52 + j * .06) * k, z], '#d8b35a');
    add(new ConeGeometry(.03 * k, .16 * k, 6), [x, y + 1.82 * k, z], '#e8c46a');
    for (let j = 0; j < 4; j++) lantern(x + Math.cos(j * 1.57 + .78) * .62, y, z + Math.sin(j * 1.57 + .78) * .62, j);
  }

  // Red-pillared pavilion with a green tiled roof and golden finial.
  const pavilion = (() => {
    for (let i = 0; i < 48; i++) {
      const [x, z] = atRim(Math.round((34 + i * 5) % 48 * count / 48), .6 + .12 * noise(i * 4));
      const site = reserve(x, z, .45, .5, .3);
      if (site) return site;
    }
  })();
  if (pavilion) {
    const { x, y, z } = pavilion, k = 1.35;
    add(new CylinderGeometry(.4 * k, .44 * k, .1 * k, 6), [x, y + .05 * k, z], '#b9b2a0');
    for (let j = 0; j < 3; j++) add(new BoxGeometry(.14 * k, .03 * k, .1 * k), [x, y + (.015 + j * .03) * k, z + (.48 + j * .06) * k], '#a7a08f');
    for (let j = 0; j < 6; j++) {
      const a = j * tau / 6;
      add(new CylinderGeometry(.03 * k, .03 * k, .44 * k, 6), [x + Math.cos(a) * .3 * k, y + .32 * k, z + Math.sin(a) * .3 * k], '#b5413a');
      add(new BoxGeometry(.3 * k, .03 * k, .025 * k), [x + Math.cos(a + .52) * .26 * k, y + .2 * k, z + Math.sin(a + .52) * .26 * k], '#9b3a33', -a - .52 + Math.PI / 2);
    }
    add(new CylinderGeometry(.36 * k, .36 * k, .05 * k, 6), [x, y + .56 * k, z], '#c99a3e');
    add(new CylinderGeometry(.18 * k, .56 * k, .14 * k, 6), [x, y + .65 * k, z], '#2f6f69', 0, .04);
    add(new CylinderGeometry(.04 * k, .2 * k, .14 * k, 6), [x, y + .79 * k, z], '#2a625d', 0, .04);
    add(new CylinderGeometry(.57 * k, .6 * k, .02 * k, 6), [x, y + .585 * k, z], '#d4a94a');
    add(new IcosahedronGeometry(.05 * k, 1), [x, y + .9 * k, z], '#e8c46a');
    add(new CylinderGeometry(.12 * k, .12 * k, .1 * k, 8), [x, y + .15 * k, z], '#9a6a44');
  }

  // Groves: trees cluster around seeds instead of being sprinkled evenly.
  for (let g = 0; g < 40; g++) {
    const [gx, gz] = atRim(Math.floor(g * count / 40 + noise(g) * 4), .18 + .72 * noise(g * 26));
    const kind = g % 4;
    for (let t = 0; t < 4; t++) {
      const a = noise(g * 9 + t) * tau, d = t === 0 ? 0 : .35 + .25 * noise(g * 3 + t);
      const x = gx + Math.cos(a) * d, z = gz + Math.sin(a) * d;
      const radius = (t === 0 ? .36 : .26) + .08 * noise(g * 40 + t);
      const site = reserve(x, z, radius, .3);
      if (!site) continue;
      const pick = (kind + (t === 3 ? 1 : 0)) % 4;
      if (pick === 0 || pick === 3) bonsai(site, g * 4 + t);
      else blossom(site, g * 4 + t, pick === 2);
    }
  }

  // Bamboo clumps: jointed green canes topped with drooping leaf blades.
  function bamboo(site: Site, key: number) {
    for (let c = 0; c < 6; c++) {
      const a = c * 2.4 + key, d = site.radius * .55 * noise(key * 3 + c);
      const x = site.x + Math.cos(a) * d, z = site.z + Math.sin(a) * d;
      const h = .55 + .45 * noise(key * 7 + c), lean = (noise(key + c * 5) - .5) * .12;
      const tone = c % 3 === 0 ? '#9cbf4a' : c % 3 === 1 ? '#7aa83e' : '#5f9036';
      for (let j = 0; j < 4; j++) {
        const y0 = site.y + j * h / 4, y1 = y0 + h / 4;
        limb([x + lean * j / 4, y0, z], [x + lean * (j + 1) / 4, y1, z], .022, tone);
        add(new CylinderGeometry(.026, .026, .012, 6), [x + lean * (j + 1) / 4, y1, z], '#c9d27a');
      }
      for (let l = 0; l < 4; l++) {
        const la = l * tau / 4 + c, tx = x + lean, ty = site.y + h * (.82 + .06 * l);
        add(new ConeGeometry(.03, .2, 3).rotateZ(Math.PI / 2 + .5).scale(1, 1, .35), [tx + Math.cos(la) * .08, ty, z + Math.sin(la) * .08], '#6fae4c', la, .1);
      }
    }
  }

  for (let i = 0; i < 26; i++) {
    const [x, z] = atRim(Math.floor(noise(i * 4.7 + 3) * count), .35 + .58 * noise(i * 8.9));
    const site = reserve(x, z, .24, .32, .3);
    if (site) bamboo(site, 900 + i);
  }

  // Grey-brown boulders and moss pads dress the plateau risers.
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
      add(new IcosahedronGeometry(r, 0).scale(1.25, .85 + .4 * noise(key * 3), 1), [jx, h - r * .2, jz], noise(key * 5) > .5 ? '#8f8573' : '#a39883', key, .1);
      if (noise(key * 7) > .4) add(new IcosahedronGeometry(r * .8, 1).scale(1.3, .25, 1.2), [jx, h + r * .5, jz], '#5b8f3f', key, .1);
    }
  }

  // Ruined stone gate beside the largest pond.
  {
    const pond = [...landscape.basins].sort((a, b) => b.radius - a.radius)[0];
    if (pond) for (let k = 0; k < 12; k++) {
      const a = k * tau / 12, d = pond.radius + .45;
      const site = reserve(pond.x + Math.cos(a) * d, pond.z + Math.sin(a) * d, .36, .35, .3);
      if (!site) continue;
      const yaw = a + Math.PI / 2, cos = Math.cos(yaw), sin = Math.sin(yaw);
      const at = (u: number, y: number): Point => [site.x + cos * u, site.y + y, site.z - sin * u];
      add(new BoxGeometry(.6, .08, .3), at(0, .04), '#9d9483', yaw);
      add(new BoxGeometry(.5, .06, .24), at(0, .11), '#b0a693', yaw);
      for (const u of [-.2, .2]) {
        const tall = u < 0 ? .55 : .38;
        add(new BoxGeometry(.1, tall, .1), at(u, .14 + tall / 2), '#a89e8b', yaw, .1);
        add(new BoxGeometry(.13, .04, .13), at(u, .16), '#8d8473', yaw);
      }
      add(new BoxGeometry(.34, .07, .12), at(-.1, .72), '#a39985', yaw + .08, .1);
      add(new BoxGeometry(.12, .07, .1), at(.12, .56), '#958b78', yaw - .3, .1);
      for (let r = 0; r < 4; r++) add(new IcosahedronGeometry(.04 + .02 * noise(r), 0), at(-.32 + r * .2, .03), '#9a907e', r);
      add(new IcosahedronGeometry(.1, 1).scale(1.2, .3, 1), at(-.2, .2 + .55), '#5b8f3f', 0, .1);
      break;
    }
  }

  // Ground cover: grass tufts, wildflowers, mossy boulders and trail-side lanterns.
  for (let i = 0; i < 1700; i++) {
    const [x, z] = atRim(Math.floor(noise(i * 1.37) * count), .08 + .88 * noise(i * 5.3));
    if (!landscape.isDry(x, z) || clearTrack(x, z) < .36 || blocked(x, z, .05)) continue;
    if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < p.radius * .9)) continue;
    const y = landscape.surfaceHeight(x, z) - .01;
    if (!Number.isFinite(y)) continue;
    const roll = noise(i * 7.1);
    if (roll < .5) tuft(x, y, z, i);
    else if (roll < .68) flowers(x, y, z, i);
    else if (roll < .84) shrub(x, y, z, i);
    else boulder(x, y, z, .05 + .08 * noise(i * 3), i, roll > .9);
  }

  // Island lip: grass fringe on the rim and moss/vines hanging over the cliff.
  for (let i = 0; i < count; i++) {
    const [ox, oy, oz] = landscape.outline[i];
    const [nx, nz] = landscape.outline[(i + 1) % count];
    for (let k = 0; k < 3; k++) {
      const t = k / 3, x = ox + (nx - ox) * t, z = oz + (nz - oz) * t;
      const inward = .94 + .03 * noise(i * 3 + k);
      const ix = centerX + (x - centerX) * inward, iz = centerZ + (z - centerZ) * inward;
      const y = landscape.surfaceHeight(ix, iz);
      if (Number.isFinite(y) && clearTrack(ix, iz) > .4 && !blocked(ix, iz, .05)) tuft(ix, y - .01, iz, i * 3 + k);
      if ((i * 3 + k) % 2) continue;
      const len = .12 + .32 * noise(i * 13 + k);
      const vine = new ConeGeometry(.025 + .02 * noise(i + k), len, 4);
      vine.rotateX(Math.PI);
      const ex = centerX + (x - centerX) * 1.005, ez = centerZ + (z - centerZ) * 1.005;
      add(vine, [ex, oy - len / 2, ez], noise(i * 5 + k) > .5 ? '#3f7434' : '#5b8f3f', i, .12);
      add(new IcosahedronGeometry(.045 + .03 * noise(i * 7 + k), 0).scale(1, .55, 1), [ex, oy - .02, ez], '#4f8a37', i + k, .12);
    }
  }
  let lamps = 0;
  for (const node of board.nodes) {
    if (lamps >= 10 || node.id === board.startNodeId || node.id === board.finishNodeId) continue;
    if (noise(node.x * 3 + node.y * 5) > .35) continue;
    for (let k = 0; k < 6; k++) {
      const a = k * tau / 6 + node.x;
      const x = node.x * spacing + Math.cos(a) * .62, z = node.y * spacing + Math.sin(a) * .62;
      const site = reserve(x, z, .09, .38, .3);
      if (site) { lantern(x, site.y + .04, z, lamps); lamps++; break; }
    }
  }

  // Lotus pads and blooms on the ponds.
  for (const [b, basin] of landscape.basins.entries()) {
    for (let k = 0; k < 7; k++) {
      const a = k * tau / 7 + b, r = basin.radius * (.3 + .45 * noise(b * 13 + k));
      const x = basin.x + Math.cos(a) * r, z = basin.z + Math.sin(a) * r * .78;
      if (clearTrack(x, z) < .5) continue;
      add(new CylinderGeometry(.11, .11, .015, 9), [x, basin.waterY + .02, z], '#4f9442', a, .1);
      if (k % 2 === 0) {
        add(new ConeGeometry(.055, .08, 6), [x, basin.waterY + .07, z], '#f59ac0', a, .06);
        add(new IcosahedronGeometry(.02, 0), [x, basin.waterY + .1, z], '#ffe58a');
      }
    }
  }

  // Distant karst peaks rising out of the cloud sea, and clouds hugging the island's underside.
  for (let i = 0; i < 9; i++) {
    const step = Math.round((i / 9 + .03 * noise(i)) * count);
    const back = Math.sin(i / 9 * tau + .2);
    const [x, z] = atRim(step, 1.32 + .35 * noise(i * 9) + (back < 0 ? .3 : 0));
    const r = 1.05 + .7 * noise(i * 4);
    peak(x, -4.6, z, r, 3.6 + 2.4 * noise(i * 2) + (back < 0 ? 1.4 : 0), 100 + i);
    for (let k = 0; k < 3; k++) add(new IcosahedronGeometry(r * (.9 + .4 * noise(i + k)), 1).scale(1.6, .4, 1.1),
      [x + (k - 1) * r * .9, -3.9 + .3 * noise(i * 3 + k), z + (noise(i * 7 + k) - .5) * r], '#fbf6ee', i + k, .04, clouds);
  }
  for (let i = 0; i < 30; i++) {
    const [x, z] = atRim(Math.floor(i * count / 30), 1.02 + .22 * noise(i * 5));
    const s = .5 + .6 * noise(i * 11);
    add(new IcosahedronGeometry(s, 1).scale(1.5, .48, 1.1), [x, -2.3 - 1.2 * noise(i * 3), z], '#fbf6ee', i, .04, clouds);
  }

  const merge = (list: BufferGeometry[]) => {
    const geometry = list.length ? mergeGeometries(list) : undefined;
    list.forEach((piece) => piece.dispose());
    geometry?.computeVertexNormals();
    return geometry;
  };
  return { solid: merge(pieces), mist: merge(clouds) };
}

export function JourneyScenery({ board, spacing, landscape, placements }: {
  board: Board; spacing: number; landscape: CanyonLandscape; placements: readonly TileSceneryPlacement[];
}) {
  const { solid, mist } = useMemo(() => buildScenery(board, spacing, landscape, placements), [board, spacing, landscape, placements]);
  useEffect(() => () => { solid?.dispose(); mist?.dispose(); }, [solid, mist]);
  return <>
    {solid && <mesh name="journey-linh-son-scenery" geometry={solid} castShadow receiveShadow>
      <meshStandardMaterial vertexColors roughness={.88} flatShading />
    </mesh>}
    {mist && <mesh name="journey-cloud-sea" geometry={mist}>
      <meshStandardMaterial vertexColors roughness={1} transparent opacity={.9} depthWrite={false} />
    </mesh>}
  </>;
}
