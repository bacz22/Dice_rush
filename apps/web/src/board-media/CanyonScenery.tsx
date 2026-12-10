import { useEffect, useMemo } from 'react';
import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, IcosahedronGeometry, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Board } from '@dice-rush/shared-types';
import type { CanyonLandscape } from './CanyonIsland';
import { createBoardClearance } from './forest-world';
import type { TileSceneryPlacement } from './tile-scenery';

type Point = readonly [number, number, number];
type Landmark = { x: number; y: number; z: number; radius: number; height: number };
const up = new Vector3(0, 1, 0);
const tau = 2 * Math.PI;
const stone = ['#8b452e', '#b36135', '#db914b', '#ad5831', '#e8a257', '#f6c27a'];

function noise(seed: number) {
  const wave = Math.sin(seed * 29.731 + 1.7) * 43758.55;
  return wave - Math.floor(wave);
}

function buildScenery(board: Board, spacing: number, landscape: CanyonLandscape, placements: readonly TileSceneryPlacement[]) {
  const pieces: BufferGeometry[] = [];
  const clearTrack = createBoardClearance(board, spacing);
  const placed: Landmark[] = [];
  const centerX = landscape.outline.reduce((sum, p) => sum + p[0], 0) / landscape.outline.length;
  const centerZ = landscape.outline.reduce((sum, p) => sum + p[2], 0) / landscape.outline.length;

  function add(shape: BufferGeometry, [x, y, z]: Point, color: string, yaw = 0, variation = .035) {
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
    pieces.push(mesh);
  }

  function reserve(x: number, z: number, radius: number, height: number) {
    if (clearTrack(x, z) < radius + .79
      || placements.some(({ position, radius: otherRadius }) => Math.hypot(x - position[0], z - position[2]) < radius + otherRadius + .1)
      || placed.some((p) => Math.hypot(p.x - x, p.z - z) < p.radius + radius + .09)) return undefined;
    const offsets = [[0, 0], [radius, 0], [-radius, 0], [0, radius], [0, -radius]];
    if (offsets.some(([dx, dz]) => !landscape.isDry(x + dx, z + dz))) return undefined;
    const heights = offsets.map(([dx, dz]) => landscape.surfaceHeight(x + dx, z + dz));
    if (Math.max(...heights) - Math.min(...heights) > .46) return undefined;
    const point = { x, y: heights[0] - .075, z, radius, height };
    placed.push(point);
    return point;
  }

  const count = landscape.outline.length;
  function atRim(index: number, inset: number) {
    const [x, , z] = landscape.outline[index % count];
    return [centerX + (x - centerX) * inset, centerZ + (z - centerZ) * inset] as const;
  }

  function spire({ x, y, z, radius, height }: Landmark, key: number) {
    const sides = 6 + key % 3;
    const shape = [[.91, 0], [1, .17], [.82, .37], [.67, .52], [.49, .69], [.32, .83], [.09, 1]];
    const slope = .20 * radius * (noise(key * 39) - .5);
    for (let i = 0; i < shape.length - 1; i++) {
      const [bot, start] = shape[i], [top, end] = shape[i + 1];
      const tall = end - start;
      const lean = slope * (start + end);
      add(new CylinderGeometry(top * radius, bot * radius, height * tall + .017, sides).scale(1, 1, .82 + noise(key) * .29),
        [x + lean, y + height * (start + tall / 2), z], stone[i], key * .58, .088);
    }
  }

  for (const [i, angleStep] of [1, 4, 6, 8, 11, 14, 16, 19, 22, 26, 30, 34, 37, 40, 43, 46].entries()) {
    const step = Math.round(angleStep * count / 48);
    const height = (angleStep < 17 ? 1.89 : 1.16) * (.72 + .36 * noise(i * 81));
    for (let band = 0; band < 3; band++) {
      const [x, z] = atRim(step + band, [.81, .89, .70][band] + .035 * noise(i * 13 + band));
      const size = [1, .63, .51][band];
      const rock = reserve(x, z, (.40 + .11 * noise(i * 19 + band)) * size, height * size);
      if (rock) spire(rock, i * 2 + band);
    }
  }

  function twig(from: Point, to: Point, width: number, tint: string) {
    const a = new Vector3(...from), b = new Vector3(...to), axis = b.clone().sub(a);
    const span = axis.length();
    const pose = new Quaternion().setFromUnitVectors(up, axis.normalize());
    const center = a.lerp(b, .5);
    add(new CylinderGeometry(width * .69, width, span, 6).applyQuaternion(pose),
      [center.x, center.y, center.z], tint);
  }

  for (let i = 0; i < 36; i++) {
    const [x, z] = atRim(Math.floor(i * count / 36), .56 + .34 * noise(i * 26));
    const radius = .18 + .065 * noise(i * 40);
    const cactus = i % 4 === 1;
    const h = cactus ? .48 + .29 * noise(i * 11) : .20 + .16 * noise(i * 17);
    const site = reserve(x, z, radius, h);
    if (!site) continue;
    const { y } = site;
    if (cactus) {
      twig([x, y, z], [x, y + h, z], .065, '#627b40');
      add(new IcosahedronGeometry(.051, 0), [x, y + h, z], '#90a054');
      for (const side of [-1, 1]) {
        const reach = (side === 1 ? .17 : .13) * h / .62;
        const low = h * (side === 1 ? .40 : .56);
        const elbow: Point = [x + side * reach, y + low + .048, z + side * .052];
        twig([x, y + low, z], elbow, .043, '#526835');
        twig(elbow, [elbow[0], elbow[1] + h * .23, elbow[2]], .038, '#738b43');
      }
    } else if (i % 3 === 2) {
      add(new IcosahedronGeometry(radius, 0).scale(1, .52, .81), [x, y + .12, z], '#b16b43', i);
    } else {
      for (let j = 0; j < 5; j++) {
        const a = j * tau / 5 + i;
        twig([x, y + .04, z], [x + Math.cos(a) * radius, y + h, z + Math.sin(a) * radius], .026, j % 2 ? '#8f8c3e' : '#646f37');
      }
    }
  }

  const start = board.nodes.find(({ id }) => id === board.startNodeId);
  if (start) {
    for (const angle of [-2.4, 2.7, -.75, 1.8, .4, -1.5, 0, 3.1]) {
      const x = start.x * spacing + Math.cos(angle) * 1.64;
      const z = start.y * spacing + Math.sin(angle) * 1.64;
      const camp = reserve(x, z, .61, .78);
      if (!camp) continue;
      const { y } = camp;
      add(new BoxGeometry(.85, .13, .65), [x, y + .082, z], '#9e693d', angle);
      add(new BoxGeometry(.63, .36, .48), [x, y + .30, z], '#d59759', angle);
      add(new CylinderGeometry(0, .55, .29, 4), [x, y + .614, z], '#af5532', angle + Math.PI / 4);
      add(new BoxGeometry(.17, .26, .029), [x - Math.sin(angle) * .251, y + .25, z - Math.cos(angle) * .251], '#663a25', angle);
      break;
    }
  }

  const geometry = pieces.length ? mergeGeometries(pieces) : undefined;
  pieces.forEach((piece) => piece.dispose());
  return geometry;
}

export function CanyonScenery({ board, spacing, landscape, placements }: {
  board: Board; spacing: number; landscape: CanyonLandscape; placements: readonly TileSceneryPlacement[];
}) {
  const geometry = useMemo(() => buildScenery(board, spacing, landscape, placements), [board, spacing, landscape, placements]);
  useEffect(() => () => { geometry?.dispose(); }, [geometry]);
  if (!geometry) return null;
  return <mesh name="canyon-sandstone-scenery" geometry={geometry} castShadow receiveShadow>
    <meshStandardMaterial vertexColors roughness={.89} />
  </mesh>;
}
