import { useRef } from 'react';
import { useFrame, type ThreeElements } from '@react-three/fiber';
import type { Group, MeshBasicMaterial, PointLight } from 'three';
import { JourneyRoof } from './JourneyLandmark';
import type { TrialSite } from './journey-sites';

type MeshPose = Pick<ThreeElements['mesh'], 'position' | 'rotation' | 'scale'>;
type StoneProps = MeshPose & { color: string; glow?: boolean };
type V3 = [number, number, number];

function Rock({ color, glow, ...pose }: StoneProps) {
  return <mesh {...pose} castShadow><dodecahedronGeometry args={[1, 0]} />
    {glow ? <meshBasicMaterial color={color} toneMapped={false} /> : <meshStandardMaterial color={color} roughness={.94} flatShading />}
  </mesh>;
}
function Slab({ color, glow, ...pose }: StoneProps) {
  return <mesh {...pose} castShadow><boxGeometry args={[1, 1, 1]} />
    {glow ? <meshBasicMaterial color={color} toneMapped={false} /> : <meshStandardMaterial color={color} roughness={.86} />}
  </mesh>;
}
function Post({ color, glow, radius = 1, sides = 8, ...pose }: StoneProps & { radius?: number; sides?: number }) {
  return <mesh {...pose} castShadow><cylinderGeometry args={[radius, radius, 1, sides]} />
    {glow ? <meshBasicMaterial color={color} toneMapped={false} /> : <meshStandardMaterial color={color} roughness={.8} />}
  </mesh>;
}
function Ball({ color, glow, metal = 0, ...pose }: StoneProps & { metal?: number }) {
  return <mesh {...pose} castShadow><icosahedronGeometry args={[1, 1]} />
    {glow ? <meshBasicMaterial color={color} toneMapped={false} /> : <meshStandardMaterial color={color} roughness={.6} metalness={metal} flatShading />}
  </mesh>;
}

/** Thin strand between two points. */
function Strand({ from, to, width = .006, color = '#efe4ff' }: { from: V3; to: V3; width?: number; color?: string }) {
  const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2];
  const length = Math.hypot(dx, dy, dz);
  const yaw = Math.atan2(dx, dz), pitch = Math.acos(dy / (length || 1));
  return <group position={[(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2]} rotation={[0, yaw, 0]}>
    <mesh rotation={[pitch, 0, 0]}><cylinderGeometry args={[width, width, length, 3]} />
      <meshBasicMaterial color={color} toneMapped={false} transparent opacity={.85} /></mesh>
  </group>;
}

/** Orb web in the local XY plane: radial spokes plus a sagging spiral. */
function Web({ radius, spokes = 10, turns = 6, ...pose }: MeshPose & { radius: number; spokes?: number; turns?: number }) {
  const strands: [V3, V3][] = [];
  const at = (a: number, r: number): V3 => [Math.cos(a) * r, Math.sin(a) * r - .06 * r * (1 - Math.abs(Math.sin(a))), 0];
  for (let i = 0; i < spokes; i++) strands.push([[0, 0, 0], at(i / spokes * Math.PI * 2, radius)]);
  const steps = spokes * turns;
  for (let i = 0; i < steps; i++) {
    const r0 = radius * (.12 + .86 * i / steps), r1 = radius * (.12 + .86 * (i + 1) / steps);
    const a0 = i / spokes * Math.PI * 2, a1 = (i + 1) / spokes * Math.PI * 2;
    const mid = (a0 + a1) / 2, sag = .9;
    strands.push([at(a0, r0), at(mid, (r0 + r1) / 2 * sag)], [at(mid, (r0 + r1) / 2 * sag), at(a1, r1)]);
  }
  return <group {...(pose as object)}>
    {strands.map(([a, b], i) => <Strand key={i} from={a} to={b} width={radius * .008} />)}
  </group>;
}

function Pine({ position, size, turn = 0 }: { position: V3; size: number; turn?: number }) {
  return <group position={position} scale={size} rotation={[0, turn, 0]}>
    <mesh position={[.035, .31, 0]} rotation={[0, 0, -.18]} castShadow>
      <cylinderGeometry args={[.039, .074, .63, 7]} /><meshStandardMaterial color="#594438" roughness={1} />
    </mesh>
    <mesh position={[-.1, .44, 0]} rotation={[0, 0, .9]}><cylinderGeometry args={[.02, .03, .3, 5]} /><meshStandardMaterial color="#594438" /></mesh>
    {([
      [-.26, .5, .04, .25, '#244e47'], [.2, .47, -.045, .275, '#356657'],
      [-.071, .62, -.095, .265, '#467d64'], [.06, .74, .035, .19, '#719575'], [.24, .63, .08, .16, '#3d6f55'],
    ] as const).map(([x, y, z, r, color]) =>
      <Rock key={`${x}${y}`} position={[x, y, z]} scale={[r, r * .32, r * .7]} rotation={[0, y * 4, -.13]} color={color} />)}
  </group>;
}

function Moss({ position, size = 1 }: { position: V3; size?: number }) {
  return <group position={position} scale={size}>
    <Rock position={[0, 0, 0]} scale={[.16, .05, .13]} color="#5e8f45" />
    <Rock position={[.08, .02, .05]} scale={[.09, .04, .08]} color="#79a957" />
  </group>;
}

/* ---------------- Ngũ Hành Sơn: a mountain shaped like a vast stone hand, sealed by a golden talisman. ---------------- */

function Finger({ x, z, height, width, curl, lean, tilt = 0, seed }: { x: number; z: number; height: number; width: number; curl: number; lean: number; tilt?: number; seed: number }) {
  // Three rounded phalanges, each bending a little further forward, with dark knuckle creases and moss.
  const tones = ['#9a968a', '#a8a394', '#8e8a7d'];
  const lengths = [.42, .33, .25];
  let node = <group />;
  for (let i = 2; i >= 0; i--) {
    const len = height * lengths[i], w = width * (1 - .14 * i);
    node = <group position={[0, i === 0 ? 0 : height * lengths[i - 1], 0]} rotation={[i === 0 ? 0 : curl * 1.6, 0, 0]}>
      <mesh position={[0, len / 2, 0]} scale={[1, 1, .86]} castShadow>
        <capsuleGeometry args={[w * .5, Math.max(.01, len - w), 4, 10]} />
        <meshStandardMaterial color={tones[(i + seed) % 3]} roughness={.95} flatShading />
      </mesh>
      <mesh position={[0, .01, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, .86, 1]}><torusGeometry args={[w * .5, w * .05, 4, 14]} />
        <meshStandardMaterial color="#5c5a51" /></mesh>
      {[-.2, .15].map((dy) => <mesh key={dy} position={[0, len * (.5 + dy), -w * .42]} scale={[w * .55, w * .03, w * .1]}><boxGeometry />
        <meshStandardMaterial color="#6f6c61" /></mesh>)}
      {i !== 1 && <Rock position={[w * .22, len * .7, w * .3]} scale={[w * .32, w * .1, w * .28]} color="#6c9a4b" />}
      {i === 2 && <mesh position={[0, len - w * .15, -w * .32]} rotation={[.3, 0, 0]} scale={[w * .36, w * .07, w * .3]}><sphereGeometry args={[1, 8, 6]} />
        <meshStandardMaterial color="#c4bdaa" roughness={.5} /></mesh>}
      {node}
    </group>;
  }
  return <group position={[x, .62, z]} rotation={[tilt + curl * .5, 0, lean]}>{node}</group>;
}

function Talisman({ position, rotation }: { position: V3; rotation?: V3 }) {
  const halo = useRef<Group>(null);
  const glow = useRef<MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (halo.current) halo.current.rotation.z = t * .6;
    if (glow.current) glow.current.opacity = .45 + .25 * Math.sin(t * 2.2);
  });
  return <group position={position} rotation={rotation}>
    <Slab position={[0, 0, 0]} scale={[.2, .36, .012]} color="#ffd25e" glow />
    {[-.1, -.03, .04, .11].map((y) => <Slab key={y} position={[0, y, -.008]} scale={[.12, .016, .004]} color="#b12e22" />)}
    <Slab position={[0, .03, -.008]} scale={[.016, .26, .004]} color="#b12e22" />
    <Ball position={[0, .16, -.01]} scale={.03} color="#b12e22" />
    <group ref={halo} position={[0, 0, .02]}>
      <mesh><torusGeometry args={[.3, .012, 6, 32]} /><meshBasicMaterial color="#ffe08a" toneMapped={false} /></mesh>
      {Array.from({ length: 8 }, (_, i) => <Slab key={i} position={[Math.cos(i * Math.PI / 4) * .3, Math.sin(i * Math.PI / 4) * .3, 0]} rotation={[0, 0, i * Math.PI / 4]} scale={[.06, .02, .01]} color="#ffcf55" glow />)}
    </group>
    <mesh position={[0, 0, .03]}><circleGeometry args={[.42, 32]} />
      <meshBasicMaterial ref={glow} color="#ffd978" transparent opacity={.5} depthWrite={false} toneMapped={false} /></mesh>
    <pointLight color="#ffd27a" intensity={1.6} distance={2.4} />
  </group>;
}

function FivePeaks() {
  // Five fingers held closed: upright, side by side and touching, the thumb pressed along the index finger.
  const fingers = [
    { x: -.56, z: -.12, height: 1.15, width: .27, curl: -.02, lean: -.16, tilt: .04 },
    { x: -.31, z: .02, height: 1.72, width: .27, curl: -.02, lean: .02, tilt: 0 },
    { x: -.04, z: .04, height: 1.95, width: .28, curl: -.02, lean: 0, tilt: 0 },
    { x: .23, z: .03, height: 1.82, width: .27, curl: -.02, lean: -.015, tilt: 0 },
    { x: .48, z: .01, height: 1.48, width: .24, curl: -.02, lean: -.035, tilt: 0 },
  ];
  return <group rotation={[0, .48, 0]}>
    {/* Rocky plinth and the palm. */}
    <Rock position={[0, .12, .05]} scale={[1.45, .3, .95]} color="#706d60" />
    {/* Rounded palm with a wrist sinking into the plinth and knuckle bumps. */}
    <mesh position={[0, .45, .08]} rotation={[0, 0, Math.PI / 2]} scale={[1, 1, .55]} castShadow>
      <capsuleGeometry args={[.36, 1.25, 4, 14]} /><meshStandardMaterial color="#949083" roughness={.95} flatShading />
    </mesh>
    <mesh position={[.1, .28, .3]} scale={[1, .5, .7]}><sphereGeometry args={[.6, 12, 8]} /><meshStandardMaterial color="#86837a" flatShading /></mesh>
    {[-.95, -.5, -.02, .46, .88].map((x, i) => <mesh key={x} position={[x, .66, -.08]} scale={[1, .7, .9]}><sphereGeometry args={[.15, 10, 8]} />
      <meshStandardMaterial color={i % 2 ? '#a39e90' : '#999588'} flatShading /></mesh>)}
    {[[-.6, .5, -.1], [.3, .38, -.14], [.7, .55, .2]].map(([x, y, z], i) => <Moss key={i} position={[x, y, z]} size={1.1} />)}
    {fingers.map((f, i) => <Finger key={i} {...f} seed={i} />)}
    {/* Golden seal on the tallest peak, with prayer ropes between fingertips. */}
    <Talisman position={[-.04, 2.78, -.16]} rotation={[-.05, 0, 0]} />
    {/* A golden rope binds the gathered fingertips, hung with paper charms. */}
    <mesh position={[-.08, 1.45, .02]} rotation={[Math.PI / 2, 0, 0]} scale={[1.75, .55, 1]}><torusGeometry args={[.36, .018, 6, 24]} />
      <meshStandardMaterial color="#d9b45a" metalness={.4} roughness={.5} /></mesh>
    {[-.42, -.16, .1, .36].map((x) => <Slab key={x} position={[x, 1.33, -.19]} scale={[.05, .11, .006]} color="#f2d36b" glow />)}
    {/* Cave mouth beneath the palm where the trapped monkey king rests — only a dim glow and two eyes. */}
    <Rock position={[-.12, .3, -.55]} scale={[.34, .24, .14]} color="#2a2824" />
    <Ball position={[-.2, .32, -.66]} scale={.025} color="#ffcc4d" glow />
    <Ball position={[-.05, .32, -.66]} scale={.025} color="#ffcc4d" glow />
    {/* Stone stele, moss, shrubs and pines. */}
    <Slab position={[.55, .38, -.62]} scale={[.22, .42, .07]} rotation={[0, -.2, 0]} color="#a7a291" />
    <Slab position={[.55, .62, -.62]} scale={[.27, .06, .1]} rotation={[0, -.2, 0]} color="#7d796c" />
    {[.46, .38, .3, .22].map((y) => <Slab key={y} position={[.55, y + .1, -.665]} scale={[.12, .025, .005]} rotation={[0, -.2, 0]} color="#3d3a33" />)}
    <Moss position={[-.85, .33, -.35]} size={1.4} /><Moss position={[.9, .3, -.2]} size={1.2} /><Moss position={[.2, .6, -.3]} />
    <Moss position={[-.5, 1.2, -.22]} size={.8} /><Moss position={[.45, 1.35, -.2]} size={.8} />
    <Pine position={[-1.18, .2, -.42]} size={.7} turn={.58} />
    <Pine position={[1.15, .18, -.3]} size={.55} turn={-.68} />
    <Pine position={[-.5, 1.9, -.05]} size={.35} turn={1.2} />
    <Pine position={[.88, 1.62, 0]} size={.3} turn={.2} />
    {[[-.7, -.7], [-.35, -.78], [.2, -.8], [.95, -.62]].map(([x, z], i) =>
      <Ball key={i} position={[x, .14, z]} scale={[.06, .04, .06]} color={i % 2 ? '#f2d36b' : '#e98bd0'} />)}
  </group>;
}

/* ---------------- Hỏa Diệm Sơn: jagged volcanic ridges split by glowing lava, flickering flames and embers. ---------------- */

function Flame({ position, size = 1, phase = 0 }: { position: V3; size?: number; phase?: number }) {
  const group = useRef<Group>(null);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime() * 3 + phase;
    if (group.current) group.current.scale.set(size * (1 + .08 * Math.sin(t * 1.7)), size * (1 + .22 * Math.sin(t) + .1 * Math.sin(t * 2.3)), size);
  });
  return <group ref={group} position={position}>
    <mesh position={[0, .11, 0]}><coneGeometry args={[.07, .24, 6]} /><meshBasicMaterial color="#ff5a1f" toneMapped={false} transparent opacity={.9} /></mesh>
    <mesh position={[0, .09, -.005]}><coneGeometry args={[.045, .17, 6]} /><meshBasicMaterial color="#ffb03a" toneMapped={false} /></mesh>
    <mesh position={[0, .06, -.01]}><coneGeometry args={[.022, .09, 5]} /><meshBasicMaterial color="#fff1a8" toneMapped={false} /></mesh>
  </group>;
}

const emberSeeds = Array.from({ length: 14 }, (_, i) => [Math.sin(i * 12.9) * .9, Math.cos(i * 7.3) * .55, i / 14] as const);

function Embers() {
  const group = useRef<Group>(null);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime() * .35;
    group.current?.children.forEach((child, i) => {
      const [x, , offset] = emberSeeds[i];
      const p = (t + offset) % 1;
      child.position.y = .4 + p * 1.6;
      child.position.x = x + Math.sin((t + offset) * 6) * .05;
      child.scale.setScalar(.018 * (1 - p) + .001);
    });
  });
  return <group ref={group}>
    {emberSeeds.map(([x, z], i) => <mesh key={i} position={[x, .5, z]} scale={.015}><icosahedronGeometry args={[1, 0]} />
      <meshBasicMaterial color={i % 2 ? '#ffb347' : '#ff6a2a'} toneMapped={false} /></mesh>)}
  </group>;
}

function LavaGlow() {
  const material = useRef<MeshBasicMaterial>(null);
  const light = useRef<PointLight>(null);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (material.current) material.current.opacity = .7 + .25 * Math.sin(t * 2.4);
    if (light.current) light.current.intensity = 1.6 + .5 * Math.sin(t * 3.1);
  });
  return <>
    <mesh position={[.05, .2, -.5]} rotation={[-Math.PI / 2, 0, 0]} scale={[1, .62, 1]}><circleGeometry args={[.42, 20]} />
      <meshBasicMaterial ref={material} color="#ff6a1f" toneMapped={false} transparent /></mesh>
    <mesh position={[.05, .205, -.5]} rotation={[-Math.PI / 2, 0, 0]} scale={[1, .62, 1]}><ringGeometry args={[.25, .3, 20]} />
      <meshBasicMaterial color="#ffd36a" toneMapped={false} /></mesh>
    <pointLight ref={light} position={[0, .7, -.55]} color="#ff7a3a" intensity={1.8} distance={3} />
  </>;
}

function FlameMountain() {
  const ridges: [number, number, number, number, number][] = [
    [-.92, .12, .95, .36, .28], [-.5, .05, 1.35, .42, .12], [-.05, .15, 1.7, .48, -.04], [.42, .05, 1.3, .42, -.16], [.88, .12, .9, .34, -.3],
    [-.3, .45, 1.1, .4, .1], [.25, .48, 1.2, .4, -.1],
  ];
  const rock = ['#7a3b32', '#8e4637', '#5e2f30', '#a0533c', '#4a2a2e'];
  return <group rotation={[0, .38, 0]}>
    <Rock position={[0, .12, .05]} scale={[1.38, .28, 1.0]} color="#4b2e2c" />
    <Rock position={[0, .2, -.2]} scale={[1.1, .14, .62]} color="#5c3530" />
    {ridges.map(([x, z, h, w, lean], i) => <group key={i} position={[x, .18, z]} rotation={[0, i * .9, lean]}>
      <Rock position={[0, h * .32, 0]} scale={[w, h * .4, w * .82]} rotation={[.08, 0, 0]} color={rock[i % 5]} />
      <Rock position={[w * .12, h * .68, 0]} scale={[w * .66, h * .3, w * .6]} rotation={[0, .6, .1]} color={rock[(i + 1) % 5]} />
      <mesh position={[w * .2, h * .95, 0]} rotation={[0, i, -.08]} castShadow><coneGeometry args={[w * .36, h * .3, 5]} />
        <meshStandardMaterial color="#3a2326" flatShading /></mesh>
      <Slab position={[0, h * .42, -w * .74]} rotation={[.15, 0, .25]} scale={[.03, h * .55, .02]} color={i % 2 ? '#ffb556' : '#ff6a2a'} glow />
      <Slab position={[w * .3, h * .3, -w * .7]} rotation={[.15, 0, -.4]} scale={[.022, h * .3, .02]} color="#ff8a3a" glow />
      {i < 5 && <Flame position={[w * .2, h * 1.05, 0]} size={.9 + (i % 3) * .25} phase={i * 1.3} />}
    </group>)}
    {[[-.35, -.25, .5], [.1, -.3, -.2], [.5, -.25, -.5]].map(([x, z, r], i) =>
      <Slab key={i} position={[x, .24, z]} rotation={[-.2, r, 0]} scale={[.05, .015, .42]} color={i % 2 ? '#ffa040' : '#ff6020'} glow />)}
    <LavaGlow />
    {[-.6, -.25, .25, .7, .95].map((x, i) => <Flame key={x} position={[x, .2, -.65 + (i % 2) * .1]} size={.5 + .15 * (i % 3)} phase={i * 2.1} />)}
    <Embers />
    {[[-1.15, -.35, .7], [1.12, -.45, -.5]].map(([x, z, turn], i) => <group key={i} position={[x, .18, z]} rotation={[0, turn, 0]}>
      <mesh position={[0, .25, 0]} rotation={[0, 0, .12]}><cylinderGeometry args={[.018, .04, .5, 5]} /><meshStandardMaterial color="#2b1f1d" /></mesh>
      <mesh position={[.07, .42, 0]} rotation={[0, 0, -.9]}><cylinderGeometry args={[.008, .016, .22, 4]} /><meshStandardMaterial color="#2b1f1d" /></mesh>
      <mesh position={[-.06, .36, 0]} rotation={[0, 0, .8]}><cylinderGeometry args={[.008, .015, .18, 4]} /><meshStandardMaterial color="#2b1f1d" /></mesh>
    </group>)}
    {/* The great palm-leaf fan planted beside the trail. */}
    <group position={[.98, .2, -.62]} rotation={[0, -.3, -.25]}>
      <mesh position={[0, .38, 0]}><cylinderGeometry args={[.02, .028, .76, 6]} /><meshStandardMaterial color="#8a6a42" /></mesh>
      <mesh position={[0, .86, 0]} scale={[.26, .32, .03]}><sphereGeometry args={[1, 14, 10]} /><meshStandardMaterial color="#6aa84f" roughness={.7} /></mesh>
      <Slab position={[0, .86, -.025]} scale={[.012, .6, .01]} color="#d9e89a" />
      {[-.4, -.2, 0, .2, .4].map((a) => <Slab key={a} position={[Math.sin(a) * .11, .86 + Math.cos(a) * .12, -.026]} rotation={[0, 0, -a]} scale={[.006, .22, .006]} color="#b9d77d" />)}
      <mesh position={[0, .52, -.01]}><torusGeometry args={[.035, .01, 5, 12]} /><meshStandardMaterial color="#d8b35a" metalness={.5} /></mesh>
      <Slab position={[0, .5, -.02]} scale={[.02, .12, .005]} color="#c0392b" />
    </group>
    {[[-.05, 2.05, .15, .22], [-.5, 1.7, .05, .17], [.42, 1.65, .05, .16]].map(([x, y, z, r], i) =>
      <mesh key={i} position={[x, y, z]} scale={[r, r * .7, r]}><icosahedronGeometry args={[1, 1]} />
        <meshStandardMaterial color="#6d6262" transparent opacity={.45} depthWrite={false} flatShading /></mesh>)}
  </group>;
}

/* ---------------- Bàn Tơ Động: a rock arch shrouded in silk, glowing violet within. ---------------- */

function CaveGlow() {
  const core = useRef<MeshBasicMaterial>(null);
  useFrame(({ clock }) => { if (core.current) core.current.opacity = .55 + .2 * Math.sin(clock.getElapsedTime() * 1.7); });
  return <>
    <mesh position={[0, .55, -.05]} scale={[.62, .5, .2]}><sphereGeometry args={[1, 16, 12]} />
      <meshBasicMaterial color="#1a1226" /></mesh>
    <mesh position={[0, .5, -.2]} scale={[.42, .34, .05]}><sphereGeometry args={[1, 16, 12]} />
      <meshBasicMaterial ref={core} color="#a45cff" transparent opacity={.6} toneMapped={false} depthWrite={false} /></mesh>
    <pointLight position={[0, .55, -.45]} color="#b06bff" intensity={2.2} distance={2.6} />
  </>;
}

function Cocoon({ position, length }: { position: V3; length: number }) {
  return <group position={position}>
    <Strand from={[0, 0, 0]} to={[0, -length, 0]} width={.005} />
    <mesh position={[0, -length - .07, 0]} scale={[.045, .085, .045]}><sphereGeometry args={[1, 8, 8]} />
      <meshStandardMaterial color="#efe3f7" roughness={.9} /></mesh>
    {[-.03, 0, .03].map((y) => <mesh key={y} position={[0, -length - .07 + y, 0]}><torusGeometry args={[.044, .004, 3, 10]} /><meshBasicMaterial color="#d7c4e8" /></mesh>)}
  </group>;
}

function SilkCave() {
  const crystals: [number, number, number, number, number][] = [[-.95, -.55, .16, .2, -.3], [-.82, -.62, .1, .16, .4], [.92, -.5, .14, .2, .3], [1.04, -.4, .09, .13, -.4], [.35, -.72, .08, .12, .2]];
  return <group rotation={[0, .54, 0]}>
    {/* Plinth, cliff mass and arch. */}
    <Rock position={[0, .1, 0]} scale={[1.35, .26, .95]} color="#3e3547" />
    <Rock position={[0, .9, .35]} scale={[1.2, .8, .55]} rotation={[.1, .2, 0]} color="#4d4659" />
    <Rock position={[-.78, .55, -.05]} scale={[.36, .62, .45]} rotation={[.12, .4, .18]} color="#5d566b" />
    <Rock position={[.8, .52, -.05]} scale={[.34, .58, .42]} rotation={[.1, -.5, -.2]} color="#625b70" />
    <Rock position={[-.45, 1.05, -.12]} scale={[.42, .22, .32]} rotation={[0, .3, .35]} color="#6b6680" />
    <Rock position={[.4, 1.08, -.12]} scale={[.45, .22, .32]} rotation={[0, -.3, -.3]} color="#6b6680" />
    <Rock position={[0, 1.18, -.1]} scale={[.38, .18, .3]} color="#77728a" />
    <Rock position={[-.1, 1.55, .3]} scale={[.55, .38, .4]} color="#57506a" />
    {/* Dripping rock teeth around the mouth. */}
    {[-.45, -.25, -.05, .15, .35].map((x, i) => <mesh key={x} position={[x, .98 - (i % 2) * .05, -.22]} rotation={[Math.PI, 0, 0]}>
      <coneGeometry args={[.045, .16 + (i % 3) * .05, 5]} /><meshStandardMaterial color="#5a536a" flatShading /></mesh>)}
    <CaveGlow />
    {/* Great web across the mouth and smaller webs in the corners. */}
    <Web position={[0, .58, -.3]} radius={.5} spokes={12} turns={7} />
    <Web position={[-.82, 1.0, -.35]} rotation={[0, .4, .3]} radius={.28} spokes={8} turns={4} />
    <Web position={[.86, .95, -.32]} rotation={[0, -.4, -.2]} radius={.26} spokes={8} turns={4} />
    {/* Anchor strands from the web to the rocks. */}
    {([[-.5, .58], [.5, .58], [0, 1.08], [-.35, .1], [.35, .1]] as const).map(([x, y], i) =>
      <Strand key={i} from={[x * 1.0, y, -.3]} to={[x * 1.6, y + (y > .5 ? .2 : -.02), -.28]} width={.005} />)}
    {/* A small decorative spider at the hub. */}
    <group position={[.06, .62, -.33]}>
      <Ball position={[0, 0, 0]} scale={[.04, .05, .03]} color="#2b1d33" />
      <Ball position={[0, -.06, 0]} scale={[.055, .065, .045]} color="#3a2445" />
      <Ball position={[0, -.07, -.04]} scale={.015} color="#d63c8b" glow />
      {[-1, 1].flatMap((s) => [0, 1, 2, 3].map((k) =>
        <Strand key={`${s}${k}`} from={[0, -.02, 0]} to={[s * .1, .04 - k * .045, -.01]} width={.004} color="#2b1d33" />))}
    </group>
    {/* Hanging cocoons from the lintel. */}
    <Cocoon position={[-.3, 1.0, -.25]} length={.22} />
    <Cocoon position={[.22, 1.0, -.26]} length={.32} />
    <Cocoon position={[-.62, .92, -.3]} length={.14} />
    {/* Purple crystals glowing among the boulders. */}
    {crystals.map(([x, z, r, h, tilt], i) => <group key={i} position={[x, .2, z]} rotation={[0, 0, tilt]}>
      <mesh position={[0, h / 2, 0]}><coneGeometry args={[r * .45, h, 5]} /><meshBasicMaterial color={i % 2 ? '#c890ff' : '#a66cf0'} toneMapped={false} /></mesh>
      <mesh position={[r * .3, h * .3, 0]} rotation={[0, 0, -.5]}><coneGeometry args={[r * .25, h * .6, 5]} /><meshBasicMaterial color="#e3c4ff" toneMapped={false} /></mesh>
    </group>)}
    {/* Dead twisted tree draped with silk. */}
    <group position={[-1.12, .18, -.45]} rotation={[0, .9, 0]}>
      <mesh position={[0, .32, 0]} rotation={[0, 0, .18]}><cylinderGeometry args={[.025, .05, .64, 6]} /><meshStandardMaterial color="#4a3c3a" /></mesh>
      <mesh position={[.09, .62, 0]} rotation={[0, 0, -.8]}><cylinderGeometry args={[.012, .022, .3, 5]} /><meshStandardMaterial color="#4a3c3a" /></mesh>
      <mesh position={[-.1, .55, 0]} rotation={[0, 0, .9]}><cylinderGeometry args={[.012, .02, .26, 5]} /><meshStandardMaterial color="#4a3c3a" /></mesh>
      <Strand from={[.2, .7, 0]} to={[-.2, .62, 0]} width={.004} />
      <Strand from={[.2, .7, 0]} to={[.05, .35, 0]} width={.004} />
      <Strand from={[-.2, .62, 0]} to={[.05, .35, 0]} width={.004} />
    </group>
    {/* Violet mist on the ground. */}
    {[[-.4, -.55, .35], [.25, -.6, .3], [.7, -.35, .25], [-.75, -.2, .25]].map(([x, z, r], i) =>
      <mesh key={i} position={[x, .22, z]} scale={[r, .05, r * .7]}><sphereGeometry args={[1, 12, 8]} />
        <meshBasicMaterial color="#c9a6ff" transparent opacity={.28} depthWrite={false} toneMapped={false} /></mesh>)}
    <Pine position={[1.15, .15, -.2]} size={.45} turn={.9} />
  </group>;
}

/* ---------------- Linh Sơn: terraced temple complex at the finish. ---------------- */

function SeatedStatue({ position, size = 1 }: { position: V3; size?: number }) {
  return <group position={position} scale={size}>
    <Slab position={[0, .04, 0]} scale={[.2, .08, .18]} color="#c9b68a" />
    <Ball position={[0, .16, 0]} scale={[.09, .1, .08]} color="#e5b547" metal={.5} />
    <Ball position={[0, .1, -.02]} scale={[.11, .045, .08]} color="#d9a63b" metal={.5} />
    <Ball position={[0, .3, 0]} scale={.05} color="#efc45a" metal={.5} />
    <Ball position={[0, .35, 0]} scale={.022} color="#d9a63b" metal={.5} />
    <mesh position={[0, .28, .04]}><torusGeometry args={[.09, .008, 5, 20]} /><meshBasicMaterial color="#ffe28c" toneMapped={false} /></mesh>
  </group>;
}

function Banner({ position, color }: { position: V3; color: string }) {
  return <group position={position}>
    <Post position={[0, .3, 0]} scale={[1, .6, 1]} radius={.008} color="#6b4a32" />
    <Slab position={[0, .44, -.035]} scale={[.008, .26, .06]} color={color} />
    <Ball position={[0, .61, 0]} scale={.014} color="#e8c46a" metal={.6} />
  </group>;
}

function Halo() {
  const ring = useRef<Group>(null);
  useFrame(({ clock }) => { if (ring.current) ring.current.rotation.z = clock.getElapsedTime() * .25; });
  return <group position={[0, .95, .26]}>
    <mesh><circleGeometry args={[.62, 40]} /><meshBasicMaterial color="#fff1b8" transparent opacity={.28} depthWrite={false} toneMapped={false} /></mesh>
    <group ref={ring}>
      <mesh><torusGeometry args={[.62, .01, 6, 48]} /><meshBasicMaterial color="#ffe08a" toneMapped={false} /></mesh>
      {Array.from({ length: 16 }, (_, i) => <Slab key={i} position={[Math.cos(i * Math.PI / 8) * .7, Math.sin(i * Math.PI / 8) * .7, 0]} rotation={[0, 0, i * Math.PI / 8]} scale={[.1, .012, .005]} color="#ffd96e" glow />)}
    </group>
  </group>;
}

function ShrineLantern({ position }: { position: V3 }) {
  return <group position={position}>
    <Slab position={[0, .115, 0]} scale={[.019, .13, .021]} color="#b89453" />
    <mesh position={[0, .011, 0]} scale={[1, 1.24, 1]}>
      <sphereGeometry args={[.05, 10, 8]} /><meshStandardMaterial color="#d95335" emissive="#fa581d" emissiveIntensity={.5} />
    </mesh>
    {[-.05, .054].map((y) => <Slab key={y} position={[0, y, 0]} scale={[.06, .022, .06]} color="#e2a14a" />)}
    <Slab position={[0, -.085, 0]} scale={[.016, .045, .017]} color="#a33c30" />
  </group>;
}

function Hall({ width, depth, height, roof, position, door = true }: { width: number; depth: number; height: number; roof: number; position: V3; door?: boolean }) {
  const columns = 5;
  return <group position={position}>
    <Slab position={[0, .02, 0]} scale={[width + .08, .04, depth + .08]} color="#cfc3a2" />
    <Slab position={[0, height / 2 + .04, .02]} scale={[width * .9, height, depth * .8]} color="#a8402f" />
    {Array.from({ length: columns }, (_, i) => {
      const x = (i / (columns - 1) - .5) * width * .92;
      return <group key={i}>
        <Post position={[x, height / 2 + .04, -depth / 2]} scale={[1, height, 1]} radius={width * .022} color="#b8432f" />
        <Post position={[x, .06, -depth / 2]} scale={[1, .04, 1]} radius={width * .035} color="#d4c39a" />
      </group>;
    })}
    <Slab position={[0, height + .02, -depth / 2]} scale={[width * .96, height * .12, .02]} color="#d2a44a" />
    {[-.3, -.15, 0, .15, .3].map((x) => <Slab key={x} position={[x * width, height * .93, -depth / 2 - .005]} scale={[width * .07, height * .06, .01]} color="#2f6f69" />)}
    {door && <>
      <Slab position={[0, height * .42 + .04, -depth * .41]} scale={[width * .24, height * .8, .02]} color="#5b2a20" />
      <Slab position={[0, height * .42 + .04, -depth * .42]} scale={[width * .02, height * .8, .022]} color="#d8b35a" />
      {[-.5, .5].map((s) => <Ball key={s} position={[s * width * .05, height * .45, -depth * .43]} scale={.012} color="#e8c46a" metal={.6} />)}
      <Slab position={[0, height * 1.05, -depth / 2 - .02]} scale={[width * .26, height * .14, .015]} color="#1f3d3a" />
      <Slab position={[0, height * 1.05, -depth / 2 - .03]} scale={[width * .2, height * .07, .005]} color="#f2c75a" glow />
    </>}
    <JourneyRoof y={height + .04} radius={roof} />
  </group>;
}

export function LinhSonGate() {
  const steps = 7;
  return <group name="linh-son-finish" rotation={[0, .54, 0]} scale={1.08}>
    {/* Three stone terraces with carved rims. */}
    <Slab position={[0, .04, .12]} scale={[1.28, .1, 1.18]} color="#9d917a" />
    <Slab position={[0, .14, .2]} scale={[1.08, .1, .92]} color="#c8bb98" />
    <Slab position={[0, .23, .26]} scale={[.88, .08, .72]} color="#d8c9a5" />
    {[-.62, .62].map((x) => Array.from({ length: 7 }, (_, i) =>
      <Post key={`${x}${i}`} position={[x * (i < 7 ? 1 : 1), .13, -.45 + i * .17]} scale={[1, .08, 1]} radius={.018} color="#e2d6b6" />))}
    {/* Grand stair with balustrades. */}
    {Array.from({ length: steps }, (_, i) =>
      <Slab key={i} position={[0, .03 + i * .03, -.62 + i * .05]} scale={[.32, .03, .07]} color={i % 2 ? '#e3d7b8' : '#d3c6a3'} />)}
    {[-1, 1].map((s) => <group key={s}>
      <Slab position={[s * .19, .12, -.47]} scale={[.035, .06, .38]} rotation={[-.38, 0, 0]} color="#ece2c6" />
      <Post position={[s * .19, .1, -.66]} scale={[1, .12, 1]} radius={.026} color="#ece2c6" />
      <Ball position={[s * .19, .17, -.66]} scale={.026} color="#e8c46a" metal={.5} />
      <SeatedStatue position={[s * .33, .19, -.36]} size={.75} />
    </group>)}
    {/* Main hall with a two-tier golden-ridged roof, flanking halls and gate. */}
    <Hall position={[0, .27, .36]} width={.7} depth={.46} height={.32} roof={.48} />
    <group position={[0, .27, .36]}>
      <Slab position={[0, .62, .02]} scale={[.42, .16, .28]} color="#a8402f" />
      <JourneyRoof y={.7} radius={.31} />
      <mesh position={[0, .96, 0]}><octahedronGeometry args={[.05, 0]} /><meshStandardMaterial color="#ecc478" metalness={.5} roughness={.4} /></mesh>
      {[0, .05, .1].map((y) => <Post key={y} position={[0, .87 + y, 0]} scale={[1, .03, 1]} radius={.022 - y * .1} color="#e3b54f" />)}
    </group>
    <Hall position={[-.5, .18, .3]} width={.26} depth={.26} height={.2} roof={.19} door={false} />
    <Hall position={[.5, .18, .3]} width={.26} depth={.26} height={.2} roof={.19} door={false} />
    <Halo />
    {/* Incense burner and lanterns in the courtyard. */}
    <group position={[0, .27, -.1]}>
      <Post position={[0, .04, 0]} scale={[1, .06, 1]} radius={.06} sides={6} color="#6f5a3a" />
      <Ball position={[0, .1, 0]} scale={[.06, .045, .06]} color="#8a6a3a" metal={.4} />
      {[0, .03, -.02].map((x, i) => <Strand key={i} from={[x, .14, 0]} to={[x * 2 + .02, .38 + i * .05, .02]} width={.004} color="#f3ead8" />)}
    </group>
    {[-.42, .42].map((x) => <ShrineLantern key={x} position={[x, .44, -.2]} />)}
    {[-.58, .58].map((x) => <ShrineLantern key={x} position={[x, .3, -.5]} />)}
    {/* Prayer banners and pines along the terrace. */}
    {[['#d94e36', -.58, .05], ['#f2c75a', -.58, .25], ['#2f6f69', .58, .05], ['#e98bd0', .58, .25]].map(([c, x, z], i) =>
      <Banner key={i} position={[x as number, .16, z as number]} color={c as string} />)}
    <Pine position={[-.72, .08, .62]} size={.5} turn={.4} />
    <Pine position={[.72, .08, .6]} size={.46} turn={-1.1} />
    {[[-.35, -.6], [.35, -.62], [-.52, -.35], [.52, -.32]].map(([x, z], i) =>
      <Ball key={i} position={[x, .1, z]} scale={[.07, .04, .06]} color={i % 2 ? '#f4a9c4' : '#5f9444'} />)}
  </group>;
}

const Dioramas = { 'five-peaks': FivePeaks, 'flame-mountain': FlameMountain, 'silk-cave': SilkCave };

export function JourneyTrials({ sites }: { sites: TrialSite[] }) {
  return <>{sites.map(({ id, point, scale }) => {
    const Scene = Dioramas[id];
    return <group key={id} name={id} position={point} scale={scale}><Scene /></group>;
  })}</>;
}
