import type { ThreeElements } from '@react-three/fiber';

type Vector = [number, number, number];
type Position = readonly [number, number, number];
type MeshProps = Pick<ThreeElements['mesh'], 'position' | 'rotation' | 'scale'>;

const stone = ['#a4aaa0', '#646e68', '#c0b8a0'];
const jade = '#73905b';
const roof = '#315853';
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

function Eave({ y, radius }: { y: number; radius: number }) {
  return <group position={[0, y, 0]}>
    <mesh rotation={[0, Math.PI / 4, 0]}>
      <cylinderGeometry args={[radius * .94, radius, .075, 4]} />
      <meshStandardMaterial color="#b66d37" />
    </mesh>
    <mesh position={[0, .12, 0]} rotation={[0, Math.PI / 4, 0]}>
      <cylinderGeometry args={[radius * .58, radius * .95, .22, 4]} />
      <meshStandardMaterial color={roof} flatShading />
    </mesh>
    <mesh position={[0, .275, 0]} rotation={[0, Math.PI / 4, 0]}>
      <cylinderGeometry args={[radius * .25, radius * .58, .12, 4]} />
      <meshStandardMaterial color="#739282" flatShading />
    </mesh>
    {[-1, 1].flatMap((x) => [-1, 1].map((z) => <mesh key={`${x}/${z}`}
      position={[x * radius * .64, .07, z * radius * .64]} rotation={[z * .48, 0, -x * .48]}>
      <coneGeometry args={[.055, .15, 4]} /><meshStandardMaterial color={gold} />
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
    <Eave y={1.02} radius={1.13} />
    <Slab position={[0, 1.47, 0]} args={[.72, .46, .67]} color={red} />
    <Slab position={[0, 1.49, .35]} args={[.23, .24, .025]} color={cream} />
    <Eave y={1.70} radius={.8} />
    <Slab position={[0, 2.05, 0]} args={[.42, .35, .4]} color={red} />
    <Eave y={2.25} radius={.55} />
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
