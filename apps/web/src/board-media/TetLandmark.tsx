type Vec = [number, number, number];
type Props = { position: readonly [number, number, number]; scale?: number };

const red = '#b62d37';
const gold = '#ffbf53';
const celadon = '#518a68';

function Block({ at, size, color, tilt = [0, 0, 0] }: { at: Vec; size: Vec; color: string; tilt?: Vec }) {
  return <mesh position={at} rotation={tilt} castShadow receiveShadow>
    <boxGeometry args={size} /><meshStandardMaterial color={color} roughness={.78} />
  </mesh>;
}

function Lantern({ at, size = 1 }: { at: Vec; size?: number }) {
  return <group position={at} scale={size}>
    <Block at={[0, .34, 0]} size={[.018, .25, .018]} color="#dd9d57" />
    <mesh scale={[.20, .23, .20]}>
      <sphereGeometry args={[1, 10, 6]} />
      <meshStandardMaterial color="#ff553d" emissive="#e32315" emissiveIntensity={.42} flatShading />
    </mesh>
    {[-.21, .21].map((y) => <mesh key={y} position={[0, y, 0]}>
      <cylinderGeometry args={[.115, .115, .045, 8]} /><meshStandardMaterial color={gold} />
    </mesh>)}
    <mesh position={[0, -.28, 0]}><coneGeometry args={[.07, .13, 5]} /><meshStandardMaterial color={gold} /></mesh>
  </group>;
}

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
      {[[-.11,.02,.025], [.02,.12,-.02], [.115,-.02,.04]].map(([dx,dy,dz], j) => <mesh key={j} position={[x+dx, y+dy, z+dz]} scale={[.135,.09,.105]}>
        <dodecahedronGeometry args={[1, 0]} /><meshStandardMaterial color={j % 2 ? '#fbc33a' : '#ffe574'} flatShading />
      </mesh>)}
    </group>)}
  </group>;
}

export function TetLandmark({ position, scale = 1 }: Props) {
  return <group position={[...position]} scale={scale} rotation={[0, Math.PI / 12, 0]}>
    <Block at={[0, .08, 0]} size={[3.82, .16, 1.73]} color="#823938" />
    <Block at={[0, .172, 0]} size={[3.59, .035, 1.56]} color="#bf7650" />
    {[-1.43, 1.43].map((x) => <group key={x} position={[x, 0, .02]}>
      <Block at={[0, .27, 0]} size={[.48, .25, .54]} color="#733232" />
      <Block at={[0, 1.13, 0]} size={[.27, 1.75, .30]} color={red} />
      <Block at={[0, .48, 0]} size={[.32, .06, .36]} color={gold} />
      <Block at={[0, 1.92, 0]} size={[.37, .09, .40]} color={gold} />
      <Block at={[0, 1.30, -.168]} size={[.10, .87, .025]} color="#ffd47a" />
    </group>)}
    <Block at={[0, 2.04, 0]} size={[3.20, .22, .39]} color="#862b33" />
    <Block at={[0, 2.13, 0]} size={[3.28, .054, .41]} color={gold} />
    <Block at={[0, 1.94, -.23]} size={[1.03, .23, .06]} color="#65242f" />
    {[-.30, 0, .30].map((x) => <Block key={x} at={[x, 1.94, -.268]} size={[.082, .082, .025]} color={gold} tilt={[0, 0, Math.PI / 4]} />)}
    {[-1, 1].map((s) => <group key={s}>
      <Block at={[0, 2.42, s * .27]} size={[3.50, .15, .63]} color={celadon} tilt={[s * .52, 0, 0]} />
      <Block at={[0, 2.285, s * .53]} size={[3.67, .072, .12]} color="#f3a04c" />
      {[-1, 1].map((k) => <Block key={k} at={[k * 1.82, 2.38, s * .49]} size={[.58, .09, .18]} color="#dc7943" tilt={[0, 0, k * .33]} />)}
    </group>)}
    <Block at={[0, 2.585, 0]} size={[3.56, .11, .14]} color="#efb461" />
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
