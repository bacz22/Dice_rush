import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { DoubleSide, type Group, type Mesh, type MeshBasicMaterial, type PointLight } from 'three';

type V3 = [number, number, number];
const snow = '#f4f8fc', snowShade = '#d9e6f2';
const iceDeep = '#2f5f9e', ice = '#4d86c6', iceLight = '#8ec2ee', icePale = '#c6e6fb';
const stone = '#8c96a3', stoneDark = '#5f6a78', wood = '#6d4c33';

function Box({ position, scale, color, rotation = [0, 0, 0], rough = .8 }: { position: V3; scale: V3; color: string; rotation?: V3; rough?: number }) {
  return <mesh position={position} rotation={rotation} scale={scale} castShadow receiveShadow>
    <boxGeometry /><meshStandardMaterial color={color} roughness={rough} flatShading /></mesh>;
}
function Prism({ position, radius, height, color, sides = 6, top = 1, rotation = [0, 0, 0], glossy = false }: {
  position: V3; radius: number; height: number; color: string; sides?: number; top?: number; rotation?: V3; glossy?: boolean;
}) {
  return <mesh position={position} rotation={rotation} castShadow receiveShadow>
    <cylinderGeometry args={[radius * top, radius, height, sides]} />
    <meshStandardMaterial color={color} roughness={glossy ? .18 : .75} metalness={glossy ? .12 : 0} flatShading /></mesh>;
}
function Spire({ position, radius, height, color, sides = 6, glossy = true }: { position: V3; radius: number; height: number; color: string; sides?: number; glossy?: boolean }) {
  return <mesh position={position} castShadow>
    <coneGeometry args={[radius, height, sides]} />
    <meshStandardMaterial color={color} roughness={glossy ? .2 : .7} metalness={glossy ? .1 : 0} flatShading /></mesh>;
}
function Glow({ position, scale, color }: { position: V3; scale: V3; color: string }) {
  return <mesh position={position} scale={scale}><boxGeometry /><meshBasicMaterial color={color} toneMapped={false} /></mesh>;
}
function SnowCap({ position, radius, flat = .3 }: { position: V3; radius: number; flat?: number }) {
  return <mesh position={position} scale={[1, flat, 1]} castShadow>
    <icosahedronGeometry args={[radius, 1]} /><meshStandardMaterial color={snow} roughness={.95} flatShading /></mesh>;
}
/** A cluster of hexagonal ice crystals with pointed tips. */
export function CrystalCluster({ position, scale = 1, seed = 0, glow = false }: { position: V3; scale?: number; seed?: number; glow?: boolean }) {
  const shards = [[0, 0, 0, .55, 0], [.13, 0, .05, .36, .45], [-.12, 0, .06, .32, -.5], [.04, 0, -.13, .28, .35], [-.05, 0, .14, .22, -.3]];
  return <group position={position} scale={scale}>
    {shards.map(([x, , z, h, lean], i) => <group key={i} position={[x, 0, z]} rotation={[lean * .5 * Math.cos(seed + i), 0, lean]}>
      <mesh position={[0, h / 2, 0]} castShadow><cylinderGeometry args={[.045 + h * .07, .05 + h * .08, h, 6]} />
        <meshStandardMaterial color={i % 2 ? iceLight : '#6fb4ec'} roughness={.12} metalness={.15} emissive={glow ? '#2a7fc0' : '#0d2c45'} emissiveIntensity={glow ? .6 : .4} flatShading /></mesh>
      <mesh position={[0, h + .06 + h * .05, 0]} castShadow><coneGeometry args={[.045 + h * .07, .12 + h * .1, 6]} />
        <meshStandardMaterial color={icePale} roughness={.1} metalness={.15} emissive={glow ? '#2a7fc0' : '#0d2c45'} emissiveIntensity={glow ? .6 : .4} flatShading /></mesh>
    </group>)}
  </group>;
}

/** Blue ice palace: terraced plinth, crystal curtain walls, a tall keep with spires and glowing windows. */
export function IceCastle({ position, scale = 1, yaw = Math.PI / 4, animate = true }: { position: V3; scale?: number; yaw?: number; animate?: boolean }) {
  const light = useRef<PointLight>(null);
  const windows = useRef<MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    if (!animate) return;
    const t = clock.getElapsedTime();
    if (light.current) light.current.intensity = 1.6 + Math.sin(t * 1.7) * .35;
    if (windows.current) windows.current.color.setHSL(.55, .9, .72 + Math.sin(t * 2.1) * .06);
  });
  const tower = (x: number, z: number, r: number, h: number, key: number) => <group key={key} position={[x, 0, z]}>
    <Prism position={[0, h / 2 + .2, 0]} radius={r} height={h} color={key % 2 ? ice : iceDeep} top={.88} glossy />
    {[.3, .6].map((f) => <mesh key={f} position={[0, .2 + h * f, 0]}><cylinderGeometry args={[r * 1.02 - f * .05, r * 1.02 - f * .05, .03, 6]} />
      <meshStandardMaterial color={iceLight} roughness={.2} flatShading /></mesh>)}
    {[0, 1, 2, 3, 4, 5].map((k) => <Box key={k} position={[Math.sin(k * Math.PI / 3) * r * .82, .2 + h + .04, Math.cos(k * Math.PI / 3) * r * .82]}
      scale={[r * .38, .09, r * .38]} color={iceLight} rotation={[0, k * Math.PI / 3, 0]} rough={.25} />)}
    <Spire position={[0, .2 + h + .3, 0]} radius={r * .95} height={.6} color={iceLight} />
    <Spire position={[0, .2 + h + .66, 0]} radius={r * .3} height={.22} color={icePale} />
    <Glow position={[0, .2 + h * .62, -r * .9]} scale={[r * .32, .14, .01]} color="#bff1ff" />
  </group>;
  return <group name="frost-ice-castle" position={position} rotation={[0, yaw, 0]} scale={scale}>
    {/* Terraced ice plinth with steps up to the gate. */}
    <Prism position={[0, .06, 0]} radius={1.28} height={.18} color={snowShade} sides={8} top={.96} />
    <Prism position={[0, .18, .05]} radius={1.1} height={.12} color={iceDeep} sides={8} top={.97} glossy />
    {[0, 1, 2].map((i) => <Box key={i} position={[0, .05 + i * .05, -1.12 + i * .11]} scale={[.5, .05, .14]} color={i % 2 ? iceLight : snow} rough={.4} />)}
    {/* Curtain walls with crenels. */}
    {[[-.62, .05, 0, 1.06], [.62, .05, 0, 1.06], [0, .05, .6, 1.24], [0, .05, -.6, .4]].map(([x, , z, len], i) =>
      <group key={i} position={[x, 0, z]} rotation={[0, i < 2 ? Math.PI / 2 : 0, 0]}>
        <Box position={[0, .45, 0]} scale={[len, .5, .16]} color={ice} rough={.25} />
        {Array.from({ length: Math.round(len / .18) }, (_, k) => <Box key={k} position={[-len / 2 + .09 + k * .18, .74, 0]} scale={[.09, .08, .17]} color={iceLight} rough={.25} />)}
        <Box position={[0, .26, -.085]} scale={[len, .06, .01]} color={iceLight} rough={.2} />
      </group>)}
    {/* Gatehouse facing the camera. */}
    <Box position={[-.32, .5, -.62]} scale={[.24, .6, .2]} color={iceDeep} rough={.25} />
    <Box position={[.32, .5, -.62]} scale={[.24, .6, .2]} color={iceDeep} rough={.25} />
    <Box position={[0, .74, -.62]} scale={[.42, .14, .2]} color={ice} rough={.25} />
    <mesh position={[0, .42, -.7]}><circleGeometry args={[.17, 16, 0, Math.PI]} /><meshStandardMaterial color="#14284a" side={DoubleSide} /></mesh>
    <Box position={[0, .33, -.7]} scale={[.34, .18, .01]} color="#14284a" />
    {/* Corner towers and the central keep. */}
    {tower(-.62, -.6, .2, .82, 1)}{tower(.62, -.6, .2, .82, 2)}{tower(-.62, .6, .22, 1.05, 3)}{tower(.62, .6, .22, 1.05, 4)}
    <Prism position={[0, .75, .12]} radius={.42} height={1.1} color={iceDeep} glossy top={.9} />
    <Prism position={[0, 1.5, .12]} radius={.3} height={.5} color={ice} glossy top={.86} />
    <Spire position={[0, 2.12, .12]} radius={.34} height={.85} color={iceLight} />
    <Spire position={[0, 2.66, .12]} radius={.08} height={.3} color={icePale} />
    {[-1, 1].map((s) => <group key={s}>
      <Prism position={[s * .3, 1.2, -.02]} radius={.13} height={.8} color={ice} glossy top={.85} />
      <Spire position={[s * .3, 1.82, -.02]} radius={.15} height={.46} color={iceLight} />
    </group>)}
    {/* Glowing windows on the keep. */}
    {[[-.14, .82], [.14, .82], [0, 1.15], [-.16, 1.5], [.16, 1.5]].map(([x, y], i) =>
      <mesh key={i} position={[x, y, -.27 + Math.abs(x) * .12]}><boxGeometry args={[.08, .14, .01]} /><meshBasicMaterial ref={i === 0 ? windows : undefined} color="#bff1ff" toneMapped={false} /></mesh>)}
    {/* Crystal growths around the base and snow drifts against the walls. */}
    <CrystalCluster position={[-.95, .15, -.35]} scale={.9} seed={1} glow />
    <CrystalCluster position={[.98, .15, .25]} scale={.8} seed={2} glow />
    <CrystalCluster position={[.45, .15, -.95]} scale={.55} seed={3} glow />
    {[[-.85, .15, .55, .22], [.85, .15, -.6, .2], [-.3, .15, .92, .25], [.4, .15, .9, .2]].map(([x, y, z, r], i) => <SnowCap key={i} position={[x, y, z]} radius={r} flat={.4} />)}
    <pointLight ref={light} position={[0, 1.1, -.8]} color="#9fe3ff" intensity={1.6} distance={3} />
  </group>;
}

/** Friendly yeti waving at passing players. */
export function WavingYeti({ position, scale = 1, yaw = Math.PI / 4, animate = true }: { position: V3; scale?: number; yaw?: number; animate?: boolean }) {
  const arm = useRef<Group>(null);
  const body = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (!animate) return;
    const t = clock.getElapsedTime();
    if (arm.current) arm.current.rotation.z = -2.3 + Math.sin(t * 5) * .35;
    if (body.current) body.current.position.y = Math.abs(Math.sin(t * 2.5)) * .02;
  });
  const fur = '#f4f7fb', furShade = '#d8e3ee', skin = '#8aa6c4', skinDark = '#5e7d9f';
  const tuft = (p: V3, r: number, k: number) => <mesh key={k} position={p} castShadow><icosahedronGeometry args={[r, 1]} /><meshStandardMaterial color={k % 3 ? fur : furShade} roughness={1} flatShading /></mesh>;
  return <group name="frost-yeti" position={position} rotation={[0, yaw, 0]} scale={scale}>
    <group ref={body}>
      {/* Legs and big feet. */}
      {[-1, 1].map((s) => <group key={s} position={[s * .14, 0, 0]}>
        {tuft([0, .14, 0], .13, s + 2)}
        <mesh position={[0, .03, -.06]} scale={[1, .45, 1.4]}><sphereGeometry args={[.1, 10, 8]} /><meshStandardMaterial color={skinDark} /></mesh>
      </group>)}
      {/* Shaggy pear-shaped body built from fur tufts. */}
      <mesh position={[0, .45, 0]} scale={[1, 1.1, .9]} castShadow><icosahedronGeometry args={[.3, 2]} /><meshStandardMaterial color={fur} roughness={1} flatShading /></mesh>
      {Array.from({ length: 10 }, (_, i) => tuft([Math.cos(i * .63) * .26, .3 + (i % 3) * .14, Math.sin(i * .63) * .22], .1, i))}
      <mesh position={[0, .42, -.2]} scale={[1, 1.2, .5]}><sphereGeometry args={[.16, 12, 10]} /><meshStandardMaterial color={furShade} roughness={1} /></mesh>
      {/* Head with a blue face, brow, eyes and a big friendly grin. */}
      <group position={[0, .82, -.02]}>
        <mesh castShadow><icosahedronGeometry args={[.22, 2]} /><meshStandardMaterial color={fur} roughness={1} flatShading /></mesh>
        {tuft([0, .18, 0], .1, 20)}{tuft([-.1, .15, .04], .08, 21)}{tuft([.1, .15, .04], .08, 22)}
        <mesh position={[0, -.03, -.15]} scale={[1.1, .95, .55]}><sphereGeometry args={[.14, 14, 10]} /><meshStandardMaterial color={skin} /></mesh>
        <mesh position={[0, .07, -.2]} scale={[1.6, .4, .5]}><sphereGeometry args={[.06, 10, 6]} /><meshStandardMaterial color={skinDark} /></mesh>
        {[-1, 1].map((s) => <group key={s} position={[s * .055, .02, -.215]}>
          <mesh><sphereGeometry args={[.028, 10, 8]} /><meshStandardMaterial color="#ffffff" /></mesh>
          <mesh position={[0, 0, -.018]}><sphereGeometry args={[.014, 8, 6]} /><meshStandardMaterial color="#1b2433" /></mesh>
        </group>)}
        <mesh position={[0, -.08, -.2]} rotation={[-.2, 0, 0]} scale={[1.5, .8, .5]}><sphereGeometry args={[.05, 12, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} /><meshStandardMaterial color="#3b2533" /></mesh>
        <mesh position={[0, -.066, -.225]}><boxGeometry args={[.11, .016, .01]} /><meshStandardMaterial color="#ffffff" /></mesh>
        {[-1, 1].map((s) => <mesh key={s} position={[s * .2, .02, 0]} scale={[.5, 1, .8]}><sphereGeometry args={[.05, 8, 6]} /><meshStandardMaterial color={skin} /></mesh>)}
      </group>
      {/* Left arm hangs, right arm waves overhead. */}
      <group position={[-.3, .58, 0]} rotation={[0, 0, .35]}>
        {tuft([0, -.15, 0], .1, 30)}{tuft([0, -.3, 0], .09, 31)}
        <mesh position={[0, -.42, -.01]}><sphereGeometry args={[.07, 10, 8]} /><meshStandardMaterial color={skin} /></mesh>
      </group>
      <group ref={arm} position={[.3, .6, 0]} rotation={[0, 0, -2.3]}>
        {tuft([0, -.15, 0], .1, 32)}{tuft([0, -.3, 0], .09, 33)}
        <group position={[0, -.42, -.01]}>
          <mesh scale={[1, 1.1, .6]}><sphereGeometry args={[.075, 10, 8]} /><meshStandardMaterial color={skin} /></mesh>
          {[-1, 0, 1].map((k) => <mesh key={k} position={[k * .035, -.07, 0]}><capsuleGeometry args={[.018, .04, 3, 6]} /><meshStandardMaterial color={skin} /></mesh>)}
        </group>
      </group>
    </group>
    <SnowCap position={[.32, .02, .2]} radius={.16} flat={.35} />
  </group>;
}

/** Finish gate: a stone archway dusted with snow and a fluttering pennant. */
export function FrostFinishGate({ foundation = 0, animate = true, snowy = true }: { foundation?: number; animate?: boolean; snowy?: boolean }) {
  const cap = snowy ? snow : '#6fa548';
  const flag = useRef<Mesh>(null);
  useFrame(({ clock }) => {
    if (!animate || !flag.current) return;
    const t = clock.getElapsedTime();
    flag.current.rotation.y = Math.sin(t * 3) * .25;
    flag.current.scale.x = 1 + Math.sin(t * 5) * .06;
  });
  return <group name={snowy ? 'frost-finish-gate' : 'forest-finish-gate'}>
    {foundation > 0 && <mesh position={[0, -.048 - foundation / 2, 0]} castShadow receiveShadow>
      <cylinderGeometry args={[.66, .63, foundation + .15, 8]} /><meshStandardMaterial color="#6f7b8a" roughness={.94} flatShading /></mesh>}
    {[-1, 1].map((s) => <group key={s} position={[s * .42, 0, 0]}>
      {[0, 1, 2, 3].map((k) => <Box key={k} position={[(k % 2) * .012 * s, .1 + k * .17, 0]} scale={[.2 - k * .01, .16, .2 - k * .01]} color={k % 2 ? stone : '#a1abb7'} rotation={[0, k * .1, 0]} />)}
      <mesh position={[0, .78, 0]} scale={[1, .35, 1]} castShadow><icosahedronGeometry args={[.13, 1]} /><meshStandardMaterial color={cap} roughness={.95} flatShading /></mesh>
      <Box position={[s * .1, .05, -.08]} scale={[.12, .08, .1]} color={stoneDark} />
    </group>)}
    <Box position={[0, .82, 0]} scale={[1.08, .16, .24]} color="#9aa4b1" />
    <Box position={[0, .93, 0]} scale={[.9, .07, .2]} color={stone} />
    <mesh position={[0, .98, 0]} scale={[1.15, .14, .3]} castShadow><icosahedronGeometry args={[.5, 1]} /><meshStandardMaterial color={cap} roughness={.95} flatShading /></mesh>
    {/* Icicles under the lintel. */}
    {snowy && [-.3, -.15, 0, .15, .3].map((x, i) => <mesh key={x} position={[x, .69 - (i % 2) * .03, -.1]} rotation={[Math.PI, 0, 0]}>
      <coneGeometry args={[.022, .12 + (i % 2) * .06, 5]} /><meshStandardMaterial color={iceLight} roughness={.15} /></mesh>)}
    {/* Pennant on top. */}
    <mesh position={[0, 1.25, 0]}><cylinderGeometry args={[.016, .016, .55, 6]} /><meshStandardMaterial color={wood} /></mesh>
    <mesh position={[0, 1.53, 0]}><sphereGeometry args={[.03, 8, 6]} /><meshStandardMaterial color="#d9b24a" metalness={.5} /></mesh>
    <group position={[0, 1.38, 0]}><mesh ref={flag}>
      <mesh position={[.16, 0, 0]}><boxGeometry args={[.3, .2, .012]} /><meshStandardMaterial color="#f5f7fa" side={DoubleSide} /></mesh>
      <mesh position={[.17, 0, -.01]}><boxGeometry args={[.09, .09, .006]} /><meshStandardMaterial color="#4d86c6" /></mesh>
    </mesh></group>
  </group>;
}
