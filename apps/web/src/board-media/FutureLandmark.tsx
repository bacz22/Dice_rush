import { useMemo } from 'react';
import { Color, DoubleSide } from 'three';

const shell = '#293a57';
const armor = '#6a759d';
const edge = '#101b34';
const teal = '#7efcff';
const lilac = '#d0acff';
const amber = '#ffc981';
const platformY = .34;

const towers = [
  { x: -1.24, z: .43, height: 1.87, radius: .40, glow: teal, twist: .30 },
  { x: 1.04, z: -.57, height: 2.29, radius: .36, glow: lilac, twist: -.12 },
  { x: .12, z: 1.39, height: 1.12, radius: .31, glow: lilac, twist: .54 },
] as const;

function WindowGrid({ height, radius, glow }: { height: number; radius: number; glow: string }) {
  const { vertices, colors } = useMemo(() => {
    const vertices: number[] = [], colors: number[] = [];
    const light = new Color(glow), dim = new Color('#264060'), warm = new Color(amber);
    const floors = height > 2 ? 10 : height > 1.5 ? 8 : 5;
    for (let side = 0; side < 6; side++) {
      const a = (side + .5) * Math.PI / 3;
      const push = (x: number, y: number) => vertices.push(x * Math.cos(a) + radius * .874 * Math.sin(a),
        y, -x * Math.sin(a) + radius * .874 * Math.cos(a));
      for (let row = 0; row < floors; row++) for (let col = 0; col < 3; col++) {
        const x = (col - 1) * radius * .24, y = .26 + row * (height * .53 / floors);
        const w = radius * .072, h = height * .014;
        push(x - w, y); push(x + w, y); push(x + w, y + h);
        push(x - w, y); push(x + w, y + h); push(x - w, y + h);
        const n = (side * 53 + row * 17 + col * 19) % 11;
        const t = n < 3 ? dim : n === 7 ? warm : light;
        for (let j = 0; j < 6; j++) colors.push(t.r, t.g, t.b);
      }
    }
    return { vertices: new Float32Array(vertices), colors: new Float32Array(colors) };
  }, [height, radius, glow]);
  return <mesh>
    <bufferGeometry>
      <bufferAttribute attach="attributes-position" args={[vertices, 3]} />
      <bufferAttribute attach="attributes-color" args={[colors, 3]} />
    </bufferGeometry>
    <meshBasicMaterial vertexColors toneMapped={false} side={DoubleSide} />
  </mesh>;
}

function Tower({ x, z, height, radius, glow, twist }: (typeof towers)[number]) {
  return <group position={[x, platformY, z]} rotation={[0, twist, 0]}>
    <mesh position={[0,.08,0]}>
      <cylinderGeometry args={[radius * 1.14, radius * 1.29, .16, 6]} />
      <meshStandardMaterial color={edge} metalness={.46} roughness={.4} />
    </mesh>
    <mesh position={[0,height * .42,0]} castShadow>
      <cylinderGeometry args={[radius, radius, height * .67, 6]} />
      <meshStandardMaterial color={shell} roughness={.41} metalness={.41} />
    </mesh>
    <WindowGrid height={height} radius={radius} glow={glow} />
    <mesh position={[0,height * .77,0]}>
      <cylinderGeometry args={[radius * 1.05, radius * 1.06, .060, 6]} />
      <meshStandardMaterial color={armor} metalness={.37} roughness={.32} />
    </mesh>
    <mesh position={[0,height * .80,0]}>
      <cylinderGeometry args={[radius * 1.018, radius * 1.035, .023, 6]} />
      <meshBasicMaterial color={glow} toneMapped={false} />
    </mesh>
    <mesh position={[0,height * .865,0]}>
      <cylinderGeometry args={[radius * .74, radius * 1.01, height * .105, 6]} />
      <meshStandardMaterial color={armor} metalness={.39} roughness={.35} />
    </mesh>
    {[-1, 1].map((s) => <mesh key={s} position={[s * radius * .47,height * .92,0]} rotation={[0,s * .26,0]}>
      <boxGeometry args={[radius * .38,.045,radius * 1.33]} />
      <meshStandardMaterial color="#a0a7b5" metalness={.46} roughness={.44} />
    </mesh>)}
    <mesh position={[0,height,0]}>
      <cylinderGeometry args={[radius * .36, radius * .60, height * .14, 6]} />
      <meshStandardMaterial color={edge} metalness={.42} roughness={.39} />
    </mesh>
    <mesh position={[0,height * 1.107,0]}>
      <cylinderGeometry args={[.012,.034,height * .13,6]} />
      <meshStandardMaterial color={armor} metalness={.5} roughness={.32} />
    </mesh>
    <mesh position={[0,height * 1.173,0]}>
      <sphereGeometry args={[.055,8,6]} />
      <meshBasicMaterial color={amber} toneMapped={false} />
    </mesh>
  </group>;
}

function Reactor() {
  return <group position={[.13,platformY,-.14]}>
    <mesh position={[0,.106,0]} rotation={[0,Math.PI/8,0]}>
      <cylinderGeometry args={[.68,.78,.213,8]} />
      <meshStandardMaterial color={edge} metalness={.52} roughness={.38} />
    </mesh>
    <mesh position={[0,.225,0]} rotation={[0,Math.PI/8,0]}>
      <cylinderGeometry args={[.60,.671,.062,8]} />
      <meshStandardMaterial color={armor} metalness={.42} roughness={.37} />
    </mesh>
    <mesh position={[0,.258,0]} rotation={[-Math.PI/2,0,0]}>
      <ringGeometry args={[.44,.527,28]} />
      <meshBasicMaterial color="#49ccea" toneMapped={false} side={DoubleSide} />
    </mesh>
    {[0,1,2,3].map((i) => <group key={i} rotation={[0,Math.PI/4+i*Math.PI/2,0]}>
      <mesh position={[0,.56,.53]} rotation={[-.27,0,0]}>
        <boxGeometry args={[.16,.66,.126]} />
        <meshStandardMaterial color={armor} roughness={.43} metalness={.48} />
      </mesh>
      <mesh position={[0,.57,.603]} rotation={[-.27,0,0]}>
        <boxGeometry args={[.042,.45,.016]} />
        <meshBasicMaterial color={i % 2 ? lilac : teal} toneMapped={false} />
      </mesh>
      <mesh position={[0,.886,.443]}>
        <octahedronGeometry args={[.066]} />
        <meshBasicMaterial color={teal} toneMapped={false} />
      </mesh>
    </group>)}
    <group position={[0,1.12,0]}>
      <mesh rotation={[0,Math.PI/4,.09]} scale={[.84,1.27,.84]}>
        <octahedronGeometry args={[.39]} />
        <meshStandardMaterial color="#82e7f4" emissive="#30a8ec" emissiveIntensity={.63} metalness={.28} roughness={.32} flatShading />
      </mesh>
      <mesh rotation={[.29,-.14,.09]} scale={[.96,1.36,.96]}>
        <icosahedronGeometry args={[.42,0]} />
        <meshBasicMaterial color="#b1f9ff" transparent opacity={.33} wireframe toneMapped={false} />
      </mesh>
      {[[.54,.12,.797],[2.06,.05,.737]].map(([rx,rz,r],i) => <mesh key={r} rotation={[rx,Math.PI/6,rz]}>
        <torusGeometry args={[r,.026,5,30,Math.PI*1.76]} />
        <meshBasicMaterial color={i ? teal : lilac} toneMapped={false} />
      </mesh>)}
    </group>
  </group>;
}

/** Static rooftop arrival terminal and maglev reactor. No board physics. */
export function FutureLandmark({ position, scale = 1 }: { position: readonly [number, number, number]; scale?: number }) {
  return <group position={[...position]} scale={scale} name="future-neon-reactor">
    <mesh position={[0,.04,0]} rotation={[0,Math.PI/8,0]} castShadow receiveShadow>
      <cylinderGeometry args={[2.02,1.68,.354,8]} />
      <meshStandardMaterial color={edge} roughness={.49} metalness={.36} />
    </mesh>
    <mesh position={[0,.209,0]} rotation={[0,Math.PI/8,0]}>
      <cylinderGeometry args={[2.04,2.04,.034,8]} />
      <meshBasicMaterial color="#43a8da" toneMapped={false} />
    </mesh>
    <mesh position={[0,.27,0]} rotation={[0,Math.PI/8,0]} receiveShadow>
      <cylinderGeometry args={[1.91,2.01,.11,8]} />
      <meshStandardMaterial color="#273657" roughness={.42} metalness={.38} />
    </mesh>
    <mesh position={[0,.331,0]} rotation={[-Math.PI/2,0,Math.PI/8]}>
      <ringGeometry args={[1.693,1.716,8]} />
      <meshBasicMaterial color="#6995bd" toneMapped={false} transparent opacity={.75} />
    </mesh>
    {[0,1,2,3,4,5,6,7].map((i) => <group key={i} rotation={[0,i*Math.PI/4,0]}>
      <mesh position={[0,.343,1.63]}>
        <boxGeometry args={[.20,.015,.056]} />
        <meshBasicMaterial color={i % 2 ? teal : lilac} toneMapped={false} />
      </mesh>
      <mesh position={[0,.11,1.865]}>
        <boxGeometry args={[.32,.09,.032]} />
        <meshStandardMaterial color="#536984" metalness={.45} roughness={.46} />
      </mesh>
    </group>)}
    {towers.map((tower) => <Tower key={tower.x} {...tower} />)}
    <Reactor />
  </group>;
}
