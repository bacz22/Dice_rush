import { useEffect, useMemo } from 'react';
import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, OctahedronGeometry, RingGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type Point = readonly [number, number, number];
type Props = { position: Point; scale?: number; yaw?: number };

const basalt = '#152a43';
const stoneBlue = '#2a4765';
const wornEdge = '#4a6c86';
const snow = '#bfd9e6';
const iceLight = '#81e1f6';
const turn = Math.PI / 4;

function combine(pieces: BufferGeometry[]) {
  const mesh = mergeGeometries(pieces);
  pieces.forEach((piece) => piece.dispose());
  return mesh;
}

function buildSanctuary() {
  const stone: BufferGeometry[] = [], crystals: BufferGeometry[] = [], inlays: BufferGeometry[] = [];
  function append(target: BufferGeometry[], source: BufferGeometry, [x, y, z]: Point, hex: string, yaw = 0, shade = 0) {
    const mesh = source.index ? source.toNonIndexed() : source;
    if (mesh !== source) source.dispose();
    mesh.rotateY(yaw).translate(x, y, z);
    mesh.deleteAttribute('uv');
    const count = mesh.getAttribute('position').count;
    const colors = new Float32BufferAttribute(new Float32Array(count * 3), 3);
    const color = new Color(hex);
    for (let i = 0; i < count; i++) {
      const facet = Math.floor(i / 3);
      const gain = 1 + shade * Math.sin(facet * 11.3);
      colors.setXYZ(i, color.r * gain, color.g * gain, color.b * gain);
    }
    mesh.setAttribute('color', colors);
    target.push(mesh);
  }
  function slab([x, y, z]: Point, width: number, height: number, depth: number, tint: string, yaw = 0, pitch = 0, roll = 0) {
    append(stone, new BoxGeometry(width, height, depth).rotateX(pitch).rotateZ(roll), [x, y, z], tint, yaw);
  }
  function platform(height: number, upper: number, lower: number, thickness: number, tint: string) {
    append(stone, new CylinderGeometry(upper, lower, thickness, 8), [0, height, 0], tint, turn / 2, .11);
  }
  function ring(height: number, inside: number, outside: number, tint: string) {
    append(inlays, new RingGeometry(inside, outside, 8).rotateX(-Math.PI / 2), [0, height, 0], tint, turn / 2);
  }
  function line([x, y, z]: Point, width: number, length: number, tint: string, yaw = 0) {
    append(inlays, new BoxGeometry(width, .008, length), [x, y, z], tint, yaw);
  }

  platform(.11, 1.15, 1.21, .22, basalt);
  platform(.25, 1.21, 1.21, .075, wornEdge);
  platform(.32, 1.10, 1.16, .105, stoneBlue);
  platform(.393, .98, 1.03, .049, basalt);
  ring(.422, .875, .886, '#538aa1');
  ring(.423, .353, .371, '#5898ae');
  for (const angle of [0, turn, 2 * turn, 3 * turn, 4 * turn, 5 * turn, 6 * turn, 7 * turn]) {
    const x = Math.sin(angle), z = Math.cos(angle);
    line([x * .753, .423, z * .753], .016, .174, '#4c809e', angle);
    line([x * .684, .423, z * .684], .090, .012, '#66a4b9', angle);
  }
  for (const [index, x, z] of [[0, -.66, -.59], [1, -.11, -.965], [2, .47, -.80], [3, .88, -.32], [4, -.90, .23], [5, .21, .81]]) {
    slab([x, .377, z], index % 2 ? .24 : .34, .062, .155, snow, .42 + index * .84, -.06 + index * .024);
  }

  // Each shaft is its own succession of chipped courses. Stagger the heights to leave an open nave.
  const columns = [
    { x: -.54, z: -.29, radius: .162, height: 1.11, lean: -.024, yaw: .19 },
    { x: .51, z: -.31, radius: .171, height: .55, lean: .025, yaw: .54 },
    { x: -.66, z: .30, radius: .145, height: .72, lean: .046, yaw: .14 },
    { x: .49, z: .50, radius: .166, height: .93, lean: .046, yaw: .39 },
  ];
  for (const { x, z, radius, height, lean, yaw } of columns) {
    const courses = Math.ceil(height / .215);
    const course = height / courses;
    append(stone, new CylinderGeometry(radius * 1.13, radius * 1.24, .088, 5), [x, .455, z], wornEdge, yaw);
    for (let i = 0; i < courses; i++) {
      const t = (i + .5) / courses;
      const px = x + lean * t;
      const pz = z + .023 * Math.sin(i * 2.8);
      const taper = (1 - .23 * t) * radius;
      const block = new CylinderGeometry(taper * .95, taper, course - .023, 5, 1)
        .rotateZ((i % 2 ? .06 : -.05) + lean);
      append(stone, block, [px, .493 + course * (i + .5), pz], i % 2 ? stoneBlue : wornEdge, yaw + t * .19, .23);
    }
    const y = .493 + height;
    append(stone, new CylinderGeometry(radius * .55, radius * .78, .058, 5).rotateZ(lean * 2), [x + lean, y, z - .013], snow, yaw);
    slab([x, .785, z - radius * .84], radius * .56, .09, .025, basalt, 0);
    line([x, .786, z - radius * .90], .065, .022, '#66bcd7');
  }

  // A surviving lintel and descending broken voussoirs on a single surviving pillar.
  slab([-.51, 1.646, -.29], .395, .134, .356, basalt, -.03, 0, -.02);
  slab([-.383, 1.771, -.29], .431, .164, .284, wornEdge, .02, 0, -.12);
  slab([-.158, 1.744, -.284], .225, .136, .257, stoneBlue, -.074, .043, -.21);
  slab([-.340, 1.85, -.285], .235, .038, .27, snow, .07, -.08, -.15);
  slab([-.144, 1.811, -.275], .11, .025, .224, snow, .02, .043, -.2);
  slab([-.089, 1.734, -.425], .10, .062, .016, basalt, 0, 0, -.2);
  line([-.408, 1.744, -.439], .125, .016, '#63c1dc', .105);
  slab([.13, .505, -.67], .261, .155, .202, stoneBlue, .44, .17, -.29);
  slab([.66, .483, -.04], .277, .132, .186, basalt, .58, -.15, .28);
  slab([-.7, .494, .17], .135, .107, .178, wornEdge, .29, 0, -.27);

  // Carved altar supporting jagged glacial fragments, rather than an enclosed building.
  append(stone, new CylinderGeometry(.383, .447, .155, 6), [.02, .487, .15], basalt, turn);
  append(stone, new CylinderGeometry(.407, .343, .105, 6), [.02, .606, .15], wornEdge, turn);
  append(stone, new CylinderGeometry(.36, .405, .050, 6), [.02, .674, .15], stoneBlue, turn);
  line([.02, .704, .15], .383, .021, '#67c9e3');
  line([.02, .704, .15], .021, .383, '#67c9e3');

  const shards = [
    { x: -.023, y: .676, z: .25, radius: .22, height: 1.65, lean: -.12, spin: .28 },
    { x: .218, y: .661, z: .15, radius: .124, height: .92, lean: -.21, spin: .47 },
    { x: -.244, y: .557, z: .218, radius: .105, height: .74, lean: .24, spin: .16 },
    { x: .318, y: .415, z: .64, radius: .132, height: .83, lean: -.23, spin: .77 },
    { x: -.71, y: .419, z: .506, radius: .10, height: .58, lean: .29, spin: .19 },
    { x: .598, y: .44, z: -.576, radius: .079, height: .38, lean: -.14, spin: .24 },
  ];
  for (const { x, y, z, radius, height, lean, spin } of shards) {
    const piece = (length: number, at: number, top: number, bottom: number, tint: string, variation: number) => {
      const offset = -height * at * Math.sin(lean);
      const geometry = new CylinderGeometry(radius * top, radius * bottom, height * length, 5)
        .rotateZ(lean).translate(offset, height * at * Math.cos(lean), 0);
      append(crystals, geometry, [x, y, z], tint, spin, variation);
    };
    piece(.25, .125, .62, .67, '#326f9a', .24);
    piece(.52, .483, .76, .63, '#46bee3', .34);
    piece(.31, .862, 0, .76, iceLight, .28);
    const inlayOffset = -height * .58 * Math.sin(lean);
    append(inlays, new OctahedronGeometry(radius * .23).scale(.72, 2.4, .58),
      [x + Math.cos(spin) * inlayOffset, y + height * .58 * Math.cos(lean), z - Math.sin(spin) * inlayOffset - radius * .62], '#98e9fa', spin);
  }
  for (const [x, z, width, yaw] of [[-.83, -.17, .16, .39], [.82, .22, .16, -.24], [-.48, .738, .11, .27], [.71, .36, .13, .71]]) {
    append(stone, new OctahedronGeometry(1).scale(width, width * .55, width * .75), [x, .402, z], stoneBlue, yaw, .18);
    append(stone, new OctahedronGeometry(1).scale(width * .79, width * .24, width * .67), [x, .445, z - .012], snow, yaw);
  }
  return { stone: combine(stone), crystals: combine(crystals), inlays: combine(inlays) };
}

export function FrostCitadel({ position, scale = 1, yaw = .42 }: Props) {
  const { stone, crystals, inlays } = useMemo(buildSanctuary, []);
  useEffect(() => () => { stone.dispose(); crystals.dispose(); inlays.dispose(); }, [stone, crystals, inlays]);
  return <group name="frost-citadel" position={[...position]} rotation={[0, yaw, 0]} scale={scale}>
    <mesh name="frost-ruin-masonry" geometry={stone} castShadow receiveShadow>
      <meshStandardMaterial vertexColors roughness={.79} />
    </mesh>
    <mesh name="frost-ruin-crystals" geometry={crystals} castShadow receiveShadow>
      <meshStandardMaterial vertexColors roughness={.29} metalness={.11} emissive="#164658" emissiveIntensity={.26} />
    </mesh>
    <mesh name="frost-ruin-inlays" geometry={inlays}>
      <meshBasicMaterial vertexColors toneMapped={false} />
    </mesh>
  </group>;
}
