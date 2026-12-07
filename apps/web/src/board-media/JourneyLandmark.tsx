import { useEffect, useMemo } from 'react';
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute } from 'three';
import type { ThreeElements } from '@react-three/fiber';

type Vector = [number, number, number];
type Position = readonly [number, number, number];
type MeshProps = Pick<ThreeElements['mesh'], 'position' | 'rotation' | 'scale'>;

const stone = ['#a4aaa0', '#646e68', '#c0b8a0'];
const jade = '#73905b';
const gold = '#ffc460';
const red = '#a84738';
const cream = '#ffe4a0';

function Slab({ args, color, ...mesh }: MeshProps & { args: Vector; color: string }) {
  return <mesh {...mesh}>
    <boxGeometry args={args} />
    <meshStandardMaterial color={color} roughness={.82} />
  </mesh>;
}

function Karst({ position, scale = 1 }: { position: Vector; scale?: number }) {
  return <group position={position} scale={scale}>
    <mesh position={[0, .58, 0]} rotation={[.06, .18, -.14]}>
      <cylinderGeometry args={[.24, .58, 1.19, 6]} />
      <meshStandardMaterial color={stone[1]} flatShading />
    </mesh>
    <mesh position={[.1, 1.12, .02]} rotation={[-.1, -.12, -.22]}>
      <cylinderGeometry args={[.26, .37, .92, 5]} />
      <meshStandardMaterial color={stone[0]} flatShading />
    </mesh>
    <mesh position={[.21, 1.63, -.02]} rotation={[.12, .36, -.29]}>
      <coneGeometry args={[.32, .57, 5]} />
      <meshStandardMaterial color={stone[2]} flatShading />
    </mesh>
    <mesh position={[-.25, .48, -.13]} scale={[1, .35, .86]}>
      <dodecahedronGeometry args={[.39, 0]} />
      <meshStandardMaterial color={jade} flatShading />
    </mesh>
  </group>;
}

export function JourneyRoof({ y, radius, rotation = 0 }: { y: number; radius: number; rotation?: number }) {
  const surface = useMemo(() => {
    const positions: number[] = [], colors: number[] = [];
    const segments = 12;
    const profile = [[1, 0], [.87, .042], [.66, .13], [.44, .32], [.22, .47]] as const;
    const vertex = (row: number, column: number, side: number) => {
      const [r, height] = profile[row];
      const u = column / segments * 2 - 1;
      const x = u * r * radius, z = r * radius;
      const a = side * Math.PI / 2;
      return [x * Math.cos(a) + z * Math.sin(a),
        radius * (height + Math.pow(Math.abs(u), 5) * .16 * r ** 2),
        z * Math.cos(a) - x * Math.sin(a)];
    };
    for (let side = 0; side < 4; side++) {
      for (let row = 0; row < profile.length - 1; row++) {
        for (let col = 0; col < segments; col++) {
          const a = vertex(row, col, side), b = vertex(row, col + 1, side);
          const c = vertex(row + 1, col, side), d = vertex(row + 1, col + 1, side);
          positions.push(...a, ...b, ...c, ...b, ...d, ...c);
          const tint = new Color(row === 0 ? '#c5914a' : col % 3 === 0 ? '#538783' : '#315b60');
          tint.multiplyScalar(.85 + .08 * row + .09 * Math.sin((side + 1) * (col + 4)));
          for (let i = 0; i < 6; i++) colors.push(tint.r, tint.g, tint.b);
        }
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    return geometry;
  }, [radius]);
  useEffect(() => () => surface.dispose(), [surface]);
  return <group position={[0, y, 0]} rotation={[0, rotation, 0]}>
    <mesh geometry={surface}><meshStandardMaterial vertexColors side={DoubleSide} roughness={.76} /></mesh>
    <Slab position={[0, radius * .466, 0]} args={[radius * .48, radius * .08, radius * .46]} color="#7aa392" />
    {[-1, 1].flatMap((x) => [-1, 1].map((z) => <mesh key={`${x}/${z}`}
      position={[x * radius * .978, radius * .19, z * radius * .978]} rotation={[z * .45, 0, -x * .45]}>
      <coneGeometry args={[radius * .04, radius * .13, 5]} /><meshStandardMaterial color={gold} roughness={.6} />
    </mesh>))}
  </group>;
}

function Pagoda() {
  return <group position={[.56, 0, -.66]}>
    <Slab position={[0, .11, 0]} args={[1.82, .22, 1.72]} color={stone[1]} />
    <Slab position={[0, .26, 0]} args={[1.62, .14, 1.52]} color={stone[2]} />
    <Slab position={[0, .67, 0]} args={[1.15, .7, 1.02]} color={red} />
    {[-.48, -.24, .24, .48].flatMap((x) => [-.53, .53].map((z) =>
      <Slab key={`${x}/${z}`} position={[x, .68, z]} args={[.082, .75, .06]} color={gold} />))}
    <Slab position={[0, .57, .525]} args={[.29, .47, .024]} color="#54362c" />
    <Slab position={[0, .56, .553]} args={[.046, .33, .028]} color={gold} />
    <Slab position={[0, .105, .99]} args={[.55, .08, .31]} color={stone[2]} />
    <Slab position={[0, .175, .92]} args={[.52, .08, .25]} color={stone[2]} />
    <JourneyRoof y={1.02} radius={1.13} />
    <Slab position={[0, 1.47, 0]} args={[.72, .46, .67]} color={red} />
    <Slab position={[0, 1.49, .35]} args={[.23, .24, .025]} color={cream} />
    <JourneyRoof y={1.70} radius={.8} />
    <Slab position={[0, 2.05, 0]} args={[.42, .35, .4]} color={red} />
    <JourneyRoof y={2.25} radius={.55} />
    <mesh position={[0, 2.69, 0]}>
      <octahedronGeometry args={[.12, 0]} />
      <meshStandardMaterial color={gold} metalness={.52} roughness={.35} />
    </mesh>
  </group>;
}

function GoldenCloud() {
  const puffs = [
    [-.39, -.07, .24, .34], [-.23, .08, .1, .42], [.19, .08, -.02, .43],
    [.48, -.08, -.07, .31], [.05, -.14, .26, .37], [-.55, -.18, .04, .25],
  ];
  return <group position={[-1.08, .76, .48]}>
    {puffs.map(([x, y, z, r], i) => <mesh key={i} position={[x, y, z]} scale={[1.22, .56, .81]} rotation={[0, .19 * i, 0]}>
      <icosahedronGeometry args={[r, 1]} />
      <meshStandardMaterial color={i % 2 ? '#e9a946' : '#ffd883'} flatShading />
    </mesh>)}
    <group position={[.03, .67, .08]} rotation={[.34, 0, -.58]}>
      <mesh>
        <cylinderGeometry args={[.043, .043, 1.36, 8]} />
        <meshStandardMaterial color="#aa3925" />
      </mesh>
      {[-.68, -.52, .52, .68].map((y, i) => <mesh key={y} position={[0, y, 0]}>
        <cylinderGeometry args={[i % 3 ? .069 : .084, .069, i % 3 ? .09 : .15, 8]} />
        <meshStandardMaterial color={gold} metalness={.62} roughness={.33} />
      </mesh>)}
    </group>
  </group>;
}

/** Original karst, temple and staff/cloud silhouette evoking the classic adventure. */
export function JourneyLandmark({ position, scale = 1 }: { position: Position; scale?: number }) {
  return <group position={[...position] as Vector} scale={scale} name="journey-karst-pagoda">
    <mesh position={[0, .02, 0]} scale={[1, .18, .83]} rotation={[0, .2, 0]}>
      <cylinderGeometry args={[1.87, 1.63, .88, 8]} />
      <meshStandardMaterial color="#80715a" flatShading />
    </mesh>
    <Karst position={[-1.33, .05, -.43]} scale={1.42} />
    <Karst position={[-.94, .06, -1.23]} scale={1.12} />
    <Karst position={[1.27, .04, .42]} scale={.66} />
    <Pagoda />
    <GoldenCloud />
  </group>;
}
