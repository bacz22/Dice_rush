import { useEffect, useMemo } from 'react';
import { BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, IcosahedronGeometry, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Board } from '@dice-rush/shared-types';
import type { CanyonLandscape } from './CanyonIsland';
import { createBoardClearance } from './forest-world';
import type { TileSceneryPlacement } from './tile-scenery';

type Point = readonly [number, number, number];
type Landmark = { x: number; y: number; z: number; radius: number; height: number };
const up = new Vector3(0, 1, 0);
const tau = 2 * Math.PI;
const stone = ['#ae6746', '#d48451', '#ebc18e', '#b36f4d', '#d48b58', '#f3cf96', '#cc8c64'];
const timber = '#785234';
const brush = ['#6e7941', '#89914a', '#a49c4f', '#596b3d'];

function noise(seed: number) {
  const wave = Math.sin(seed * 29.731 + 1.7) * 43758.55;
  return wave - Math.floor(wave);
}

function buildScenery(
  board: Board, spacing: number, landscape: CanyonLandscape, placements: readonly TileSceneryPlacement[],
  lift: (x: number, z: number) => number,
) {
  const pieces: BufferGeometry[] = [];
  const lights: BufferGeometry[] = [];
  const clearTrack = createBoardClearance(board, spacing);
  const placed: Landmark[] = [];
  const centerX = landscape.outline.reduce((sum, p) => sum + p[0], 0) / landscape.outline.length;
  const centerZ = landscape.outline.reduce((sum, p) => sum + p[2], 0) / landscape.outline.length;
  const seed = board.seed ?? 0;

  function add(shape: BufferGeometry, [x, y, z]: Point, color: string, yaw = 0, variation = .055, batch = pieces) {
    const mesh = shape.index ? shape.toNonIndexed() : shape;
    if (mesh !== shape) shape.dispose();
    mesh.rotateY(yaw).translate(x, y, z);
    mesh.deleteAttribute('uv');
    const tint = new Color(color);
    const count = mesh.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const gain = 1 - variation + 2 * variation * noise(Math.floor(i / 3) + x * 2 + z * 3);
      colors.set([tint.r * gain, tint.g * gain, tint.b * gain], i * 3);
    }
    mesh.setAttribute('color', new Float32BufferAttribute(colors, 3));
    batch.push(mesh);
  }

  function reserve(x: number, z: number, radius: number, height: number, margin = .52, slope = .46) {
    if (clearTrack(x, z) < radius + margin
      || placements.some(({ position, radius: otherRadius }) => Math.hypot(x - position[0], z - position[2]) < radius + otherRadius + .1)
      || placed.some((p) => Math.hypot(p.x - x, p.z - z) < p.radius + radius + .09)) return undefined;
    const offsets = [[0, 0], [radius, 0], [-radius, 0], [0, radius], [0, -radius]];
    if (offsets.some(([dx, dz]) => !landscape.isDry(x + dx, z + dz))) return undefined;
    const heights = offsets.map(([dx, dz]) => landscape.surfaceHeight(x + dx, z + dz));
    if (Math.max(...heights) - Math.min(...heights) > slope) return undefined;
    const point = { x, y: Math.min(...heights) - .045, z, radius, height };
    placed.push(point);
    return point;
  }

  const count = landscape.outline.length;
  function atRim(index: number, inset: number) {
    const [x, , z] = landscape.outline[(index + count) % count];
    return [centerX + (x - centerX) * inset, centerZ + (z - centerZ) * inset] as const;
  }

  function face(vertices: readonly Point[], color: string, [x, y, z]: Point, yaw = 0, variation = .07) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(vertices.flat(), 3));
    geometry.computeVertexNormals();
    add(geometry, [x, y, z], color, yaw, variation);
  }

  function twig(from: Point, to: Point, width: number, tint: string, tip = .69) {
    const a = new Vector3(...from), b = new Vector3(...to), axis = b.clone().sub(a);
    const span = axis.length();
    const pose = new Quaternion().setFromUnitVectors(up, axis.normalize());
    const center = a.lerp(b, .5);
    add(new CylinderGeometry(width * tip, width, span, 6, 1, true).applyQuaternion(pose),
      [center.x, center.y, center.z], tint);
  }

  function spire({ x, y, z, radius, height }: Landmark, key: number) {
    const sides = 7 + key % 3;
    const cap = key % 5 === 1;
    const shape = [
      [.94, 0], [1, .13], [.91, .24], [.84, .28], [.81, .41], [.66, .53], [.65, .63],
      [.51, .74], [.42, .83], [cap ? .69 : .33, .93], [cap ? .64 : .24, 1],
    ];
    const slope = .52 * radius * (noise(key * 39) - .5);
    const yaw = key * .58;
    const stretch = .78 + noise(key) * .4;
    const ring = (r: number, h: number, side: number): Point => {
      const a = side * tau / sides, k = .88 + .24 * noise(key * 19 + side % sides * 31);
      return [Math.cos(a) * radius * r * k + slope * h, height * h + (side % sides % 3 - 1) * height * .016,
        Math.sin(a) * radius * r * k * stretch];
    };
    for (let i = 0; i < shape.length - 1; i++) {
      const [bot, start] = shape[i], [top, end] = shape[i + 1];
      const band: Point[] = [];
      for (let side = 0; side < sides; side++) {
        const a = ring(bot, start, side), b = ring(bot, start, side + 1);
        const c = ring(top, end, side), d = ring(top, end, side + 1);
        band.push(a, c, b, b, c, d);
        if (i === shape.length - 2) band.push(c, [slope, height, 0], d);
      }
      face(band, stone[[0, 1, 2, 4, 3, 2, 4, 3, 5, 6][i]], [x, y, z], yaw, .095);
    }
  }

  function sandstoneArch(x: number, y: number, z: number, scale: number, yaw: number) {
    const outer = [[-1.53, 0], [-1.39, .77], [-1.17, 1.64], [-.65, 2.24], [.29, 2.40],
      [1.04, 2.02], [1.38, 1.27], [1.57, 0]];
    const inner = [[-.90, 0], [-.83, .69], [-.65, 1.18], [-.35, 1.49], [.29, 1.60],
      [.61, 1.39], [.83, .91], [.94, 0]];
    const point = (i: number, depth: number, t: number): Point => [
      (inner[i][0] + (outer[i][0] - inner[i][0]) * t) * scale,
      (inner[i][1] + (outer[i][1] - inner[i][1]) * t) * scale,
      (depth + (noise(i * 69) - .5) * .25 - .17 * t) * scale,
    ];
    const tint = ['#bf794e', '#e1a775', '#ad6240', '#e6b483', '#be794e', '#d79b68', '#98604a'];
    for (let i = 1; i < outer.length; i++) {
      for (let band = 0; band < 4; band++) {
        const t = band / 4, next = (band + 1) / 4;
        for (const depth of [-.32, .35]) {
          const a = point(i - 1, depth, t), b = point(i, depth, t);
          const c = point(i - 1, depth, next), d = point(i, depth, next);
          face([a, b, c, b, d, c], tint[(band + 2 * i) % tint.length], [x, y, z], yaw);
        }
      }
      for (const t of [0, 1]) {
        const a = point(i - 1, -.32, t), b = point(i, -.32, t);
        const c = point(i - 1, .35, t), d = point(i, .35, t);
        face([a, c, b, b, c, d], t ? '#e8b182' : '#9e5d40', [x, y, z], yaw);
      }
    }
  }

  function mesa(x: number, y: number, z: number, radius: number, height: number, yaw: number) {
    const layers = [[.40, 0], [.65, .24], [.83, .50], [.94, .66], [.95, .72], [1.02, .80], [.99, .95], [.90, 1]];
    const colors = ['#a46c60', '#b67b62', '#c08569', '#e4b797', '#c0855e', '#bd835e', '#edb783'];
    for (let i = 1; i < layers.length; i++) {
      const [r, low] = layers[i - 1], [next, high] = layers[i];
      add(new CylinderGeometry(next * radius, r * radius, height * (high - low) + .004, 8).scale(1.22, 1, .82),
        [x, y + height * (high + low) * .5, z], colors[i - 1], yaw, .08);
    }
  }

  // The natural arch and its nearby mesa are outboard scenery, away from the playable shoreline.
  const [archX, archZ] = atRim(18, 1.12);
  const archShelf = landscape.outline[18][1] + .05;
  mesa(archX, -4.5, archZ, 1.35, archShelf + 4.53, .19);
  sandstoneArch(archX, archShelf, archZ, .77, .39);
  const [mesaX, mesaZ] = atRim(2, 1.2);
  const mesaShelf = landscape.outline[2][1] - .30;
  mesa(mesaX, -4.7, mesaZ, 1.13, mesaShelf + 4.74, .43);
  spire({ x: mesaX + .15, y: mesaShelf, z: mesaZ, radius: .31, height: 1.12 }, 61);

  const start = board.nodes.find(({ id }) => id === board.startNodeId);
  const finish = board.nodes.find(({ id }) => id === board.finishNodeId);
  if (finish) finishArch(finish.x * spacing, finish.y * spacing, finish.id);
  if (start) {
    const x = start.x * spacing, z = start.y * spacing;
    let camp: Landmark | undefined;
    const key = board.edges.find(({ from }) => from === start.id)?.to;
    const next = board.nodes.find(({ id }) => id === key);
    const outward = next ? Math.atan2(start.y - next.y, start.x - next.x) : -2.4;
    outer: for (const distance of [1.44, 1.78, 2.12]) {
      for (const turn of [0, .54, -.54, 1.08, -1.08, 1.62, -1.62, 2.16, -2.16, Math.PI]) {
        const angle = outward + turn;
        camp = reserve(x + Math.cos(angle) * distance, z + Math.sin(angle) * distance, .63, .84, .53, .64);
        if (camp) {
          campTent(camp, Math.PI / 2 - angle);
          break outer;
        }
      }
    }
    if (!camp) {
      const shelves = landscape.outline.map((_, index) => atRim(index, .84))
        .sort(([ax, az], [bx, bz]) => Math.hypot(ax - x, az - z) - Math.hypot(bx - x, bz - z));
      for (const [px, pz] of shelves) {
        camp = reserve(px, pz, .63, .84, .38, .73);
        if (!camp) continue;
        campTent(camp, Math.atan2(px - x, pz - z));
        break;
      }
    }
  }

  for (const sector of [6, 14, 28, 35, 46, 57]) {
    for (const [step, inset] of [[0, .87], [-2, .90], [2, .94], [3, .80], [0, .73]]) {
      const [x, z] = atRim(sector + step, inset);
      const treeSite = reserve(x, z, .36, .76 + .16 * noise(sector), .43);
      if (!treeSite) continue;
      tree(treeSite, sector);
      break;
    }
  }

  for (const [i, angleStep] of [1, 4, 6, 8, 11, 14, 16, 19, 22, 26, 30, 34, 37, 40, 43, 46].entries()) {
    const step = Math.round(angleStep * count / 48);
    const height = (angleStep < 24 ? 2.02 : 1.21) * (.76 + .36 * noise(i * 81));
    for (let band = 0; band < 3; band++) {
      const [x, z] = atRim(step + band, [.80, .90, .67][band] + .035 * noise(i * 13 + band));
      const size = [1, .63, .58][band];
      const rock = reserve(x, z, (.39 + .13 * noise(i * 19 + band)) * size, height * size, .55);
      if (rock) {
        const summitScale = rock.y > 2.4 ? .61 : rock.y > 2 ? .78 : 1;
        spire({ ...rock, height: rock.height * summitScale }, i * 2 + band);
      }
    }
  }

  function campTent({ x, y, z }: Landmark, yaw: number) {
    const transform = ([a, b, c]: Point): Point => [x + a * Math.cos(yaw) + c * Math.sin(yaw), y + b, z + c * Math.cos(yaw) - a * Math.sin(yaw)];
    const pole = (from: Point, to: Point, width: number, tone = timber) => twig(transform(from), transform(to), width, tone);
    const anchor: Point = [x, y, z];
    const apron = new CylinderGeometry(.58, .66, .07, 7).scale(1.16, 1, .89);
    add(apron, transform([0, .025, 0]), '#bb9262', yaw);
    const ridge = .69, heel = .14, w = .44, length = .48;
    for (const side of [-1, 1]) {
      const a: Point = [0, ridge, -length], b: Point = [0, ridge, length];
      const c: Point = [side * w, heel, -length], d: Point = [side * w, heel, length];
      face([a, c, b, c, d, b], side === 1 ? '#d9bc7e' : '#eed59b', anchor, yaw, .075);
      face([c, [side * w * .92, .07, -length], d, d, [side * w * .92, .07, -length], [side * w * .92, .07, length]], '#b58c53', anchor, yaw);
      pole([0, ridge, -length], [side * w, heel, -length], .018, '#b38b50');
      pole([side * w, heel, -length], [side * (w + .16), .033, -length - .12], .009);
      pole([side * w, heel, length], [side * (w + .16), .033, length + .12], .009);
      pole([side * (w + .16), .012, -length - .12], [side * (w + .16), .14, -length - .12], .018);
    }
    face([[0, ridge - .06, length], [w * .85, .08, length], [-w * .85, .08, length]], '#aa804c', anchor, yaw);
    face([[0, ridge - .04, -length + .018], [-.20, .09, -length], [.20, .09, -length]], '#57402d', anchor, yaw);
    face([[0, ridge, -length - .009], [.19, .09, -length - .04], [.43, heel, -length]], '#f6dda6', anchor, yaw);
    pole([0, .075, length], [0, ridge + .08, length], .024);
    pole([-.11, .105, -length], [0, ridge + .07, -length], .024);
    pole([0, ridge + .015, -length - .09], [0, ridge + .015, length + .06], .023);
    add(new BoxGeometry(.23, .15, .19), transform([.48, .15, .26]), '#916746', yaw);
    for (const high of [.105, .181]) add(new BoxGeometry(.245, .029, .205), transform([.48, high, .26]), '#b38650', yaw);
    add(new CylinderGeometry(.095, .071, .15, 9), transform([-.44, .171, .40]), '#a4683d', yaw);
    add(new CylinderGeometry(.088, .088, .022, 9), transform([-.44, .256, .40]), '#563c2b', yaw);
  }

  function finishArch(goalX: number, goalZ: number, nodeId: string) {
    const entry = board.edges.find(({ to }) => to === nodeId);
    const last = board.nodes.find(({ id }) => id === entry?.from);
    const heading = last ? Math.atan2(goalZ - last.y * spacing, goalX - last.x * spacing) : Math.PI / 4;
    const candidates = [0, .67, -.67, 1.28, -1.28, Math.PI].map((angle) => heading + angle);
    const finishHeight = lift(goalX, goalZ);
    let site: Landmark | undefined, yaw = 0;
    for (const distance of [1.19, 1.51]) {
      for (const angle of candidates) {
        if (Math.cos(angle) * .62 + Math.sin(angle) * .79 < -.22) continue;
        const x = goalX + Math.cos(angle) * distance, z = goalZ + Math.sin(angle) * distance;
        const ground = landscape.surfaceHeight(x, z);
        if (!Number.isFinite(ground) || Math.abs(ground - (finishHeight - .14)) > .50) continue;
        site = reserve(x, z, .63, 1.92, .30, .79);
        if (!site) continue;
        yaw = Math.PI / 2 - angle;
        break;
      }
      if (site) break;
    }
    if (!site) {
      // Set the compact gate behind the endpoint relative to the overview camera.
      const x = goalX + .49, z = goalZ + .62;
      site = { x, z, y: finishHeight - .11, radius: .68, height: 1.92 };
      yaw = Math.atan2(.49, .62);
      placed.push(site);
    }
    {
      const { x, y, z } = site;
      const transform = ([a, b, c]: Point): Point => [x + a * Math.cos(yaw) + c * Math.sin(yaw), y + b, z + c * Math.cos(yaw) - a * Math.sin(yaw)];
      const stones = [-.43, 0, .43].map((side) => {
        const feet = transform([side, 0, 0]);
        return landscape.surfaceHeight(feet[0], feet[2]);
      }).filter(Number.isFinite);
      const pedestal = Math.max(.14, y - Math.min(y, ...stones) + .13);
      add(new CylinderGeometry(.694, .73, pedestal, 8).scale(1.07, 1, .74), transform([0, .124 - pedestal * .5, 0]), '#b28159', yaw);
      for (let step = 0; step < 3; step++) {
        const point = transform([0, 0, -.48 - step * .13]);
        const base = landscape.surfaceHeight(point[0], point[2]);
        if (Number.isFinite(base) && landscape.isDry(point[0], point[2])) {
          add(new BoxGeometry(.65 - step * .07, .14, .18), [point[0], base + .068, point[2]], stone[4], yaw);
        }
      }
      for (const side of [-1, 1]) {
        add(new BoxGeometry(.37, .14, .39), transform([side * .43, .168, 0]), stone[6], yaw);
        for (let row = 0; row < 4; row++) {
          const breadth = .265 - row * .015;
          add(new BoxGeometry(breadth, .198, .26), transform([side * (.43 - row * .014), .303 + row * .198, 0]),
            stone[(row + Number(side === 1)) % 5], yaw + (row % 2 - .5) * .12);
        }
        add(new BoxGeometry(.345, .115, .35), transform([side * .397, 1.023, 0]), stone[2], yaw);
      }
      for (const [height, width, depth, color] of [[1.123, 1.24, .38, stone[3]], [1.218, 1.38, .45, stone[6]], [1.292, 1.26, .40, stone[5]]] as const) {
        add(new BoxGeometry(width, .09, depth), transform([0, height, 0]), color, yaw);
      }
      twig(transform([.27, 1.28, .01]), transform([.27, 1.92, .01]), .019, '#5d4935', .86);
      add(new IcosahedronGeometry(.034, 0), transform([.27, 1.92, .01]), '#976531', yaw);
      const a: Point = [.29, 1.88, .015], b: Point = [.57, 1.90, .037], c: Point = [.86, 1.85, -.022];
      const d: Point = [.79, 1.75, .005], e: Point = [.86, 1.68, -.022], f: Point = [.56, 1.69, .037], g: Point = [.29, 1.66, .015];
      face([a, b, g, b, f, g, b, c, d, b, d, f, f, d, e], '#fff0c6', [x, y, z], yaw, .035);
      for (const [from, to] of [[[-.015, .04], [-.015, -.04]], [[-.015, .04], [.038, .015]], [[.038, .015], [-.015, .002]]] as const) {
        twig(transform([.555 + from[0], 1.79 + from[1], .042]), transform([.555 + to[0], 1.79 + to[1], .042]), .008, '#74563c');
      }
    }
  }

  function cactus({ x, y, z, height: h }: Landmark, key: number) {
    const top = y + h;
    twig([x, y, z], [x + .027, top, z], .074, '#6e8648', .9);
    add(new IcosahedronGeometry(.066, 0), [x + .027, top, z], '#8fa660', key);
    for (let i = 0; i < 4; i++) {
      const a = i * tau / 4 + key;
      twig([x + Math.cos(a) * .066, y + .03, z + Math.sin(a) * .065],
        [x + .023 + Math.cos(a) * .061, top - .045, z + Math.sin(a) * .061], .012, i % 2 ? '#a4b474' : '#536b40');
    }
    for (const side of [-1, 1]) {
      const reach = (side === 1 ? .21 : .15) * h / .65;
      const low = y + h * (side === 1 ? .43 : .56);
      const junction: Point = [x + .015, low, z];
      const elbow: Point = [x + side * reach, low + .054, z + side * .045];
      const end: Point = [elbow[0] + side * .018, elbow[1] + h * .29, elbow[2]];
      twig(junction, elbow, .048, '#5a743e', .88);
      twig(elbow, end, .044, '#7f9958', .86);
      add(new IcosahedronGeometry(.037, 0), end, '#9cab62');
    }
  }

  function tree({ x, y, z, height: h }: Landmark, key: number) {
    const fork: Point = [x - .16 * h, y + .40 * h, z + .07 * h];
    twig([x, y, z], [x + .051, y + .19 * h, z], .076 * h, '#6d5135');
    twig([x + .051, y + .19 * h, z], fork, .065 * h, '#77563a');
    for (let i = 0; i < 4; i++) {
      const a = key + i * 1.69, r = (.24 + noise(key + i) * .14) * h;
      const head: Point = [x + Math.cos(a) * r, y + (.62 + i * .07) * h, z + Math.sin(a) * r * .82];
      twig(fork, head, .035 * h, '#796140');
      for (let k = 0; k < 4; k++) {
        const angle = a + k * 1.57;
        const width = (.12 + .12 * noise(k * 33 + key + i)) * h;
        add(new IcosahedronGeometry(width, 1).scale(1.23, .42, .92),
          [head[0] + Math.cos(angle) * r * .32, head[1] + width * .24, head[2] + Math.sin(angle) * r * .36],
          brush[(i + k) % brush.length], a, .1);
      }
    }
  }

  for (let i = 0; i < 91; i++) {
    const angle = Math.floor(i * 23.75) % count;
    const [x, z] = atRim(angle, .51 + .43 * noise(i * 26 + seed));
    const radius = .22 + .095 * noise(i * 40);
    const isTree = i % 5 === 1;
    const h = .53 + .42 * noise(i * 11);
    const site = reserve(x, z, isTree ? radius * 1.43 : radius, isTree ? h * 1.04 : h, .45);
    if (!site) continue;
    if (isTree) tree(site, i);
    else if (i % 3) cactus(site, i);
    else spire({ ...site, height: h * .67 }, i);
  }

  for (let i = 0; i < 375; i++) {
    const step = Math.floor(noise(i * 78 + seed) * count);
    const [x, z] = atRim(step, .16 + .82 * noise(i * 31 + seed));
    const radius = .072 + .105 * noise(i * 16 + seed);
    const site = reserve(x, z, radius, .25, .265, .39);
    if (!site) continue;
    const { y } = site;
    if (i % 3 === 0) {
      add(new IcosahedronGeometry(radius, 0).scale(1.2, .59, .91), [x, y + radius * .48, z], stone[i % stone.length], i, .11);
      for (let j = 0; j < 2; j++) {
        const a = j * 1.66 + i;
        add(new IcosahedronGeometry(radius * (.28 + .20 * noise(i + j)), 0).scale(1.1, .63, 1),
          [x + Math.cos(a) * radius * .88, y + .071, z + Math.sin(a) * radius * .88], stone[(i + j + 2) % stone.length], a, .1);
      }
    } else {
      for (let j = 0; j < 5; j++) {
        const a = i + j * 1.26, plant = i % 7 === 1, h = radius * (plant ? 1.6 : 1.15) * (.86 + .3 * noise(i + j));
        const leaf = new ConeGeometry(radius * (plant ? .19 : .083), h, 3).rotateZ(.30 + j * .13).rotateY(a);
        add(leaf, [x + Math.cos(a) * radius * .29, y + h * .57, z + Math.sin(a) * radius * .29], brush[(i + j) % 4], 0, .09);
      }
    }
  }

  const posts = new Map(board.nodes.map((node) => [node.id, node]));
  for (const node of board.nodes) {
    const options = board.edges.filter(({ from }) => from === node.id);
    if (options.length < 2) continue;
    const next = posts.get(options[0].to);
    if (!next) continue;
    const angle = Math.atan2(next.y - node.y, next.x - node.x);
    for (const side of [-1, 1]) {
      const x = node.x * spacing + Math.cos(angle + side * Math.PI / 2) * .91;
      const z = node.y * spacing + Math.sin(angle + side * Math.PI / 2) * .91;
      const site = reserve(x, z, .205, .51, .22);
      if (!site) continue;
      twig([x, site.y, z], [x, site.y + .52, z], .036, '#725235', .90);
      const trim = Math.PI / 2 - angle;
      add(new BoxGeometry(.39, .151, .044), [x, site.y + .438, z], '#af7947', trim + .14);
      add(new BoxGeometry(.085, .087, .044).rotateZ(Math.PI / 4),
        [x + Math.cos(angle) * .185, site.y + .439, z + Math.sin(angle) * .185], '#b88652', trim + .14);
      break;
    }
  }

  // Short rope barriers mark dry cliff shelves around the island, with gaps at each spillway.
  for (let i = 1; i < count; i += 2) {
    if (i % 8 === 1) continue;
    const [ax, az] = atRim(i, .956), [bx, bz] = atRim(i + 1, .956);
    const length = Math.hypot(bx - ax, bz - az);
    if (length > .98) continue;
    const site = reserve((ax + bx) / 2, (az + bz) / 2, length * .5, .37, .26, .39);
    if (!site) continue;
    const aY = landscape.surfaceHeight(ax, az), bY = landscape.surfaceHeight(bx, bz);
    if (!Number.isFinite(aY) || !Number.isFinite(bY)) continue;
    for (const [x, y, z] of [[ax, aY, az], [bx, bY, bz]]) {
      twig([x, y - .05, z], [x, y + .35, z], .034, timber, .88);
      add(new CylinderGeometry(.039, .039, .034, 6), [x, y + .272, z], '#d6a56a');
    }
    const center: Point = [(ax + bx) / 2, (aY + bY) / 2 + .19, (az + bz) / 2];
    twig([ax, aY + .27, az], center, .016, '#9a703e', 1);
    twig(center, [bx, bY + .27, bz], .016, '#9a703e', 1);
  }

  let fires = 0;
  for (let i = 0; i < count && fires < 5; i++) {
    const [x, z] = atRim((39 + i * 7) % count, .76 + noise(i * 34) * .14);
    const site = reserve(x, z, .235, .40, .38);
    if (!site) continue;
    fires++;
    for (let j = 0; j < 7; j++) {
      const a = j * tau / 7;
      add(new IcosahedronGeometry(.069, 0).scale(1.15, .75, .89),
        [x + Math.cos(a) * .182, site.y + .074, z + Math.sin(a) * .182], stone[j % stone.length], a);
    }
    for (const side of [-1, 1]) twig([x - .12, site.y + .072, z + .10 * side], [x + .12, site.y + .082, z - .10 * side], .035, '#674433', 1);
    add(new IcosahedronGeometry(.105, 0).scale(.78, 1.56, .82), [x, site.y + .229, z], '#ff9d3d', i, .16, lights);
    add(new ConeGeometry(.063, .19, 5).rotateZ(.24), [x + .019, site.y + .265, z - .023], '#ffdf70', i, .14, lights);
  }

  const geometry = mergeGeometries(pieces);
  const embers = lights.length ? mergeGeometries(lights) : undefined;
  for (const piece of [...pieces, ...lights]) piece.dispose();
  return { geometry, embers };
}

export function CanyonScenery({ board, spacing, landscape, placements, lift }: {
  board: Board; spacing: number; landscape: CanyonLandscape; placements: readonly TileSceneryPlacement[];
  lift: (x: number, z: number) => number;
}) {
  const { geometry, embers } = useMemo(() => buildScenery(board, spacing, landscape, placements, lift), [board, spacing, landscape, placements, lift]);
  useEffect(() => () => { geometry?.dispose(); embers?.dispose(); }, [geometry, embers]);
  return <>
    {geometry && <mesh name="canyon-sandstone-scenery" geometry={geometry} castShadow receiveShadow>
      <meshStandardMaterial vertexColors side={DoubleSide} roughness={.92} />
    </mesh>}
    {embers && <mesh name="canyon-campfire-embers" geometry={embers}>
      <meshBasicMaterial vertexColors toneMapped={false} />
    </mesh>}
  </>;
}
