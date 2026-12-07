import { useEffect, useMemo } from 'react';
import {
  BufferGeometry, CatmullRomCurve3, Color, Euler, Float32BufferAttribute, MathUtils, OctahedronGeometry, SphereGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type Vec = readonly [number, number, number];
type Props = { position: Vec; scale?: number };

const brass = '#c48a43';
const gold = '#efbc66';
const stone = '#34404a';
const jade = '#409f80';
const jadeShadow = '#16594f';
const lightJade = '#8ccba1';
const ivory = '#f5dda2';
const mouth = '#102527';
const headOrigin: Vec = [-.52, 2.27, -.24];
const headRotation: Vec = [.17, .27, -.05];
const headScale = 1.08;
const bodyPath: Vec[] = [
  [.64, .45, -.77], [.91, .42, -.63], [1.03, .55, -.20],
  [.89, .72, .47], [.24, .88, .72], [-.52, .99, .59],
  [-.80, 1.17, .10], [-.64, 1.33, -.42], [-.05, 1.47, -.65],
  [.54, 1.59, -.44], [.61, 1.73, .12], [.26, 1.87, .42],
  [-.31, 2.00, .20],
];
const bodyWidths = [.008, .045, .078, .113, .143, .160, .159, .173, .192, .179, .157, .139, .146];

// Each cross-section continues the same surface from the neck through the muzzle.
const headSections: { center: Vec; radius: number; heightRatio: number }[] = [
  { center: [0, -.084, .162], radius: .166, heightRatio: 1 },
  { center: [0, -.002, .037], radius: .227, heightRatio: 1 },
  { center: [0, .024, -.106], radius: .245, heightRatio: .88 },
  { center: [0, -.022, -.247], radius: .186, heightRatio: .67 },
  { center: [0, -.031, -.384], radius: .184, heightRatio: .50 },
  { center: [0, -.021, -.489], radius: .196, heightRatio: .49 },
  { center: [0, -.020, -.553], radius: .153, heightRatio: .49 },
  { center: [0, -.020, -.597], radius: .012, heightRatio: .8 },
];

function Gem({ at, size, color, turn = 0, glow = 0 }: { at: Vec; size: Vec; color: string; turn?: number; glow?: number }) {
  return <mesh position={[...at]} scale={[...size]} rotation={[.18, turn, -.16]} castShadow>
    <octahedronGeometry args={[1, 0]} />
    <meshStandardMaterial color={color} emissive={color} emissiveIntensity={glow} flatShading roughness={.42} metalness={.14} />
  </mesh>;
}

function profileAt(samples: number[], t: number) {
  const u = t * (samples.length - 1);
  const slot = Math.min(samples.length - 2, Math.floor(u));
  return MathUtils.lerp(samples[slot], samples[slot + 1], u - slot);
}

type DragonProfile = { heightRatios: number[]; neckStart: number; brow: number; muzzle: number; headUp: Vector3 };

// Carve relief by varying each ring's radius and vertex tint in the curve's moving frame.
function carvedTube(curve: CatmullRomCurve3, widths: number[], rings: number, sides: number, tint: string, dragon?: DragonProfile) {
  const length = curve.getLength();
  const frames = curve.computeFrenetFrames(rings, false);
  const base = new Color(tint), shadow = new Color(jadeShadow), belly = new Color(gold), edge = new Color(lightJade);
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const point = new Vector3(), radial = new Vector3(), color = new Color();
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const section = curve.getUtoTmapping(t, t * length);
    const radius = profileAt(widths, section);
    const relief = dragon ? 1 - MathUtils.smoothstep(section, dragon.neckStart, dragon.brow) : 0;
    const muzzle = dragon ? MathUtils.smoothstep(section, dragon.brow, dragon.muzzle) : 0;
    const height = dragon ? profileAt(dragon.heightRatios, section) : 1;
    curve.getPointAt(t, point);
    for (let j = 0; j < sides; j++) {
      const a = 2 * Math.PI * j / sides;
      radial.copy(frames.normals[i]).multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a));
      const scaleCut = Math.cos(i * Math.PI / 2 + Math.cos(a * 7) * 1.38);
      const bellyMix = Math.min(1, Math.max(0, (-radial.y - .25) * 2.5));
      const radiusAtScale = radius * (1 + .075 * relief * scaleCut * (1 - bellyMix));
      if (dragon) radial.addScaledVector(dragon.headUp, radial.dot(dragon.headUp) * (height - 1));
      positions.push(point.x + radial.x * radiusAtScale, point.y + radial.y * radiusAtScale, point.z + radial.z * radiusAtScale);
      color.copy(base);
      if (dragon) {
        color.lerp(shadow, .16 + .24 * relief * Math.max(0, -scaleCut));
        color.lerp(edge, .18 * relief * Math.max(0, radial.y * scaleCut) + muzzle * .52);
        color.lerp(belly, relief * bellyMix * (.66 + .29 * Math.cos(i * Math.PI / 2)));
      }
      colors.push(color.r, color.g, color.b);
      if (i < rings) {
        const first = i * sides + j;
        const next = i * sides + (j + 1) % sides;
        indices.push(first, next, first + sides, next, next + sides, first + sides);
      }
    }
  }
  if (dragon) {
    const last = rings * sides;
    for (let j = 1; j < sides - 1; j++) indices.push(last, last + j, last + j + 1);
  }
  const tube = new BufferGeometry();
  tube.setAttribute('position', new Float32BufferAttribute(positions, 3));
  tube.setAttribute('color', new Float32BufferAttribute(colors, 3));
  tube.setIndex(indices);
  tube.computeVertexNormals();
  return tube;
}

function sculpturePieces() {
  const pieces: BufferGeometry[] = [];
  const tube = (points: Vec[], widths: number[], tint: string) => {
    const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)));
    pieces.push(carvedTube(curve, widths, 12, 7, tint));
  };
  const form = (at: Vec, scale: Vec, tint: string, { yaw = 0, tilt = 0, faceted = false } = {}) => {
    const solid = faceted ? new OctahedronGeometry(1, 1) : new SphereGeometry(1, 12, 8);
    if (!solid.index) solid.setIndex(Array.from({ length: solid.getAttribute('position').count }, (_, i) => i));
    solid.scale(...scale).rotateZ(tilt).rotateY(yaw).translate(...at);
    solid.deleteAttribute('uv');
    const { r, g, b } = new Color(tint);
    const colors = new Float32BufferAttribute(new Float32Array(solid.getAttribute('position').count * 3), 3);
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, r, g, b);
    solid.setAttribute('color', colors);
    pieces.push(solid);
  };
  const build = () => {
    const geometry = mergeGeometries(pieces);
    pieces.forEach((piece) => piece.dispose());
    return geometry;
  };
  return { pieces, tube, form, build };
}

function DragonBody() {
  const geometry = useMemo(() => {
    const { pieces, tube, form, build } = sculpturePieces();
    const orientation = new Euler(...headRotation);
    const pivot = new Vector3(...headOrigin);
    const headPath = headSections.map(({ center }) => new Vector3(...center)
      .multiplyScalar(headScale).applyEuler(orientation).add(pivot));
    const curve = new CatmullRomCurve3([...bodyPath.map((p) => new Vector3(...p)), ...headPath]);
    const widths = [...bodyWidths, ...headSections.map(({ radius }) => radius * headScale)];
    const lastSection = curve.points.length - 1;
    const neckStart = (bodyPath.length - 1) / lastSection;
    const brow = (bodyPath.length + 2) / lastSection;
    const muzzle = (bodyPath.length + 5) / lastSection;
    pieces.push(carvedTube(curve, widths, 168, 28, jade, {
      neckStart, brow, muzzle,
      heightRatios: [...bodyPath.map(() => 1), ...headSections.map(({ heightRatio }) => heightRatio)],
      headUp: new Vector3(0, 1, 0).applyEuler(orientation),
    }));
    const length = curve.getLength();
    const crestSpan = curve.getLengths()[Math.round(neckStart * curve.arcLengthDivisions)] / length;
    const center = new Vector3(), tangent = new Vector3();
    for (let i = 3; i < 34; i++) {
      const t = i / 36;
      const along = t * crestSpan;
      curve.getPointAt(along, center);
      curve.getTangentAt(along, tangent);
      const raised = Math.min(1, t * 6);
      const { x, y, z } = center;
      const radius = profileAt(widths, curve.getUtoTmapping(along, along * length));
      const spike: Vec[] = [
        [x, y + radius * .63, z],
        [x - tangent.x * .04, y + radius + .05 * raised, z - tangent.z * .04],
        [x - tangent.x * .12, y + radius + .105 * raised, z - tangent.z * .12],
      ];
      tube(spike, [.064 * raised, .040 * raised, .004], i % 3 === 0 ? gold : brass);
    }
    const feet: { shoulder: Vec; elbow: Vec; palm: Vec }[] = [
      { shoulder: [-.75, 1.27, -.21], elbow: [-.98, .96, -.27], palm: [-1.02, .76, -.51] },
      { shoulder: [.44, 1.59, -.56], elbow: [.56, 1.36, -.83], palm: [.29, 1.23, -.90] },
    ];
    for (const { shoulder, elbow, palm: [x, y, z] } of feet) {
      tube([shoulder, elbow, [x, y, z]], [.105, .077, .050], jade);
      form([x, y, z], [.092, .058, .083], lightJade);
      for (const digit of [-1, 0, 1]) {
        const w = digit * .061;
        tube([[x + w * .45, y + .02, z], [x + w - .08, y + .009, z - .066],
          [x + w - .104, y - .046, z - .131]], [.033, .026, .006], ivory);
      }
    }
    tube([[.70, .44, -.80], [.49, .51, -.88], [.35, .55, -.83], [.33, .57, -.72]],
      [.039, .071, .036, .004], gold);
    return build();
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} castShadow receiveShadow>
    <meshStandardMaterial vertexColors roughness={.52} metalness={.22} />
  </mesh>;
}

function DragonFaceDetails() {
  const geometry = useMemo(() => {
    const { tube, form, build } = sculpturePieces();
    form([0, -.142, -.322], [.183, .059, .20], mouth);
    form([0, -.198, -.308], [.179, .052, .218], gold);
    form([0, -.239, -.212], [.104, .061, .128], brass);
    form([0, .124, -.231], [.065, .071, .028], gold, { faceted: true });
    tube([[0, .236, .10], [0, .298, .23], [0, .241, .39]], [.069, .049, .004], gold);
    tube([[0, -.205, -.339], [0, -.327, -.283], [0, -.383, -.098]], [.072, .043, .003], brass);
    tube([[-.02, -.237, -.316], [-.04, -.349, -.245], [.017, -.408, -.167]], [.031, .026, .003], gold);
    for (const s of [-1, 1]) {
      form([s * .139, .006, -.558], [.042, .023, .022], jadeShadow, { yaw: -s * .42 });
      form([s * .181, .063, -.227], [.092, .07, .069], mouth, { yaw: -s * .35, tilt: s * .19 });
      form([s * .21, .099, -.172], [.115, .055, .116], jadeShadow, { yaw: s * .49, tilt: -s * .45 });
      tube([[s * .091, .109, -.267], [s * .183, .143, -.228], [s * .269, .155, -.113]],
        [.026, .039, .015], gold);
      form([s * .191, -.065, -.061], [.105, .116, .168], jade, { yaw: -s * .45, faceted: true });
      tube([[s * .145, .193, .045], [s * .215, .351, .13], [s * .266, .447, .24], [s * .268, .478, .366]],
        [.072, .052, .032, .005], ivory);
      tube([[s * .22, .339, .128], [s * .313, .396, .146], [s * .351, .455, .215]], [.040, .025, .004], gold);
      tube([[s * .269, .421, .214], [s * .273, .509, .196], [s * .33, .544, .253]], [.031, .02, .003], ivory);
      for (const layer of [0, 1, 2]) {
        const high = .116 - layer * .112;
        tube([[s * .173, high, .005], [s * (.295 + layer * .026), high + .023, .157],
          [s * (.405 - layer * .023), high - .005, .286], [s * (.488 - layer * .036), high + .066, .367]],
          [.075, .07, .043, .004], layer === 1 ? gold : brass);
      }
      tube([[s * .186, -.064, -.438], [s * .293, -.094, -.452], [s * .409, -.03, -.40],
        [s * .525, .032, -.306], [s * .583, .005, -.158]], [.035, .028, .020, .014, .003], gold);
      tube([[s * .143, -.116, -.44], [s * .163, -.177, -.46], [s * .146, -.202, -.449]],
        [.032, .021, .004], ivory);
      tube([[s * .15, -.124, -.33], [s * .162, -.174, -.34]], [.021, .004], ivory);
    }
    return build();
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <group position={[...headOrigin]} rotation={[...headRotation]} scale={headScale}>
    <mesh geometry={geometry} castShadow><meshStandardMaterial vertexColors roughness={.46} metalness={.21} /></mesh>
    {[-1, 1].map((s) => <group key={s} position={[s * .233, .06, -.272]} rotation={[0, -s * .76, 0]}>
      <mesh scale={[.061, .033, .022]}>
        <sphereGeometry args={[1, 12, 8]} />
        <meshStandardMaterial color="#ffcb65" emissive="#ffa32a" emissiveIntensity={.56} roughness={.46} />
      </mesh>
      <mesh position={[0, 0, -.019]} scale={[.012, .030, .009]}>
        <sphereGeometry args={[1, 8, 6]} />
        <meshStandardMaterial color={mouth} roughness={.6} />
      </mesh>
    </group>)}
  </group>;
}

function CitadelInlay() {
  const geometry = useMemo(() => {
    const { tube, form, build } = sculpturePieces();
    for (const angle of [0, Math.PI / 4, Math.PI / 2]) {
      const point = (x: number, y: number, z: number): Vec => [
        x * Math.cos(angle) + z * Math.sin(angle), y, -x * Math.sin(angle) + z * Math.cos(angle),
      ];
      tube([point(-.19, .55, -.556), point(-.16, .82, -.518),
        point(0, .985, -.491), point(.16, .82, -.518), point(.19, .55, -.556)], [.016, .022, .023, .022, .016], gold);
      form(point(0, .74, -.538), [.108, .145, .056], jade, { yaw: angle, faceted: true });
    }
    return build();
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} receiveShadow><meshStandardMaterial vertexColors roughness={.52} metalness={.31} /></mesh>;
}

export function DragonLandmark({ position, scale = 1 }: Props) {
  return <group position={[...position]} scale={scale} name="dragon-citadel">
    <mesh position={[0, .13, 0]} castShadow receiveShadow>
      <cylinderGeometry args={[1.32, 1.53, .30, 8]} />
      <meshStandardMaterial color="#27303b" flatShading roughness={.88} />
    </mesh>
    <mesh position={[0, .315, 0]} castShadow receiveShadow>
      <cylinderGeometry args={[1.22, 1.34, .115, 8]} />
      <meshStandardMaterial color={stone} flatShading roughness={.78} />
    </mesh>
    <mesh position={[0, .258, 0]} castShadow receiveShadow>
      <cylinderGeometry args={[1.34, 1.39, .049, 8]} />
      <meshStandardMaterial color={brass} flatShading roughness={.5} metalness={.38} />
    </mesh>
    <mesh position={[0, .376, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[1.09, 1.12, 8]} />
      <meshStandardMaterial color={gold} roughness={.48} metalness={.33} />
    </mesh>
    <mesh position={[0, .743, .03]} rotation={[0, .3927, 0]} castShadow receiveShadow>
      <cylinderGeometry args={[.45, .66, .71, 8]} />
      <meshStandardMaterial color="#233941" roughness={.92} flatShading />
    </mesh>
    <mesh position={[0, .435, .03]} castShadow receiveShadow>
      <cylinderGeometry args={[.67, .82, .135, 8]} />
      <meshStandardMaterial color="#64766c" roughness={.83} flatShading />
    </mesh>
    <mesh position={[0, 1.098, .03]} rotation={[0, .3927, 0]} castShadow>
      <cylinderGeometry args={[.55, .50, .116, 8]} />
      <meshStandardMaterial color="#a57848" roughness={.62} metalness={.32} flatShading />
    </mesh>
    <CitadelInlay />
    {[-1, 1].map((s) => <group key={s}>
      <mesh position={[s * 1.01, .419, -.53]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <cylinderGeometry args={[.23, .29, .235, 4]} />
        <meshStandardMaterial color="#596861" roughness={.73} flatShading />
      </mesh>
      <Gem at={[s * 1.02, .64, -.52]} size={[.138, .26, .15]} color="#70cba1" turn={s * .6} glow={.25} />
      <Gem at={[s * 1.18, .45, -.31]} size={[.102, .118, .12]} color="#469e84" turn={s * .5} glow={.09} />
      <Gem at={[s * .90, .36, .73]} size={[.16, .10, .19]} color="#394e53" turn={s * .7} />
    </group>)}
    <DragonBody />
    <DragonFaceDetails />
  </group>;
}
