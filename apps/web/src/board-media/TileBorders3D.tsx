import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  CircleGeometry,
  Color,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  RingGeometry,
  Vector3,
} from 'three';
import type { Board, GameSnapshot, TileKind } from '@dice-rush/shared-types';
import type { EffectQuality } from '../effect-settings/preferences';

type BorderPlayer = Pick<GameSnapshot['state']['players'][number], 'id' | 'nodeId'>;

type TileBordersProps = {
  board: Board;
  spacing: number;
  lift: (x: number, z: number) => number;
  players: readonly BorderPlayer[];
  currentPlayerId?: string | null;
  localPlayerId?: string;
  playerColors: ReadonlyMap<string, string>;
  quality: EffectQuality;
  paused: boolean;
  reducedMotion: boolean;
  passageId?: string;
};

export type TileBorderNode = {
  id: string;
  tile: TileKind;
  x: number;
  y: number;
  z: number;
  quaternion: Quaternion;
  isPrimaryOccupied: boolean;
  occupiedColor?: string;
  color: string;
};

const UP = new Vector3(0, 1, 0);
const FLAT_ROTATION = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);

const TILE_BORDER_COLORS: Record<TileKind, string> = {
  NORMAL: '#f2e0b4',
  BOOST: '#6ff2e1',
  TRAP: '#ff8a6b',
  COIN: '#ffd96e',
  MYSTERY: '#cfb0ff',
};

export function computeTileSurfaceQuaternion(
  x: number,
  z: number,
  lift: (x: number, z: number) => number,
): Quaternion {
  const step = 0.18;
  const dx = lift(x + step, z) - lift(x - step, z);
  const dz = lift(x, z + step) - lift(x, z - step);
  const normal = new Vector3(-dx, step * 2, -dz).normalize();
  const tilt = new Quaternion().setFromUnitVectors(UP, normal);
  return tilt.multiply(FLAT_ROTATION);
}

export function resolveTileBorders(
  board: Board,
  spacing: number,
  lift: (x: number, z: number) => number,
  players: readonly BorderPlayer[],
  currentPlayerId?: string | null,
  localPlayerId?: string,
  playerColors?: ReadonlyMap<string, string>,
  passageId?: string,
): {
  borders: TileBorderNode[];
  primaryNodeId?: string;
} {
  const primaryPlayer =
    players.find(({ id }) => id === localPlayerId) ??
    players.find(({ id }) => id === currentPlayerId) ??
    players[0];
  const primaryNodeId = primaryPlayer?.nodeId;

  const occupiedColors = new Map<string, string>();
  for (const player of players) {
    if (player.id === primaryPlayer?.id) continue;
    if (!occupiedColors.has(player.nodeId)) {
      occupiedColors.set(player.nodeId, playerColors?.get(player.id) ?? '#b9a6f2');
    }
  }

  const borders: TileBorderNode[] = [];
  for (const node of board.nodes) {
    if (node.id === passageId || node.journeyMap === 2) continue;
    const x = node.x * spacing;
    const z = node.y * spacing;
    const isStartOrFinish = node.id === board.startNodeId || node.id === board.finishNodeId;
    borders.push({
      id: node.id,
      tile: node.tile,
      x,
      y: lift(x, z) + 0.064,
      z,
      quaternion: computeTileSurfaceQuaternion(x, z, lift),
      isPrimaryOccupied: node.id === primaryNodeId,
      occupiedColor: occupiedColors.get(node.id),
      color: isStartOrFinish ? '#fff2be' : TILE_BORDER_COLORS[node.tile],
    });
  }

  return { borders, primaryNodeId };
}

export function TileBorders3D({
  board,
  spacing,
  lift,
  players,
  currentPlayerId,
  localPlayerId,
  playerColors,
  quality,
  paused,
  reducedMotion,
  passageId,
}: TileBordersProps) {
  const invalidate = useThree((state) => state.invalidate);

  const { borders } = useMemo(
    () =>
      resolveTileBorders(
        board,
        spacing,
        lift,
        players,
        currentPlayerId,
        localPlayerId,
        playerColors,
        passageId,
      ),
    [board, spacing, lift, players, currentPlayerId, localPlayerId, playerColors, passageId],
  );

  const primaryBorder = useMemo(() => borders.find((b) => b.isPrimaryOccupied), [borders]);
  const otherOccupied = useMemo(
    () => borders.filter((b) => !b.isPrimaryOccupied && b.occupiedColor),
    [borders],
  );

  const geos = useMemo(
    () => ({
      tileRing: new RingGeometry(0.275, 0.308, 28),
      softHalo: new RingGeometry(0.262, 0.322, 28),
      activeRing: new RingGeometry(0.305, 0.348, 32),
      activeFill: new CircleGeometry(0.30, 28),
      otherRing: new RingGeometry(0.29, 0.325, 24),
    }),
    [],
  );

  const mats = useMemo(
    () => ({
      tileRing: new MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        toneMapped: false,
      }),
      softHalo: new MeshBasicMaterial({
        color: '#fff3c4',
        transparent: true,
        opacity: 0.15,
        depthWrite: false,
        toneMapped: false,
      }),
      activeRing: new MeshBasicMaterial({
        color: '#fff6b3',
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        toneMapped: false,
      }),
      activeFill: new MeshBasicMaterial({
        color: '#ffe98a',
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        toneMapped: false,
      }),
    }),
    [],
  );

  useEffect(
    () => () => {
      Object.values(geos).forEach((g) => g.dispose());
      Object.values(mats).forEach((m) => m.dispose());
    },
    [geos, mats],
  );

  const ringMeshRef = useRef<InstancedMesh>(null);
  const haloMeshRef = useRef<InstancedMesh>(null);
  const activeGroupRef = useRef<Mesh>(null);
  const activeFillRef = useRef<Mesh>(null);

  useLayoutEffect(() => {
    const ringMesh = ringMeshRef.current;
    const haloMesh = haloMeshRef.current;
    if (!ringMesh || !haloMesh) return;

    const matrix = new Matrix4();
    const pos = new Vector3();
    const scale = new Vector3(1, 1, 1);
    const tint = new Color();

    borders.forEach((node, idx) => {
      matrix.compose(pos.set(node.x, node.y, node.z), node.quaternion, scale);
      ringMesh.setMatrixAt(idx, matrix);
      ringMesh.setColorAt(idx, tint.set(node.color));

      matrix.compose(pos.set(node.x, node.y - 0.004, node.z), node.quaternion, scale);
      haloMesh.setMatrixAt(idx, matrix);
      haloMesh.setColorAt(idx, tint.set(node.color));
    });

    ringMesh.instanceMatrix.needsUpdate = true;
    if (ringMesh.instanceColor) ringMesh.instanceColor.needsUpdate = true;
    ringMesh.computeBoundingSphere();

    haloMesh.instanceMatrix.needsUpdate = true;
    if (haloMesh.instanceColor) haloMesh.instanceColor.needsUpdate = true;
    haloMesh.computeBoundingSphere();

    invalidate();
  }, [borders, invalidate]);

  const animate = !paused && quality !== 'low' && !reducedMotion && borders.length > 0;
  const elapsedRef = useRef(0);

  useLayoutEffect(() => {
    // Set clean steady brightness when animation is disabled
    mats.tileRing.opacity = 0.42;
    mats.softHalo.opacity = 0.15;
    mats.activeRing.opacity = 0.72;
    mats.activeFill.opacity = 0.16;
    if (activeGroupRef.current) activeGroupRef.current.scale.setScalar(1);
    if (activeFillRef.current) activeFillRef.current.scale.setScalar(1);
    invalidate();
  }, [animate, mats, primaryBorder, invalidate]);

  useFrame((_, delta) => {
    if (!animate) return;
    elapsedRef.current += Math.min(delta, 0.085);
    const t = elapsedRef.current;

    // Balanced, slow breathing glow (~3.8s cycle for path borders, ~2.6s for standing tile)
    const borderPulse = 0.5 + 0.5 * Math.sin(t * 1.65);
    mats.tileRing.opacity = 0.30 + borderPulse * 0.20;
    mats.softHalo.opacity = 0.08 + borderPulse * 0.12;

    const standingPulse = 0.5 + 0.5 * Math.sin(t * 2.4);
    mats.activeRing.opacity = 0.48 + standingPulse * 0.37;
    mats.activeFill.opacity = 0.10 + standingPulse * 0.12;
    if (activeGroupRef.current) {
      activeGroupRef.current.scale.setScalar(0.98 + standingPulse * 0.04);
    }
  });

  if (!borders.length) return null;

  return (
    <group name="tile-borders-3d">
      <instancedMesh
        ref={haloMeshRef}
        args={[geos.softHalo, mats.softHalo, borders.length]}
        renderOrder={1}
      />
      <instancedMesh
        ref={ringMeshRef}
        args={[geos.tileRing, mats.tileRing, borders.length]}
        renderOrder={2}
      />
      {primaryBorder && (
        <group
          name="active-standing-tile-border"
          position={[primaryBorder.x, primaryBorder.y + 0.007, primaryBorder.z]}
          quaternion={primaryBorder.quaternion}
        >
          <mesh
            ref={activeFillRef}
            geometry={geos.activeFill}
            material={mats.activeFill}
            renderOrder={2}
          />
          <mesh
            ref={activeGroupRef}
            geometry={geos.activeRing}
            material={mats.activeRing}
            renderOrder={3}
          />
        </group>
      )}
      {otherOccupied.map((node) => (
        <mesh
          key={`occ-${node.id}`}
          position={[node.x, node.y + 0.005, node.z]}
          quaternion={node.quaternion}
          geometry={geos.otherRing}
          renderOrder={2}
        >
          <meshBasicMaterial
            color={node.occupiedColor}
            transparent
            opacity={0.55}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      ))}
    </group>
  );
}
