import { useEffect, useMemo } from 'react';
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Shape, Vector2 } from 'three';

type Vec = [number, number, number];
type Props = { position: readonly [number, number, number]; scale?: number };

const red = '#b62d37';
const gold = '#ffbf53';
const lacquer = '#782333';
const lanternProfile = [
  [0, -.224], [.089, -.224], [.126, -.174], [.173, -.129], [.194, -.068],
  [.199, 0], [.194, .069], [.172, .132], [.126, .177], [.09, .218], [0, .218],
].map(([x, y]) => new Vector2(x, y));

function Block({ at, size, color, tilt = [0, 0, 0] }: { at: Vec; size: Vec; color: string; tilt?: Vec }) {
  return <mesh position={at} rotation={tilt} castShadow receiveShadow>
    <boxGeometry args={size} /><meshStandardMaterial color={color} roughness={.78} />
  </mesh>;
}

function Lantern({ at, size = 1 }: { at: Vec; size?: number }) {
  return <group position={at} scale={size}>
    <Block at={[0, .34, 0]} size={[.018, .25, .018]} color="#dd9d57" />
    <mesh><latheGeometry args={[lanternProfile, 16]} />
      <meshStandardMaterial color="#e24632" emissive="#ff482a" emissiveIntensity={.36} roughness={.67} flatShading />
    </mesh>
    {[-.189, .194].map((y) => <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}>
      <torusGeometry args={[.121, .013, 5, 16]} /><meshStandardMaterial color={gold} roughness={.58} />
    </mesh>)}
    <mesh position={[0, -.253, 0]}>
      <cylinderGeometry args={[.039, .025, .061, 8]} /><meshStandardMaterial color={gold} />
    </mesh>
    {[-.019, 0, .019].map((x, i) => <Block key={i} at={[x, -.312, 0]} size={[.014, .071 + i * .019, .018]} color={i % 2 ? '#efad5a' : '#a42535'} />)}
  </group>;
}

function tiledRoof() {
  const positions: number[] = [], colors: number[] = [];
  const score = (x: number) => Math.max(0, Math.abs(x) - 1.2) ** 2 * .30;
  const point = (x: number, row: number, side: number) => {
    const t = row / 6;
    return [x * (1 - (1 - t) * .075), 2.58 - (.44 * t - .12 * t * t) + score(x) * (.38 + .62 * t), side * (.025 + .62 * t)];
  };
  for (const side of [-1, 1]) for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 20; col++) {
      const x = -1.92 + col * .192;
      const a = point(x, row, side), b = point(x + .192, row, side);
      const c = point(x, row + 1, side), d = point(x + .192, row + 1, side);
      positions.push(...a, ...b, ...c, ...b, ...d, ...c);
      const tile = new Color(col % 5 === 0 ? '#66978a' : '#365f57');
      tile.multiplyScalar(.83 + row * .048 + (col % 3) * .07);
      for (let i = 0; i < 6; i++) colors.push(tile.r, tile.g, tile.b);
    }
  }
  const roof = new BufferGeometry();
  roof.setAttribute('position', new Float32BufferAttribute(positions, 3));
  roof.setAttribute('color', new Float32BufferAttribute(colors, 3));
  roof.computeVertexNormals();
  return roof;
}

function Eaves() {
  const roof = useMemo(tiledRoof, []);
  useEffect(() => () => roof.dispose(), [roof]);
  return <>
    <mesh geometry={roof} castShadow><meshStandardMaterial vertexColors side={DoubleSide} roughness={.68} /></mesh>
    {[-1, 1].map((side) => <group key={side}>
      <Block at={[0, 2.262, side * .64]} size={[2.86, .069, .112]} color="#c17b40" />
      {[-1, 1].map((end) => <group key={end}>
        <Block at={[end * 1.63, 2.318, side * .64]} size={[.52, .07, .11]} color="#edaf60" tilt={[0, 0, end * .27]} />
        <mesh position={[end * 1.88, 2.43, side * .64]} rotation={[0, 0, -end * .39]}>
          <coneGeometry args={[.064, .21, 7]} /><meshStandardMaterial color={gold} roughness={.55} />
        </mesh>
      </group>)}
      {Array.from({ length: 9 }, (_, i) => <Block key={i} at={[(i - 4) * .31, 2.213, side * .43]}
        size={[.09, .058, .33]} color={i % 2 ? lacquer : '#bb4342'} />)}
    </group>)}
    <Block at={[0, 2.595, 0]} size={[3.46, .105, .14]} color="#d9944d" />
  </>;
}

const petalShape = new Shape();
for (let i = 0; i <= 60; i++) {
  const angle = i / 60 * Math.PI * 2;
  const radius = .086 + .035 * Math.cos(5 * angle);
  const x = radius * Math.cos(angle), y = radius * Math.sin(angle);
  if (i === 0) petalShape.moveTo(x, y);
  else petalShape.lineTo(x, y);
}
petalShape.closePath();

const branches = [
  [-.31, .76, .02, .57], [.27, .82, -.04, -.52], [.08, 1.02, .04, -.27], [-.14, .89, -.16, .31],
] as const;

function Mai({ at, height }: { at: Vec; height: number }) {
  return <group position={at} scale={height}>
    <mesh position={[0, .14, 0]}><cylinderGeometry args={[.24, .16, .28, 8]} /><meshStandardMaterial color="#893635" /></mesh>
    <Block at={[0, .265, 0]} size={[.36, .055, .30]} color={gold} />
    <mesh position={[0, .55, 0]} rotation={[0, 0, -.12]}>
      <cylinderGeometry args={[.038, .056, .60, 5]} /><meshStandardMaterial color="#71523c" />
    </mesh>
    {branches.map(([x,y,z,angle], i) => <group key={i}>
      <mesh position={[x*.55, y-.13, z]} rotation={[0, 0, angle]}>
        <cylinderGeometry args={[.018, .033, .34, 5]} /><meshStandardMaterial color="#71523c" />
      </mesh>
      {[[-.11,.02,.025], [.02,.12,-.02], [.115,-.02,.04]].map(([dx,dy,dz], j) => <group key={j} position={[x+dx, y+dy, z+dz]} rotation={[-.36 + j * .21, i * .41, j * .7]}>
        <mesh><shapeGeometry args={[petalShape]} /><meshStandardMaterial color={j % 2 ? '#f5ac31' : '#ffe478'} side={DoubleSide} roughness={.84} /></mesh>
        <mesh position={[0, 0, .01]}><sphereGeometry args={[.027, 7, 5]} /><meshStandardMaterial color="#d67d23" /></mesh>
      </group>)}
    </group>)}
  </group>;
}

export function TetLandmark({ position, scale = 1 }: Props) {
  return <group position={[...position]} scale={scale} rotation={[0, Math.PI / 12, 0]}>
    <Block at={[0, .08, 0]} size={[3.82, .16, 1.73]} color="#823938" />
    <Block at={[0, .172, 0]} size={[3.59, .035, 1.56]} color="#a27960" />
    {Array.from({ length: 7 }, (_, i) => <Block key={i} at={[(i - 3) * .31, .194, 0]}
      size={[.291, .035, .82]} color={i % 2 ? '#c28d70' : '#bc876a'} />)}
    {[-1.43, 1.43].map((x) => <group key={x} position={[x, 0, .02]}>
      <Block at={[0, .27, 0]} size={[.48, .25, .54]} color="#733232" />
      <Block at={[0, 1.13, 0]} size={[.27, 1.75, .30]} color={red} />
      <Block at={[0, .48, 0]} size={[.32, .06, .36]} color={gold} />
      <Block at={[0, 1.92, 0]} size={[.37, .09, .40]} color={gold} />
      <Block at={[0, 1.30, -.168]} size={[.133, .87, .025]} color={lacquer} />
      {[-.29, -.10, .10, .29].map((y) => <Block key={y} at={[0, 1.30 + y, -.186]}
        size={[.059, .059, .014]} color={gold} tilt={[0, 0, Math.PI / 4]} />)}
    </group>)}
    <Block at={[0, 2.04, 0]} size={[3.20, .22, .39]} color="#862b33" />
    <Block at={[0, 2.13, 0]} size={[3.28, .054, .41]} color={gold} />
    <Block at={[0, 1.94, -.23]} size={[1.03, .23, .06]} color="#65242f" />
    {[-.30, 0, .30].map((x) => <Block key={x} at={[x, 1.94, -.268]} size={[.082, .082, .025]} color={gold} tilt={[0, 0, Math.PI / 4]} />)}
    <Eaves />
    {[-1.62, 1.62].map((x) => <mesh key={x} position={[x, 2.68, 0]}>
      <coneGeometry args={[.12, .24, 4]} /><meshStandardMaterial color={gold} />
    </mesh>)}
    <Lantern at={[-.98, 1.63, -.40]} size={.90} />
    <Lantern at={[.98, 1.63, -.40]} size={.90} />
    <Lantern at={[-1.68, 1.89, .42]} size={.72} />
    <Lantern at={[1.68, 1.89, .42]} size={.72} />
    <Mai at={[-1.62, .18, -.57]} height={1.02} />
    <Mai at={[1.69, .18, -.54]} height={.91} />
    {[-.42, .43].map((x, i) => <group key={x} position={[x, .17, -.56]} rotation={[0, (i - .5) * .34, 0]}>
      <Block at={[0, .095, 0]} size={[.34, .19, .35]} color="#427b43" />
      <Block at={[0, .191, 0]} size={[.033, .008, .35]} color="#d7db94" />
      <Block at={[0, .192, 0]} size={[.34, .008, .033]} color="#d7db94" />
      <Block at={[0, .102, -.177]} size={[.033, .18, .008]} color="#d7db94" />
    </group>)}
  </group>;
}
