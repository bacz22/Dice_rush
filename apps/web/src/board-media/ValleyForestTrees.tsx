import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { BufferGeometry, Color, CylinderGeometry, DodecahedronGeometry, Float32BufferAttribute,
  InstancedMesh, Object3D, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Board } from '@dice-rush/shared-types';
import { createBoardClearance, forestIslandOrganic, forestMeadowElevation, sampleRiverCenter,
  type resolveForestLivingAssets, type SwayTreeSite } from './forest-world';
import { resolveStartHousePlacement } from './StartHouseLandmark';
import { resolveValleyHighScenery } from './valley-high-scenery';

type Kind = SwayTreeSite['kind'];
type Point = readonly [number, number, number];
type ForestAssets = ReturnType<typeof resolveForestLivingAssets>;
const tau = Math.PI * 2;

function noise(seed: number) {
  const value = Math.sin(seed * 12.9898 + 8.1) * 43758.5453;
  return value - Math.floor(value);
}

function tintGeometry(geometry: BufferGeometry, bottom: string, top: string, height: number, seed: number) {
  const positions = geometry.getAttribute('position');
  const shade = new Color(bottom), light = new Color(top), color = new Color();
  const colors = new Float32Array(positions.count * 3);
  for (let index = 0; index < positions.count; index++) {
    const level = Math.min(1, Math.max(0, positions.getY(index) / height));
    color.copy(shade).lerp(light, level).multiplyScalar(.88 + .23 * noise(seed + index * .37));
    color.toArray(colors, index * 3);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return geometry;
}

function branch(from: Point, to: Point, start: number, tip: number, seed: number) {
  const base = new Vector3(...from);
  const end = new Vector3(...to);
  const direction = end.clone().sub(base);
  const piece = new CylinderGeometry(tip, start, direction.length(), 6);
  const geometry = piece.toNonIndexed();
  piece.dispose();
  tintGeometry(geometry, '#4a392a', '#967649', direction.length() / 2, seed);
  const transform = new Object3D();
  transform.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize());
  transform.position.copy(base).lerp(end, .5);
  transform.updateMatrix();
  return geometry.applyMatrix4(transform.matrix);
}

function needles(radius: number, height: number, seed: number, gold: boolean) {
  const profile = [[.42, 0], [1, .10], [.73, .35], [.37, .67], [.04, 1]];
  const segments = 12;
  const positions: number[] = [], indices: number[] = [];
  profile.forEach(([width, level], ring) => {
    for (let index = 0; index < segments; index++) {
      const angle = index * tau / segments;
      const size = radius * width * (.84 + .24 * noise(seed + index * 13));
      const droop = ring < 3 ? radius * (index % 2 === 0 ? -.13 : .04) * (1 - level) : 0;
      positions.push(Math.cos(angle) * size, level * height + droop, Math.sin(angle) * size);
      if (ring === 0) continue;
      const below = (ring - 1) * segments + index;
      const next = (ring - 1) * segments + (index + 1) % segments;
      indices.push(below, below + segments, next, next, below + segments, next + segments);
    }
  });
  const piece = new BufferGeometry();
  piece.setAttribute('position', new Float32BufferAttribute(positions, 3));
  piece.setIndex(indices);
  piece.computeVertexNormals();
  tintGeometry(piece, gold ? '#525d29' : '#224c31', gold ? '#a7af50' : '#74a352', height, seed);
  const geometry = piece.toNonIndexed();
  piece.dispose();
  return geometry;
}

function treeGeometry(kind: Kind) {
  const broadleaf = kind === 'puff';
  const parts = [branch([0, -.05, 0], [.08, broadleaf ? 1.04 : 1.78, -.04], .092, .027, 1)];
  for (let root = 0; root < 3; root++) {
    const angle = root * tau / 3 + .5;
    parts.push(branch([0, .13, 0], [Math.cos(angle) * .24, -.04, Math.sin(angle) * .24], .055, .012, root + 4));
  }
  if (broadleaf) {
    for (let lobe = 0; lobe < 13; lobe++) {
      const angle = lobe * 2.39996;
      const radius = lobe < 8 ? .28 + noise(lobe * 19) * .19 : .16 + noise(lobe * 23) * .13;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const y = lobe < 8 ? .77 + noise(lobe * 13 + 3) * .36 : 1.15 + noise(lobe * 17 + 5) * .31;
      if (lobe < 7) parts.push(branch([.035, .53 + lobe * .04, -.025], [x, y, z], .037, .013, lobe + 11));
      const size = .23 + noise(lobe * 9 + 1) * .105;
      const leaf = new DodecahedronGeometry(1, 1);
      tintGeometry(leaf, lobe % 4 === 0 ? '#395f2f' : '#4e7737', lobe % 4 === 0 ? '#99ac4e' : '#86ad53', .9, lobe * 7);
      leaf.rotateY(angle).scale(size * 1.18, size * .81, size).translate(x, y, z);
      parts.push(leaf);
    }
  } else {
    const radii = [.43, .46, .36, .31, .23, .16, .095];
    radii.forEach((radius, layer) => {
      const geometry = needles(radius, .46 - layer * .035, layer * 17 + 6, kind === 'goldPine');
      geometry.rotateY(layer * .86).translate(layer * .011, .33 + layer * .246, -.022 * (layer % 3));
      parts.push(geometry);
    });
  }
  parts.forEach((part) => part.deleteAttribute('uv'));
  const geometry = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return geometry;
}

function groveSites(board: Board, spacing: number, lift: (x: number, z: number) => number, assets: ForestAssets, passageId?: string) {
  const { bounds, swayTrees, waterfalls } = assets;
  const clearance = createBoardClearance(board, spacing);
  const startHouse = resolveStartHousePlacement(board, spacing, lift);
  const monuments = resolveValleyHighScenery(board, spacing, lift, passageId);
  const camp = [...monuments.cottages, ...(monuments.cave ? [monuments.cave] : [])];
  const gate = board.nodes.find(({ id }) => id === passageId);
  const river = waterfalls.flatMap((water) => Array.from({ length: 14 }, (_, i) => sampleRiverCenter(water, i / 13)));
  const grove = [...swayTrees];
  const overlap = (x: number, z: number, site: { x: number; z: number }, radius: number) =>
    Math.hypot(x - site.x, z - site.z) < radius;
  for (const [index, parent] of swayTrees.entries()) {
    if (grove.length >= swayTrees.length + 17) break;
    for (let attempt = 0; attempt < 3; attempt++) {
      const angle = (index * .62 + attempt * 2.39996) % tau;
      const distance = .66 + noise(index * 5 + attempt) * .63;
      const x = parent.x + Math.cos(angle) * distance;
      const z = parent.z + Math.sin(angle) * distance;
      const nx = (x - bounds.mx) / bounds.islandWide, nz = (z - bounds.mz) / bounds.islandTall;
      if (Math.hypot(nx, nz) > forestIslandOrganic(Math.atan2(nz, nx)) * .93 || clearance(x, z) < 1.04) continue;
      if (grove.some((tree) => overlap(x, z, tree, .62)) || camp.some((site) => overlap(x, z, site, 1.16))) continue;
      if (gate && Math.hypot(x - gate.x * spacing, z - gate.y * spacing) < 2.6) continue;
      if (startHouse && Math.hypot(x - startHouse.position[0], z - startHouse.position[2]) < 1.42) continue;
      if (waterfalls.some((water) => Math.hypot(x - water.poolX, z - water.poolZ) < 1.65) ||
        river.some(([rx, rz]) => Math.hypot(x - rx, z - rz) < .76)) continue;
      const y = forestMeadowElevation(x, z, bounds, lift, clearance, waterfalls, startHouse);
      grove.push({ x, y, z, yaw: angle, kind: index % 3 === 0 ? 'pine' : 'puff',
        scale: .44 + noise(index * 31) * .27, phase: parent.phase + attempt * .88 });
      break;
    }
  }
  return grove.flatMap((tree) => {
    // A canopy can cover the track in the overhead view even when its trunk clears it.
    const broadleaf = tree.kind === 'puff';
    for (const factor of [1, .76, .54]) {
      const scale = tree.scale * factor;
      const clearView = (broadleaf ? [.87, 1.35, 1.72] : [.48, 1.06, 1.87]).every((level, index) => {
        const raised = level * scale;
        const x = tree.x + raised * (11.6 / 14.6), z = tree.z + raised * (14.8 / 14.6);
        const canopy = (broadleaf ? [.64, .62, .27] : [.43, .36, .16])[index] * scale;
        return clearance(x, z) > .27 + canopy;
      });
      if (clearView) return [{ ...tree, scale }];
    }
    return [];
  });
}

function TreeStand({ kind, trees, animate }: { kind: Kind; trees: SwayTreeSite[]; animate: boolean }) {
  const geometry = useMemo(() => treeGeometry(kind), [kind]);
  const mesh = useRef<InstancedMesh>(null);
  const time = useRef(0);
  const dummy = useMemo(() => new Object3D(), []);
  const invalidate = useThree((state) => state.invalidate);

  function placeTrees(instances: InstancedMesh) {
    trees.forEach(({ x, y, z, yaw, scale, phase }, index) => {
      const width = .85 + .26 * noise(phase * 12 + 2);
      const height = .79 + .29 * noise(phase * 17);
      dummy.position.set(x, y - .032, z);
      dummy.rotation.set(Math.sin(time.current * 1.4 + phase) * .025, yaw, Math.cos(time.current + phase) * .02);
      dummy.scale.set(scale * width, scale * height, scale * width);
      dummy.updateMatrix();
      instances.setMatrixAt(index, dummy.matrix);
    });
    instances.instanceMatrix.needsUpdate = true;
  }

  useLayoutEffect(() => {
    const instances = mesh.current;
    if (!instances) return;
    const color = new Color();
    trees.forEach(({ phase }, index) => {
      const tint = noise(phase + index * 8);
      instances.setColorAt(index, color.setRGB(.88 + .18 * tint, .92 + .12 * tint, .79 + .2 * tint));
    });
    if (instances.instanceColor) instances.instanceColor.needsUpdate = true;
    placeTrees(instances);
    instances.computeBoundingSphere();
    invalidate();
  }, [trees, geometry, invalidate]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  useFrame((_, delta) => {
    if (!animate || !mesh.current) return;
    time.current += Math.min(delta, .08);
    placeTrees(mesh.current);
  });

  return geometry && <instancedMesh ref={mesh} args={[geometry, undefined, trees.length]} castShadow receiveShadow>
    <meshStandardMaterial vertexColors roughness={.92} />
  </instancedMesh>;
}

export function ValleyForestTrees({ board, spacing, lift, assets, animate, passageId }: {
  board: Board; spacing: number; lift: (x: number, z: number) => number; assets: ForestAssets; animate: boolean; passageId?: string;
}) {
  const grove = useMemo(() => {
    const groups: Record<Kind, SwayTreeSite[]> = { pine: [], goldPine: [], puff: [] };
    for (const tree of groveSites(board, spacing, lift, assets, passageId)) groups[tree.kind].push(tree);
    return groups;
  }, [board, spacing, lift, assets, passageId]);
  return <group name="valley-forest-trees">
    {(Object.keys(grove) as Kind[]).map((kind) => grove[kind].length > 0 && <TreeStand key={kind} kind={kind} trees={grove[kind]} animate={animate} />)}
  </group>;
}
