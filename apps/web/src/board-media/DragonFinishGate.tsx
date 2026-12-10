import { useEffect, useMemo } from 'react';
import { BufferGeometry, CatmullRomCurve3, Color, DoubleSide, Float32BufferAttribute, TubeGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const lacquer = '#872e31';
const jade = '#1e776b';
const brass = '#deb777';
const stone = '#7d9891';

function roofPoint(u: number, v: number) {
  const pitch = .28 * (1 - Math.abs(v)) ** 1.75;
  const corner = .14 * Math.abs(u) ** 5 * (.38 + .62 * Math.abs(v));
  return new Vector3(u * .75, pitch + corner, v * .37);
}

function roofGeometry() {
  const divisions = 32;
  const slopeSteps = 12;
  const positions: number[] = [];
  const colors: number[] = [];
  const triangles: number[] = [];
  const shade = new Color('#15554f'), tile = new Color('#439884');
  const color = new Color();
  for (let i = 0; i <= divisions; i++) {
    const u = 2 * i / divisions - 1;
    const rib = i % 2 === 0;
    for (let j = 0; j <= slopeSteps; j++) {
      const v = 2 * j / slopeSteps - 1;
      const point = roofPoint(u, v);
      positions.push(point.x, point.y + (rib ? .015 : 0), point.z);
      color.copy(shade).lerp(tile, (rib ? .73 : .24) + .13 * Math.cos(i * 3.7 + j * .4));
      colors.push(color.r, color.g, color.b);
      if (i === divisions || j === slopeSteps) continue;
      const a = i * (slopeSteps + 1) + j;
      const b = a + slopeSteps + 1;
      triangles.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  return geometry;
}

function roofTrimGeometry() {
  const samples = Array.from({ length: 9 }, (_, i) => i / 4 - 1);
  const tubes = [-1, 0, 1].map((v) => {
    const points = samples.map((u) => roofPoint(u, v).add(new Vector3(0, .016, 0)));
    return new TubeGeometry(new CatmullRomCurve3(points), 22, v === 0 ? .026 : .019, 6, false);
  });
  const geometry = mergeGeometries(tubes);
  tubes.forEach((tube) => tube.dispose());
  return geometry;
}

export function DragonFinishGate({ foundation = 0 }: { foundation?: number }) {
  const roof = useMemo(roofGeometry, []);
  const trim = useMemo(roofTrimGeometry, []);
  useEffect(() => () => { roof.dispose(); trim.dispose(); }, [roof, trim]);
  return <group name="dragon-finish-gate">
    {foundation > 0 && <mesh position={[0, -.048 - foundation / 2, 0]} castShadow receiveShadow>
      <cylinderGeometry args={[.68, .65, foundation + .15, 8]} />
      <meshStandardMaterial color="#465f58" roughness={.94} flatShading />
    </mesh>}
    {[-1, 1].map((side) => <group key={side} position={[side * .43, 0, 0]}>
      <mesh position={[0, .05, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[.121, .143, .13, 8]} />
        <meshStandardMaterial color={stone} roughness={.93} />
      </mesh>
      <mesh position={[0, .405, 0]} castShadow>
        <cylinderGeometry args={[.055, .065, .64, 10]} />
        <meshStandardMaterial color={lacquer} roughness={.82} />
      </mesh>
      <mesh position={[0, .618, -.03]} castShadow>
        <boxGeometry args={[.17, .052, .21]} />
        <meshStandardMaterial color={jade} roughness={.79} />
      </mesh>
      <group position={[-side * .15, .49, -.128]}>
        <mesh position={[0, .047, 0]}>
          <cylinderGeometry args={[.016, .016, .083, 6]} />
          <meshStandardMaterial color={brass} />
        </mesh>
        <mesh scale={[.044, .066, .044]}>
          <sphereGeometry args={[1, 8, 6]} />
          <meshStandardMaterial color="#e79f42" emissive="#f8b34e" emissiveIntensity={.65} />
        </mesh>
      </group>
    </group>)}
    <mesh position={[0, .66, 0]} castShadow>
      <boxGeometry args={[1.12, .105, .16]} />
      <meshStandardMaterial color={lacquer} roughness={.75} />
    </mesh>
    <mesh position={[0, .715, 0]} castShadow>
      <boxGeometry args={[1.24, .045, .23]} />
      <meshStandardMaterial color={jade} roughness={.76} />
    </mesh>
    <mesh position={[0, .687, -.095]}>
      <boxGeometry args={[.28, .106, .028]} />
      <meshStandardMaterial color={brass} roughness={.62} />
    </mesh>
    <mesh position={[0, .687, -.112]}>
      <boxGeometry args={[.231, .068, .012]} />
      <meshStandardMaterial color="#29574c" roughness={.82} />
    </mesh>
    <mesh position={[0, .683, -.125]} rotation={[0, 0, Math.PI / 4]}>
      <boxGeometry args={[.035, .035, .01]} />
      <meshStandardMaterial color={brass} roughness={.56} />
    </mesh>
    {[{ height: .761, size: 1 }, { height: 1.025, size: .71 }].map(({ height, size }) => (
      <group key={height} position={[0, height, 0]} scale={size}>
        <mesh geometry={roof} castShadow receiveShadow>
          <meshStandardMaterial vertexColors side={DoubleSide} roughness={.66} />
        </mesh>
        <mesh geometry={trim}>
          <meshStandardMaterial color={brass} metalness={.25} roughness={.54} />
        </mesh>
      </group>
    ))}
  </group>;
}
