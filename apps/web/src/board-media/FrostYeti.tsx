import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { BufferGeometry, Color, ConeGeometry, Float32BufferAttribute, Group, IcosahedronGeometry, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type Point = readonly [number, number, number];
type Props = { position: Point; scale?: number; yaw?: number; patrol?: readonly Point[]; animated?: boolean };

const fur = '#c9e4ec';
const ivory = '#f0f4ec';
const blueFur = '#87b5cf';
const skin = '#538eaf';
const skinShade = '#3b6b8d';
const brow = '#2c4e6d';
const ink = '#192f49';
const up = new Vector3(0, 1, 0);
const sides = [-1, 1] as const;
const hip = (side: number): Point => [side * .217, .48, .022];
const ankle = (side: number): Point => [side * .217, .14, -.035];
const shoulder = (side: number): Point => [side * .338, 1.045, .028];
const ankleY = ankle(1)[1] - hip(1)[1];
const ankleZ = ankle(1)[2] - hip(1)[2];

function buildYeti(walking: boolean) {
  const pieces: BufferGeometry[] = [];

  function add(source: BufferGeometry, tint: string, mottled = false) {
    const mesh = source.index ? source.toNonIndexed() : source;
    if (mesh !== source) source.dispose();
    mesh.deleteAttribute('uv');
    if (mottled) mesh.computeVertexNormals();
    const positions = mesh.getAttribute('position');
    const colors = new Float32BufferAttribute(new Float32Array(positions.count * 3), 3);
    const color = new Color(tint), shadow = new Color('#6094b7'), patch = new Color();
    for (let i = 0; i < positions.count; i++) {
      patch.copy(color);
      if (mottled) {
        const fade = .09 + .065 * Math.sin(Math.floor(i / 3) * 1.29) + Math.max(0, .58 - positions.getY(i)) * .28;
        patch.lerp(shadow, fade);
      }
      colors.setXYZ(i, patch.r, patch.g, patch.b);
    }
    mesh.setAttribute('color', colors);
    pieces.push(mesh);
  }

  function form(position: Point, size: Point, tint: string, faceted = false, tilt = 0) {
    const shape = faceted ? new IcosahedronGeometry(1, 2) : new SphereGeometry(1, 10, 7);
    add(shape.scale(...size).rotateZ(tilt).translate(...position), tint, faceted);
  }

  function limb(a: Point, b: Point, width: number, depth: number, tint: string) {
    const start = new Vector3(...a), end = new Vector3(...b);
    const direction = end.clone().sub(start);
    const span = direction.length();
    const orientation = new Quaternion().setFromUnitVectors(up, direction.normalize());
    const center = start.lerp(end, .5);
    add(new IcosahedronGeometry(1, 2).scale(width, span / 2 + .075, depth)
      .applyQuaternion(orientation).translate(center.x, center.y, center.z), tint, true);
  }

  function lock(root: Point, tip: Point, radius: number, tint: string) {
    const start = new Vector3(...root), end = new Vector3(...tip);
    const direction = end.clone().sub(start);
    const height = direction.length();
    const orientation = new Quaternion().setFromUnitVectors(up, direction.normalize());
    const center = start.lerp(end, .5);
    add(new ConeGeometry(radius, height, 5).scale(1, 1, .72)
      .applyQuaternion(orientation).translate(center.x, center.y, center.z), tint, true);
  }

  function finish([x, y, z]: Point = [0, 0, 0]) {
    const geometry = mergeGeometries(pieces);
    pieces.splice(0).forEach((piece) => piece.dispose());
    return geometry.translate(-x, -y, -z);
  }

  const legs = sides.map((side) => {
    const x = side * .217;
    form([x, .081, -.16], [.154, .081, .214], skinShade);
    for (const toe of [-1, 0, 1]) {
      form([x + toe * .073, .061, -.313 + Math.abs(toe) * .017], [.044, .05, .069], skin);
    }
    const sole = finish(ankle(side));
    limb([side * .21, .48, .022], [x, .16, -.032], .155, .17, blueFur);
    lock([x + side * .089, .236, -.04], [x + side * .152, .105, -.117], .08, fur);
    lock([x - side * .062, .21, -.113], [x - side * .032, .115, -.174], .076, ivory);
    return { sole, fur: finish(hip(side)) };
  });

  form([0, .69, .04], [.38, .442, .286], fur, true);
  form([0, .978, .031], [.43, .307, .275], fur, true);
  form([0, .745, -.199], [.274, .34, .128], ivory, true);
  for (const side of sides) {
    lock([side * .304, .799, -.092], [side * .361, .597, -.141], .12, fur);
    lock([side * .267, .616, -.046], [side * .266, .423, -.132], .102, blueFur);
    lock([side * .179, .718, -.228], [side * .158, .499, -.254], .115, ivory);
    lock([side * .341, 1.073, -.075], [side * .465, .89, -.123], .125, ivory);
  }

  function hangingArm(side: number) {
    limb([side * .343, 1.016, .022], [side * .473, .743, -.006], .168, .16, fur);
    limb([side * .476, .761, -.009], [side * .537, .422, -.089], .123, .126, blueFur);
    lock([side * .527, .692, -.085], [side * .608, .531, -.118], .088, fur);
    lock([side * .497, .56, -.129], [side * .531, .363, -.155], .063, ivory);
    form([side * .534, .342, -.135], [.106, .128, .096], skin);
    form([side * .436, .341, -.179], [.055, .069, .052], skinShade);
    for (const finger of [-1, 0, 1]) {
      form([side * .539 + finger * .057, .249 + Math.abs(finger) * .027, -.182],
        [.031, .058, .046], skinShade, false, side * .12);
    }
  }

  function wavingArm() {
    limb([.333, 1.009, .03], [.535, .778, .022], .17, .157, fur);
    limb([.534, .792, .006], [.617, 1.124, -.145], .128, .123, blueFur);
    lock([.578, 1.015, -.047], [.674, .864, -.148], .093, fur);
    lock([.621, 1.134, -.102], [.655, .952, -.182], .077, ivory);
    form([.615, 1.194, -.163], [.102, .116, .071], skin);
    form([.523, 1.215, -.209], [.047, .064, .039], skin, false, .62);
    for (const [x, y, tilt] of [[.55, 1.316, .20], [.609, 1.352, .03], [.674, 1.337, -.14], [.718, 1.287, -.35]]) {
      form([x, y, -.168], [.031, .071, .033], skin, false, tilt);
    }
  }

  form([0, 1.256, -.019], [.316, .302, .268], fur, true);
  form([0, 1.255, -.214], [.212, .177, .131], skin);
  for (const side of sides) {
    lock([side * .232, 1.31, -.058], [side * .307, 1.074, -.129], .099, ivory);
    lock([side * .19, 1.18, -.121], [side * .209, .991, -.215], .09, ivory);
    form([side * .142, 1.18, -.314], [.075, .055, .035], '#6b9dbc');
    form([side * .085, 1.29, -.326], [.064, .055, .04], brow);
    form([side * .085, 1.285, -.355], [.042, .037, .023], '#e8f4f4');
    form([side * .081, 1.282, -.374], [.022, .028, .013], ink);
    form([side * .081 - .006, 1.292, -.385], [.007, .008, .004], '#ffffff');
    form([side * .091, 1.337, -.325], [.076, .025, .041], ivory, false, -side * .13);
  }
  form([0, 1.223, -.35], [.073, .046, .043], '#355a79');
  form([0, 1.237, -.382], [.044, .015, .016], '#6da1bb');
  form([0, 1.152, -.324], [.091, .05, .036], ink);
  form([0, 1.137, -.354], [.050, .019, .009], '#9b737d');
  form([-.037, 1.174, -.354], [.019, .021, .01], ivory);
  form([.038, 1.174, -.354], [.016, .018, .01], ivory);
  lock([-.137, 1.469, -.024], [-.173, 1.597, -.041], .085, fur);
  lock([-.003, 1.512, -.045], [.041, 1.633, -.094], .087, ivory);
  lock([.121, 1.478, -.009], [.198, 1.571, -.064], .079, fur);

  const body = finish();
  const arms = sides.map((side) => {
    if (side === 1 && !walking) wavingArm();
    else hangingArm(side);
    return finish(shoulder(side));
  });
  return { body, arms, legs };
}

function patrolSegments(points: readonly Point[] | undefined) {
  if (!points || points.length < 3) return undefined;
  let length = 0;
  const segments = points.flatMap((from, index) => {
    const to = points[(index + 1) % points.length];
    const dx = to[0] - from[0], dz = to[2] - from[2];
    const span = Math.hypot(dx, dz);
    if (span < .001) return [];
    const start = length;
    length += span;
    return [{ from, to, span, start, heading: Math.atan2(-dx, -dz) }];
  });
  return segments.length >= 3 ? { segments, length } : undefined;
}

export function FrostYeti({ position: [x, y, z], scale = 1, yaw = 0, patrol, animated = true }: Props) {
  const root = useRef<Group>(null);
  const torso = useRef<Group>(null);
  const upperArms = useRef<(Group | null)[]>([]);
  const upperLegs = useRef<(Group | null)[]>([]);
  const feet = useRef<(Group | null)[]>([]);
  const distance = useRef(0);
  const invalidate = useThree((state) => state.invalidate);
  const path = useMemo(() => patrolSegments(patrol), [patrol]);
  const active = animated && path !== undefined;
  const geometry = useMemo(() => buildYeti(Boolean(path)), [Boolean(path)]);
  const material = useMemo(() => new MeshStandardMaterial({ vertexColors: true, roughness: .88 }), []);

  useEffect(() => () => {
    geometry.body.dispose();
    geometry.arms.forEach((arm) => arm.dispose());
    geometry.legs.forEach((leg) => { leg.fur.dispose(); leg.sole.dispose(); });
  }, [geometry]);
  useEffect(() => () => material.dispose(), [material]);
  useLayoutEffect(() => {
    root.current?.position.set(x, y, z);
    if (root.current) root.current.rotation.y = yaw;
    if (torso.current) torso.current.position.y = 0;
    sides.forEach((side, index) => {
      const arm = upperArms.current[index], leg = upperLegs.current[index], foot = feet.current[index];
      if (arm) arm.rotation.x = 0;
      if (leg) {
        leg.rotation.x = 0;
        leg.position.y = hip(side)[1];
      }
      if (foot) foot.rotation.x = 0;
    });
    distance.current = 0;
    invalidate();
  }, [active, invalidate, path, x, y, yaw, z]);

  useFrame((_, delta) => {
    if (!animated || !path || !root.current || !torso.current) return;
    const dt = Math.min(.075, delta);
    distance.current += dt * .68;
    const traveled = distance.current % path.length;
    const segment = path.segments.find(({ start, span }) => traveled < start + span) ?? path.segments[0];
    const t = (traveled - segment.start) / segment.span;
    const { from, to } = segment;
    root.current.position.set(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t,
      from[2] + (to[2] - from[2]) * t);
    const turn = segment.heading - root.current.rotation.y;
    root.current.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-10 * dt));

    const step = distance.current / (.58 * scale) * 2 * Math.PI;
    const swing = Math.sin(step), stride = Math.cos(step);
    torso.current.position.y = .033 * Math.abs(stride);
    sides.forEach((side, index) => {
      const arm = upperArms.current[index], leg = upperLegs.current[index], foot = feet.current[index];
      const angle = .43 * side * swing;
      if (arm) arm.rotation.x = -.32 * side * swing;
      if (leg && foot) {
        leg.rotation.x = angle;
        foot.rotation.x = -angle;
        // The support foot stays level while the other clears the snow.
        const rotatedAnkleY = ankleY * Math.cos(angle) - ankleZ * Math.sin(angle);
        const lift = .109 * Math.max(0, side * stride) ** 1.35;
        leg.position.y = hip(side)[1] + ankleY - rotatedAnkleY + lift;
      }
    });
    invalidate();
  });

  return <group name="frost-yeti" ref={root} position={[x, y, z]} scale={scale} rotation={[0, yaw, 0]}>
    <group ref={torso}>
      <mesh geometry={geometry.body} material={material} castShadow receiveShadow />
      {sides.map((side, index) => <group key={side} position={[...shoulder(side)]} name={side < 0 ? 'frost-yeti-left-arm' : 'frost-yeti-right-arm'}
        ref={(group) => { upperArms.current[index] = group; }}>
        <mesh geometry={geometry.arms[index]} material={material} castShadow receiveShadow />
      </group>)}
    </group>
    {sides.map((side, index) => <group key={side} position={[...hip(side)]} name={side < 0 ? 'frost-yeti-left-leg' : 'frost-yeti-right-leg'}
      ref={(group) => { upperLegs.current[index] = group; }}>
      <mesh geometry={geometry.legs[index].fur} material={material} castShadow receiveShadow />
      <group position={[0, ankleY, ankleZ]} ref={(group) => { feet.current[index] = group; }}>
        <mesh geometry={geometry.legs[index].sole} material={material} castShadow receiveShadow />
      </group>
    </group>)}
  </group>;
}
