import { useEffect, useMemo } from 'react';
import {
  BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, Float32BufferAttribute,
  IcosahedronGeometry, Quaternion, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Board } from '@dice-rush/shared-types';
import type { CanyonLandscape } from './CanyonIsland';
import { DragonLandmark } from './DragonLandmark';
import { createBoardClearance } from './forest-world';
import type { StartHousePlacement } from './StartHouseLandmark';
import type { TileSceneryPlacement } from './tile-scenery';

type Point = [number, number, number];
type Site = { point: Point; radius: number };
const tau = Math.PI * 2;
const up = new Vector3(0, 1, 0);
const rocks = ['#697765', '#8b927b', '#526b64', '#a3a18a', '#435d57'];
const needles = ['#2c5d47', '#486e47', '#628646', '#7b9a4e', '#456a41'];
const petals = ['#e8a1b8', '#ffaac7', '#be6288', '#f7c6d2', '#d47e9e'];
const moss = ['#607d47', '#719546', '#4e784c', '#3d6b49'];
const wood = ['#674a34', '#805c3b', '#493b2d'];
const stones = ['#8a877c', '#9d998c', '#77746b', '#aaa698', '#6a675f'];
const willow = ['#7fa548', '#93b955', '#6b9440', '#a6c562'];
const pick = (palette: readonly string[], key: number) => palette[((Math.floor(key) % palette.length) + palette.length) % palette.length];

function random(seed: number) {
  const value = Math.sin(seed * 29.731 + 1.7) * 43758.55;
  return value - Math.floor(value);
}

function findStatue(board: Board, spacing: number, landscape: CanyonLandscape) {
  const pond = landscape.basins[0];
  if (!pond) return undefined;
  const clear = createBoardClearance(board, spacing)(pond.x, pond.z);
  const scale = Math.min(.96, pond.radius * .59, (clear - .55) / 1.81);
  if (scale < .31) return undefined;
  const radius = 1.72 * scale;
  const point: Point = [pond.x, pond.waterY + .25, pond.z];
  const bed = landscape.surfaceHeight(pond.x, pond.z);
  return { point, radius, scale, depth: Number.isFinite(bed) ? Math.max(.40, point[1] - bed + .12) : .52 };
}

function buildScenery(
  board: Board, spacing: number, landscape: CanyonLandscape, placements: readonly TileSceneryPlacement[],
  cottage: StartHousePlacement | null, statue: Site | undefined,
) {
  const land: BufferGeometry[] = [], lights: BufferGeometry[] = [];
  const clearTrack = createBoardClearance(board, spacing);
  const occupied: Site[] = statue ? [statue] : [];
  if (cottage) occupied.push({ point: cottage.position, radius: .79 });
  const finish = board.nodes.find((node) => node.id === board.finishNodeId);
  if (finish) occupied.push({ point: [finish.x * spacing + .36, 0, finish.y * spacing + .46], radius: .93 });
  const outline = landscape.outline;
  const [cx, cz] = outline.reduce(([x, z], [px, , pz]) => [x + px / outline.length, z + pz / outline.length], [0, 0]);
  const seed = board.seed ?? 0;

  function add(shape: BufferGeometry, point: Point, color: string, yaw = 0, batch = land) {
    const mesh = shape.index ? shape.toNonIndexed() : shape;
    if (mesh !== shape) shape.dispose();
    mesh.deleteAttribute('uv');
    mesh.rotateY(yaw).translate(...point);
    const tint = new Color(color);
    const count = mesh.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const shade = .88 + .22 * random(Math.floor(i / 3) + point[0] * 11 + point[2] * 21);
      colors.set([tint.r * shade, tint.g * shade, tint.b * shade], i * 3);
    }
    mesh.setAttribute('color', new Float32BufferAttribute(colors, 3));
    batch.push(mesh);
  }

  function reserve(x: number, z: number, radius: number, margin: number, slope = .49): Point | undefined {
    if (clearTrack(x, z) < radius + margin
      || occupied.some(({ point, radius: r }) => Math.hypot(x - point[0], z - point[2]) < radius + r + .10)
      || placements.some(({ position, radius: r }) => Math.hypot(x - position[0], z - position[2]) < radius + r + .10)) return;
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
    const [x, , z] = outline[index % outline.length];
    return [cx + (x - cx) * inset, cz + (z - cz) * inset] as const;
  }

  function limb(from: Point, to: Point, width: number, color: string) {
    const start = new Vector3(...from), end = new Vector3(...to), axis = end.clone().sub(start);
    const height = axis.length();
    const center = start.lerp(end, .5);
    add(new CylinderGeometry(width * .68, width, height, 6).applyQuaternion(new Quaternion().setFromUnitVectors(up, axis.normalize())),
      [center.x, center.y, center.z], color);
  }

  function tree([x, y, z]: Point, scale: number, key: number, blossoms: boolean) {
    const lean = (random(key * 13) - .5) * .49 * scale;
    const sway = (random(key * 8) - .5) * .32 * scale;
    const bend: Point = [x + lean, y + .46 * scale, z + sway];
    const crown: Point = [x + lean * .48, y + .96 * scale, z + sway * 1.35];
    limb([x, y - .02, z], [x - lean * .36, y + .21 * scale, z], .115 * scale, wood[1]);
    limb([x - lean * .36, y + .21 * scale, z], bend, .087 * scale, wood[0]);
    limb(bend, crown, .061 * scale, wood[2]);
    const heads: Point[] = [crown];
    for (let i = 0; i < 4; i++) {
      const a = key + i * 2.27, dx = Math.cos(a) * scale, dz = Math.sin(a) * scale;
      limb([x, y + .07 * scale, z], [x + dx * .24, y + .025, z + dz * .23], .052 * scale, wood[i % 3]);
      const joint: Point = [bend[0] + dx * .20, bend[1] + (.04 + i * .07) * scale, bend[2] + dz * .19];
      const tip: Point = [bend[0] + dx * .43, joint[1] + (.09 + .04 * (i % 2)) * scale, bend[2] + dz * .38];
      limb(bend, joint, .045 * scale, wood[0]);
      limb(joint, tip, .033 * scale, wood[1]);
      heads.push(tip);
    }
    for (const [i, [hx, hy, hz]] of heads.entries()) {
      const size = (.29 + .08 * random(key * 6 + i)) * scale;
      const tones = blossoms ? petals : needles;
      add(new IcosahedronGeometry(size, 1).scale(1.17, blossoms ? .63 : .29, .84), [hx, hy, hz], tones[0], i);
      for (let j = 0; j < 5; j++) {
        const a = j * tau / 5 + key;
        add(new IcosahedronGeometry(size * (.47 + .16 * random(i * 3 + j)), 1).scale(1.22, blossoms ? .83 : .48, .94),
          [hx + Math.cos(a) * size * .48, hy + size * (.14 + .11 * random(j + key)), hz + Math.sin(a) * size * .42],
          tones[(i + j + 1) % tones.length], a);
      }
    }
  }

  function rockCluster([x, y, z]: Point, radius: number, height: number, key: number) {
    for (let i = 0; i < 3; i++) {
      const a = i * 2.37 + key, side = i ? radius * .52 : 0;
      const r = radius * (1 - i * .25), h = height * (1 - i * .26);
      add(new CylinderGeometry(r * .29, r * .70, h, 5).scale(1, 1, .73).rotateZ(.13 * Math.sin(a)),
        [x + Math.cos(a) * side, y + h * .44, z + Math.sin(a) * side], rocks[(key + i) % rocks.length], a);
      add(new IcosahedronGeometry(r * .68, 0).scale(1.13, .33, .82),
        [x + Math.cos(a) * side, y + r * .19, z + Math.sin(a) * side], moss[(key + i) % moss.length], a);
    }
  }

  function lantern([x, y, z]: Point, scale: number) {
    add(new CylinderGeometry(.11 * scale, .17 * scale, .09 * scale, 6), [x, y + .055 * scale, z], rocks[2]);
    add(new CylinderGeometry(.055 * scale, .082 * scale, .32 * scale, 6), [x, y + .20 * scale, z], rocks[0]);
    add(new CylinderGeometry(.093 * scale, .11 * scale, .055 * scale, 6), [x, y + .375 * scale, z], '#8a7252');
    add(new BoxGeometry(.12 * scale, .15 * scale, .12 * scale), [x, y + .46 * scale, z], '#ffcd77', .4, lights);
    add(new ConeGeometry(.16 * scale, .12 * scale, 4), [x, y + .56 * scale, z], '#3d6561', Math.PI / 4);
  }

  function pagoda([x, y, z]: Point, scale: number, tiers: number) {
    add(new CylinderGeometry(.57 * scale, .63 * scale, .25 * scale, 8), [x, y + .10 * scale, z], rocks[2]);
    for (let tier = 0; tier < tiers; tier++) {
      const width = scale * (1 - tier * .22), base = y + scale * (.22 + tier * .44);
      add(new BoxGeometry(width * .69, scale * .36, width * .63), [x, base + scale * .16, z], '#d7c399');
      for (const px of [-.32, .32]) for (const pz of [-.29, .29]) {
        add(new BoxGeometry(width * .095, scale * .37, width * .095), [x + px * width, base + scale * .18, z + pz * width], '#834b35');
      }
      add(new BoxGeometry(width * .115, scale * .17, .017), [x, base + scale * .18, z - width * .323], '#eecb82', 0, lights);
      const eave = base + scale * .34;
      add(new CylinderGeometry(width * .74, width * .79, scale * .052, 4), [x, eave, z], '#d2a457', Math.PI / 4);
      add(new CylinderGeometry(width * .61, width * .80, scale * .14, 4), [x, eave + scale * .065, z], '#1b575b', Math.PI / 4);
      add(new CylinderGeometry(width * .23, width * .61, scale * .17, 4), [x, eave + scale * .211, z], '#327a72', Math.PI / 4);
      add(new IcosahedronGeometry(width * .085, 0), [x, eave + scale * .33, z], '#d3a653');
    }
    for (let i = 0; i < 3; i++) {
      add(new BoxGeometry(.45 * scale, .055 * scale, .22 * scale), [x, y + (.075 + i * .055) * scale, z - (.68 - i * .095) * scale], rocks[1]);
    }
  }

  /** Weeping willow: short leaning trunk, a soft crown and curtains of hanging strands. */
  function willowTree([x, y, z]: Point, scale: number, key: number) {
    const lean = (random(key * 3) - .5) * .25 * scale;
    const top: Point = [x + lean, y + .6 * scale, z];
    limb([x, y, z], top, .07 * scale, wood[0]);
    const crown = .3 * scale;
    add(new IcosahedronGeometry(crown, 1).scale(1.2, .7, 1.2), [top[0], top[1] + crown * .25, top[2]], pick(willow, key), key);
    for (let i = 0; i < 14; i++) {
      const a = key + i * tau / 14, d = crown * (.75 + .3 * random(key + i));
      const len = (.35 + .25 * random(key * 5 + i)) * scale;
      add(new ConeGeometry(.045 * scale, len, 4).rotateX(Math.PI).rotateZ((random(i + key) - .5) * .2),
        [top[0] + Math.cos(a) * d, top[1] + crown * .1 - len / 2, top[2] + Math.sin(a) * d], pick(willow, key + i), a);
    }
  }

  // Grey boulders and mossy ledges dress every plateau riser.
  {
    const xs = outline.map(([x]) => x), zs = outline.map(([, , z]) => z);
    for (let x = Math.min(...xs); x < Math.max(...xs); x += .42) for (let z = Math.min(...zs); z < Math.max(...zs); z += .42) {
      const jx = x + (random(x * 13 + z * 7) - .5) * .14, jz = z + (random(x * 5 + z * 17) - .5) * .14;
      if (!landscape.isDry(jx, jz) || clearTrack(jx, jz) < .42) continue;
      if (occupied.some(({ point, radius }) => Math.hypot(jx - point[0], jz - point[2]) < radius + .05)) continue;
      const h = landscape.surfaceHeight(jx, jz);
      let low = h, high = h;
      for (let k = 0; k < 6; k++) {
        const a = k * tau / 6, ph = landscape.surfaceHeight(jx + Math.cos(a) * .3, jz + Math.sin(a) * .3);
        if (Number.isFinite(ph)) { low = Math.min(low, ph); high = Math.max(high, ph); }
      }
      if (high - low < .5) continue;
      const key = Math.floor(x * 31 + z * 57), r = .13 + .1 * random(key);
      if (random(key * 13) > .55) continue;
      add(new IcosahedronGeometry(r, 0).scale(1.2, .9 + .5 * random(key * 3), 1), [jx, h - r * .2, jz], pick(stones, key), key);
      if (random(key * 7) > .45) add(new IcosahedronGeometry(r * .75, 1).scale(1.3, .25, 1.2), [jx, h + r * .55, jz], pick(moss, key), key);
      if (random(key * 11) > .8) add(new ConeGeometry(.03, .14, 3), [jx + r * .6, h + .05, jz], pick(moss, key + 1), key);
    }
  }

  // Stepping stones across the shallow upper streams.
  for (const spill of landscape.spillways) {
    for (let i = 3; i < spill.rimIndex - 3; i += 9) {
      const [ax, az] = spill.points[i], [bx, bz] = spill.points[i + 1];
      const len = Math.hypot(bx - ax, bz - az) || 1, sx = -(bz - az) / len, sz = (bx - ax) / len;
      if (clearTrack(ax, az) < .55) continue;
      for (let k = -2; k <= 2; k++) {
        const px = ax + sx * k * spill.width * .42, pz = az + sz * k * spill.width * .42;
        add(new CylinderGeometry(.08, .095, .06, 7).scale(1.2, 1, 1), [px, spill.y[i] + .02, pz], pick(stones, i + k), i + k);
      }
    }
  }

  // Put larger tree and pagoda silhouettes on the far and side edges.
  let halls = 0;
  for (const sector of [7, 15, 25, 1, 9, 23, 29, 55]) {
    for (const inset of [.72, .79, .87]) {
      const [x, z] = rim(sector, inset);
      const size = halls === 0 ? .76 : .62;
      const site = reserve(x, z, size, .50);
      if (!site) continue;
      pagoda(site, size * 1.03, halls === 0 ? 3 : 1);
      halls++;
      break;
    }
    if (halls === 2) break;
  }

  // Reserve a few signature trees before filling gaps, so blossoms read on the overview.
  for (const [i, sector] of [36, 11, 54, 28, 46, 18, 1, 60, 40, 23, 31, 56, 7, 50].entries()) {
    const blossom = i < 3 || i === 7;
    const size = (blossom ? .88 : .99) * (sector >= 32 && sector < 56 ? .87 : 1);
    outer: for (const inset of [.88, .81, .94, .75, .66]) {
      for (const step of [0, 1, -1, 2, -2]) {
        const [x, z] = rim(sector + step + outline.length, inset);
        const site = reserve(x, z, size * .56, .27, .54);
        if (!site) continue;
        tree(site, size, 290 + i, blossom);
        break outer;
      }
    }
  }

  for (let i = 0; i < 92; i++) {
    const angle = Math.floor(i * 21.35) % outline.length;
    const rear = angle < outline.length / 2;
    const [x, z] = rim(angle, .44 + .48 * random(seed + i * 71));
    const size = (.62 + .31 * random(i * 37 + seed)) * (rear ? 1 : .84);
    const site = reserve(x, z, size * .68, .30);
    if (site) {
      if (i % 5 === 3) willowTree(site, size * 1.05, i);
      else tree(site, size, i, i % 6 === 2);
    }
  }

  for (const [i, sector] of [36, 40, 43, 47, 51, 55, 29, 21].entries()) {
    for (const inset of [.79, .86, .92, .69]) {
      const [x, z] = rim(sector, inset);
      const site = reserve(x, z, .36, .29);
      if (!site) continue;
      rockCluster(site, .39, .62 + .23 * random(i + seed), 501 + i);
      break;
    }
  }

  for (let i = 0; i < outline.length; i += 2) {
    if (i % 9 < 3) continue;
    const a = rim(i, .956), b = rim(i + 1, .956);
    const x = (a[0] + b[0]) * .5, z = (a[1] + b[1]) * .5;
    const length = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const site = reserve(x, z, length * .49, .15, .39);
    if (!site) continue;
    const y = site[1];
    for (const [px, pz] of [a, b]) {
      add(new BoxGeometry(.073, .35, .073), [px, y + .17, pz], '#6f5437', .3);
      add(new ConeGeometry(.062, .09, 4), [px, y + .38, pz], '#ae8e55', Math.PI / 4);
    }
    for (const high of [.12, .26]) limb([a[0], y + high, a[1]], [b[0], y + high, b[1]], .036, '#906f45');
  }

  for (let i = 0; i < 248; i++) {
    const angle = Math.floor(random(i * 67 + seed) * outline.length);
    const [x, z] = rim(angle, .14 + .82 * random(i * 97 + seed));
    const size = .12 + .15 * random(i * 37 + seed);
    const tall = i % 4 === 0;
    const beacon = i % 9 === 1;
    const site = reserve(x, z, tall ? size * 1.12 : size, tall || beacon ? .38 : .20);
    if (!site) continue;
    if (beacon) {
      lantern(site, .80 + .25 * random(i * 19));
    } else if (tall) {
      rockCluster(site, size * 1.10, size * (angle < outline.length / 2 ? 2.8 : 2.05), i);
    } else {
      const [px, y, pz] = site;
      for (let j = 0; j < 5; j++) {
        const tilt = j * .13 - .27, blade = .10 + random(i * 5 + j) * .125;
        add(new ConeGeometry(.033, blade, 3).rotateZ(tilt), [px + tilt * size, y + blade * .53, pz + (random(j + i) - .5) * size],
          moss[(j + i) % moss.length], i + j * 1.26);
      }
      if (i % 3 === 0) add(new IcosahedronGeometry(.043, 0), [px + .06, y + .15, pz], petals[i % petals.length], i);
    }
  }

  for (const [index, basin] of landscape.basins.entries()) for (let i = 0; i < 9; i++) {
    const a = i * 2.39 + index, distance = basin.radius * (.28 + .47 * random(i * 43 + index * 5));
    const x = basin.x + Math.cos(a) * distance, z = basin.z + Math.sin(a) * distance;
    if (occupied.some(({ point, radius }) => Math.hypot(x - point[0], z - point[2]) < radius + .13)
      || clearTrack(x, z) < .48 || landscape.surfaceHeight(x, z) >= basin.waterY - .025) continue;
    const y = basin.waterY + .035;
    const size = .11 + .095 * random(i * 29 + index);
    add(new CylinderGeometry(size, size * .91, .025, 8, 1, false, a, tau - .67).scale(1.06, 1, .91),
      [x, y, z], moss[(index + i) % moss.length], a);
    if ((i + index) % 3 !== 0) continue;
    for (let j = 0; j < 6; j++) {
      const angle = j * tau / 6 + a, petal = new IcosahedronGeometry(.09, 0).scale(.54, .83, .42).rotateZ(.62);
      add(petal, [x + Math.cos(angle) * .057, y + .071, z + Math.sin(angle) * .057], petals[j % petals.length], -angle);
    }
    add(new IcosahedronGeometry(.036, 0), [x, y + .123, z], '#f5d077');
  }

  if (statue) {
    const [x, y, z] = statue.point;
    const radius = statue.radius;
    for (const angle of [-2.55, -.70, .48, 2.22]) {
      const px = x + Math.cos(angle) * radius * .82, pz = z + Math.sin(angle) * radius * .82;
      lantern([px, y + .025, pz], Math.min(1.13, radius * .82));
    }
    for (let i = 0; i < 4; i++) {
      add(new BoxGeometry(radius * .65, radius * .057, radius * .16),
        [x, y - i * radius * .057, z - radius * (.71 + .103 * i)], rocks[i % rocks.length]);
    }
  }

  const merge = (pieces: BufferGeometry[]) => {
    const result = pieces.length ? mergeGeometries(pieces) : null;
    pieces.forEach((piece) => piece.dispose());
    return result;
  };
  return { gardens: merge(land), lanterns: merge(lights) };
}

export function DragonScenery({ board, spacing, landscape, placements, cottage }: {
  board: Board; spacing: number; landscape: CanyonLandscape; placements: readonly TileSceneryPlacement[]; cottage: StartHousePlacement | null;
}) {
  const statue = useMemo(() => findStatue(board, spacing, landscape), [board, spacing, landscape]);
  const { gardens, lanterns } = useMemo(() => buildScenery(board, spacing, landscape, placements, cottage, statue),
    [board, spacing, landscape, placements, cottage, statue]);
  useEffect(() => () => { gardens?.dispose(); lanterns?.dispose(); }, [gardens, lanterns]);
  return <>
    {statue && <>
      <mesh name="dragon-lake-shrine-platform" position={[statue.point[0], statue.point[1] - statue.depth * .5, statue.point[2]]} castShadow receiveShadow>
        <cylinderGeometry args={[statue.radius, statue.radius * .94, statue.depth, 8]} />
        <meshStandardMaterial color="#647568" roughness={.85} flatShading />
      </mesh>
      <DragonLandmark position={statue.point} scale={statue.scale} />
      <pointLight position={[statue.point[0], statue.point[1] + .60, statue.point[2] - .80]} color="#ffc57b" intensity={2.3} distance={3.0} />
    </>}
    {gardens && <mesh name="dragon-gardens" geometry={gardens} castShadow receiveShadow>
      <meshStandardMaterial vertexColors flatShading roughness={.93} />
    </mesh>}
    {lanterns && <mesh name="dragon-lanterns" geometry={lanterns}>
      <meshBasicMaterial vertexColors toneMapped={false} />
    </mesh>}
  </>;
}
