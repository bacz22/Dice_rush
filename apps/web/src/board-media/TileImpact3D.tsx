import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  CapsuleGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  OctahedronGeometry,
  RingGeometry,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import type { EffectQuality } from '../effect-settings/preferences';
import type { ThemeId } from './style-catalog';
import type { TileImpactAnchor } from './TileImpactLayer';
import { impactStyle, type ImpactKind } from './tile-impacts';
import { trapSceneForTheme, type TileSceneryPlacement } from './tile-scenery';

type Impact3DProps = {
  effects: TileImpactAnchor[];
  themeId: ThemeId;
  placements: readonly TileSceneryPlacement[];
  quality: EffectQuality;
  paused: boolean;
  reducedMotion: boolean;
};

type TrapScene = ReturnType<typeof trapSceneForTheme>;
type ImpactPalette = { primary: string; secondary: string };

const trapColors: Record<TrapScene, ImpactPalette> = {
  vortex: { primary: '#a2cfba', secondary: '#f3ffdf' },
  avalanche: { primary: '#89cee9', secondary: '#f6fcff' },
  magma: { primary: '#ff562b', secondary: '#ffe570' },
};

const impact3DColors: Record<Exclude<ImpactKind, 'TRAP'>, ImpactPalette> = {
  BOOST: { primary: '#49f7e1', secondary: '#c7fff8' },
  COIN: { primary: '#ffd652', secondary: '#fff2b2' },
  MYSTERY: { primary: '#b578ff', secondary: '#ebd6ff' },
  SHIELD: { primary: '#7ed8ff', secondary: '#dff6ff' },
};

function createImpactGeometries() {
  return {
    ring: new RingGeometry(0.32, 0.44, 24),
    echoRing: new RingGeometry(0.24, 0.30, 24),
    streak: new CapsuleGeometry(0.022, 0.16, 4, 8),
    coin: new CylinderGeometry(0.095, 0.095, 0.032, 16),
    mote: new OctahedronGeometry(0.045, 0),
    dome: new SphereGeometry(0.46, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    windArc: new TorusGeometry(0.35, 0.022, 6, 18, Math.PI * 1.3),
    debris: new OctahedronGeometry(0.088, 0),
    snow: new SphereGeometry(0.13, 9, 6),
  };
}

type ImpactGeometries = ReturnType<typeof createImpactGeometries>;

const fullTurn = Math.PI * 2;
const windBands = [{ height: .12, radius: .74 }, { height: .33, radius: 1.12 }, { height: .55, radius: 1.48 }];
const avalancheArrival = impactStyle.TRAP.wait * 1000 / impactStyle.TRAP.lifetime;

function TrapBurst({ scene, geos, high, paused, startedAt, durationMs, source, piece, accent }: {
  scene: TrapScene;
  geos: ImpactGeometries;
  high: boolean;
  paused: boolean;
  startedAt: number;
  durationMs: number;
  source: readonly [number, number, number];
  piece: MeshBasicMaterial;
  accent: MeshBasicMaterial;
}) {
  const wind = useRef<Group>(null);
  const particles = useRef<(Mesh | null)[]>([]);
  const count = high ? 9 : 5;

  useFrame(() => {
    if (paused) return;
    const t = Math.min(1, (performance.now() - startedAt) / durationMs);
    const surge = 1 - (1 - t) ** 3;
    if (wind.current) {
      wind.current.rotation.y = -t * 14;
      wind.current.position.y = surge * .2;
      wind.current.scale.set(.62 + surge * .70, .66 + surge * .43, .62 + surge * .70);
    }
    for (let i = 0; i < count; i++) {
      const particle = particles.current[i];
      if (!particle) continue;
      const angle = i * fullTurn / count + .38;
      if (scene === 'vortex') {
        const orbit = angle - t * (11 + i % 3);
        const radius = .18 + .36 * surge + .06 * (i % 2);
        const rise = .04 + (.36 + .18 * (i % 3)) * Math.sin(Math.PI * t ** .7);
        particle.position.set(Math.cos(orbit) * radius, rise, Math.sin(orbit) * radius);
        particle.rotation.set(t * 7 + i, orbit, t * 9);
        particle.scale.setScalar(1 - t * .62);
      } else if (scene === 'avalanche') {
        const collision = Math.min(t / avalancheArrival, 1);
        const dispersal = Math.max(0, (t - avalancheArrival) / (1 - avalancheArrival));
        const advance = 1 - (1 - collision) ** 2;
        const spread = .10 + .43 * (1 - (1 - dispersal) ** 2);
        const snowHeight = .05 + source[1] * (1 - advance) + .21 * Math.sin(dispersal * Math.PI) * (i % 2 ? 1 : .58);
        particle.position.set(source[0] * (1 - advance) + Math.cos(angle) * spread, snowHeight,
          source[2] * (1 - advance) + Math.sin(angle) * spread);
        particle.scale.setScalar((1.20 + (i % 3) * .26) * (1 - dispersal * .70));
      } else {
        const arc = 4 * t * (1 - t);
        const radius = .14 + .57 * surge;
        const height = .09 + (.50 + (i % 3) * .21) * arc;
        particle.position.set(Math.cos(angle) * radius, height, Math.sin(angle) * radius);
        particle.rotation.set(t * 5 + i, -angle, .24 + t * .7);
        particle.scale.setScalar(1 - t * .65);
      }
    }
  });

  return <group name={`tile-impact-trap-${scene}`}>
    {scene === 'vortex' && <group ref={wind}>
      {(high ? windBands : [windBands[0], windBands[2]]).map(({ height, radius }, i) => (
        <mesh key={height} geometry={geos.windArc} material={i % 2 ? piece : accent}
          position={[0, height, 0]} scale={radius} rotation={[-Math.PI / 2, 0, i * 1.7]} />
      ))}
    </group>}
    {Array.from({ length: count }, (_, i) => (
      <mesh key={i} ref={(node) => { particles.current[i] = node; }}
        geometry={scene === 'avalanche' ? (i % 3 ? geos.snow : geos.debris) : scene === 'magma' && i % 2 ? geos.streak : geos.debris}
        material={i % 3 ? accent : piece} />
    ))}
  </group>;
}

function ImpactBurstUnit({
  impact,
  geos,
  quality,
  staticOnly,
  paused,
  trapScene,
  placement,
}: {
  impact: TileImpactAnchor;
  geos: ImpactGeometries;
  quality: EffectQuality;
  staticOnly: boolean;
  paused: boolean;
  trapScene: TrapScene;
  placement?: TileSceneryPlacement;
}) {
  const trap = impact.kind === 'TRAP';
  const scene = placement?.journeyMap === 2 ? 'avalanche' : trapScene;
  const palette = impact.kind === 'TRAP' ? trapColors[scene] : impact3DColors[impact.kind];
  const particleCount = quality === 'high' ? 6 : 3;
  const startedAt = useRef(performance.now());
  const durationMs = impactStyle[impact.kind].lifetime / Math.max(0.1, impact.playbackRate);

  const ringRef = useRef<Mesh>(null);
  const echoRef = useRef<Mesh>(null);
  const domeRef = useRef<Mesh>(null);
  const pieceRefs = useRef<(Group | null)[]>([]);

  const mats = useMemo(() => {
    const ring = new MeshBasicMaterial({
      color: palette.primary,
      transparent: true,
      opacity: staticOnly ? 0.72 : 0.9,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
    });
    if (staticOnly) {
      return { ring, echo: null, piece: null, accent: null, dome: null };
    }
    return {
      ring,
      echo: new MeshBasicMaterial({
        color: palette.secondary,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
        side: DoubleSide,
        toneMapped: false,
      }),
      piece: new MeshBasicMaterial({
        color: palette.primary,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        toneMapped: false,
      }),
      accent: new MeshBasicMaterial({
        color: palette.secondary,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        toneMapped: false,
      }),
      dome: impact.kind === 'SHIELD'
        ? new MeshBasicMaterial({
          color: palette.primary,
          transparent: true,
          opacity: 0.36,
          depthWrite: false,
          side: DoubleSide,
          toneMapped: false,
        })
        : null,
    };
  }, [impact.kind, palette.primary, palette.secondary, staticOnly]);

  useEffect(() => () => {
    mats.ring.dispose();
    mats.echo?.dispose();
    mats.piece?.dispose();
    mats.accent?.dispose();
    mats.dome?.dispose();
  }, [mats]);

  useFrame(() => {
    if (staticOnly || paused) return;
    const t = Math.min(1, (performance.now() - startedAt.current) / durationMs);
    const fade = Math.max(0, 1 - Math.pow(t, 1.8));
    const easeOut = 1 - Math.pow(1 - t, 3);

    if (ringRef.current) {
      ringRef.current.scale.setScalar(0.65 + easeOut * 1.45);
      mats.ring.opacity = fade * 0.88;
    }
    if (echoRef.current && mats.echo) {
      const et = Math.max(0, Math.min(1, (t - 0.1) / 0.9));
      echoRef.current.scale.setScalar(0.55 + (1 - Math.pow(1 - et, 2)) * 1.35);
      mats.echo.opacity = Math.max(0, (1 - et) * 0.72);
    }

    if (impact.kind === 'SHIELD' && domeRef.current && mats.dome) {
      const pop = t < 0.25 ? t / 0.25 : 1;
      domeRef.current.scale.setScalar(0.75 + pop * 0.32);
      mats.dome.opacity = fade * 0.42;
    }

    const particleFade = trap ? Math.min(1, (1 - t) / .70) : fade;
    if (mats.piece) mats.piece.opacity = particleFade;
    if (mats.accent) mats.accent.opacity = particleFade;
    if (trap) return;

    for (let i = 0; i < particleCount; i++) {
      const piece = pieceRefs.current[i];
      if (!piece) continue;
      const angle = (i * Math.PI * 2) / particleCount + 0.35;

      if (impact.kind === 'BOOST') {
        const radius = 0.22 + (i % 2) * 0.14;
        piece.position.set(Math.cos(angle) * radius, easeOut * 0.88 + (i % 2) * 0.12, Math.sin(angle) * radius);
        piece.scale.setScalar(1 - t * 0.35);
      } else if (impact.kind === 'COIN') {
        const arc = Math.sin(Math.min(1, t * 1.15) * Math.PI);
        const radius = 0.16 + easeOut * 0.34;
        piece.position.set(Math.cos(angle) * radius, 0.08 + arc * 0.62, Math.sin(angle) * radius);
        piece.rotation.set(t * 7 + i, t * 9, 0);
        piece.scale.setScalar(1 - t * 0.25);
      } else if (impact.kind === 'MYSTERY') {
        const spin = angle + easeOut * 2.2;
        const radius = 0.18 + easeOut * 0.48;
        piece.position.set(Math.cos(spin) * radius, 0.14 + easeOut * 0.58, Math.sin(spin) * radius);
        piece.rotation.set(t * 5, spin, t * 3);
        piece.scale.setScalar(0.85 + (1 - t) * 0.4);
      } else if (impact.kind === 'SHIELD') {
        const radius = 0.36 + easeOut * 0.28;
        piece.position.set(Math.cos(angle) * radius, 0.16 + Math.sin(t * Math.PI) * 0.25, Math.sin(angle) * radius);
        piece.rotation.set(0, -angle, 0);
      }
    }
  });

  // Keep base at lift + 0.135 (impact.point[1] - 0.045), above TileSigns3D (lift + 0.123) and below pawns.
  const basePosition: [number, number, number] = [
    impact.point[0],
    impact.point[1] - 0.045,
    impact.point[2],
  ];
  const source: [number, number, number] = placement ? [
    placement.position[0] - basePosition[0],
    Math.max(.06, placement.position[1] - basePosition[1] + .33),
    placement.position[2] - basePosition[2],
  ] : [.48, .23, .55];

  return (
    <group name={`tile-impact-3d-${impact.kind}`} position={basePosition}>
      <mesh ref={ringRef} geometry={geos.ring} material={mats.ring} rotation={[-Math.PI / 2, 0, 0]} />
      {!staticOnly && mats.echo && mats.piece && mats.accent && (
        <>
          <mesh
            ref={echoRef}
            geometry={geos.echoRing}
            material={mats.echo}
            position={[0, 0.02, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
          />
          {impact.kind === 'SHIELD' && mats.dome && (
            <mesh ref={domeRef} geometry={geos.dome} material={mats.dome} position={[0, -0.02, 0]} />
          )}
          {trap ? <TrapBurst scene={scene} geos={geos} high={quality === 'high'} paused={paused}
            source={source} startedAt={startedAt.current} durationMs={durationMs} piece={mats.piece} accent={mats.accent} />
          : Array.from({ length: particleCount }, (_, i) => (
            <group
              key={i}
              ref={(node) => {
                pieceRefs.current[i] = node;
              }}
            >
              {impact.kind === 'BOOST' && (
                <mesh geometry={geos.streak} material={i % 2 === 0 ? mats.piece : mats.accent} />
              )}
              {impact.kind === 'COIN' && (
                <mesh geometry={geos.coin} material={i % 2 === 0 ? mats.piece : mats.accent} />
              )}
              {(impact.kind === 'MYSTERY' || impact.kind === 'SHIELD') && (
                <mesh geometry={geos.mote} material={i % 2 === 0 ? mats.piece : mats.accent} />
              )}
            </group>
          ))}
        </>
      )}
    </group>
  );
}

export function TileImpact3D({ effects, themeId, placements, quality, paused, reducedMotion }: Impact3DProps) {
  const invalidate = useThree((state) => state.invalidate);
  const geos = useMemo(() => createImpactGeometries(), []);

  useEffect(() => () => {
    Object.values(geos).forEach((g) => g.dispose());
  }, [geos]);

  const staticOnly = quality === 'low' || reducedMotion;
  const animate = !paused && !staticOnly && effects.length > 0;

  useLayoutEffect(() => {
    invalidate();
  }, [effects, staticOnly, paused, invalidate]);

  useFrame(() => {
    if (!animate) return;
    invalidate();
  });

  if (!effects.length) return null;

  return (
    <group name="tile-impact-3d-layer">
      {effects.map((impact) => (
        <ImpactBurstUnit
          key={impact.key}
          impact={impact}
          geos={geos}
          quality={quality}
          staticOnly={staticOnly}
          paused={paused}
          trapScene={trapSceneForTheme(themeId)}
          placement={impact.kind === 'TRAP' ? placements.find(({ id, kind }) => id === impact.nodeId && kind === 'TRAP') : undefined}
        />
      ))}
    </group>
  );
}
