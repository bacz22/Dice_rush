import { useEffect, useMemo } from 'react';
import type { JourneyMap } from '@dice-rush/shared-types';
import { buildValleyPassPeaks } from './valley-high-rock';

const forestPeaks = [
  { x: -0.96, y: 0.64, z: 1.05, r: 0.62, h: 1.32, yaw: -0.32, color: '#6b757b' },
  { x: 0.96, y: 0.68, z: 1.12, r: 0.64, h: 1.40, yaw: 0.38, color: '#788289' },
  { x: -0.82, y: 0.96, z: 1.84, r: 0.72, h: 1.94, yaw: 0.22, color: '#838e95' },
  { x: 0.80, y: 1.02, z: 1.92, r: 0.74, h: 2.06, yaw: -0.26, color: '#758087' },
  { x: -0.14, y: 1.24, z: 2.24, r: 0.82, h: 2.38, yaw: 0.14, color: '#9aa5ac' },
  { x: 0.36, y: 1.08, z: 2.48, r: 0.66, h: 1.88, yaw: -0.41, color: '#848f96' },
] as const;

// The low foothill behind the passage is the far end of the same ridge.
const valleyRidge = [
  { x: -.84, y: .60, z: 1.15, r: .57, h: 1.27, yaw: -.32, color: '#6f797e' },
  { x: .46, y: .54, z: 1.68, r: .40, h: 1.16, yaw: .38, color: '#738087' },
  { x: -.72, y: 1.00, z: 1.91, r: .76, h: 1.96, yaw: .22, color: '#838e95' },
  { x: .60, y: 1.06, z: 2.25, r: .65, h: 1.93, yaw: -.26, color: '#717d85' },
  { x: -.11, y: 1.28, z: 2.60, r: .87, h: 2.30, yaw: .14, color: '#8f9ba1' },
  { x: .34, y: .98, z: 3.26, r: .88, h: 1.68, yaw: -.47, color: '#717e84' },
  { x: .21, y: 1.17, z: 4.00, r: .97, h: 1.78, yaw: .34, color: '#7c898a' },
  { x: .43, y: .97, z: 4.68, r: .88, h: 1.43, yaw: -.20, color: '#657575' },
  { x: -1.15, y: .025, z: .95, r: .25, h: .24, yaw: -.23, color: '#7a8379' },
  { x: .64, y: .055, z: 1.62, r: .21, h: .20, yaw: .31, color: '#778485' },
] as const;

const iceCliffs = [
  { x: -0.98, y: 0.47, z: 0.77, scale: [0.54, 0.89, 0.57], yaw: -0.36 },
  { x: 1, y: 0.53, z: 0.93, scale: [0.66, 1.04, 0.62], yaw: 0.41 },
  { x: -1.04, y: 0.7, z: 1.66, scale: [0.78, 1.37, 0.83], yaw: 0.28 },
  { x: 0.96, y: 0.77, z: 1.94, scale: [0.78, 1.53, 0.79], yaw: -0.31 },
  { x: -0.75, y: 1.05, z: 2.28, scale: [0.74, 1.77, 0.78], yaw: -0.18 },
  { x: 0.67, y: 1.05, z: 2.52, scale: [0.82, 1.57, 0.85], yaw: 0.37 },
] as const;

function ValleyPassPeaks() {
  const geometry = useMemo(() => buildValleyPassPeaks(valleyRidge), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh name="valley-high-peaks" geometry={geometry} castShadow receiveShadow>
    <meshStandardMaterial vertexColors roughness={.96} />
  </mesh>;
}

export function JourneyPassageLandmark({
  position,
  angle,
  map,
  highDetail = false,
}: {
  position: [number, number, number];
  angle: number;
  map: JourneyMap;
  highDetail?: boolean;
}) {
  const ice = map === 2;

  if (ice) {
    return (
      <group position={position} rotation={[0, angle, 0]} name="journey-mountain-pass">
        <mesh position={[0, -0.1, 1.33]} receiveShadow>
          <boxGeometry args={[0.82, 0.26, 2.71]} />
          <meshStandardMaterial color="#7c9da9" roughness={0.96} />
        </mesh>
        <mesh position={[0, 0.083, 1.4]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[0.54, 2.82]} />
          <meshStandardMaterial color="#a4c7d1" roughness={0.96} />
        </mesh>
        {iceCliffs.map(({ x, y, z, scale, yaw }, index) => (
          <mesh
            key={z}
            position={[x, y, z]}
            scale={[...scale]}
            rotation={[0.15, yaw, -0.13]}
            castShadow
            receiveShadow
          >
            <icosahedronGeometry args={[1, 0]} />
            <meshStandardMaterial
              color={index % 2 ? '#8aacbf' : '#aeced9'}
              roughness={0.98}
              flatShading
            />
          </mesh>
        ))}
        <mesh position={[0, 0.95, 2.76]} scale={[0.88, 1.24, 0.46]}>
          <sphereGeometry args={[0.82, 12, 8]} />
          <meshBasicMaterial color="#bedbe6" transparent opacity={0.62} depthWrite={false} />
        </mesh>
        <mesh position={[0, 1.33, 2.34]} rotation={[0.19, 0.28, -0.2]} scale={[1, 0.64, 0.85]} castShadow>
          <icosahedronGeometry args={[1, 0]} />
          <meshStandardMaterial color="#d4e5e9" roughness={0.98} flatShading />
        </mesh>
      </group>
    );
  }

  return (
    <group position={position} rotation={[0, angle, 0]} name="journey-mountain-pass">
      {/* Stone & stream bed leading into the mountain cave */}
      <mesh position={[0, -0.12, 1.42]} receiveShadow>
        <boxGeometry args={[1.08, 0.28, 2.85]} />
        <meshStandardMaterial color="#6a6861" roughness={0.94} />
      </mesh>
      <mesh position={[0, 0.055, 1.38]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[0.68, 2.68]} />
        <meshStandardMaterial color="#67c7cf" roughness={0.45} />
      </mesh>
      {/* Stepping bridge planks across the cave creek */}
      {[0.48, 0.64, 0.80].map((z) => (
        <mesh key={z} position={[0, 0.08, z]} receiveShadow castShadow>
          <boxGeometry args={[0.72, 0.04, 0.11]} />
          <meshStandardMaterial color="#b98a58" roughness={0.88} />
        </mesh>
      ))}

      {highDetail ? <ValleyPassPeaks /> : <>
        {forestPeaks.map(({ x, y, z, r, h, yaw, color }) => (
          <mesh key={`${x}-${z}`} position={[x, y, z]} rotation={[0.06, yaw, 0]} castShadow receiveShadow>
            <coneGeometry args={[r, h, 7]} />
            <meshStandardMaterial color={color} roughness={0.92} flatShading />
          </mesh>
        ))}
        <mesh position={[-0.14, 2.02, 2.24]} rotation={[0.06, 0.14, 0]} castShadow>
          <coneGeometry args={[0.38, 0.92, 7]} />
          <meshStandardMaterial color="#cdd7db" roughness={0.86} flatShading />
        </mesh>
        <mesh position={[0.80, 1.68, 1.92]} rotation={[0.06, -0.26, 0]} castShadow>
          <coneGeometry args={[0.31, 0.78, 7]} />
          <meshStandardMaterial color="#c4cfd4" roughness={0.88} flatShading />
        </mesh>
      </>}

      {/* Arched stone cave portal */}
      <mesh position={[-0.44, 0.50, 1.24]} castShadow receiveShadow>
        <boxGeometry args={[0.30, 0.98, 0.72]} />
        <meshStandardMaterial color="#657077" roughness={0.92} />
      </mesh>
      <mesh position={[0.44, 0.50, 1.24]} castShadow receiveShadow>
        <boxGeometry args={[0.30, 0.98, 0.72]} />
        <meshStandardMaterial color="#657077" roughness={0.92} />
      </mesh>
      <mesh position={[0, 0.84, 1.24]} rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow>
        <torusGeometry args={[0.42, 0.18, 8, 16, Math.PI]} />
        <meshStandardMaterial color="#7f8a91" roughness={0.9} />
      </mesh>

      {/* Dark cavern interior + soft cool mist inside the tunnel */}
      <mesh position={[0, 0.44, 1.62]}>
        <cylinderGeometry args={[0.38, 0.42, 0.92, 12]} />
        <meshBasicMaterial color="#182329" />
      </mesh>
      <mesh position={[0, 0.44, 1.38]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.34, 0.34, 0.36, 12]} />
        <meshBasicMaterial color="#141e24" />
      </mesh>
      <mesh position={[0, 0.45, 2.02]} scale={[0.92, 1.15, 0.5]}>
        <sphereGeometry args={[0.62, 12, 8]} />
        <meshBasicMaterial color="#9cdbe0" transparent opacity={0.44} depthWrite={false} />
      </mesh>

      {/* Mossy rock base tufts & tiny alpine pines beside the cave entrance */}
      {[-0.95, 0.95].map((x, idx) => (
        <group key={x} position={[x, 0.12, 0.68]} scale={idx === 0 ? 0.92 : 1.04}>
          <mesh position={[0, 0.14, 0]} castShadow>
            <cylinderGeometry args={[0.05, 0.07, 0.28, 7]} />
            <meshStandardMaterial color="#6b4b36" roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.38, 0]} castShadow>
            <coneGeometry args={[0.24, 0.38, 8]} />
            <meshStandardMaterial color="#447e3d" roughness={0.86} />
          </mesh>
          <mesh position={[0, 0.58, 0]} castShadow>
            <coneGeometry args={[0.17, 0.32, 8]} />
            <meshStandardMaterial color="#63a449" roughness={0.84} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
