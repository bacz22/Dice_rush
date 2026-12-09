import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  ExtrudeGeometry,
  Group,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  Shape,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import type { Board } from '@dice-rush/shared-types';
import type { EffectQuality } from '../effect-settings/preferences';
import type { ThemeId } from './style-catalog';
import {
  resolveEffectTileScenery,
  tileSceneryPalettes,
  trapSceneForTheme,
  type TileSceneryPlacement,
} from './tile-scenery';

type SceneryProps = {
  board: Board;
  spacing: number;
  lift: (x: number, z: number) => number;
  themeId: ThemeId;
  quality: EffectQuality;
  paused: boolean;
  reducedMotion: boolean;
  passageId?: string;
  placements?: readonly TileSceneryPlacement[];
  floatingOverTile?: boolean;
};

function createSharedGeometries() {
  const chevron = new Shape()
    .moveTo(-.146, -.055).lineTo(0, .077).lineTo(.146, -.055)
    .lineTo(.105, -.106).lineTo(0, -.012).lineTo(-.105, -.106).closePath();
  const spiral = new CatmullRomCurve3(Array.from({ length: 21 }, (_, i) => {
    const t = i / 20, angle = t * Math.PI * 1.64, radius = .037 + .14 * t;
    return new Vector3(Math.cos(angle) * radius, .058 + .025 * Math.sin(Math.PI * t), Math.sin(angle) * radius);
  }));
  const funnel = new CatmullRomCurve3(Array.from({ length: 24 }, (_, i) => {
    const t = i / 23, angle = t * Math.PI * 2.8, radius = .038 + .135 * t;
    return new Vector3(Math.cos(angle) * radius, .09 + .22 * t, Math.sin(angle) * radius);
  }));
  const fissure = new CatmullRomCurve3([
    new Vector3(-.15, .066, .054), new Vector3(-.063, .077, .026), new Vector3(-.019, .087, -.036),
    new Vector3(.065, .073, -.004), new Vector3(.144, .059, -.054),
  ]);
  return {
    stone: new DodecahedronGeometry(.5, 0),
    spike: new ConeGeometry(.054, .24, 6),
    spark: new OctahedronGeometry(.032, 0),
    orb: new SphereGeometry(.056, 10, 8),
    vortex: new TubeGeometry(spiral, 22, .014, 5, false),
    vortexFunnel: new TubeGeometry(funnel, 24, .013, 5, false),
    fissure: new TubeGeometry(fissure, 12, .012, 5, false),
    arrow: new ExtrudeGeometry(chevron, { depth: .028, bevelThickness: .006, bevelSize: .006, bevelSegments: 1 }).rotateX(Math.PI / 2),
    disc: new CylinderGeometry(.125, .125, .031, 16),
    coinRim: new TorusGeometry(.104, .010, 5, 16),
    crystal: new OctahedronGeometry(.10, 0),
    halo: new TorusGeometry(.155, .009, 5, 20, Math.PI * 1.6),
  };
}

function createThemeMaterials(theme: ThemeId) {
  const p = tileSceneryPalettes[theme];
  const hazard = trapSceneForTheme(theme);
  const rockColors = {
    vortex: ['#4b3732', '#786451'],
    avalanche: ['#596f82', '#ccdee5'],
    magma: ['#2d2830', '#663e36'],
  }[hazard];
  return {
    rock: new MeshStandardMaterial({ color: p.pad, roughness: .91, flatShading: true }),
    rockLight: new MeshStandardMaterial({ color: p.padRim, roughness: .88, flatShading: true }),
    hazardEarth: new MeshStandardMaterial({ color: rockColors[0], roughness: .91, flatShading: true }),
    hazardRim: new MeshStandardMaterial({ color: rockColors[1], roughness: .86, flatShading: true }),
    warning: new MeshStandardMaterial({ color: p.TRAP.spike, emissive: p.TRAP.emissive, emissiveIntensity: .28, roughness: .58 }),
    heat: new MeshStandardMaterial({ color: p.TRAP.primary, emissive: p.TRAP.emissive, emissiveIntensity: p.TRAP.emissiveIntensity, roughness: .48 }),
    warningLight: new MeshBasicMaterial({ color: p.TRAP.core, toneMapped: false }),
    ice: new MeshStandardMaterial({ color: '#a4d7ec', emissive: '#699cc2', emissiveIntensity: .25, roughness: .39 }),
    arrow: new MeshStandardMaterial({ color: p.BOOST.primary, emissive: p.BOOST.emissive, emissiveIntensity: .35, roughness: .41 }),
    arrowLight: new MeshStandardMaterial({ color: p.BOOST.highlight, emissive: p.BOOST.emissive, emissiveIntensity: .45, roughness: .39 }),
    coin: new MeshStandardMaterial({ color: p.COIN.gold, emissive: p.COIN.emissive, emissiveIntensity: p.COIN.emissiveIntensity, metalness: .39, roughness: .32 }),
    coinRim: new MeshStandardMaterial({ color: p.COIN.rim, metalness: .36, roughness: .38 }),
    coinSpark: new MeshBasicMaterial({ color: '#fff2bd', toneMapped: false }),
    crystal: new MeshStandardMaterial({ color: p.MYSTERY.crystal, emissive: p.MYSTERY.emissive, emissiveIntensity: p.MYSTERY.emissiveIntensity, roughness: .31, metalness: .13 }),
    crystalLight: new MeshStandardMaterial({ color: p.MYSTERY.halo, emissive: p.MYSTERY.emissive, emissiveIntensity: .45, roughness: .47 }),
    halo: new MeshBasicMaterial({ color: p.MYSTERY.halo, toneMapped: false }),
  };
}

type SharedGeometries = ReturnType<typeof createSharedGeometries>;
type ThemeMaterials = ReturnType<typeof createThemeMaterials>;
type TileModelProps = {
  geos: SharedGeometries;
  mats: ThemeMaterials;
  animated: (group: Group | null) => void;
};

const trapSpikes = [
  { x: -.119, z: .080, height: .88, lean: .32 },
  { x: .122, z: .047, height: .78, lean: -.37 },
  { x: -.066, z: -.116, height: .71, lean: -.24 },
] as const;

function TrapScene({ geos, mats, animated, theme }: TileModelProps & { theme: ThemeId }) {
  const scene = trapSceneForTheme(theme);
  return <group name={'trap-' + scene}>
    <mesh geometry={geos.stone} material={mats.hazardEarth} position={[0, .018, 0]} scale={[.41, .135, .35]} rotation={[0, -.30, 0]} receiveShadow />
    <mesh geometry={geos.stone} material={mats.hazardRim} position={[-.148, .022, -.065]} scale={[.14, .099, .13]} />
    <mesh geometry={geos.stone} material={mats.hazardRim} position={[.116, .019, .087]} scale={[.16, .085, .14]} rotation={[0, .76, 0]} />
    {trapSpikes.map(({ x, z, height, lean }, index) => (
      <mesh key={x} geometry={geos.spike} material={index === 1 ? mats.heat : mats.warning}
        position={[x, .107 + height * .024, z]} scale={[1, height, 1]} rotation={[.09 + index * .12, 0, lean]} castShadow />
    ))}
    {scene === 'vortex' && <>
      <group ref={animated}>
        <mesh geometry={geos.vortex} material={mats.heat} />
        <mesh geometry={geos.vortexFunnel} material={mats.warningLight} />
        <mesh geometry={geos.vortex} material={mats.warningLight} rotation={[0, Math.PI, 0]} scale={[.69, 1.08, .69]} />
        <mesh geometry={geos.orb} material={mats.heat} position={[0, .066, 0]} scale={[.96, .60, .96]} />
      </group>
      <mesh geometry={geos.spike} material={mats.warning} position={[.016, .186, -.032]} scale={[1.10, 1.29, 1.10]} rotation={[-.122, 0, -.18]} castShadow />
    </>}
    {scene === 'avalanche' && <>
      <mesh geometry={geos.stone} material={mats.hazardRim} position={[.027, .052, -.038]} scale={[.31, .18, .27]} rotation={[0, .34, .25]} />
      <mesh geometry={geos.crystal} material={mats.ice} position={[.049, .172, -.047]} scale={[.72, 1.49, .69]} rotation={[.32, -.29, .17]} castShadow />
      <group ref={animated}>
        <mesh geometry={geos.crystal} material={mats.hazardRim} position={[-.063, .153, .030]} scale={[.67, 1.25, .68]} rotation={[.20, .49, -.32]} />
        <mesh geometry={geos.spark} material={mats.ice} position={[.025, .234, .078]} scale={[.66, 1, .66]} />
      </group>
    </>}
    {scene === 'magma' && <>
      <mesh geometry={geos.fissure} material={mats.heat} />
      <mesh geometry={geos.fissure} material={mats.warningLight} position={[.006, .014, 0]} rotation={[0, 1.02, 0]} scale={[.69, 1, .74]} />
      <mesh geometry={geos.spike} material={mats.heat} position={[.006, .185, -.054]} scale={[1.16, 1.23, 1.16]} rotation={[-.21, .2, .35]} castShadow />
      <group ref={animated}>
        <mesh geometry={geos.spark} material={mats.warningLight} position={[-.052, .155, .052]} scale={[.72, 1.37, .72]} />
        <mesh geometry={geos.spark} material={mats.warning} position={[.051, .239, .061]} scale={[.47, .68, .47]} />
      </group>
    </>}
  </group>;
}

function BoostScene({ geos, mats, animated }: TileModelProps) {
  return <>
    <mesh geometry={geos.stone} material={mats.rock} position={[0, .018, -.038]} scale={[.334, .108, .383]} rotation={[0, -.16, 0]} receiveShadow />
    <mesh geometry={geos.stone} material={mats.rockLight} position={[-.13, .029, .056]} scale={[.124, .078, .10]} rotation={[0, .61, 0]} />
    <mesh geometry={geos.stone} material={mats.rockLight} position={[.11, .024, -.128]} scale={[.10, .062, .12]} rotation={[0, -.47, 0]} />
    <group ref={animated}>
      <mesh geometry={geos.arrow} material={mats.arrow} position={[0, .095, -.061]} rotation={[-.16, 0, 0]} castShadow />
      <mesh geometry={geos.arrow} material={mats.arrowLight} position={[0, .135, .073]} rotation={[-.16, 0, 0]} castShadow />
    </group>
  </>;
}

function CoinScene({ geos, mats, animated }: TileModelProps) {
  return <>
    <mesh geometry={geos.stone} material={mats.rock} position={[.016, .014, .005]} scale={[.39, .095, .35]} rotation={[0, -.17, 0]} receiveShadow />
    <mesh geometry={geos.stone} material={mats.rockLight} position={[-.12, .025, -.016]} scale={[.134, .079, .11]} rotation={[0, .49, 0]} />
    <mesh geometry={geos.disc} material={mats.coinRim} position={[.080, .049, .049]} scale={[.74, 1, .74]} rotation={[.17, .08, .27]} />
    <mesh geometry={geos.disc} material={mats.coin} position={[-.060, .062, .079]} scale={[.78, 1, .78]} rotation={[.19, .04, -.19]} />
    <group ref={animated}>
      <group position={[.007, .158, -.019]} rotation={[Math.PI * .46, .06, -.16]}>
        <mesh geometry={geos.disc} material={mats.coin} castShadow />
        <mesh geometry={geos.coinRim} material={mats.coinRim} position={[0, .017, 0]} rotation={[Math.PI / 2, 0, 0]} />
        <mesh geometry={geos.spark} material={mats.coinSpark} position={[0, .018, 0]} scale={[.92, .18, 1.57]} />
      </group>
      <mesh geometry={geos.spark} material={mats.coinSpark} position={[.112, .287, .021]} scale={[.58, .92, .58]} />
    </group>
  </>;
}

function MysteryScene({ geos, mats, animated }: TileModelProps) {
  return <>
    <mesh geometry={geos.stone} material={mats.rock} position={[.009, .029, 0]} scale={[.389, .14, .326]} rotation={[0, -.55, 0]} receiveShadow />
    <mesh geometry={geos.stone} material={mats.rockLight} position={[.099, .028, .084]} scale={[.15, .103, .12]} />
    <mesh geometry={geos.crystal} material={mats.crystalLight} position={[-.096, .116, .049]} scale={[.55, 1.03, .53]} rotation={[-.17, .42, .31]} />
    <mesh geometry={geos.crystal} material={mats.crystal} position={[.092, .110, -.041]} scale={[.57, .97, .46]} rotation={[.30, -.27, -.34]} />
    <group ref={animated}>
      <mesh geometry={geos.crystal} material={mats.crystal} position={[0, .219, 0]} scale={[.86, 1.63, .85]} rotation={[.10, 0, -.14]} castShadow />
      <mesh geometry={geos.halo} material={mats.halo} position={[0, .225, 0]} rotation={[1.13, .24, -.33]} />
      <mesh geometry={geos.spark} material={mats.halo} position={[.13, .263, .039]} scale={[.67, .85, .69]} />
    </group>
  </>;
}

export function TileScenery3D({
  board, spacing, lift, themeId, quality, paused, reducedMotion, passageId, placements: suppliedPlacements, floatingOverTile = false,
}: SceneryProps) {
  const invalidate = useThree((state) => state.invalidate);
  const placements = useMemo(
    () => suppliedPlacements ?? resolveEffectTileScenery(board, spacing, lift, passageId),
    [suppliedPlacements, board, spacing, lift, passageId],
  );
  const needsFrost = themeId !== 'frost' && placements.some(({ journeyMap }) => journeyMap === 2);
  const geos = useMemo(createSharedGeometries, []);
  const theme = useMemo(() => createThemeMaterials(themeId), [themeId]);
  const frost = useMemo(() => needsFrost ? createThemeMaterials('frost') : undefined, [needsFrost]);
  useEffect(() => () => Object.values(geos).forEach((geometry) => geometry.dispose()), [geos]);
  useEffect(() => () => Object.values(theme).forEach((material) => material.dispose()), [theme]);
  useEffect(() => () => { if (frost) Object.values(frost).forEach((material) => material.dispose()); }, [frost]);

  const animatedGroups = useRef(new Map<string, Group>());
  const register = useCallback((id: string, group: Group | null) => {
    if (group) animatedGroups.current.set(id, group);
    else animatedGroups.current.delete(id);
  }, []);
  const phaseTime = useRef(0);
  const animatedPlacements = useMemo(() => {
    if (paused || reducedMotion || quality === 'low') return [];
    return quality === 'high' ? placements : placements.filter(({ kind }) => kind === 'TRAP');
  }, [paused, reducedMotion, quality, placements]);

  useLayoutEffect(() => {
    const active = new Set(animatedPlacements.map(({ id }) => id));
    for (const [id, group] of animatedGroups.current) {
      if (active.has(id)) continue;
      group.position.set(0, 0, 0);
      group.rotation.set(0, 0, 0);
    }
    invalidate();
  }, [animatedPlacements, invalidate]);

  useFrame((_, delta) => {
    if (!animatedPlacements.length) return;
    phaseTime.current += Math.min(delta, .065);
    for (const { id, kind, seed, journeyMap } of animatedPlacements) {
      const group = animatedGroups.current.get(id);
      if (!group) continue;
      const t = phaseTime.current;
      const wave = Math.sin(t * 2.65 + seed);
      if (kind === 'TRAP') {
        const scene = trapSceneForTheme(journeyMap === 2 ? 'frost' : themeId);
        group.position.y = .012 * (1 + wave);
        group.rotation.y = scene === 'vortex' ? (t * .82 + seed) % (Math.PI * 2) : .16 * wave;
      } else if (kind === 'BOOST') {
        group.position.y = Math.max(0, wave) * .015;
        group.position.z = wave * .013;
      } else {
        group.position.y = wave * .017;
        group.rotation.y = kind === 'COIN' ? .14 * wave : (t * .60 + seed) % (Math.PI * 2);
      }
    }
  });

  const visiblePlacements = useMemo(
    () => (floatingOverTile ? placements.filter(({ kind }) => kind === 'TRAP' || kind === 'BOOST') : placements),
    [floatingOverTile, placements],
  );

  if (!visiblePlacements.length) return null;

  return <group name="tile-scenery-3d" userData={{ theme: themeId }}>
    {visiblePlacements.map(({ id, kind, position, yaw, scale, journeyMap }) => {
      const tileTheme = journeyMap === 2 ? 'frost' : themeId;
      const props = { geos, mats: journeyMap === 2 && frost ? frost : theme, animated: (group: Group | null) => register(id, group) };
      return <group key={id} name={'tile-scenery-' + id} position={position} rotation={[0, yaw, 0]} scale={scale}>
        {kind === 'TRAP' && <TrapScene {...props} theme={tileTheme} />}
        {kind === 'BOOST' && <BoostScene {...props} />}
        {kind === 'COIN' && <CoinScene {...props} />}
        {kind === 'MYSTERY' && <MysteryScene {...props} />}
      </group>;
    })}
  </group>;
}
