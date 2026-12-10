import type { Board } from '@dice-rush/shared-types';

export type StartHousePlacement = {
  position: [number, number, number];
  yaw: number;
};

const CANDIDATE_OFFSETS = [
  Math.PI,
  Math.PI * 0.78,
  -Math.PI * 0.78,
  Math.PI * 0.56,
  -Math.PI * 0.56,
  Math.PI * 0.34,
  -Math.PI * 0.34,
  0,
] as const;

/**
 * Picks a clear spot just behind the START tile so the journey visibly begins from the cottage porch
 * without overlapping any playable nodes or edges.
 */
export function resolveStartHousePlacement(
  board: Board,
  spacing: number,
  lift: (x: number, z: number) => number,
  isDry?: (x: number, z: number) => boolean,
): StartHousePlacement | null {
  const nodes = new Map(board.nodes.map((node) => [node.id, node]));
  const start = nodes.get(board.startNodeId);
  if (!start) return null;

  const sx = start.x * spacing;
  const sz = start.y * spacing;
  const outgoing = board.edges.find(({ from }) => from === start.id);
  const next = outgoing && nodes.get(outgoing.to);
  const baseAngle = next ? Math.atan2(next.x - start.x, next.y - start.y) : Math.PI / 4;

  const lines = board.edges.flatMap(({ from, to }) => {
    const a = nodes.get(from);
    const b = nodes.get(to);
    return a && b ? [[a.x * spacing, a.y * spacing, b.x * spacing, b.y * spacing] as const] : [];
  });

  const edgeClearance = (px: number, pz: number) => {
    if (!lines.length) return Infinity;
    return Math.min(
      ...lines.map(([ax, az, bx, bz]) => {
        const dx = bx - ax;
        const dz = bz - az;
        const lenSq = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
        return Math.hypot(px - ax - t * dx, pz - az - t * dz);
      }),
    );
  };

  let best: { px: number; pz: number; score: number } | null = null;
  for (const distance of isDry ? [1.02, 1.38] : [1.02]) for (const offset of CANDIDATE_OFFSETS) {
    const angle = baseAngle + offset;
    const px = sx + Math.sin(angle) * distance;
    const pz = sz + Math.cos(angle) * distance;

    let minOtherNode = Infinity;
    for (const node of board.nodes) {
      if (node.id === start.id) continue;
      minOtherNode = Math.min(minOtherNode, Math.hypot(px - node.x * spacing, pz - node.y * spacing));
    }

    const minEdge = edgeClearance(px, pz);
    const clear = minOtherNode > 0.92 && minEdge > 0.68;
    if (isDry && (!clear || [[0, 0], [-.43, 0], [.43, 0], [0, -.43], [0, .43]]
      .some(([dx, dz]) => !isDry(px + dx, pz + dz)))) continue;
    const score = (clear ? 100 : 0) + Math.min(minOtherNode, 2) + Math.min(minEdge, 2) - Math.abs(offset - Math.PI) * 0.15;

    if (!best || score > best.score) {
      best = { px, pz, score };
    }
  }

  if (!best) return null;
  const yaw = Math.atan2(sx - best.px, sz - best.pz);
  return {
    position: [best.px, lift(best.px, best.pz), best.pz],
    yaw,
  };
}

export function StartHouseLandmark({ position, yaw, jadeRoof = false, stoneWalls = false }: StartHousePlacement & { jadeRoof?: boolean; stoneWalls?: boolean }) {
  return (
    <group name="start-house-landmark" position={position} rotation={[0, yaw, 0]}>
      {/* Stone foundation plinth sinking slightly into sloped grass */}
      <mesh position={[0, -0.02, -0.02]} castShadow receiveShadow>
        <boxGeometry args={[0.92, 0.22, 0.78]} />
        <meshStandardMaterial color="#7e7971" roughness={0.94} />
      </mesh>
      <mesh position={[0, 0.09, -0.02]} receiveShadow>
        <boxGeometry args={[0.88, 0.05, 0.74]} />
        <meshStandardMaterial color="#b49e7c" roughness={0.9} />
      </mesh>

      {/* Main cottage timber/plaster body */}
      <mesh position={[-0.08, 0.28, -0.03]} castShadow receiveShadow>
        <boxGeometry args={[0.56, 0.34, 0.50]} />
        <meshStandardMaterial color={stoneWalls ? '#8a8079' : '#efe0c2'} roughness={0.85} flatShading={stoneWalls} />
      </mesh>
      {/* Timber corner beams */}
      {[-0.34, 0.18].map((x) =>
        [-0.26, 0.20].map((z) => (
          <mesh key={`${x}-${z}`} position={[x, 0.28, z]} castShadow>
            <boxGeometry args={[0.055, 0.35, 0.055]} />
            <meshStandardMaterial color="#734d35" roughness={0.9} />
          </mesh>
        )),
      )}

      {/* Pitched terracotta roof (two sloped slabs + ridge cap) */}
      <mesh position={[-0.20, 0.54, -0.03]} rotation={[0, 0, 0.62]} castShadow receiveShadow>
        <boxGeometry args={[0.39, 0.075, 0.60]} />
        <meshStandardMaterial color={jadeRoof ? '#225e65' : stoneWalls ? '#b43a2a' : '#cc693d'} roughness={0.78} />
      </mesh>
      <mesh position={[0.04, 0.54, -0.03]} rotation={[0, 0, -0.62]} castShadow receiveShadow>
        <boxGeometry args={[0.39, 0.075, 0.60]} />
        <meshStandardMaterial color={jadeRoof ? '#35817c' : stoneWalls ? '#c8462f' : '#de7a49'} roughness={0.76} />
      </mesh>
      <mesh position={[-0.08, 0.65, -0.03]} castShadow>
        <boxGeometry args={[0.09, 0.07, 0.61]} />
        <meshStandardMaterial color={jadeRoof ? '#b38645' : '#8f4528'} roughness={0.82} />
      </mesh>

      {/* Side cozy annex shed */}
      <mesh position={[0.28, 0.22, -0.04]} castShadow receiveShadow>
        <boxGeometry args={[0.26, 0.23, 0.38]} />
        <meshStandardMaterial color={stoneWalls ? '#7a716b' : '#e5d0ab'} roughness={0.86} />
      </mesh>
      <mesh position={[0.31, 0.37, -0.04]} rotation={[0, 0, -0.36]} castShadow receiveShadow>
        <boxGeometry args={[0.32, 0.06, 0.44]} />
        <meshStandardMaterial color={jadeRoof ? '#2b7074' : stoneWalls ? '#bf4130' : '#d87342'} roughness={0.78} />
      </mesh>

      {/* Stone chimney with tiny smoke puff */}
      <mesh position={[-0.24, 0.64, -0.16]} castShadow>
        <boxGeometry args={[0.11, 0.28, 0.11]} />
        <meshStandardMaterial color="#8c8780" roughness={0.95} />
      </mesh>
      <mesh position={[-0.24, 0.84, -0.16]}>
        <sphereGeometry args={[0.06, 8, 6]} />
        <meshStandardMaterial color="#f2f7f5" roughness={0.95} />
      </mesh>

      {/* Front wooden door + warm window + porch stepping stones toward START */}
      <mesh position={[-0.08, 0.22, 0.23]}>
        <boxGeometry args={[0.16, 0.24, 0.03]} />
        <meshStandardMaterial color="#6d4329" roughness={0.85} />
      </mesh>
      <mesh position={[0.09, 0.28, 0.23]}>
        <boxGeometry args={[0.11, 0.11, 0.03]} />
        <meshBasicMaterial color="#ffe28a" toneMapped={false} />
      </mesh>
      <mesh position={[0.28, 0.22, 0.16]}>
        <boxGeometry args={[0.10, 0.10, 0.03]} />
        <meshBasicMaterial color="#ffe28a" toneMapped={false} />
      </mesh>

      {/* Wooden steps / walkway leading forward toward the START tile */}
      {[0.38, 0.51, 0.64].map((z, index) => (
        <mesh key={z} position={[-0.06, 0.075 - index * 0.015, z]} receiveShadow>
          <boxGeometry args={[0.34, 0.04, 0.10]} />
          <meshStandardMaterial color={index % 2 === 0 ? '#b78959' : '#c99b6a'} roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
}
