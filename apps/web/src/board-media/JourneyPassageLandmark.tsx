import type { JourneyMap } from '@dice-rush/shared-types';

const cliffs = [
  { x: -.98, y: .47, z: .77, scale: [.54, .89, .57], yaw: -.36 },
  { x: 1, y: .53, z: .93, scale: [.66, 1.04, .62], yaw: .41 },
  { x: -1.04, y: .7, z: 1.66, scale: [.78, 1.37, .83], yaw: .28 },
  { x: .96, y: .77, z: 1.94, scale: [.78, 1.53, .79], yaw: -.31 },
  { x: -.75, y: 1.05, z: 2.28, scale: [.74, 1.77, .78], yaw: -.18 },
  { x: .67, y: 1.05, z: 2.52, scale: [.82, 1.57, .85], yaw: .37 },
] as const;

export function JourneyPassageLandmark({ position, angle, map }: {
  position: [number, number, number]; angle: number; map: JourneyMap;
}) {
  const ice = map === 2;
  return <group position={position} rotation={[0, angle, 0]} name="journey-mountain-pass">
    <mesh position={[0, -.1, 1.33]} receiveShadow>
      <boxGeometry args={[.82, .26, 2.71]} />
      <meshStandardMaterial color={ice ? '#7c9da9' : '#8b795e'} roughness={.96} />
    </mesh>
    <mesh position={[0, .083, 1.4]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[.54, 2.82]} />
      <meshStandardMaterial color={ice ? '#a4c7d1' : '#b09972'} roughness={.96} />
    </mesh>
    {cliffs.map(({ x, y, z, scale, yaw }, index) => <mesh key={z} position={[x, y, z]} scale={[...scale]} rotation={[.15, yaw, -.13]} castShadow receiveShadow>
      <icosahedronGeometry args={[1, 0]} />
      <meshStandardMaterial color={ice ? (index % 2 ? '#8aacbf' : '#aeced9') : (index % 2 ? '#5b6457' : '#79816b')} roughness={.98} flatShading />
    </mesh>)}
    <mesh position={[0, .95, 2.76]} scale={[.88, 1.24, .46]}>
      <sphereGeometry args={[.82, 12, 8]} />
      <meshBasicMaterial color={ice ? '#bedbe6' : '#b5c4b0'} transparent opacity={.62} depthWrite={false} />
    </mesh>
    <mesh position={[0, 1.33, 2.34]} rotation={[.19, .28, -.2]} scale={[1, .64, .85]} castShadow>
      <icosahedronGeometry args={[1, 0]} />
      <meshStandardMaterial color={ice ? '#d4e5e9' : '#717f69'} roughness={.98} flatShading />
    </mesh>
  </group>;
}
