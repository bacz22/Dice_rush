import { useEffect, useMemo, type ReactNode } from 'react';
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Quaternion, Vector3 } from 'three';

type Vec = readonly [number, number, number];
type Props = { position: Vec; scale?: number };

const mineral = '#192e3a';
const rock = '#354352';
const jade = '#25785f';
const jadeEdge = '#164e43';
const copper = '#e49a59';
const ivory = '#f6d79a';
const up = new Vector3(0, 1, 0);

function Facet({ at, size, color, rotation = [0, 0, 0] }: { at: Vec; size: Vec; color: string; rotation?: Vec }) {
  return <mesh position={[...at]} scale={[...size]} rotation={[...rotation]} castShadow>
    <icosahedronGeometry args={[1, 0]} />
    <meshStandardMaterial color={color} flatShading roughness={.67} />
  </mesh>;
}

function Rune({ at, size, children }: { at: Vec; size: Vec; children?: ReactNode }) {
  return <mesh position={[...at]} scale={[...size]} castShadow>
    <boxGeometry />
    <meshStandardMaterial color={rock} roughness={.84} />
    {children}
  </mesh>;
}

function Joint({ a, b, first, last, color, sides = 6 }: { a: Vec; b: Vec; first: number; last: number; color: string; sides?: number }) {
  const p = new Vector3(...a);
  const q = new Vector3(...b);
  const direction = q.clone().sub(p);
  const length = direction.length();
  const midpoint = p.add(q).multiplyScalar(.5);
  const quaternion = new Quaternion().setFromUnitVectors(up, direction.normalize());
  return <mesh position={midpoint} quaternion={quaternion} castShadow>
    <cylinderGeometry args={[last, first, length, sides]} />
    <meshStandardMaterial color={color} roughness={.65} flatShading />
  </mesh>;
}

function Wing({ side }: { side: 1 | -1 }) {
  const mirror = (p: Vec): Vec => [p[0] * side, p[1], p[2]];
  const shoulder = mirror([.27, 1.84, .04]);
  const elbow = mirror([1.08, 2.68, -.10]);
  const tip = mirror([2.26, 3.10, -.06]);
  const spur = mirror([1.93, 2.37, .69]);
  const middle = mirror([1.07, 1.98, .70]);
  const hem = mirror([.83, 1.76, .27]);
  const rib = mirror([1.60, 2.51, .21]);
  const membrane = useMemo(() => {
    const faces = [[shoulder, elbow, middle], [elbow, rib, middle], [elbow, tip, rib],
      [tip, spur, rib], [rib, spur, middle], [shoulder, middle, hem]];
    const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(faces.flat(2), 3));
    g.computeVertexNormals();
    faces.forEach((_, index) => g.addGroup(index * 3, 3, index % 3));
    return g;
  // All anchors are fixed local coordinates mirrored by the side.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [side]);
  useEffect(() => () => membrane.dispose(), [membrane]);
  return <>
    <mesh geometry={membrane} castShadow>
      <meshStandardMaterial attach="material-0" color="#9a563d" side={DoubleSide} flatShading roughness={.68} />
      <meshStandardMaterial attach="material-1" color="#c57c52" side={DoubleSide} flatShading roughness={.68} />
      <meshStandardMaterial attach="material-2" color="#dd9b64" side={DoubleSide} flatShading roughness={.68} />
    </mesh>
    <Joint a={shoulder} b={elbow} first={.115} last={.075} color={jade} />
    <Joint a={elbow} b={tip} first={.072} last={.016} color={jadeEdge} />
    <Joint a={elbow} b={middle} first={.062} last={.018} color="#663f35" />
    <Joint a={tip} b={spur} first={.032} last={.003} color={jadeEdge} />
    <Joint a={rib} b={spur} first={.032} last={.003} color="#754e38" />
    <Joint a={elbow} b={mirror([1.09, 2.88, -.15])} first={.064} last={.002} color={ivory} />
  </>;
}

export function DragonLandmark({ position, scale = 1 }: Props) {
  const tail: Vec[] = [[0, 1.34, .23], [.26, 1.18, .68], [.68, .98, 1.14], [1.17, .85, 1.22], [1.61, .90, .93], [1.83, 1.10, .51], [1.91, 1.28, .13]];
  const tailWidth = [.235, .20, .16, .126, .097, .065, .014];
  return <group position={[...position]} scale={scale}>
    <mesh position={[0, .16, 0]} castShadow receiveShadow>
      <cylinderGeometry args={[1.24, 1.53, .32, 8]} />
      <meshStandardMaterial color={mineral} flatShading roughness={.89} />
    </mesh>
    <mesh position={[0, .349, 0]} castShadow receiveShadow>
      <cylinderGeometry args={[1.10, 1.25, .12, 8]} />
      <meshStandardMaterial color="#637075" flatShading roughness={.84} />
    </mesh>
    <mesh position={[0, .413, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 8]}>
      <ringGeometry args={[.88, .96, 8]} />
      <meshStandardMaterial color="#d98e51" roughness={.42} metalness={.27} />
    </mesh>
    <Facet at={[0, .64, .06]} size={[.81, .38, .74]} color="#414d54" />
    {[-1, 1].map((s) => <group key={s}>
      <Rune at={[s * 1.10, .23, -.79]} size={[.37, .46, .36]} />
      <Rune at={[s * 1.10, .48, -.79]} size={[.43, .11, .42]}>
        <mesh position={[0, .51, 0]} scale={[.56, 5, .54]}><coneGeometry args={[.47, .48, 4]} />
          <meshStandardMaterial color="#6cd6a2" emissive="#176649" emissiveIntensity={.34} flatShading />
        </mesh>
      </Rune>
      <Rune at={[s * .84, .13, .99]} size={[.40, .26, .44]} />
      <Facet at={[s * 1.36, .14, -.39]} size={[.26, .23, .29]} color={mineral} />
      <Facet at={[s * .32, 1.18, .22]} size={[.27, .43, .34]} color={jadeEdge} rotation={[.17, -.13 * s, s * .22]} />
      <Joint a={[s * .46, 1.18, -.12]} b={[s * .44, .78, -.42]} first={.105} last={.079} color={jade} />
      <Facet at={[s * .44, .77, -.50]} size={[.13, .075, .16]} color={jadeEdge} />
      {[-1, 1].map((digit) => <Joint key={digit} a={[s * .44 + digit * .055, .78, -.57]} b={[s * .44 + digit * .071, .743, -.70]} first={.034} last={.001} color={ivory} />)}
    </group>)}
    {tail.slice(1).map((point, i) => <Joint key={i} a={tail[i]} b={point} first={tailWidth[i]} last={tailWidth[i + 1]} color={i % 2 ? jade : jadeEdge} />)}
    <Wing side={-1} /><Wing side={1} />
    <Facet at={[0, 1.42, .10]} size={[.40, .48, .51]} color={jade} rotation={[.29, 0, 0]} />
    <Facet at={[0, 1.47, -.27]} size={[.23, .37, .17]} color="#b87b48" rotation={[.22, 0, 0]} />
    <Joint a={[0, 1.57, -.15]} b={[0, 2.19, -.43]} first={.27} last={.161} color={jade} />
    <Facet at={[0, 2.23, -.58]} size={[.315, .258, .37]} color="#429777" rotation={[.17, 0, 0]} />
    <Facet at={[0, 2.15, -.91]} size={[.245, .146, .30]} color={jade} rotation={[.14, 0, 0]} />
    <Facet at={[0, 2.03, -.86]} size={[.185, .085, .285]} color="#9d744e" />
    {[-1, 1].map((s) => <group key={s}>
      <Joint a={[s * .145, 2.37, -.46]} b={[s * .273, 2.67, -.29]} first={.087} last={.050} color={ivory} />
      <Joint a={[s * .273, 2.67, -.29]} b={[s * .344, 2.73, -.10]} first={.052} last={.002} color={copper} />
      <Facet at={[s * .22, 2.29, -.77]} size={[.097, .056, .052]} color={jadeEdge} />
      <mesh position={[s * .20, 2.277, -.823]}>
        <icosahedronGeometry args={[.047, 0]} />
        <meshBasicMaterial color="#ffdf7b" toneMapped={false} />
      </mesh>
      <Joint a={[s * .132, 2.093, -1.02]} b={[s * .138, 1.99, -1.05]} first={.032} last={.001} color={ivory} />
    </group>)}
    <Joint a={[0, 1.85, .35]} b={[0, 2.12, .52]} first={.124} last={.002} color={copper} />
    <Joint a={[0, 1.69, .49]} b={[0, 1.89, .63]} first={.102} last={.002} color={copper} />
    <Joint a={[.31, 1.28, .73]} b={[.29, 1.46, .83]} first={.075} last={.002} color={copper} />
  </group>;
}
