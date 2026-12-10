import { useEffect, useLayoutEffect, useMemo, type MutableRefObject } from 'react';
import {
  BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute,
  IcosahedronGeometry, Quaternion, Vector3,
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
const stone = ['#3a2b31', '#463338', '#544040', '#30242a', '#63504a', '#4b3739'];
const bark = ['#302120', '#3b2924', '#50342d'];
const tau = Math.PI * 2;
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

function volcano(radius: number, height: number, key: number) {
  const rock: Batch = { positions: [], colors: [] };
  const heat: Batch = { positions: [], colors: [] };
  const sides = 14;
  const profile = [[1, -.09], [.89, .11], [.71, .34], [.50, .72], [.38, 1.0], [.25, .96], [.20, .74]];
  const contour = profile.map(([size, level], row) => Array.from({ length: sides }, (_, i): Point => {
    const a = i * tau / sides;
    const r = radius * size * (.79 + .33 * noise(key + i * 41) + .17 * noise(i * 7 + row));
    return [Math.cos(a) * r + .07 * radius * level, (level + (noise(key + i * 5) - .5) * .12) * height, Math.sin(a) * r];
  }));
  for (let row = 0; row < contour.length - 1; row++) for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const [a, b] = [contour[row][i], contour[row][j]];
    const [c, d] = [contour[row + 1][i], contour[row + 1][j]];
    const tint = new Color(stone[(row + i * 7) % stone.length]).multiplyScalar(.8 + noise(key + i) * .26);
    face(rock, a, c, b, tint);
    face(rock, b, c, d, tint.clone().multiplyScalar(.82 + .21 * noise(i * 17 + row)));
    if (row > 4 || (i + key) % 4 !== 0) continue;
    // Place the bright cracks on a triangular face, just above the basalt.
    const vein = (u: number, v: number): Point => {
      return [a[0] + (c[0] - a[0]) * u + (b[0] - a[0]) * v + Math.cos(i * tau / sides) * .013,
        a[1] + (c[1] - a[1]) * u + (b[1] - a[1]) * v + .008,
        a[2] + (c[2] - a[2]) * u + (b[2] - a[2]) * v + Math.sin(i * tau / sides) * .013];
    };
    const dark = new Color('#c13913'), bright = new Color(row > 1 ? '#ff9e27' : '#f7661e');
    face(heat, vein(0, .02), vein(0, .23), vein(1, 0), dark);
    face(heat, vein(0, .09), vein(0, .14), vein(1, 0), bright);
  }
  const floor = height * .80;
  for (let i = 0; i < sides; i++) {
    const a = contour[6][i], b = contour[6][(i + 1) % sides];
    const aRim: Point = [a[0] * 1.25, floor, a[2] * 1.25];
    const bRim: Point = [b[0] * 1.25, floor, b[2] * 1.25];
    const aCore: Point = [a[0] * .60, floor + .008, a[2] * .60];
    const bCore: Point = [b[0] * .60, floor + .008, b[2] * .60];
    face(heat, [radius * .07, floor + .013, 0], aCore, bCore, new Color(i % 3 ? '#ffd255' : '#fff493'));
    face(heat, aCore, aRim, bRim, new Color(i % 3 ? '#fd6c0b' : '#ffad22'));
    face(heat, aCore, bRim, bCore, new Color(i % 2 ? '#ea5011' : '#ff9830'));
  }
  return { rock: meshData(rock), heat: meshData(heat) };
}

function scenery(
  board: Board, spacing: number, landscape: CanyonLandscape, placements: readonly TileSceneryPlacement[],
  crater: Site | undefined, cottage: StartHousePlacement | null,
) {
  const rock: BufferGeometry[] = [], glow: BufferGeometry[] = [];
  const clearTrack = createBoardClearance(board, spacing);
  const occupied: Site[] = crater ? [crater] : [];
  if (cottage) occupied.push({ point: cottage.position, radius: .65 });
  const finish = board.nodes.find((node) => node.id === board.finishNodeId);
  if (finish) occupied.push({ point: [finish.x * spacing + .36, 0, finish.y * spacing + .46], radius: .53 });
  const seed = board.seed ?? 0;
  const rim = landscape.outline;
  const [cx, cz] = rim.reduce(([x, z], [px, , pz]) => [x + px / rim.length, z + pz / rim.length], [0, 0]);

  function add(shape: BufferGeometry, point: Point, color: string, yaw = 0, batch = rock) {
    const mesh = shape.index ? shape.toNonIndexed() : shape;
    if (mesh !== shape) shape.dispose();
    mesh.deleteAttribute('uv');
    mesh.rotateY(yaw).translate(...point);
    const tint = new Color(color);
    const count = mesh.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const variation = .87 + .24 * noise(Math.floor(i / 3) + point[0] * 3 + point[2] * 11);
      colors.set([tint.r * variation, tint.g * variation, tint.b * variation], i * 3);
    }
    mesh.setAttribute('color', new Float32BufferAttribute(colors, 3));
    batch.push(mesh);
  }

  function reserve(x: number, z: number, radius: number, margin: number, maxSlope = .43): Point | undefined {
    if (clearTrack(x, z) < radius + margin
      || occupied.some(({ point, radius: r }) => Math.hypot(x - point[0], z - point[2]) < radius + r + .08)
      || placements.some(({ position, radius: r }) => Math.hypot(x - position[0], z - position[2]) < radius + r + .1)) return;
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
    const [x, , z] = rim[index % rim.length];
    return [cx + (x - cx) * inset, cz + (z - cz) * inset] as const;
  }

  function basalt([x, y, z]: Point, radius: number, height: number, index: number) {
    const sides = 5 + index % 2, yaw = index * .83;
    const tip = (noise(index * 29) - .5) * .17;
    add(new CylinderGeometry(radius * .83, radius, height * .67, sides).scale(1, 1, .79),
      [x, y + height * .32, z], stone[(index + 1) % stone.length], yaw);
    add(new CylinderGeometry(radius * .61, radius * .83, height * .37, sides).scale(1, 1, .79),
      [x + tip * radius, y + height * .81, z], stone[(index + 4) % stone.length], yaw + .14);
  }

  function limb(from: Point, to: Point, width: number, tint: string) {
    const end = new Vector3(...to), start = new Vector3(...from), axis = end.clone().sub(start);
    const height = axis.length();
    const center = start.lerp(end, .5);
    add(new CylinderGeometry(width * .55, width, height, 5).applyQuaternion(new Quaternion().setFromUnitVectors(up, axis.normalize())),
      [center.x, center.y, center.z], tint);
  }

  function tree([x, y, z]: Point, scale: number, key: number) {
    const fork: Point = [x + .09 * scale, y + .43 * scale, z - .04 * scale];
    const top: Point = [x - .04 * scale, y + .83 * scale, z + .095 * scale];
    limb([x, y, z], fork, .081 * scale, bark[1]);
    limb(fork, top, .055 * scale, bark[0]);
    for (let i = 0; i < 4; i++) {
      const a = key + i * 2.43, dx = Math.cos(a) * scale, dz = Math.sin(a) * scale;
      const root: Point = [x + dx * .22, y + .026, z + dz * .22];
      const elbow: Point = [fork[0] + dx * .18, fork[1] + (.12 + .05 * i) * scale, fork[2] + dz * .18];
      const tip: Point = [elbow[0] + dx * .13, elbow[1] + .20 * scale, elbow[2] + dz * .11];
      limb([x, y + .07, z], root, .035 * scale, bark[1]);
      limb(i === 3 ? top : fork, elbow, .032 * scale, bark[i % bark.length]);
      limb(elbow, tip, .019 * scale, bark[0]);
      limb(elbow, [elbow[0] + dz * .14, elbow[1] + .12 * scale, elbow[2] - dx * .12], .012 * scale, bark[1]);
    }
  }

  // Taller vents sit across the far rim, where they don't obscure the path.
  for (const [index, sector] of [3, 11, 17, 25, 59].entries()) {
    const [x, z] = rimPoint(sector, index < 3 ? .83 : .88);
    const radius = .57 + .26 * noise(seed + index * 23);
    const vent = reserve(x, z, radius, .63);
    if (!vent) continue;
    const { rock: shell, heat } = volcano(radius, radius * (index === 4 ? .9 : 1.38), index * 9);
    rock.push(shell.translate(...vent));
    glow.push(heat.translate(...vent));
  }

  for (let i = 0; i < rim.length; i++) {
    const back = i < rim.length * .5;
    const [x, z] = rimPoint(i, .81 + .14 * noise(seed + i * 5));
    const radius = .13 + .32 * noise(seed + i * 17);
    const point = reserve(x, z, radius, .43);
    if (point) basalt(point, radius, radius * (back ? 2.7 : 1.4), i);

    // Dark vertical columns continue the cliff silhouette below its upper lip.
    const [rx, ry, rz] = rim[i];
    if (!(i % 2) && landscape.scourAt(rx, rz) < .15) {
      const height = 1.2 + noise(i * 6 + seed) * 1.25;
      const outside: Point = [rx + (cx - rx) * .012, ry - height - .09, rz + (cz - rz) * .012];
      basalt(outside, .19 + .19 * noise(i * 31), height, i);
    }
  }

  for (let i = 0; i < 220; i++) {
    const [x, z] = rimPoint(Math.floor(noise(i * 93 + seed) * rim.length), .21 + .72 * noise(i * 71 + seed));
    const size = .13 + noise(i * 103 + seed) * .14;
    const treeSite = i % 9 === 0;
    const fire = i % 19 === 0 && !treeSite;
    const point = reserve(x, z, treeSite ? size * 1.65 : size, treeSite ? .40 : .29);
    if (!point) continue;
    const [px, y, pz] = point;
    if (treeSite) {
      tree(point, size * 3.5, i);
    } else if (fire) {
      for (let j = 0; j < 5; j++) {
        add(new IcosahedronGeometry(.055).scale(1, .68, .94),
          [px + Math.cos(j * tau / 5) * .117, y + .085, pz + Math.sin(j * tau / 5) * .117], stone[j]);
      }
      add(new IcosahedronGeometry(.136).scale(.64, 1.65, .65), [px, y + .218, pz], '#ff6b19', i, glow);
      add(new IcosahedronGeometry(.073).scale(.68, 1.38, .76), [px, y + .18, pz - .035], '#ffd568', i, glow);
    } else {
      const slab = new IcosahedronGeometry(size).scale(1.22, .37, .76);
      add(slab, [px, y + size * .33, pz], stone[i % stone.length], i * .51);
    }
  }

  function merge(pieces: BufferGeometry[]) {
    const result = pieces.length ? mergeGeometries(pieces) : null;
    pieces.forEach((piece) => piece.dispose());
    return result;
  }
  return { basalt: merge(rock), vents: merge(glow) };
}

export function EmberScenery({ board, spacing, landscape, placements, cottage, vent }: {
  board: Board; spacing: number; landscape: CanyonLandscape; placements: readonly TileSceneryPlacement[];
  cottage: StartHousePlacement | null; vent: MutableRefObject<AtmospherePoint | null>;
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
  const { basalt, vents } = useMemo(() => scenery(board, spacing, landscape, placements, crater, cottage),
    [board, spacing, landscape, placements, crater, cottage]);
  useLayoutEffect(() => {
    vent.current = crater ? [crater.point[0], crater.point[1] + crater.height * .87, crater.point[2]] : null;
    return () => { vent.current = null; };
  }, [crater, vent]);
  useEffect(() => () => { crater?.rock.dispose(); crater?.heat.dispose(); }, [crater]);
  useEffect(() => () => { basalt?.dispose(); vents?.dispose(); }, [basalt, vents]);
  return <>
    {crater && <group name="ember-main-crater" position={crater.point}>
      <mesh geometry={crater.rock} castShadow receiveShadow>
        <meshStandardMaterial vertexColors side={DoubleSide} roughness={.95} />
      </mesh>
      <mesh geometry={crater.heat}><meshBasicMaterial vertexColors side={DoubleSide} toneMapped={false} /></mesh>
      <pointLight position={[0, crater.height + .12, 0]} color="#fb6a2d" intensity={2.7} distance={3.1} />
    </group>}
    {basalt && <mesh name="ember-basalts" geometry={basalt} castShadow receiveShadow>
      <meshStandardMaterial vertexColors side={DoubleSide} roughness={.96} flatShading />
    </mesh>}
    {vents && <mesh name="ember-glowing-vents" geometry={vents}><meshBasicMaterial vertexColors side={DoubleSide} toneMapped={false} /></mesh>}
  </>;
}
