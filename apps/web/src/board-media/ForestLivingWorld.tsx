import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  BoxGeometry,
  CylinderGeometry,
  InstancedMesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  SphereGeometry,
} from 'three';
import type { Board } from '@dice-rush/shared-types';
import type { EffectQuality } from '../effect-settings/preferences';
import { FOREST_RIVER_Y, resolveForestLivingAssets, sampleRiverCenter } from './forest-world';
import { ValleyForestTrees } from './ValleyForestTrees';
import { sampleValleyChannel } from './valley-high-water';

type LivingWorldProps = {
  board: Board;
  spacing: number;
  lift: (x: number, z: number) => number;
  quality: EffectQuality;
  paused: boolean;
  reducedMotion: boolean;
  passageId?: string;
  richValley?: boolean;
};

const CLOUD_PUFFS = [
  { x: 0, y: 0.04, z: 0, s: 0.34 },
  { x: -0.26, y: -0.02, z: 0.04, s: 0.24 },
  { x: 0.28, y: -0.01, z: -0.03, s: 0.26 },
  { x: 0.06, y: 0.14, z: 0.05, s: 0.22 },
] as const;

const SUPPORT_CLOUD_PUFFS = [
  { x: 0, y: 0.06, z: 0, s: 0.46 },
  { x: -0.34, y: -0.02, z: 0.12, s: 0.34 },
  { x: 0.34, y: -0.02, z: -0.10, s: 0.36 },
  { x: 0.10, y: 0.02, z: 0.32, s: 0.32 },
  { x: -0.12, y: 0.02, z: -0.32, s: 0.32 },
] as const;

export function ForestLivingWorld({
  board,
  spacing,
  lift,
  quality,
  paused,
  reducedMotion,
  passageId,
  richValley = false,
}: LivingWorldProps) {
  const invalidate = useThree((state) => state.invalidate);
  const assets = useMemo(
    () => resolveForestLivingAssets(board, spacing, lift, passageId, richValley),
    [board, spacing, lift, passageId, richValley],
  );

  const geos = useMemo(
    () => ({
      trunk: new CylinderGeometry(0.05, 0.085, 0.32, 10),
      pineLow: new CylinderGeometry(0.03, 0.34, 0.42, 12),
      pineMid: new CylinderGeometry(0.03, 0.26, 0.36, 12),
      pineTop: new CylinderGeometry(0.015, 0.17, 0.28, 12),
      puff: new SphereGeometry(0.28, 14, 10),
      cloudPuff: new SphereGeometry(1, 12, 10),
      foamBar: new BoxGeometry(0.26, 0.025, 0.12),
      waterGlint: new SphereGeometry(.15, 10, 6),
      splashPuff: new SphereGeometry(0.16, 10, 8),
    }),
    [],
  );

  const mats = useMemo(
    () => ({
      trunk: new MeshStandardMaterial({ color: '#6b4933', roughness: 0.92 }),
      greenLow: new MeshStandardMaterial({ color: '#316835', roughness: 0.88 }),
      greenMid: new MeshStandardMaterial({ color: '#47863f', roughness: 0.85 }),
      greenTop: new MeshStandardMaterial({ color: '#73b349', roughness: 0.82 }),
      goldLow: new MeshStandardMaterial({ color: '#b4842b', roughness: 0.86 }),
      goldMid: new MeshStandardMaterial({ color: '#d5a83c', roughness: 0.84 }),
      goldTop: new MeshStandardMaterial({ color: '#edd062', roughness: 0.82 }),
      cloud: new MeshBasicMaterial({ color: '#f4fbf9', transparent: true, opacity: 0.88, depthWrite: false }),
      supportCloud: new MeshStandardMaterial({
        color: '#f7fcfd',
        emissive: '#cfe9f0',
        emissiveIntensity: 0.34,
        roughness: 0.94,
        transparent: true,
        opacity: 0.93,
      }),
      foam: new MeshBasicMaterial({ color: '#e9fcf9', transparent: true, opacity: 0.82, depthWrite: false }),
      glint: new MeshBasicMaterial({ color: '#d3f8e9', transparent: true, opacity: .55, depthWrite: false }),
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

  const pineTrees = useMemo(() => richValley ? [] : assets.swayTrees.filter((t) => t.kind === 'pine'), [assets.swayTrees, richValley]);
  const goldTrees = useMemo(() => richValley ? [] : assets.swayTrees.filter((t) => t.kind === 'goldPine'), [assets.swayTrees, richValley]);
  const puffTrees = useMemo(() => richValley ? [] : assets.swayTrees.filter((t) => t.kind === 'puff'), [assets.swayTrees, richValley]);
  const allTrees = useMemo(() => [...pineTrees, ...goldTrees, ...puffTrees], [pineTrees, goldTrees, puffTrees]);

  const clouds = useMemo(
    () => (quality === 'low' ? assets.clouds.slice(0, 3) : assets.clouds),
    [assets.clouds, quality],
  );
  const supportClouds = useMemo(
    () => (quality === 'low' ? assets.supportClouds.filter((_, i) => i % 2 === 0) : assets.supportClouds),
    [assets.supportClouds, quality],
  );

  const rippleCount = richValley
    ? (quality === 'high' ? 10 : quality === 'medium' ? 6 : 0)
    : (quality === 'high' ? 14 : 8);
  const fallDropsPerStream = quality === 'high' ? 5 : 3;
  const totalFallDrops = richValley ? 0 : assets.waterfalls.length * fallDropsPerStream;
  const totalSplashes = richValley ? 0 : assets.waterfalls.length * 4;

  const trunkRef = useRef<InstancedMesh>(null);
  const greenLowRef = useRef<InstancedMesh>(null);
  const greenMidRef = useRef<InstancedMesh>(null);
  const greenTopRef = useRef<InstancedMesh>(null);
  const goldLowRef = useRef<InstancedMesh>(null);
  const goldMidRef = useRef<InstancedMesh>(null);
  const goldTopRef = useRef<InstancedMesh>(null);
  const puffLowRef = useRef<InstancedMesh>(null);
  const puffTopRef = useRef<InstancedMesh>(null);
  const cloudRef = useRef<InstancedMesh>(null);
  const supportCloudRef = useRef<InstancedMesh>(null);
  const rippleRef = useRef<InstancedMesh>(null);
  const fallDropRef = useRef<InstancedMesh>(null);
  const splashRef = useRef<InstancedMesh>(null);

  const dummy = useMemo(() => new Object3D(), []);

  const updateDynamicInstances = (t: number) => {
    const { bounds, waterfalls } = assets;

    // 1. Swaying pine groves & deciduous trees
    if (trunkRef.current) {
      allTrees.forEach((tree, idx) => {
        dummy.position.set(tree.x, tree.y + 0.14 * tree.scale, tree.z);
        dummy.rotation.set(0, tree.yaw, 0);
        dummy.scale.setScalar(tree.scale);
        dummy.updateMatrix();
        trunkRef.current!.setMatrixAt(idx, dummy.matrix);
      });
      trunkRef.current.instanceMatrix.needsUpdate = true;
    }

    const applySway = (tree: (typeof allTrees)[number], yOffset: number, amp: number, scaleMult = 1) => {
      const swayX = Math.sin(t * 1.45 + tree.phase) * amp;
      const swayZ = Math.cos(t * 1.15 + tree.phase * 1.3) * amp;
      dummy.position.set(tree.x, tree.y + yOffset * tree.scale, tree.z);
      dummy.rotation.set(swayX, tree.yaw, swayZ);
      dummy.scale.setScalar(tree.scale * scaleMult);
      dummy.updateMatrix();
      return dummy.matrix;
    };

    if (greenLowRef.current && greenMidRef.current && greenTopRef.current) {
      pineTrees.forEach((tree, i) => {
        greenLowRef.current!.setMatrixAt(i, applySway(tree, 0.44, 0.03));
        greenMidRef.current!.setMatrixAt(i, applySway(tree, 0.68, 0.045));
        greenTopRef.current!.setMatrixAt(i, applySway(tree, 0.89, 0.06));
      });
      greenLowRef.current.instanceMatrix.needsUpdate = true;
      greenMidRef.current.instanceMatrix.needsUpdate = true;
      greenTopRef.current.instanceMatrix.needsUpdate = true;
    }

    if (goldLowRef.current && goldMidRef.current && goldTopRef.current) {
      goldTrees.forEach((tree, i) => {
        goldLowRef.current!.setMatrixAt(i, applySway(tree, 0.44, 0.03));
        goldMidRef.current!.setMatrixAt(i, applySway(tree, 0.68, 0.045));
        goldTopRef.current!.setMatrixAt(i, applySway(tree, 0.89, 0.06));
      });
      goldLowRef.current.instanceMatrix.needsUpdate = true;
      goldMidRef.current.instanceMatrix.needsUpdate = true;
      goldTopRef.current.instanceMatrix.needsUpdate = true;
    }

    if (puffLowRef.current && puffTopRef.current) {
      puffTrees.forEach((tree, i) => {
        puffLowRef.current!.setMatrixAt(i, applySway(tree, 0.42, 0.035, 1.0));
        puffTopRef.current!.setMatrixAt(i, applySway(tree, 0.62, 0.05, 0.76));
      });
      puffLowRef.current.instanceMatrix.needsUpdate = true;
      puffTopRef.current.instanceMatrix.needsUpdate = true;
    }

    // 2. Drifting puffy clouds across the island sky
    if (cloudRef.current) {
      const span = bounds.islandWide * 2.4;
      const minX = bounds.mx - span * 0.5;
      clouds.forEach((cloud, cIdx) => {
        const cx = minX + ((cloud.x - minX + t * cloud.speed) % span + span) % span;
        const cy = cloud.y + Math.sin(t * 0.7 + cloud.phase) * 0.08;
        CLOUD_PUFFS.forEach((puff, pIdx) => {
          dummy.position.set(cx + puff.x * cloud.scale, cy + puff.y * cloud.scale, cloud.z + puff.z * cloud.scale);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(puff.s * cloud.scale * 1.25, puff.s * cloud.scale * 0.72, puff.s * cloud.scale);
          dummy.updateMatrix();
          cloudRef.current!.setMatrixAt(cIdx * CLOUD_PUFFS.length + pIdx, dummy.matrix);
        });
      });
      cloudRef.current.instanceMatrix.needsUpdate = true;
    }

    // 2b. Plush cradle clouds gently bobbing underneath the floating island
    if (supportCloudRef.current) {
      supportClouds.forEach((cloud, cIdx) => {
        const bx = cloud.x + Math.cos(t * 0.45 + cloud.phase) * cloud.driftRadius;
        const bz = cloud.z + Math.sin(t * 0.38 + cloud.phase) * cloud.driftRadius;
        const by = cloud.y + Math.sin(t * 0.85 + cloud.phase) * 0.065;
        const breathe = 1 + 0.03 * Math.sin(t * 0.95 + cloud.phase);
        SUPPORT_CLOUD_PUFFS.forEach((puff, pIdx) => {
          dummy.position.set(
            bx + puff.x * cloud.scaleX,
            by + puff.y * cloud.scaleY,
            bz + puff.z * cloud.scaleZ,
          );
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(
            puff.s * cloud.scaleX * breathe,
            puff.s * cloud.scaleY * (2 - breathe),
            puff.s * cloud.scaleZ * breathe,
          );
          dummy.updateMatrix();
          supportCloudRef.current!.setMatrixAt(cIdx * SUPPORT_CLOUD_PUFFS.length + pIdx, dummy.matrix);
        });
      });
      supportCloudRef.current.instanceMatrix.needsUpdate = true;
    }

    // 3. Flowing river crests + cascading waterfall foam & base splashes
    if (rippleRef.current && waterfalls.length) {
      for (let i = 0; i < rippleCount; i++) {
        const wf = waterfalls[i % waterfalls.length];
        const progress = ((t * 0.26 + i / rippleCount) % 1 + 1) % 1;
        const along = .16 + progress * .82;
        const lane = (i % 3) - 1;
        if (richValley) {
          const [x, y, z] = sampleValleyChannel(wf, along, lane * .38);
          dummy.position.set(x, y + .012, z);
        } else {
          const [x, z] = sampleRiverCenter(wf, along);
          dummy.position.set(x + wf.sx * lane * .09, FOREST_RIVER_Y + .025, z + wf.sz * lane * .09);
        }
        dummy.rotation.set(0, Math.atan2(wf.ux, wf.uz), 0);
        const pulse = Math.sin(progress * Math.PI);
        if (richValley) dummy.scale.set(.55 + pulse * .42, .028, .11);
        else dummy.scale.set(.75 + pulse * .55, 1, .85 + pulse * .65);
        dummy.updateMatrix();
        rippleRef.current.setMatrixAt(i, dummy.matrix);
      }
      rippleRef.current.instanceMatrix.needsUpdate = true;
    }

    if (fallDropRef.current && waterfalls.length) {
      let idx = 0;
      for (const wf of waterfalls) {
        for (let d = 0; d < fallDropsPerStream; d++) {
          const prog = ((t * 0.85 + d / fallDropsPerStream) % 1 + 1) % 1;
          const out = 0.22 + prog * 0.16;
          const lateral = ((d % 3) - 1) * 0.13;
          const fy = FOREST_RIVER_Y - 0.06 + prog * (wf.baseY - (FOREST_RIVER_Y - 0.06));
          dummy.position.set(wf.rimX + wf.ux * out + wf.sx * lateral, fy, wf.rimZ + wf.uz * out + wf.sz * lateral);
          dummy.rotation.set(Math.PI / 2, Math.atan2(wf.ux, wf.uz), 0);
          dummy.scale.set(0.55, 1, 0.95 + Math.sin(prog * Math.PI) * 0.6);
          dummy.updateMatrix();
          fallDropRef.current.setMatrixAt(idx++, dummy.matrix);
        }
      }
      fallDropRef.current.instanceMatrix.needsUpdate = true;
    }

    if (splashRef.current && waterfalls.length) {
      let idx = 0;
      for (const wf of waterfalls) {
        for (let s = 0; s < 4; s++) {
          const pulse = 0.5 + 0.5 * Math.sin(t * 3.4 + s * 1.5 + wf.theta);
          const lateral = (s - 1.5) * 0.16;
          dummy.position.set(
            wf.rimX + wf.ux * (0.36 + pulse * 0.12) + wf.sx * lateral,
            wf.baseY + 0.04 + pulse * 0.07,
            wf.rimZ + wf.uz * (0.36 + pulse * 0.12) + wf.sz * lateral,
          );
          dummy.rotation.set(0, 0, 0);
          dummy.scale.setScalar(0.85 + pulse * 0.45);
          dummy.updateMatrix();
          splashRef.current.setMatrixAt(idx++, dummy.matrix);
        }
      }
      splashRef.current.instanceMatrix.needsUpdate = true;
    }
  };

  const animate = !paused && quality !== 'low' && !reducedMotion;
  const elapsedRef = useRef(0);

  useLayoutEffect(() => {
    updateDynamicInstances(elapsedRef.current);
    for (const ref of [
      trunkRef,
      greenLowRef,
      greenMidRef,
      greenTopRef,
      goldLowRef,
      goldMidRef,
      goldTopRef,
      puffLowRef,
      puffTopRef,
      cloudRef,
      supportCloudRef,
      rippleRef,
      fallDropRef,
      splashRef,
    ]) {
      ref.current?.computeBoundingSphere();
    }
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assets, clouds, supportClouds, richValley, rippleCount, fallDropsPerStream, invalidate]);

  useFrame((_, delta) => {
    if (!animate) return;
    elapsedRef.current += Math.min(delta, 0.085);
    updateDynamicInstances(elapsedRef.current);
  });

  const allTreeCount = allTrees.length;

  return (
    <group name="forest-living-world">
      {richValley && <ValleyForestTrees board={board} spacing={spacing} lift={lift} assets={assets} animate={animate} passageId={passageId} />}
      {allTreeCount > 0 && (
        <instancedMesh ref={trunkRef} args={[geos.trunk, mats.trunk, allTreeCount]} castShadow />
      )}
      {pineTrees.length > 0 && (
        <>
          <instancedMesh ref={greenLowRef} args={[geos.pineLow, mats.greenLow, pineTrees.length]} castShadow />
          <instancedMesh ref={greenMidRef} args={[geos.pineMid, mats.greenMid, pineTrees.length]} castShadow />
          <instancedMesh ref={greenTopRef} args={[geos.pineTop, mats.greenTop, pineTrees.length]} castShadow />
        </>
      )}
      {goldTrees.length > 0 && (
        <>
          <instancedMesh ref={goldLowRef} args={[geos.pineLow, mats.goldLow, goldTrees.length]} castShadow />
          <instancedMesh ref={goldMidRef} args={[geos.pineMid, mats.goldMid, goldTrees.length]} castShadow />
          <instancedMesh ref={goldTopRef} args={[geos.pineTop, mats.goldTop, goldTrees.length]} castShadow />
        </>
      )}
      {puffTrees.length > 0 && (
        <>
          <instancedMesh ref={puffLowRef} args={[geos.puff, mats.greenMid, puffTrees.length]} castShadow />
          <instancedMesh ref={puffTopRef} args={[geos.puff, mats.greenTop, puffTrees.length]} castShadow />
        </>
      )}
      {supportClouds.length > 0 && (
        <instancedMesh
          ref={supportCloudRef}
          args={[geos.cloudPuff, mats.supportCloud, supportClouds.length * SUPPORT_CLOUD_PUFFS.length]}
          receiveShadow
        />
      )}
      {clouds.length > 0 && (
        <instancedMesh ref={cloudRef} args={[geos.cloudPuff, mats.cloud, clouds.length * CLOUD_PUFFS.length]} />
      )}
      {rippleCount > 0 && (
        <instancedMesh name="forest-water-ripples" ref={rippleRef} args={richValley ? [geos.waterGlint, mats.glint, rippleCount] : [geos.foamBar, mats.foam, rippleCount]} />
      )}
      {totalFallDrops > 0 && (
        <instancedMesh ref={fallDropRef} args={[geos.foamBar, mats.foam, totalFallDrops]} />
      )}
      {totalSplashes > 0 && (
        <instancedMesh ref={splashRef} args={[geos.splashPuff, mats.foam, totalSplashes]} />
      )}
    </group>
  );
}
