import type { ThreeElements } from '@react-three/fiber';
import { JourneyLandmark } from './JourneyLandmark';

import type { TrialSite } from './journey-sites';
type MeshPose = Pick<ThreeElements['mesh'], 'position' | 'rotation' | 'scale'>;
type StoneProps = MeshPose & { color: string; glow?: boolean };

 
function Rock({ color, glow, ...pose }: StoneProps) {
  return <mesh {...pose}><dodecahedronGeometry args={[1,0]} />
    {glow ? <meshBasicMaterial color={color} toneMapped={false} /> : <meshStandardMaterial color={color} roughness={.94} flatShading />}
  </mesh>;
}
function Slab({ color, glow, ...pose }: StoneProps) {
  return <mesh {...pose}><boxGeometry args={[1,1,1]} />
    {glow ? <meshBasicMaterial color={color} toneMapped={false} /> : <meshStandardMaterial color={color} roughness={.86} />}
  </mesh>;
}

function FivePeaks() {
  const heights = [1.08, 1.59, 2.18, 1.72, 1.04];
  return <group rotation={[0,.48,0]}>
    <Rock position={[0,.14,.09]} scale={[1.36,.33,.87]} color="#797768" />
    {heights.map((h,i) => <group key={i} position={[(i-2)*.47,0,Math.abs(i-2)*.15-.16]}>
      <Rock position={[0,h*.47,0]} scale={[.3+(i%2)*.08,h*.57,.47]} rotation={[.08, .24*i, (i-2)*-.075]} color={i%2 ? '#aca895' : '#b9b49b'} />
      <Rock position={[0,h*.81,.06]} scale={[.25,h*.19,.37]} color={i%2 ? '#42644d' : '#6f8751'} />
    </group>)}
    <Rock position={[-.18,.19,-.62]} scale={[.45,.24,.29]} color="#5d6c52" />
    <Rock position={[-.18,.19,-.79]} scale={[.27,.13,.04]} color="#282c26" />
    <Slab position={[-.18,.43,-.72]} scale={[.14,.26,.045]} rotation={[.03,0,-.18]} color="#ffc85e" />
    <Slab position={[-.17,.43,-.75]} scale={[.046,.12,.008]} rotation={[.03,0,-.18]} color="#a44030" />
    <JourneyLandmark position={[.86,.04,.43]} scale={.22} />
  </group>;
}

function FlameMountain() {
  return <group rotation={[0,.38,0]}>
    <Rock position={[0,.17,0]} scale={[1.32,.35,.98]} color="#604447" />
    {[-.97,-.51,.04,.56,1].map((x,i) => <group key={x} position={[x,0,.14-.1*i]}>
      <Rock position={[0,.54 + (i%3)*.13,0]} scale={[.48,.63+(i%3)*.19,.50]} rotation={[.05,i*.48,(i-2)*.16]} color={i%2 ? '#a15d44' : '#76464b'} />
      <Rock position={[.045,.66+(i%3)*.16,-.3]} scale={[.047,.47,.05]} rotation={[.03,0,.32]} color={i%2 ? '#ffc857' : '#ff7137'} glow />
    </group>)}
    {[-.15,.08,.28,.44].map((x,i) => <Rock key={x} position={[x,.19,-.44-i*.13]} scale={[.26,.035,.27]} color={i%2 ? '#ff7336' : '#ffaa4c'} glow />)}
    <mesh position={[.87,.55,-.62]} rotation={[.05,0,-.38]}>
      <cylinderGeometry args={[.05,.07,.83,6]} /><meshStandardMaterial color="#957550" />
    </mesh>
    <Rock position={[.98,.98,-.62]} scale={[.27,.38,.055]} rotation={[0,.08,-.3]} color="#72af5d" />
    <Slab position={[.96,.97,-.68]} scale={[.026,.48,.012]} rotation={[0,0,-.31]} color="#e7ec9b" />
  </group>;
}

function SilkCave() {
  return <group rotation={[0,.54,0]}>
    <Rock position={[0,.11,0]} scale={[1.29,.28,.92]} color="#3e3547" />
    {[-1,-.67,.68,1].map((x,i) => <Rock key={x} position={[x,.49,.03]} scale={[.34,i%3 ? .65 : .82,.65]} rotation={[.16,i*.61,x*.21]} color={i%2 ? '#6e5b74' : '#463d52'} />)}
    <Rock position={[0,1.19,.11]} scale={[1.05,.45,.75]} rotation={[.12,.25,-.08]} color="#74647f" />
    <Rock position={[0,.54,.16]} scale={[.73,.68,.35]} color="#251e34" />
    {/* Three concentric webs and radials sit across the cave mouth. */}
    {[.22,.38,.55].map((r) => <mesh key={r} position={[0,.61,-.22]} scale={[1,.84,1]}>
      <torusGeometry args={[r,.012,4,8]} /><meshBasicMaterial color="#ead5fd" />
    </mesh>)}
    {Array.from({length:8},(_,i) => <Slab key={i} position={[0,.61,-.236]} rotation={[0,0,i*Math.PI/8]}
      scale={[1.06,.019,.012]} color="#e2ccfd" glow />)}
    {[-1,1].map((sign) => <group key={sign} position={[sign*.98,.13,-.65]}>
      <Rock position={[0,.06,0]} scale={[.13,.13,.13]} color="#c08df3" glow />
      <Rock position={[sign*.15,.11,.06]} scale={[.095,.19,.09]} color="#b079e1" />
    </group>)}
    <Rock position={[0,.34,-.49]} scale={[.14,.12,.11]} color="#59445e" />
    {[-1,1].flatMap((sign) => [0,1,2].map((i) => <Slab key={sign*3+i}
      position={[sign*.16,.30+i*.037,-.49]} rotation={[0,0,sign*(i-1)*.40]} scale={[.20,.025,.025]} color="#91648d" />))}
  </group>;
}

const Dioramas = { 'five-peaks': FivePeaks, 'flame-mountain': FlameMountain, 'silk-cave': SilkCave };
export function LinhSonGate() {
  return <group name="linh-son-finish" rotation={[0,.54,0]}>
    <Slab position={[0,.025,0]} scale={[1.10,.09,.89]} color="#a49778" />
    <Slab position={[0,.101,.055]} scale={[.96,.095,.72]} color="#d0c19d" />
    <Slab position={[0,.17,.10]} scale={[.82,.08,.59]} color="#d9c8a7" />
    {[-.29,.29].map((x) => <group key={x} position={[x,.18,.03]}>
      <Slab position={[0,.27,0]} scale={[.105,.54,.11]} color="#973e32" />
      <Slab position={[0,.13,-.016]} scale={[.112,.048,.13]} color="#f5c56a" />
    </group>)}
    <Slab position={[0,.68,.03]} scale={[.83,.095,.4]} color="#854231" />
    <mesh position={[0,.78,.03]} rotation={[0,Math.PI/4,0]}>
      <cylinderGeometry args={[.28,.65,.22,4]} /><meshStandardMaterial color="#367264" roughness={.84} flatShading />
    </mesh>
    <mesh position={[0,.89,.03]} rotation={[0,Math.PI/4,0]}>
      <cylinderGeometry args={[.12,.43,.19,4]} /><meshStandardMaterial color="#2c554c" roughness={.83} flatShading />
    </mesh>
    <Slab position={[0,.629,-.195]} scale={[.29,.118,.036]} color="#f6c569" />
    {[-.34,.34].map((x) => <Rock key={x} position={[x,.445,-.15]} scale={[.055,.078,.056]} color="#ff9d48" glow />)}
  </group>;
}

export function JourneyTrials({ sites }: { sites: TrialSite[] }) {
  return <>{sites.map(({id,point,scale}) => {
    const Scene = Dioramas[id];
    return <group key={id} name={id} position={point} scale={scale}><Scene /></group>;
  })}</>;
}
