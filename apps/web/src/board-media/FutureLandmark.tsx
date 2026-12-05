const shell = '#263457';
const armor = '#535782';
const edge = '#111c39';
const teal = '#6efcfc';
const lilac = '#c0a1ff';
const platformY = 0.34;

const towers = [
  { x: -1.28, z: 0.46, height: 1.91, radius: .39, glow: teal, twist: 0.3 },
  { x: 1.06, z: -0.58, height: 2.37, radius: .35, glow: lilac, twist: -0.12 },
  { x: 0.16, z: 1.40, height: 1.19, radius: .31, glow: lilac, twist: .54 },
] as const;

function Tower({ x, z, height, radius, glow, twist }: (typeof towers)[number]) {
  return <group position={[x, platformY, z]} rotation={[0, twist, 0]}>
    <mesh position={[0,.10,0]}>
      <cylinderGeometry args={[radius * 1.07, radius * 1.30, .20, 6]} />
      <meshStandardMaterial color={edge} />
    </mesh>
    <mesh position={[0,height * .47,0]} castShadow>
      <cylinderGeometry args={[radius * .91, radius, height * .78, 6]} />
      <meshStandardMaterial color={shell} roughness={.52} metalness={.26} />
    </mesh>
    <mesh position={[0,height * .88,0]}>
      <cylinderGeometry args={[radius * .71, radius * 1.10, height * .13, 6]} />
      <meshStandardMaterial color={armor} />
    </mesh>
    {[.29,.72].map((level) => <mesh key={level} position={[0,height * level,0]}>
      <cylinderGeometry args={[radius * 1.015, radius * 1.015, .032, 6]} />
      <meshBasicMaterial color={glow} toneMapped={false} />
    </mesh>)}
    {[0,1,2,3,4,5].map((side) => <group key={side} rotation={[0,(side+.5)*Math.PI/3,0]}>
      <mesh position={[0,height * .49,radius * .827]}>
        <boxGeometry args={[.056,height * .26,.019]} />
        <meshBasicMaterial color={glow} toneMapped={false} />
      </mesh>
    </group>)}
    <mesh position={[0,height * 1.015,0]}>
      <cylinderGeometry args={[radius * .3, radius * .57, height * .14, 6]} />
      <meshStandardMaterial color={edge} />
    </mesh>
    <mesh position={[0,height * 1.12,0]}>
      <cylinderGeometry args={[.014,.026,height * .12,5]} />
      <meshStandardMaterial color={armor} />
    </mesh>
    <mesh position={[0,height * 1.19,0]}>
      <octahedronGeometry args={[.075]} />
      <meshBasicMaterial color={glow} toneMapped={false} />
    </mesh>
  </group>;
}

/** A static, low-poly skyline and an exposed maglev reactor. No board physics. */
export function FutureLandmark({ position, scale = 1 }: { position: readonly [number, number, number]; scale?: number }) {
  return <group position={[...position]} scale={scale} name="future-neon-reactor">
    <mesh position={[0,.08,0]} rotation={[0,Math.PI/8,0]} castShadow receiveShadow>
      <cylinderGeometry args={[2.02,1.74,.43,8]} />
      <meshStandardMaterial color={edge} roughness={.58} metalness={.22} />
    </mesh>
    <mesh position={[0,.239,0]} rotation={[0,Math.PI/8,0]}>
      <cylinderGeometry args={[2.036,2.036,.05,8]} />
      <meshBasicMaterial color="#39b9df" toneMapped={false} />
    </mesh>
    <mesh position={[0,.28,0]} rotation={[0,Math.PI/8,0]} receiveShadow>
      <cylinderGeometry args={[1.92,2.015,.12,8]} />
      <meshStandardMaterial color="#353d65" roughness={.56} metalness={.23} />
    </mesh>
    {towers.map((tower) => <Tower key={tower.x} {...tower} />)}
    {[0,1,2,3,4,5,6,7].map((i) => <group key={i} rotation={[0,i*Math.PI/4,0]}>
      <mesh position={[0,.347,1.67]}>
        <boxGeometry args={[.34,.015,.075]} />
        <meshBasicMaterial color={i % 2 ? '#8372e5' : '#579ad7'} toneMapped={false} />
      </mesh>
    </group>)}
    <group position={[.13,platformY,-.14]}>
      <mesh position={[0,.12,0]} rotation={[0,Math.PI/8,0]}>
        <cylinderGeometry args={[.62,.78,.24,8]} />
        <meshStandardMaterial color={edge} />
      </mesh>
      <mesh position={[0,.24,0]}>
        <cylinderGeometry args={[.55,.61,.075,8]} />
        <meshBasicMaterial color="#238bbf" toneMapped={false} />
      </mesh>
      {[0,1,2,3].map((i) => <group key={i} rotation={[0,Math.PI/4+i*Math.PI/2,0]}>
        <mesh position={[0,.56,.52]} rotation={[-.27,0,0]}>
          <boxGeometry args={[.14,.71,.12]} />
          <meshStandardMaterial color={armor} roughness={.55} metalness={.19} />
        </mesh>
        <mesh position={[0,.84,.423]}>
          <octahedronGeometry args={[.071]} />
          <meshBasicMaterial color={teal} toneMapped={false} />
        </mesh>
      </group>)}
      <group position={[0,1.13,0]}>
        <mesh rotation={[0, Math.PI/4, .09]} scale={[.78,1.26,.78]}>
          <octahedronGeometry args={[.39,0]} />
          <meshStandardMaterial color="#5be0f0" emissive="#4c90d4" emissiveIntensity={.7} roughness={.38} />
        </mesh>
        <mesh rotation={[0,Math.PI/6,.31]}>
          <torusGeometry args={[.63,.035,5,24]} />
          <meshBasicMaterial color={lilac} toneMapped={false} />
        </mesh>
        <mesh rotation={[1.21,-.22,-.4]}>
          <torusGeometry args={[.65,.028,5,24]} />
          <meshBasicMaterial color={teal} toneMapped={false} />
        </mesh>
        <mesh position={[.42,.40,0]}>
          <octahedronGeometry args={[.09]} />
          <meshBasicMaterial color={teal} toneMapped={false} />
        </mesh>
      </group>
    </group>
  </group>;
}
