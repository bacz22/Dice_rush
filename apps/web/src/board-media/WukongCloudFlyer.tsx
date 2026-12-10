import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  DoubleSide, Group, IcosahedronGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, Quaternion, Vector3,
} from 'three';
import type { CanyonLandscape } from './CanyonIsland';

type V3 = [number, number, number];
const TRAIL = 28;
const PERIOD = 16;

/** Flight path: a figure-eight (lemniscate of Gerono) over the floating isle, so the cloud crosses the board twice per loop. */
function flightPath(landscape: CanyonLandscape) {
  const xs = landscape.outline.map(([x]) => x), zs = landscape.outline.map(([, , z]) => z);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  const rx = (Math.max(...xs) - Math.min(...xs)) / 2 - .4, rz = (Math.max(...zs) - Math.min(...zs)) / 2 - .3;
  const top = Math.max(...landscape.outline.map(([, y]) => y)) + 1.7;
  return (t: number, out: Vector3) => {
    const a = t / PERIOD * Math.PI * 2;
    return out.set(cx + rx * Math.cos(a), top + .45 * Math.sin(a * 2) + .5 * Math.cos(a), cz + rz * 1.5 * Math.sin(a) * Math.cos(a));
  };
}

function Puff({ position, size, color = '#fbecc4' }: { position: V3; size: number; color?: string }) {
  // The outer group carries the breathing animation, so it never overwrites the puff's own proportions.
  return <group position={position}><mesh scale={[size * 1.25, size * .78, size]} castShadow>
    <icosahedronGeometry args={[1, 1]} /><meshStandardMaterial color={color} roughness={.95} flatShading />
  </mesh></group>;
}

/** Flowing red cape with a gold hem, swept back and to the side by the wind. */
function Cape() {
  const geometry = useMemo(() => new PlaneGeometry(.5, .78, 8, 12).translate(0, -.39, 0), []);
  const rest = useMemo(() => Float32Array.from(geometry.attributes.position.array), [geometry]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const pos = geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = rest[i * 3], y = rest[i * 3 + 1];
      const d = -y / .78; // 0 at shoulders, 1 at hem
      pos.setZ(i, -d * .42 - d * d * .22 + Math.sin(t * 7 - d * 5 + x * 6) * .06 * d);
      pos.setX(i, x * (1 + d * .5) - d * d * .28);
      pos.setY(i, y * (1 - d * .25));
    }
    pos.needsUpdate = true;
    geometry.computeVertexNormals();
  });
  return <group position={[0, .54, -.12]} rotation={[.35, 0, 0]} scale={.75}>
    <mesh geometry={geometry} castShadow><meshStandardMaterial color="#d03a2c" emissive="#4a0c08" side={DoubleSide} roughness={.6} /></mesh>
    {/* Gold trim: the same cloth, slightly larger, peeking out behind the red. */}
    <mesh geometry={geometry} position={[0, -.012, -.012]} scale={[1.06, 1.03, 1]}><meshStandardMaterial color="#e3ad3f" metalness={.4} roughness={.4} side={DoubleSide} /></mesh>
  </group>;
}

/** A partial gold scroll (cloud curl), the motif used on the circlet, armour and cloud. */
function Curl({ position, rotation = [0, 0, 0], radius = .04, tube = .01, color = '#e9b544', arc = 1.6 }: { position: V3; rotation?: V3; radius?: number; tube?: number; color?: string; arc?: number }) {
  return <group position={position} rotation={rotation}>
    <mesh><torusGeometry args={[radius, tube, 6, 18, Math.PI * arc]} /><meshStandardMaterial color={color} metalness={.6} roughness={.3} /></mesh>
    <mesh position={[radius * .45, 0, 0]}><torusGeometry args={[radius * .45, tube * .85, 6, 12, Math.PI * 1.3]} /><meshStandardMaterial color={color} metalness={.6} roughness={.3} /></mesh>
  </group>;
}

/** Chibi monkey king in golden armour, modelled after the reference art. Faces +z. */
function MonkeyKing() {
  const tail = useRef<Group>(null);
  const body = useRef<Group>(null);
  const mane = useRef<Group>(null);
  const scarf = useRef<Group>(null);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (tail.current) tail.current.rotation.z = Math.sin(t * 2.2) * .25;
    if (body.current) { body.current.rotation.y = Math.sin(t * 1.3) * .08; body.current.position.y = .2 + Math.sin(t * 3) * .015; }
    if (mane.current) mane.current.rotation.x = Math.sin(t * 5) * .03;
    if (scarf.current) scarf.current.children.forEach((c, i) => { c.rotation.x = .3 + Math.sin(t * 9 + i) * .3; });
  });
  const fur = '#c08440', furLight = '#e0ad62', furDark = '#94602c', face = '#f8d3b4', blush = '#f19c8c';
  const red = '#c8302a', redDark = '#8c1d18', gold = '#e8b445', goldDark = '#b07f24', tiger = '#e6a23a';
  const std = (color: string, extra = {}) => <meshStandardMaterial color={color} roughness={.7} {...extra} />;
  const metal = (color = gold) => <meshStandardMaterial color={color} metalness={.6} roughness={.3} />;
  // Mane: three rings of spikes plus a crown, every spike tilted outward from the skull.
  const spikes: { a: number; y: number; r: number; tilt: number; len: number; w: number; c: string }[] = [];
  for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; const front = Math.cos(a) > .55; if (!front) spikes.push({ a, y: .02, r: .27, tilt: 1.25, len: .2, w: .075, c: i % 3 ? fur : furDark }); }
  for (let i = 0; i < 15; i++) { const a = i / 15 * Math.PI * 2 + .2; spikes.push({ a, y: .15, r: .23, tilt: Math.cos(a) > .5 ? .55 : .95, len: .24, w: .08, c: i % 2 ? furLight : fur }); }
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; spikes.push({ a, y: .26, r: .13, tilt: .45, len: .24, w: .075, c: i % 2 ? fur : furLight }); }
  for (let i = 0; i < 4; i++) spikes.push({ a: i * 1.57 + .4, y: .32, r: .04, tilt: .2, len: .22, w: .06, c: furLight });
  return <group ref={body} position={[0, .2, 0]}>
    {/* Legs: puffy golden trousers with scroll trim, red greaves, gold cuffs, brown boots. */}
    {[-1, 1].map((s) => <group key={s} position={[s * .12, .15, s * .02]} rotation={[0, 0, s * .25]}>
      <mesh position={[0, .03, 0]} scale={[1.05, 1.1, 1.05]}><sphereGeometry args={[.088, 14, 10]} />{std('#e6b84e')}</mesh>
      <Curl position={[s * .02, .03, .085]} radius={.025} tube={.006} color={goldDark} />
      <mesh position={[s * .02, -.08, .01]}><cylinderGeometry args={[.056, .062, .1, 12]} />{std(red)}</mesh>
      {[-.035, -.12].map((y) => <mesh key={y} position={[s * .02, y, .01]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[.058, .012, 5, 16]} />{metal()}</mesh>)}
      <mesh position={[s * .025, -.16, .045]} scale={[1, .6, 1.6]}><sphereGeometry args={[.063, 12, 8]} />{std('#5b3423')}</mesh>
      <mesh position={[s * .025, -.135, .1]} rotation={[.5, 0, 0]}><boxGeometry args={[.07, .02, .03]} />{metal()}</mesh>
    </group>)}
    {/* Tiger-skin skirt: open cylinder, front and side flaps, black stripes, white fur hem. */}
    <mesh position={[0, .25, 0]}><cylinderGeometry args={[.13, .2, .16, 16, 1, true]} /><meshStandardMaterial color={tiger} side={DoubleSide} roughness={.8} /></mesh>
    {Array.from({ length: 12 }, (_, i) => <mesh key={i} position={[Math.sin(i * .52) * .17, .25 + (i % 2) * .02, Math.cos(i * .52) * .17]} rotation={[0, i * .52, .25 * (i % 2 ? 1 : -1)]}>
      <boxGeometry args={[.016, .09, .008]} />{std('#2e1a12')}</mesh>)}
    {[-.07, .07].map((x) => <group key={x} position={[x, .2, .17]} rotation={[-.15, 0, x * -2]}>
      <mesh><boxGeometry args={[.09, .14, .012]} />{std(tiger)}</mesh>
      {[-.025, .02].map((y) => <mesh key={y} position={[0, y, .008]} rotation={[0, 0, .3]}><boxGeometry args={[.06, .012, .004]} />{std('#2e1a12')}</mesh>)}
      <mesh position={[0, -.075, 0]} scale={[1, .5, .6]}><sphereGeometry args={[.05, 8, 6]} />{std('#fbf4e6', { roughness: 1 })}</mesh>
    </group>)}
    <mesh position={[0, .17, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[.198, .03, 6, 26]} />{std('#fbf4e6', { roughness: 1 })}</mesh>
    {/* Torso: red tunic, gold breastplate with a red centre panel and scroll work. */}
    <mesh position={[0, .41, 0]}><cylinderGeometry args={[.13, .15, .24, 16]} />{std(red)}</mesh>
    <mesh position={[0, .42, .055]} scale={[1.05, 1.05, .7]}><sphereGeometry args={[.13, 16, 10, 0, Math.PI * 2, 0, Math.PI * .6]} />{metal()}</mesh>
    <mesh position={[0, .43, .135]} scale={[1, 1.2, .4]}><sphereGeometry args={[.05, 10, 8]} />{std(red)}</mesh>
    {[-1, 1].map((x) => <Curl key={x} position={[x * .07, .44, .125]} rotation={[0, x * .5, x > 0 ? 0 : Math.PI]} radius={.025} tube={.007} />)}
    {/* Gold belt with a lion-face buckle, then a red sash knot with two long tails. */}
    <mesh position={[0, .325, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[.15, .026, 8, 24]} />{metal(goldDark)}</mesh>
    <group position={[0, .325, .17]}>
      <mesh scale={[1, .95, .5]}><sphereGeometry args={[.05, 12, 10]} />{metal('#f2c858')}</mesh>
      {[-1, 1].map((s) => <mesh key={s} position={[s * .018, .01, .022]}><sphereGeometry args={[.007, 6, 4]} />{std('#3a2010')}</mesh>)}
      <mesh position={[0, -.015, .024]} scale={[1.6, .6, .5]}><sphereGeometry args={[.01, 6, 4]} />{std('#7a3a14')}</mesh>
      {[0, 1, 2, 3, 4, 5].map((i) => <mesh key={i} position={[Math.cos(i * 1.05) * .05, Math.sin(i * 1.05) * .05, -.005]}><sphereGeometry args={[.016, 6, 4]} />{metal(goldDark)}</mesh>)}
    </group>
    <mesh position={[.04, .29, .175]}><sphereGeometry args={[.025, 8, 6]} />{std(red)}</mesh>
    {[[-.005, .3], [.08, -.25]].map(([x, r], i) => <mesh key={i} position={[.04 + x, .2, .18]} rotation={[.1, 0, r]}><boxGeometry args={[.04, .17, .012]} />{std(i ? redDark : red)}</mesh>)}
    {/* Layered golden pauldrons with red undersides and a scroll on each. */}
    {[-1, 1].map((s) => <group key={s} position={[s * .165, .51, 0]} rotation={[0, 0, -s * .55]}>
      {[0, 1, 2].map((k) => <mesh key={k} position={[0, -k * .028, 0]} scale={[1 + k * .12, .6, 1 + k * .08]}>
        <sphereGeometry args={[.075, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />{k === 1 ? std(red) : metal(k ? goldDark : gold)}</mesh>)}
      <Curl position={[0, .03, .05]} rotation={[-.6, 0, 0]} radius={.025} tube={.007} color="#f6d474" />
    </group>)}
    {/* Big red scarf bow at the throat. */}
    <mesh position={[0, .55, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[.095, .038, 8, 20]} />{std(red)}</mesh>
    <mesh position={[0, .535, .11]}><sphereGeometry args={[.032, 10, 8]} />{std(redDark)}</mesh>
    {[-1, 1].map((s) => <mesh key={s} position={[s * .055, .54, .1]} rotation={[0, s * .4, s * 1.2]} scale={[1, .7, .45]}><coneGeometry args={[.045, .09, 8]} />{std(red)}</mesh>)}
    <group ref={scarf} position={[0, .52, .11]}>
      {[-1, 1].map((s) => <mesh key={s} position={[s * .03, -.06, .01]} rotation={[.3, 0, s * .35]}><boxGeometry args={[.04, .11, .01]} />{std(red)}</mesh>)}
    </group>
    <Cape />
    {/* Arms: golden sleeves, red bracers with gold bands, peach hands. Left arm reaches out, right grips the staff. */}
    {[[-1, -.95, .1], [1, .55, .2]].map(([s, rz, rx]) => <group key={s} position={[s * .19, .47, .02]} rotation={[rx, 0, rz]}>
      <mesh position={[0, -.05, 0]}><capsuleGeometry args={[.045, .06, 4, 10]} />{metal()}</mesh>
      <mesh position={[0, -.13, 0]}><cylinderGeometry args={[.042, .047, .08, 12]} />{std(red)}</mesh>
      {[-.095, -.165].map((y) => <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[.046, .01, 5, 14]} />{metal()}</mesh>)}
      <mesh position={[0, -.2, 0]} scale={[1, .9, .75]}><sphereGeometry args={[.046, 12, 8]} />{std(face)}</mesh>
      {s < 0 && [-1, 0, 1].map((k) => <mesh key={k} position={[k * .02, -.24, .01]} rotation={[0, 0, k * .2]}><capsuleGeometry args={[.01, .025, 3, 6]} />{std(face)}</mesh>)}
    </group>)}
    {/* Ruyi staff: red shaft, ornate gold caps with scroll bands, held low and angled down to the front-right. */}
    <group position={[.27, .3, -.02]} rotation={[-.55, .15, 1.05]}>
      <mesh><cylinderGeometry args={[.026, .026, 1.3, 12]} />{std('#a9261f', { roughness: .4 })}</mesh>
      {[-1, 1].map((s) => <group key={s}>
        <mesh position={[0, s * .56, 0]}><cylinderGeometry args={[.034, .03, .18, 14]} />{metal()}</mesh>
        <mesh position={[0, s * .66, 0]}><cylinderGeometry args={[.043, .043, .03, 14]} />{metal(goldDark)}</mesh>
        <mesh position={[0, s * .68, 0]}><cylinderGeometry args={[.03, .03, .02, 12]} />{metal('#f6d474')}</mesh>
        {[.47, .52, .6].map((y) => <mesh key={y} position={[0, s * y, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[.035, .008, 5, 14]} />{metal(goldDark)}</mesh>)}
        <Curl position={[.034, s * .56, 0]} rotation={[0, Math.PI / 2, Math.PI / 2]} radius={.02} tube={.006} color={goldDark} />
      </group>)}
    </group>
    {/* Big chibi head. */}
    <group position={[0, .84, .02]} rotation={[.06, 0, 0]}>
      <mesh scale={[1.05, .97, 1]}><sphereGeometry args={[.3, 24, 18]} />{std(fur, { roughness: .95 })}</mesh>
      {/* Voluminous spiky mane. */}
      <group ref={mane}>
        {spikes.map((k, i) => <group key={i} rotation={[0, k.a, 0]}>
          <mesh position={[0, k.y, k.r]} rotation={[k.tilt, 0, Math.sin(i * 2.7) * .25]}><coneGeometry args={[k.w, k.len, 5]} />{std(k.c, { roughness: .95, flatShading: true })}</mesh>
        </group>)}
      </group>
      {/* Fur frame around the face and fluffy cheek tufts. */}
      {Array.from({ length: 9 }, (_, i) => { const a = -1.15 + i * .29; return <mesh key={i} position={[Math.sin(a) * .245, -.1 + Math.cos(a) * -.08 + .02, .17 + Math.cos(a) * .04]} rotation={[0, 0, a * 1.4 + Math.PI]}>
        <coneGeometry args={[.035, .09, 4]} />{std(i % 2 ? furDark : fur)}</mesh>; })}
      {[-1, 1].map((s) => [0, 1, 2].map((k) => <mesh key={`${s}${k}`} position={[s * (.25 + k * .012), -.05 - k * .055, .12]} rotation={[0, 0, s * (1.8 + k * .3)]}>
        <coneGeometry args={[.045, .12, 4]} />{std(k % 2 ? furLight : fur)}</mesh>))}
      {/* Peach heart-shaped face, rosy cheeks and a small nose. */}
      <mesh position={[0, -.05, .19]} scale={[1.12, .97, .76]}><sphereGeometry args={[.2, 22, 16]} />{std(face)}</mesh>
      {[-1, 1].map((s) => <mesh key={s} position={[s * .055, .07, .3]} scale={[1, .8, .5]}><sphereGeometry args={[.07, 12, 8]} />{std(face)}</mesh>)}
      {[-1, 1].map((s) => <mesh key={s} position={[s * .145, -.1, .315]} scale={[1.1, .6, .3]}><sphereGeometry args={[.04, 10, 8]} /><meshStandardMaterial color={blush} transparent opacity={.8} roughness={.8} /></mesh>)}
      <mesh position={[0, -.06, .375]} scale={[1.4, .9, .8]}><sphereGeometry args={[.02, 8, 6]} />{std('#e8907a')}</mesh>
      {/* Wide open grin: dark mouth, tongue, upper teeth and two fangs. */}
      <mesh position={[0, -.14, .34]} rotation={[.2, 0, 0]} scale={[1.7, .95, .5]}><sphereGeometry args={[.045, 16, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />{std('#6e1f1b')}</mesh>
      <mesh position={[0, -.165, .348]} scale={[1.5, .45, .4]}><sphereGeometry args={[.035, 10, 6]} />{std('#ea6d62')}</mesh>
      <mesh position={[0, -.137, .36]}><boxGeometry args={[.13, .014, .012]} />{std('#ffffff')}</mesh>
      {[-1, 1].map((s) => <mesh key={s} position={[s * .045, -.152, .36]} rotation={[Math.PI, 0, 0]}><coneGeometry args={[.01, .026, 4]} />{std('#ffffff')}</mesh>)}
      {[-1, 1].map((s) => <mesh key={s} position={[s * .075, -.13, .345]} rotation={[0, 0, s * .6]}><torusGeometry args={[.015, .004, 4, 8, Math.PI]} />{std('#b06a54')}</mesh>)}
      {/* Big brown eyes with lashes and highlights, under confident brows. */}
      {[-1, 1].map((s) => <group key={s} position={[s * .09, .015, .335]}>
        <mesh scale={[.85, 1, .45]}><sphereGeometry args={[.066, 18, 14]} /><meshStandardMaterial color="#ffffff" roughness={.3} /></mesh>
        <mesh position={[s * -.004, -.004, .023]} scale={[.85, 1, .4]}><sphereGeometry args={[.05, 16, 12]} /><meshStandardMaterial color="#6d3f1c" roughness={.25} /></mesh>
        <mesh position={[s * -.004, -.012, .033]} scale={[.85, .8, .4]}><sphereGeometry args={[.036, 12, 8]} /><meshStandardMaterial color="#a8682c" roughness={.25} /></mesh>
        <mesh position={[s * -.004, -.004, .04]} scale={[.85, 1, .4]}><sphereGeometry args={[.024, 12, 8]} /><meshStandardMaterial color="#160c06" roughness={.2} /></mesh>
        <mesh position={[s * -.018, .022, .05]}><sphereGeometry args={[.013, 8, 6]} /><meshBasicMaterial color="#ffffff" /></mesh>
        <mesh position={[s * .01, -.022, .048]}><sphereGeometry args={[.006, 6, 4]} /><meshBasicMaterial color="#ffffff" /></mesh>
        <mesh position={[0, .045, .022]} rotation={[0, 0, s * -.15]} scale={[1, .35, .5]}><torusGeometry args={[.05, .009, 4, 12, Math.PI]} />{std('#2a160c')}</mesh>
        <mesh position={[s * .055, .05, .01]} rotation={[0, 0, s * -.7]}><coneGeometry args={[.008, .03, 4]} />{std('#2a160c')}</mesh>
        <mesh position={[s * .006, .082, .02]} rotation={[0, 0, Math.PI / 2 + s * .28]}><capsuleGeometry args={[.017, .075, 3, 6]} />{std(furDark)}</mesh>
      </group>)}
      {/* Round monkey ears with pink insides. */}
      {[-1, 1].map((s) => <group key={s} position={[s * .31, -.03, .02]}>
        <mesh scale={[.45, 1, .9]}><sphereGeometry args={[.09, 14, 10]} />{std(face)}</mesh>
        <mesh position={[s * .016, 0, 0]} scale={[.3, .75, .7]}><sphereGeometry args={[.09, 12, 8]} />{std('#eda08a')}</mesh>
      </group>)}
      {/* Golden circlet with the big double cloud-scroll on the forehead. */}
      <mesh position={[0, .13, -.01]} rotation={[Math.PI / 2 - .3, 0, 0]} scale={[1.02, .95, 1]}><torusGeometry args={[.278, .03, 8, 36]} />{metal()}</mesh>
      <mesh position={[0, .14, .285]} rotation={[-.3, 0, 0]}><boxGeometry args={[.13, .055, .025]} />{metal()}</mesh>
      <Curl position={[-.06, .19, .29]} rotation={[-.3, 0, -.3]} radius={.05} tube={.016} color="#f0c24e" />
      <Curl position={[.06, .19, .29]} rotation={[-.3, Math.PI, -.3]} radius={.05} tube={.016} color="#f0c24e" />
      <mesh position={[0, .2, .3]} rotation={[-.3, 0, 0]}><coneGeometry args={[.018, .05, 6]} />{metal('#f6d474')}</mesh>
    </group>
    {/* Long tail curling out to the left. */}
    <group ref={tail} position={[-.1, .24, -.12]}>
      {Array.from({ length: 11 }, (_, i) => {
        const a = i * .36;
        return <mesh key={i} position={[-Math.sin(a) * .15 - i * .03, .02 + Math.sin(a * 1.3) * .08, -Math.cos(a) * .06 - i * .012]}>
          <sphereGeometry args={[.032 - i * .0015, 8, 6]} />{std(i > 8 ? furDark : fur)}</mesh>;
      })}
    </group>
  </group>;
}

function SomersaultCloud() {
  const swirl = useRef<Group>(null);
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    swirl.current?.children.forEach((child, i) => {
      const s = 1 + .08 * Math.sin(t * 3 + i * 1.3);
      child.scale.setScalar(s);
    });
  });
  return <group>
    <group ref={swirl}>
      <Puff position={[0, 0, 0]} size={.3} />
      <Puff position={[.25, -.02, .08]} size={.22} />
      <Puff position={[-.25, -.02, .05]} size={.23} />
      <Puff position={[.1, .05, .22]} size={.2} color="#f7dfa4" />
      <Puff position={[-.12, .04, -.2]} size={.21} />
      <Puff position={[.05, -.1, -.38]} size={.17} color="#ffe7a8" />
      <Puff position={[-.08, -.12, -.56]} size={.13} color="#ffe2a0" />
      <Puff position={[.04, -.14, -.72]} size={.09} color="#ffdc8f" />
    </group>
    {/* Cloud scrolls on the sides and trailing golden wisps, as in the reference art. */}
    {[[.36, -.02, .05, 0], [-.36, -.02, 0, Math.PI], [.18, -.05, .3, -.6], [-.2, -.06, -.3, 2.4]].map(([x, y, z, r], i) =>
      <group key={i} position={[x, y, z]} rotation={[0, r + Math.PI / 2, 0]}>
        <mesh><torusGeometry args={[.09, .03, 8, 20, Math.PI * 1.6]} />{<meshStandardMaterial color="#f4d796" roughness={.8} />}</mesh>
        <mesh position={[.04, 0, 0]}><torusGeometry args={[.045, .022, 8, 14, Math.PI * 1.4]} />{<meshStandardMaterial color="#efcb7c" roughness={.8} />}</mesh>
      </group>)}
    {[[-.1, -.12, -.3, .5, .55], [.12, -.08, -.45, .4, .7], [0, -.16, .1, .48, .35]].map(([x, y, z, r, s], i) =>
      <mesh key={i} position={[x, y, z]} rotation={[Math.PI / 2, 0, i * 1.7]}><torusGeometry args={[r, .008, 4, 30, s * Math.PI]} />
        <meshBasicMaterial color="#ffd36e" toneMapped={false} transparent opacity={.7} /></mesh>)}
  </group>;
}

export function WukongCloudFlyer({ landscape, animate, replay = 0 }: { landscape: CanyonLandscape; animate: boolean; replay?: number }) {
  const flyer = useRef<Group>(null);
  const trail = useRef<InstancedMesh>(null);
  const invalidate = useThree((state) => state.invalidate);
  const path = useMemo(() => flightPath(landscape), [landscape]);
  const clock = useRef(2);
  const history = useRef<Vector3[]>(Array.from({ length: TRAIL }, () => new Vector3()));
  const temp = useMemo(() => ({ p: new Vector3(), n: new Vector3(), q: new Quaternion(), m: new Matrix4(), s: new Vector3(), up: new Vector3(0, 1, 0), f: new Vector3() }), []);
  const trailGeometry = useMemo(() => new IcosahedronGeometry(1, 1), []);
  const trailMaterial = useMemo(() => new MeshBasicMaterial({ color: '#f8e4b0', transparent: true, opacity: .7, depthWrite: false }), []);
  useEffect(() => () => { trailGeometry.dispose(); trailMaterial.dispose(); }, [trailGeometry, trailMaterial]);
  useEffect(() => {
    clock.current = 2;
    path(clock.current, temp.p);
    history.current.forEach((h) => h.copy(temp.p));
    invalidate();
  }, [replay, path, temp, invalidate]);

  useFrame((_, delta) => {
    const group = flyer.current;
    if (!group) return;
    if (animate) clock.current += Math.min(delta, .05);
    const t = clock.current;
    path(t, temp.p);
    path(t + .08, temp.n);
    group.position.copy(temp.p);
    temp.f.subVectors(temp.n, temp.p).setY(0).normalize();
    const yaw = Math.atan2(temp.f.x, temp.f.z);
    path(t + .3, temp.s);
    const turn = Math.atan2(temp.s.x - temp.n.x, temp.s.z - temp.n.z) - yaw;
    const bank = Math.max(-.45, Math.min(.45, -Math.atan2(Math.sin(turn), Math.cos(turn)) * 2.2));
    group.rotation.set(Math.sin(t * 2.1) * .05, yaw, bank + Math.sin(t * 1.6) * .04);
    group.position.y += Math.sin(t * 2.4) * .06;
    // Wispy trail: a ring of fading puffs left behind the cloud.
    const h = history.current;
    if (animate) { h.pop(); h.unshift(h[0] ? h[0].clone().lerp(group.position, 1) : group.position.clone()); h[0].copy(group.position).addScaledVector(temp.f, -.55).setY(group.position.y - .05); }
    const mesh = trail.current;
    if (mesh) {
      for (let i = 0; i < TRAIL; i++) {
        const k = 1 - i / TRAIL;
        temp.s.setScalar(.16 * k * (.8 + .2 * Math.sin(i * 1.7 + t * 4)));
        temp.m.compose(h[i], temp.q.identity(), temp.s);
        mesh.setMatrixAt(i, temp.m);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (animate) invalidate();
  });

  return <>
    <group ref={flyer} name="journey-wukong-flyer" scale={1.15}>
      <SomersaultCloud />
      <MonkeyKing />
      <pointLight position={[0, .3, 0]} color="#ffd98a" intensity={.8} distance={2.2} />
    </group>
    <instancedMesh ref={trail} args={[trailGeometry, trailMaterial, TRAIL]} frustumCulled={false} />
  </>;
}
