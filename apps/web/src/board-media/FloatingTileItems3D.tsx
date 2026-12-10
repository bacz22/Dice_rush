import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  BoxGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  ExtrudeGeometry,
  Group,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  RingGeometry,
  Shape,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import type { Board } from '@dice-rush/shared-types';
import type { EffectQuality } from '../effect-settings/preferences';

export type FloatingItemKind = 'COIN' | 'MYSTERY' | 'DICE_PICKUP';

export type FloatingTileItem = {
  id: string;
  kind: FloatingItemKind;
  position: [number, number, number];
  groundY: number;
  seed: number;
};

type FloatingProps = {
  board: Board;
  spacing: number;
  lift: (x: number, z: number) => number;
  collected?: ReadonlySet<string>;
  quality: EffectQuality;
  paused: boolean;
  reducedMotion: boolean;
  passageId?: string;
};

const HOVER_HEIGHT = 0.56;

export function resolveFloatingTileItems(
  board: Board,
  spacing: number,
  lift: (x: number, z: number) => number,
  collected?: ReadonlySet<string>,
  passageId?: string,
): FloatingTileItem[] {
  const items: FloatingTileItem[] = [];

  for (let index = 0; index < board.nodes.length; index++) {
    const node = board.nodes[index];
    if (node.id === board.startNodeId || node.id === board.finishNodeId || node.id === passageId) continue;

    let kind: FloatingItemKind | null = null;
    if (node.dicePickup && !collected?.has(node.id)) {
      kind = 'DICE_PICKUP';
    } else if (node.tile === 'COIN') {
      kind = 'COIN';
    } else if (node.tile === 'MYSTERY') {
      kind = 'MYSTERY';
    }
    if (!kind) continue;

    const wx = node.x * spacing;
    const wz = node.y * spacing;
    const groundY = lift(wx, wz);

    items.push({
      id: node.id,
      kind,
      position: [wx, groundY + HOVER_HEIGHT, wz],
      groundY,
      seed: index * 1.17,
    });
  }

  return items;
}

function createRoundedBox(size: number, radius: number) {
  const half = size / 2 - radius;
  const shape = new Shape();
  shape.moveTo(-half, -half - radius);
  shape.lineTo(half, -half - radius);
  shape.quadraticCurveTo(half + radius, -half - radius, half + radius, -half);
  shape.lineTo(half + radius, half);
  shape.quadraticCurveTo(half + radius, half + radius, half, half + radius);
  shape.lineTo(-half, half + radius);
  shape.quadraticCurveTo(-half - radius, half + radius, -half - radius, half);
  shape.lineTo(-half - radius, -half);
  shape.quadraticCurveTo(-half - radius, -half - radius, -half, -half - radius);

  const geo = new ExtrudeGeometry(shape, {
    depth: size - radius * 2,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: radius,
    bevelThickness: radius,
  });
  geo.center();
  return geo;
}

function createFloatingGeometries() {
  return {
    shadowRing: new RingGeometry(0.06, 0.165, 20),
    coinBody: new CylinderGeometry(0.145, 0.145, 0.042, 22),
    coinRim: new TorusGeometry(0.132, 0.015, 8, 22),
    coinEmblem: new BoxGeometry(0.095, 0.052, 0.095),
    sparkle: new OctahedronGeometry(0.032, 0),
    diceCube: createRoundedBox(0.24, 0.036),
    dicePip: new SphereGeometry(0.021, 8, 6),
    diceHalo: new TorusGeometry(0.19, 0.011, 6, 22),
    giftBox: createRoundedBox(0.25, 0.025),
    giftLid: new BoxGeometry(0.28, 0.068, 0.28),
    giftRibbonX: new BoxGeometry(0.268, 0.258, 0.06),
    giftRibbonZ: new BoxGeometry(0.06, 0.258, 0.268),
    giftBowLoop: new TorusGeometry(0.056, 0.016, 8, 16),
    giftBowKnot: new DodecahedronGeometry(0.034, 0),
  };
}

function createFloatingMaterials() {
  return {
    coinShadow: new MeshBasicMaterial({ color: '#ffd95a', transparent: true, opacity: 0.28, depthWrite: false, toneMapped: false }),
    diceShadow: new MeshBasicMaterial({ color: '#79f2c7', transparent: true, opacity: 0.28, depthWrite: false, toneMapped: false }),
    giftShadow: new MeshBasicMaterial({ color: '#c88cff', transparent: true, opacity: 0.28, depthWrite: false, toneMapped: false }),
    coinGold: new MeshStandardMaterial({ color: '#ffd646', emissive: '#f5a818', emissiveIntensity: 0.26, metalness: 0.36, roughness: 0.28 }),
    coinRim: new MeshStandardMaterial({ color: '#df9118', metalness: 0.42, roughness: 0.34 }),
    coinGlow: new MeshBasicMaterial({ color: '#fff4ba', toneMapped: false }),
    diceShell: new MeshStandardMaterial({ color: '#f8fbf7', emissive: '#9becc8', emissiveIntensity: 0.16, roughness: 0.3, metalness: 0.08 }),
    dicePip: new MeshStandardMaterial({ color: '#1b3a34', roughness: 0.45 }),
    diceHalo: new MeshBasicMaterial({ color: '#8af4cf', transparent: true, opacity: 0.72, toneMapped: false }),
    giftBody: new MeshStandardMaterial({ color: '#9c5ef5', emissive: '#783ad9', emissiveIntensity: 0.28, roughness: 0.36, metalness: 0.1 }),
    giftLid: new MeshStandardMaterial({ color: '#b47aff', emissive: '#8847eb', emissiveIntensity: 0.24, roughness: 0.34 }),
    giftRibbon: new MeshStandardMaterial({ color: '#ffcf4d', emissive: '#f5a623', emissiveIntensity: 0.28, roughness: 0.32, metalness: 0.22 }),
    giftSpark: new MeshBasicMaterial({ color: '#f4dcff', toneMapped: false }),
  };
}

type FloatingGeos = ReturnType<typeof createFloatingGeometries>;
type FloatingMats = ReturnType<typeof createFloatingMaterials>;

// Standard die pip offsets on the 6 faces (half-extent 0.122)
const DICE_FACES: readonly { pos: [number, number, number]; pips: readonly [number, number][] }[] = [
  // +Y: 1
  { pos: [0, 0.12, 0], pips: [[0, 0]] },
  // -Y: 6
  { pos: [0, -0.12, 0], pips: [[-0.052, -0.055], [-0.052, 0], [-0.052, 0.055], [0.052, -0.055], [0.052, 0], [0.052, 0.055]] },
];

const SIDE_PIPS: readonly { rot: [number, number, number]; pips: readonly [number, number][] }[] = [
  // +Z: 2
  { rot: [0, 0, 0], pips: [[-0.05, 0.05], [0.05, -0.05]] },
  // -Z: 5
  { rot: [0, Math.PI, 0], pips: [[-0.052, 0.052], [0.052, 0.052], [0, 0], [-0.052, -0.052], [0.052, -0.052]] },
  // +X: 3
  { rot: [0, Math.PI / 2, 0], pips: [[-0.052, 0.052], [0, 0], [0.052, -0.052]] },
  // -X: 4
  { rot: [0, -Math.PI / 2, 0], pips: [[-0.05, 0.05], [0.05, 0.05], [-0.05, -0.05], [0.05, -0.05]] },
];

function FloatingCoin({ geos, mats }: { geos: FloatingGeos; mats: FloatingMats }) {
  return (
    <group>
      <group rotation={[Math.PI / 2, 0, 0.14]}>
        <mesh geometry={geos.coinBody} material={mats.coinGold} castShadow />
        <mesh geometry={geos.coinRim} material={mats.coinRim} position={[0, 0.02, 0]} rotation={[Math.PI / 2, 0, 0]} />
        <mesh geometry={geos.coinRim} material={mats.coinRim} position={[0, -0.02, 0]} rotation={[Math.PI / 2, 0, 0]} />
        <mesh geometry={geos.coinEmblem} material={mats.coinRim} rotation={[0, Math.PI / 4, 0]} />
      </group>
      <mesh geometry={geos.sparkle} material={mats.coinGlow} position={[0.16, 0.14, 0.04]} scale={[0.7, 1.15, 0.7]} />
    </group>
  );
}

function FloatingDice({ geos, mats }: { geos: FloatingGeos; mats: FloatingMats }) {
  return (
    <group rotation={[0.35, 0.45, 0.22]}>
      <mesh geometry={geos.diceCube} material={mats.diceShell} castShadow />
      {DICE_FACES.map(({ pos, pips }, fIdx) =>
        pips.map(([px, pz], pIdx) => (
          <mesh
            key={`tb-${fIdx}-${pIdx}`}
            geometry={geos.dicePip}
            material={mats.dicePip}
            position={[px, pos[1], pz]}
            scale={[1, 0.55, 1]}
          />
        )),
      )}
      {SIDE_PIPS.map(({ rot, pips }, sIdx) => (
        <group key={`side-${sIdx}`} rotation={rot}>
          {pips.map(([px, py], pIdx) => (
            <mesh
              key={pIdx}
              geometry={geos.dicePip}
              material={mats.dicePip}
              position={[px, py, 0.12]}
              scale={[1, 1, 0.55]}
            />
          ))}
        </group>
      ))}
      <mesh geometry={geos.diceHalo} material={mats.diceHalo} rotation={[Math.PI / 2, 0, 0]} position={[0, -0.16, 0]} />
    </group>
  );
}

function FloatingGiftBox({ geos, mats }: { geos: FloatingGeos; mats: FloatingMats }) {
  return (
    <group rotation={[0.14, 0.35, -0.1]}>
      <mesh geometry={geos.giftBox} material={mats.giftBody} castShadow />
      <mesh geometry={geos.giftLid} material={mats.giftLid} position={[0, 0.125, 0]} castShadow />
      <mesh geometry={geos.giftRibbonX} material={mats.giftRibbon} position={[0, 0.025, 0]} />
      <mesh geometry={geos.giftRibbonZ} material={mats.giftRibbon} position={[0, 0.025, 0]} />
      <mesh geometry={geos.giftBowLoop} material={mats.giftRibbon} position={[-0.055, 0.195, 0]} rotation={[0, 0.25, 0.48]} />
      <mesh geometry={geos.giftBowLoop} material={mats.giftRibbon} position={[0.055, 0.195, 0]} rotation={[0, -0.25, -0.48]} />
      <mesh geometry={geos.giftBowKnot} material={mats.giftRibbon} position={[0, 0.185, 0]} />
      <mesh geometry={geos.sparkle} material={mats.giftSpark} position={[0.17, 0.18, 0.06]} scale={[0.75, 1.2, 0.75]} />
    </group>
  );
}

export function FloatingTileItems3D({
  board,
  spacing,
  lift,
  collected,
  quality,
  paused,
  reducedMotion,
  passageId,
}: FloatingProps) {
  const invalidate = useThree((state) => state.invalidate);
  const items = useMemo(
    () => resolveFloatingTileItems(board, spacing, lift, collected, passageId),
    [board, spacing, lift, collected, passageId],
  );

  const geos = useMemo(createFloatingGeometries, []);
  const mats = useMemo(createFloatingMaterials, []);

  useEffect(
    () => () => {
      Object.values(geos).forEach((g) => g.dispose());
      Object.values(mats).forEach((m) => m.dispose());
    },
    [geos, mats],
  );

  const itemRefs = useRef(new Map<string, Group>());
  const register = useCallback((id: string, group: Group | null) => {
    if (group) itemRefs.current.set(id, group);
    else itemRefs.current.delete(id);
  }, []);

  const animate = !paused && quality !== 'low' && !reducedMotion && items.length > 0;
  const elapsedRef = useRef(0);

  useLayoutEffect(() => {
    for (const item of items) {
      const group = itemRefs.current.get(item.id);
      if (!group) continue;
      group.position.set(0, 0, 0);
      group.rotation.set(0, item.seed * 0.4, 0);
    }
    invalidate();
  }, [animate, items, invalidate]);

  useFrame((_, delta) => {
    if (!animate) return;
    elapsedRef.current += Math.min(delta, 0.065);
    const t = elapsedRef.current;

    for (const item of items) {
      const group = itemRefs.current.get(item.id);
      if (!group) continue;
      // Gentle bobbing & smooth slow spin (driven by AmbientBoardFrames)
      group.position.y = Math.sin(t * 2.1 + item.seed) * 0.042;
      group.rotation.y = (t * 0.85 + item.seed) % (Math.PI * 2);
    }
  });

  if (!items.length) return null;

  return (
    <group name="floating-tile-items-3d">
      {items.map((item) => {
        const shadowMat =
          item.kind === 'COIN'
            ? mats.coinShadow
            : item.kind === 'DICE_PICKUP'
              ? mats.diceShadow
              : mats.giftShadow;
        return (
          <group key={item.id} name={`floating-item-${item.id}`}>
            <mesh
              geometry={geos.shadowRing}
              material={shadowMat}
              position={[item.position[0], item.groundY + 0.073, item.position[2]]}
              rotation={[-Math.PI / 2, 0, 0]}
            />
            <group position={item.position}>
              <group ref={(node) => register(item.id, node)}>
                {item.kind === 'COIN' && <FloatingCoin geos={geos} mats={mats} />}
                {item.kind === 'DICE_PICKUP' && <FloatingDice geos={geos} mats={mats} />}
                {item.kind === 'MYSTERY' && <FloatingGiftBox geos={geos} mats={mats} />}
              </group>
            </group>
          </group>
        );
      })}
    </group>
  );
}
