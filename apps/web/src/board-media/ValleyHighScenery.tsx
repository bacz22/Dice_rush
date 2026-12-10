import { useEffect, useMemo } from 'react';
import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, DoubleSide, Euler, Float32BufferAttribute, IcosahedronGeometry, Matrix4, SphereGeometry, Vector3 } from 'three';
import type { Board } from '@dice-rush/shared-types';
import { resolveValleyHighScenery, type ValleySite } from './valley-high-scenery';

type Point = [number, number, number];
type ValleyPlan = ReturnType<typeof resolveValleyHighScenery>;
type Prop = 'box' | 'stone' | 'bush' | 'stem';

function buildScenery({ cottages, details, steps }: ValleyPlan) {
  const vertices: number[] = [];
  const colors: number[] = [];
  const palette = new Map<string, Color>();
  const primitives = {
    box: new BoxGeometry(1, 1, 1),
    stone: new IcosahedronGeometry(.5, 0),
    bush: new SphereGeometry(.5, 9, 6),
    stem: new CylinderGeometry(.4, .5, 1, 6),
  };

  const world = (site: ValleySite, [x, y, z]: Point): Point => [
    site.x + Math.cos(site.yaw) * x + Math.sin(site.yaw) * z,
    site.y + y,
    site.z - Math.sin(site.yaw) * x + Math.cos(site.yaw) * z,
  ];

  function triangle(a: Point, b: Point, c: Point, hex: string, shade = 1) {
    let color = palette.get(hex);
    if (!color) {
      color = new Color(hex);
      palette.set(hex, color);
    }
    vertices.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) colors.push(color.r * shade, color.g * shade, color.b * shade);
  }

  function face(site: ValleySite, a: Point, b: Point, c: Point, d: Point, hex: string) {
    triangle(world(site, a), world(site, b), world(site, c), hex);
    triangle(world(site, a), world(site, c), world(site, d), hex, .94);
  }

  const matrix = new Matrix4();
  const angle = new Euler();
  const vector = new Vector3();

  function stamp(site: ValleySite, primitive: Prop, position: Point, scale: Point, color: string, yaw = 0, roll = 0) {
    const geometry = primitives[primitive];
    const coordinates = geometry.getAttribute('position');
    const index = geometry.getIndex();
    matrix.makeRotationFromEuler(angle.set(0, site.yaw + yaw, roll));
    matrix.scale(vector.set(...scale));
    matrix.setPosition(vector.set(...world(site, position)));
    const vertex = (i: number): Point => {
      vector.fromBufferAttribute(coordinates, index ? index.getX(i) : i).applyMatrix4(matrix);
      return [vector.x, vector.y, vector.z];
    };
    for (let i = 0; i < (index?.count ?? coordinates.count); i += 3) {
      const shade = primitive === 'stone' ? .86 + ((i * 7) % 11) * .024 : 1;
      triangle(vertex(i), vertex(i + 1), vertex(i + 2), color, shade);
    }
  }

  for (const [index, house] of cottages.entries()) {
    const size = index === 0 ? 1 : .75;
    const roof = index === 0 ? ['#ad593f', '#c57550', '#783e32'] : ['#547f78', '#66958b', '#365953'];
    const local = ([x, y, z]: Point): Point => [x * size, y * size, z * size];
    const part = (kind: Prop, position: Point, scale: Point, color: string, yaw = 0, roll = 0) =>
      stamp(house, kind, local(position), local(scale), color, yaw, roll);
    const panel = (a: Point, b: Point, c: Point, d: Point, color: string) => face(house, local(a), local(b), local(c), local(d), color);

    part('box', [0, .009, 0], [.88, .14, .74], '#8b8273');
    part('box', [0, .259, 0], [.79, .43, .64], index === 0 ? '#f6dfb2' : '#e9cd9e');
    part('box', [0, .446, 0], [.84, .055, .68], '#896246');
    for (const z of [-.326, .326]) {
      triangle(world(house, local([-.41, .46, z])), world(house, local([0, .812, z])), world(house, local([.41, .46, z])), '#e7c48f');
    }

    // A timber ridge, overhanging eaves and shallow overlapping roof courses.
    panel([-.50, .446, -.406], [0, .836, -.406], [0, .836, .41], [-.50, .446, .41], roof[0]);
    panel([0, .836, -.406], [.50, .446, -.406], [.50, .446, .41], [0, .836, .41], roof[1]);
    part('box', [0, .834, 0], [.08, .051, .855], roof[2]);
    for (const slope of [-1, 1]) {
      part('box', [slope * .49, .445, .003], [.047, .059, .833], roof[2]);
      for (let row = 1; row <= 3; row++) {
        const x = row * .115;
        part('box', [slope * x, .833 - x * .78, .003], [.024, .028, .823], roof[row % 2]);
      }
    }
    part('box', [.207, .760, -.15], [.144, .23, .134], '#9a7b68', -.04);
    part('box', [.207, .884, -.15], [.17, .047, .168], '#6d6154');
    part('box', [.207, .910, -.15], [.10, .013, .084], '#51443b');

    for (const x of [-.371, .371]) part('box', [x, .27, .323], [.045, .425, .048], '#986d48');
    part('box', [.002, .216, .338], [.192, .272, .054], '#8c6043');
    part('box', [.002, .209, .369], [.137, .236, .022], '#355951');
    part('box', [.049, .204, .387], [.021, .023, .018], '#e8b963');
    part('box', [.0, .084, .386], [.229, .066, .18], '#beb193');
    for (const x of [-.238, .239]) {
      part('box', [x, .304, .342], [.142, .140, .038], '#a37752');
      part('box', [x, .307, .369], [.106, .100, .018], '#ffc874');
      part('box', [x, .307, .382], [.013, .103, .010], '#886447');
      part('box', [x, .307, .382], [.109, .012, .010], '#886447');
      part('box', [x, .231, .375], [.16, .027, .067], '#946849');
    }
    part('box', [.399, .302, -.078], [.041, .129, .153], '#9f754f');
    part('box', [.424, .304, -.078], [.014, .093, .123], '#edbc74');
    part('box', [-.279, .087, .442], [.179, .10, .144], '#9b6850');
    part('bush', [-.281, .162, .446], [.191, .112, .156], '#5c8140');
    part('bush', [-.260, .218, .465], [.048, .035, .047], '#f6cc8e');
  }

  steps.forEach((site, index) => {
    stamp(site, 'stone', [0, 0, 0], [.24 + (index % 3) * .017, .055, .142], index % 2 ? '#c2a982' : '#d3ba8d', index * .69);
  });

  details.forEach((site, index) => {
    if (site.kind === 'stone') {
      stamp(site, 'stone', [0, .065, 0], [.23, .19, .21], '#98a28b', .25);
      stamp(site, 'stone', [.124, .034, -.047], [.13, .104, .112], '#b3a58d', -.35);
      return;
    }
    if (index % 2) {
      stamp(site, 'bush', [0, .083, 0], [.28, .201, .25], '#5b8845');
      stamp(site, 'bush', [.106, .07, .047], [.19, .153, .18], '#7b9e51');
    }
    for (const [branch, x] of [-.082, .018, .105].entries()) {
      const h = .10 + (branch % 2) * .046;
      stamp(site, 'stem', [x, h * .47, .11], [.013, h, .013], '#557d43', 0, -.14 + .18 * branch);
      stamp(site, 'bush', [x, h, .11], [.059, .035, .052], index % 3 === 1 ? '#e9a6a5' : '#f7dfa1');
    }
  });

  Object.values(primitives).forEach((part) => part.dispose());
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function ValleyHighScenery({ board, spacing, lift, passageId }: {
  board: Board;
  spacing: number;
  lift: (x: number, z: number) => number;
  passageId?: string;
}) {
  const geometry = useMemo(() => buildScenery(resolveValleyHighScenery(board, spacing, lift, passageId)), [board, spacing, lift, passageId]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh name="valley-high-scenery" geometry={geometry} castShadow receiveShadow>
    <meshStandardMaterial vertexColors side={DoubleSide} roughness={.92} />
  </mesh>;
}
