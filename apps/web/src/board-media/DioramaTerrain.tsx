import { useEffect, useLayoutEffect, useMemo, type MutableRefObject } from 'react';
import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, IcosahedronGeometry } from 'three';
import type { Board } from '@dice-rush/shared-types';
import { boardThemes, type ThemeId, type NewTheme } from './style-catalog';
import { DragonLandmark } from './DragonLandmark';
import { FutureLandmark } from './FutureLandmark';
import { JourneyTrials } from './JourneyTrials';
import dragonSky from './dragon-sky.svg';
import futureSky from './future-sky.svg';
import journeySky from './journey-sky.svg';
import tetSky from './tet-sky.svg';
import { journeySites } from './journey-sites';
import { TetLandmark } from './TetLandmark';

const newLandmarks = { dragon: DragonLandmark, future: FutureLandmark, tet: TetLandmark } as const;
const scenicSkies = { dragon: dragonSky, future: futureSky, journey: journeySky, tet: tetSky } as const;
const isNewTheme = (theme: ThemeId): theme is NewTheme =>
  theme === 'journey' || Object.prototype.hasOwnProperty.call(newLandmarks, theme);

type V = [number, number, number];
type Node = Board['nodes'][number];
const TAU = Math.PI * 2;
const hash = (n: number) => { const v = Math.sin(n * 12.9898 + 2.19) * 43758.5453; return v - Math.floor(v); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const landscapes = {
  canyon: { top: '#d1a66c', rock: '#9d6945', road: '#663823', shoulder: '#e2bd81', water: '#6bc5f2', foliage: '#a88349', twig: '#513629', bg: '#668de4', cloud: '#ffd3ef' },
  forest: { top: '#6eab57', rock: '#526541', road: '#5b4130', shoulder: '#a1b867', water: '#448e91', foliage: '#2f704d', twig: '#594332', bg: '#3c7363', cloud: '#dbe4ad' },
  frost: { top: '#e0f5fa', rock: '#5079a6', road: '#386380', shoulder: '#a9e1ed', water: '#57bee8', foliage: '#81c6de', twig: '#466988', bg: '#829cdb', cloud: '#eaf8ff' },
  ember: { top: '#66505a', rock: '#332c3d', road: '#583b42', shoulder: '#a56b56', water: '#ff692d', foliage: '#704450', twig: '#483240', bg: '#773d55', cloud: '#f5b18b' },
  dragon: { top: '#427c69', rock: '#363e43', road: '#382f38', shoulder: '#bd8d5f', water: '#79eed7', foliage: '#4ca887', twig: '#d3a34f', bg: '#1d3441', cloud: '#a6b895' },
  future: { top: '#455c83', rock: '#2f3451', road: '#242442', shoulder: '#64d7e9', water: '#52f2ff', foliage: '#506bad', twig: '#a186ff', bg: '#131a3c', cloud: '#747cbf' },
  journey: { top: '#779a73', rock: '#505d62', road: '#644942', shoulder: '#edbd7b', water: '#ffc86c', foliage: '#497664', twig: '#824d3d', bg: '#334f59', cloud: '#eadabe' },
  tet: { top: '#a56655', rock: '#673946', road: '#4b353b', shoulder: '#efb686', water: '#ffd572', foliage: '#aa544b', twig: '#f1ac42', bg: '#48273e', cloud: '#df8c76' },
} as const;

export const dioramaSky = (theme: ThemeId) => {
  if (isNewTheme(theme)) return `url("${scenicSkies[theme]}") center / cover no-repeat ${landscapes[theme].bg}`;
  const p = landscapes[theme];
  return `radial-gradient(ellipse at 76% 6%, ${p.cloud}b3 0%, transparent 28%), radial-gradient(ellipse at 9% 51%, ${p.cloud}c9 0%, transparent 27%), radial-gradient(ellipse at 97% 76%, ${p.cloud}e0 0%, transparent 27%), radial-gradient(ellipse at 4% 100%, ${p.cloud} 0%, transparent 26%), linear-gradient(155deg, ${p.bg}, ${boardThemes[theme].sky} 132%)`;
};
export const terrainHeight = (x: number, z: number, goalX: number, goalZ: number, theme: ThemeId = 'canyon') => {
  if (theme === 'forest') return .06 + .24 * Math.sin(x * .31 + z * .24) + .13 * Math.cos(z * .47) + .45 * Math.exp(-((x-goalX)**2 + (z-goalZ)**2) / 3.9);
  if (theme === 'frost') return .18 + .48 * Math.sin(x * .33 - z * .16) + .36 * Math.cos(x * .15 + z * .43) + .92 * Math.exp(-((x-goalX)**2 + (z-goalZ)**2) / 6.8);
  if (theme === 'ember') return .11 + .28 * Math.cos(x * .36 + z * .43) + .23 * Math.sin(x*.64-z*.14) + .65 * Math.exp(-((x-goalX)**2 + (z-goalZ)**2) / 8.6);
  if (theme === 'future') return .07 + .075 * Math.cos((x - z) * .45);
  if (theme === 'tet') return .12 + .12 * Math.sin(x * .48 + z * .24);
  if (theme === 'dragon') return .18 + .33 * Math.sin(x * .48 + z * .22) + .2 * Math.cos(z * .45);
  if (theme === 'journey') return .19 + .27 * Math.cos(x * .56 - z * .36) + .21 * Math.sin(z * .59);
  const ridge = Math.exp(-((x - goalX) ** 2 + (z - goalZ) ** 2) / 4.1);
  return .12 + .21 * Math.sin(x * .56 - z * .31) + .17 * Math.cos(z * .72 + x * .27) + 1.18 * ridge;
};
type Builder = { xyz: number[]; rgb: number[] };
function tri(b: Builder, a: V, c: V, d: V, color: Color) {
  b.xyz.push(...a, ...c, ...d);
  for (let i = 0; i < 3; i++) b.rgb.push(color.r, color.g, color.b);
}
function quad(b: Builder, a: V, c: V, d: V, e: V, color: Color) {
  tri(b, a, c, d, color); tri(b, a, d, e, color);
}
function meshData(builder: Builder) {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(builder.xyz, 3));
  g.setAttribute('color', new Float32BufferAttribute(builder.rgb, 3));
  g.computeVertexNormals();
  return g;
}
// Stamp small props into one static mesh so adding detail does not add a draw call per object.
function sceneryBrush(builder: Builder) {
  const shapes = {
    stone: new IcosahedronGeometry(1, 0),
    box: new BoxGeometry(1, 1, 1),
    post: new CylinderGeometry(.48, .62, 1, 6),
    cone: new CylinderGeometry(0, 1, 1, 6),
    gem: new CylinderGeometry(.18, .7, 1, 5),
  };
  function stamp(kind: keyof typeof shapes, x: number, h: number, z: number, sx: number, sy: number, sz: number, yaw: number, color: Color, lean = 0) {
    const g = shapes[kind], attr = g.getAttribute('position'), idx = g.getIndex();
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const point = (i: number): V => {
      const j = idx ? idx.getX(i) : i;
      const yy = attr.getY(j) * sy;
      const xx = attr.getX(j) * sx + yy * lean, zz = attr.getZ(j) * sz;
      return [x + c * xx + s * zz, h + yy, z - s * xx + c * zz];
    };
    for (let i = 0; i < (idx?.count ?? attr.count); i += 3) {
      tri(builder, point(i), point(i + 1), point(i + 2), color.clone().multiplyScalar(.8 + .23 * hash(i * 3.7 + x * 29 + z * 39)));
    }
  }
  return { stamp, dispose: () => Object.values(shapes).forEach((shape) => shape.dispose()) };
}

export function DioramaTerrain({ board, spacing, themeId, activeEdges, skin, atmosphereVent, passageId }: {
  board: Board; spacing: number; themeId: ThemeId; activeEdges: readonly { id: string; color: string }[]; skin?: { primary: string; accent: string }; atmosphereVent?: MutableRefObject<readonly [number, number, number] | null>;
  passageId?: string;
}) {
  const palette = landscapes[themeId];
  const Landmark = isNewTheme(themeId) && themeId !== 'journey' ? newLandmarks[themeId] : undefined;
  const trialSites = useMemo(() => themeId === 'journey' ? journeySites(board, spacing) : [], [board, spacing, themeId]);
  const { land, roads, scenery, streams, roadById, eruptionVent, landmark } = useMemo(() => {
    let eruptionVent: V | null = null;
    let landmark: { point: V; size: number } | undefined;
    const ground: Builder = { xyz: [], rgb: [] };
    const paths: Builder = { xyz: [], rgb: [] };
    const decoration: Builder = { xyz: [], rgb: [] };
    const brush = sceneryBrush(decoration);
    const { stamp } = brush;
    const byId = new Map<string, Builder>();
    const nodes = new Map(board.nodes.map((n, i) => [n.id, { ...n, index: i, wx: n.x * spacing, wz: n.y * spacing }]));
    const goal = nodes.get(board.finishNodeId);
    const y = (x: number, z: number) => terrainHeight(x, z, goal?.wx ?? 0, goal?.wz ?? 0, themeId);
    const top = new Color(palette.top), rock = new Color(palette.rock), road = new Color(palette.road), shoulder = new Color(palette.shoulder);
    if (skin) { top.lerp(new Color(skin.primary), .12); rock.lerp(new Color(skin.primary), .16); shoulder.lerp(new Color(skin.accent), .18); }
    const frostTop = new Color(landscapes.frost.top), frostRock = new Color(landscapes.frost.rock);
    const frostRoad = new Color(landscapes.frost.road), frostShoulder = new Color(landscapes.frost.shoulder);
    const frostFoliage = new Color(landscapes.frost.foliage);
    const wood = new Color(palette.twig);
    const foliage = new Color(palette.foliage);
    const jewel = new Color(themeId === 'ember' ? '#ffb451' : themeId === 'forest' ? '#c3ec8d' : '#78e1ff');
    const cloth = new Color(themeId === 'forest' ? '#fcc86b' : themeId === 'frost' ? '#5157a0' : '#c95858');
    const sites: { x: number; z: number; h: number; seed: number; dx: number; dz: number; iced: boolean }[] = [];
    const neighbors = new Map<string, Node[]>();
    for (const { from, to } of board.edges) {
      const a = nodes.get(from), b = nodes.get(to);
      if (!a || !b) continue;
      neighbors.set(from, [...(neighbors.get(from) ?? []), b]);
      neighbors.set(to, [...(neighbors.get(to) ?? []), a]);
    }
    for (const n of nodes.values()) {
      const { wx: x, wz: z, index: i } = n;
      const iced = n.journeyMap === 2;
      const groundTop = iced ? frostTop : top;
      const groundRock = iced ? frostRock : rock;
      const h = y(x, z);
      const spread = Math.min(themeId === 'forest' ? 1.05 : .96, spacing * ((themeId === 'forest' ? .66 : .56) + .075 * hash(i + 8)));
      const layers = themeId === 'future' || themeId === 'tet' ? [
        { r:.66,h:h-.83 }, { r:.92,h:h-.68 }, { r:.93,h:h-.57 }, { r:1.01,h:h-.47 },
        { r:1.04,h:h-.34 }, { r:1.02,h:h-.30 }, { r:1.0,h:h-.13 }, { r:1,h },
      ] : themeId === 'forest' ? [
        { r:.67,h:-1.19 }, { r:.89,h:-.95 }, { r:.95,h:-.77 }, { r:1.08,h:-.61 },
        { r:1.12,h:h-.27 }, { r:1.05,h:h-.17 }, { r:1.01,h:h-.08 }, { r:1,h },
      ] : themeId === 'frost' ? [
        { r:.41,h:-1.78 }, { r:.62,h:h-1.3 }, { r:.83,h:h-.97 }, { r:.74,h:h-.81 },
        { r:.90,h:h-.5 }, { r:.96,h:h-.35 }, { r:1,h:h-.17 }, { r:.99,h },
      ] : themeId === 'ember' ? [
        { r:.61,h:-1.57 }, { r:.83,h:h-.97 }, { r:.91,h:h-.79 }, { r:.96,h:h-.58 },
        { r:.91,h:h-.46 }, { r:1.05,h:h-.34 }, { r:.92,h:h-.17 }, { r:.97,h },
      ] : [
        { r: .55, h: Math.min(-1.57, h - 1.68) }, { r: .8, h: h - 1.01 },
        { r: .91, h: h - .73 }, { r: .85, h: h - .64 }, { r: .97, h: h - .38 },
        { r: .93, h: h - .28 }, { r: 1, h: h - .13 }, { r: .97, h },
      ];
      const sides = themeId === 'future' ? 8 : 9;
      const rings = layers.map(({ r, h: level }, l) => Array.from({ length: sides }, (_, side): V => {
        const f = hash(i * 49 + side * 11);
        const a = side * TAU / sides + (themeId === 'future' ? Math.PI / 8 : hash(i + 72) * .52);
        const radius = spread * r * (.87 + .21 * f);
        const px = x + Math.cos(a) * radius, pz = z + Math.sin(a) * radius;
        return [px + .024 * (l - 4) * (f - .5), l === 7 ? y(px, pz) - .012 + (f - .5) * .022 : level + (f - .5) * .115, pz];
      }));
      for (let j = 0; j < sides; j++) {
        const k = (j + 1) % sides;
        tri(ground, [x, h, z], rings[7][k], rings[7][j], groundTop.clone().multiplyScalar(.79 + .27 * hash(i * 29 + j)));
        for (let l = 0; l < 7; l++) {
          const stone = groundRock.clone().multiplyScalar([.52, .66, 1.04, .62, 1.17, .71, .98][l] + hash(i * 11 + j * 7 + l) * .18);
          if (l === 6 || l === 4) stone.lerp(groundTop, iced || themeId === 'frost' ? .56 : .32);
          if (l === 5 && (themeId === 'future' || themeId === 'tet')) stone.lerp(shoulder, .9);
          if (themeId === 'ember' && l === 4 && hash(i * 23 + j) > .74) stone.lerp(new Color('#ff6122'), .64);
          if (themeId === 'forest' && l === 5) stone.lerp(iced ? frostFoliage : foliage, .35);
          quad(ground, rings[l][j], rings[l + 1][j], rings[l + 1][k], rings[l][k], stone);
        }
      }
      if (n.id === board.startNodeId || n.id === board.finishNodeId || n.id === passageId) continue;
      for (let j = 0; j < 12; j++) {
        const a = (j + hash(i * 71)) * TAU / 12;
        const dx = Math.cos(a), dz = Math.sin(a);
        const free = (neighbors.get(n.id) ?? []).every((other) => {
          const ox = (other.x - n.x) * spacing, oz = (other.y - n.y) * spacing;
          return (dx * ox + dz * oz) / Math.hypot(ox, oz) < .66;
        });
        if (free) { const px = x + dx * .52, pz = z + dz * .52; sites.push({ x: px, z: pz, h: y(px, pz), seed: i, dx, dz, iced }); break; }
      }
    }
    const placed: { x: number; z: number }[] = [];
    const positions = [...nodes.values()];
    for (const { x, z, h, seed, dx, dz, iced } of sites) {
      const yaw = Math.atan2(dx, dz);
      const outer = x + dx * .19, far = z + dz * .19;
      const groundY = y(outer, far);
      const landmark = themeId === 'canyon' && positions.every((p) => Math.hypot(outer - p.wx, far - p.wz) > .66)
        && placed.every((p) => Math.hypot(outer - p.x, far - p.z) > spacing * 2.4)
        && seed % 6 < 3;
      stamp('stone', x, h + .046, z, .10, .12, .11, yaw, rock);
      stamp('stone', x - dz * .15, h + .025, z + dx * .15, .06, .07, .075, yaw, shoulder);
      if (iced) {
        stamp('stone', outer, groundY + .035, far, .16, .16, .15, yaw, frostRock);
        for (let c = 0; c < 3; c++) {
          stamp('gem', outer + (c - 1) * .097 * dz, groundY + .12 + c * .045, far - (c - 1) * .097 * dx,
            .088, .23 + c * .09, .088, yaw + c, frostFoliage, .23);
        }
      } else if (isNewTheme(themeId) && seed % 3 === 0) {
        const tint = new Color(palette.water);
        if (themeId === 'future') {
          // Small illuminated terminals mark the outer ledges, never the lane.
          stamp('box', outer, groundY + .06, far, .23, .13, .23, yaw, rock);
          stamp('box', outer, groundY + .28, far, .13, .42, .13, yaw, wood);
          stamp('box', outer, groundY + .48, far, .17, .045, .17, yaw, tint);
          stamp('box', outer - dx * .069, groundY + .31, far - dz * .069, .057, .17, .017, yaw, tint);
          stamp('post', outer, groundY + .54, far, .033, .11, .033, yaw, shoulder);
        } else if (themeId === 'tet') {
          const lacquer = new Color('#a5493c'), redPaper = new Color('#d94e36');
          stamp('post', outer, groundY + .23, far, .04, .46, .04, yaw, lacquer);
          stamp('stone', outer, groundY + .47, far, .15, .19, .15, yaw, redPaper);
          stamp('post', outer, groundY + .56, far, .083, .033, .083, yaw, tint);
          stamp('post', outer, groundY + .39, far, .07, .033, .07, yaw, shoulder);
          stamp('post', outer, groundY + .345, far, .026, .065, .025, yaw, redPaper);
        } else if (themeId === 'journey') {
          const lacquer = new Color('#963d36');
          stamp('post', outer, groundY + .18, far, .09, .36, .09, yaw, lacquer);
          stamp('stone', outer, groundY + .35, far, .145, .17, .145, yaw, new Color('#e59658'));
          stamp('cone', outer, groundY + .47, far, .18, .13, .18, yaw, new Color('#375f57'));
          stamp('post', outer, groundY + .27, far, .085, .025, .085, yaw, shoulder);
        } else {
          stamp('gem', outer, groundY + .235, far, .164, .47, .149, yaw, tint, .24);
          stamp('gem', outer + dz * .112, groundY + .132, far - dx * .112, .108, .27, .102, yaw + .8, foliage, .37);
          stamp('gem', outer - dz * .075 + dx * .045, groundY + .088, far + dx * .075 + dz * .045, .085, .18, .082, yaw - .4, tint, .32);
          stamp('stone', outer, groundY + .052, far, .24, .12, .21, yaw, rock);
        }
      } else if (landmark) {
        placed.push({ x: outer, z: far });
        const style = (placed.length - 1) % 3;
        stamp('stone', outer, groundY - .02, far, .28, .19, .29, yaw, rock);
        if (style === 0) {
          // Ruined lookout tower with a copper roof and a little pennant.
          stamp('post', outer, groundY + .22, far, .36, .45, .36, yaw, shoulder);
          stamp('box', outer - dx * .16, groundY + .19, far - dz * .16, .08, .20, .13, yaw + Math.PI / 2, wood);
          stamp('cone', outer, groundY + .53, far, .25, .30, .25, yaw, cloth);
          stamp('post', outer, groundY + .74, far, .023, .27, .023, yaw, wood);
          stamp('box', outer + dz * .075, groundY + .81, far - dx * .075, .16, .086, .022, yaw, cloth);
        } else if (style === 1) {
          // Crystal clusters vary by biome: glacial blue, ember gold, or moss green.
          for (let c = 0; c < 5; c++) {
            const a = c * TAU / 5 + yaw, height = c === 0 ? .55 : .2 + hash(seed + c) * .24;
            stamp('gem', outer + Math.cos(a) * .13, groundY + height * .43, far + Math.sin(a) * .13, .12, height, .12, a, jewel, .25);
          }
        } else {
          // Small expedition camp, with canvas shelter and a warm fire.
          stamp('cone', outer, groundY + .21, far, .28, .43, .21, yaw, cloth);
          stamp('box', outer - dx * .13, groundY + .096, far - dz * .13, .09, .18, .11, yaw, wood);
          stamp('stone', x - dz * .18, h + .045, z + dx * .18, .10, .06, .10, yaw, rock);
          stamp('cone', x - dz * .18, h + .13, z + dx * .18, .074, .18, .074, yaw, new Color('#ffb94d'), .2);
        }
      } else if (themeId === 'frost' && seed % 3 === 0) {
        for (let c = 0; c < 3; c++) stamp('gem', outer + (c - 1) * .086 * dz, groundY + .10 + c * .05, far - (c - 1) * .086 * dx, .102, .24 + c * .1, .105, yaw + c, jewel, .23);
      } else if ((themeId === 'forest' ? seed % 2 : seed % 3) === 0) {
        if (themeId === 'canyon' || themeId === 'ember') {
          stamp('post', outer, groundY + .22, far, .055, .44, .057, yaw, wood, .22);
          stamp('post', outer + dx * .085, groundY + .32, far + dz * .085, .038, .23, .04, yaw + Math.PI / 2, wood, .75);
          stamp('post', outer - dx * .06, groundY + .25, far - dz * .06, .032, .18, .035, yaw - Math.PI / 2, wood, .83);
          stamp('stone', outer + .045, groundY + .43, far, .11, .07, .10, yaw, foliage);
        } else {
          stamp('post', outer, groundY + .15, far, .062, .28, .064, yaw, wood);
          for (let j = 0; j < 3; j++) stamp('cone', outer, groundY + .27 + j * .115, far, .19 - j * .041, .23, .19 - j * .041, yaw, j === 2 ? jewel : foliage);
        }
      } else {
        for (let j = 0; j < 3; j++) {
          stamp('cone', outer + (j - 1) * .077 * dz, groundY + .047, far - (j - 1) * .077 * dx, .04, .12 + hash(seed + j) * .14, .044, yaw + j * 2.3, j === 1 ? shoulder : foliage, .24);
        }
      }
    }
    for (const edge of board.edges) {
      const a = nodes.get(edge.from), b = nodes.get(edge.to);
      if (!a || !b) continue;
      const dx = b.wx - a.wx, dz = b.wz - a.wz, distance = Math.hypot(dx, dz);
      if (!distance) continue;
      const sideX = -dz / distance, sideZ = dx / distance;
      const iced = a.journeyMap === 2 && b.journeyMap === 2;
      const edgeRoad = iced ? frostRoad : road;
      const edgeShoulder = iced ? frostShoulder : shoulder;
      const highlight: Builder = { xyz: [], rgb: [] };
      const v = (step: number, width: number, offset: number): V => {
        const t = step / 9;
        const x = lerp(a.wx, b.wx, t), z = lerp(a.wz, b.wz, t);
        const px = x + sideX * width, pz = z + sideZ * width;
        return [px, y(px, pz) + offset, pz];
      };
      for (let step = 0; step < 9; step++) {
        const w1 = .31 + .038 * Math.sin(step * 2.4 + a.index), w2 = .31 + .038 * Math.sin((step + 1) * 2.4 + a.index);
        quad(paths, v(step, -w1, .025), v(step + 1, -w2, .025), v(step + 1, w2, .025), v(step, w1, .025), edgeShoulder);
        quad(paths, v(step, -.165, .034), v(step + 1, -.165, .034), v(step + 1, .165, .034), v(step, .165, .034), edgeRoad.clone().multiplyScalar(.84 + .15 * hash(step + a.index)));
        quad(paths, v(step, w1, -.38), v(step, w1, .018), v(step + 1, w2, .018), v(step + 1, w2, -.38), rock);
        quad(paths, v(step + 1, -w2, -.38), v(step + 1, -w2, .018), v(step, -w1, .018), v(step, -w1, -.38), rock);
        quad(highlight, v(step, -.14, .086), v(step + 1, -.14, .086), v(step + 1, .14, .086), v(step, .14, .086), new Color('#ffda78'));
      }
      if (a.index % (themeId === 'frost' ? 5 : 7) === 3 && a.id !== board.startNodeId && b.id !== board.finishNodeId) {
        // A short span of planks gives long routes visual rhythm without changing their cells.
        const bridgeYaw = Math.atan2(dx, dz);
        for (let j = 0; j < 6; j++) {
          const t = .27 + .092 * j, x = lerp(a.wx, b.wx, t), z = lerp(a.wz, b.wz, t);
          stamp('box', x, y(x, z) + .041, z, .42, .028, .09, bridgeYaw,
            themeId === 'frost' ? shoulder.clone().lerp(jewel, hash(j) * .45)
              : themeId === 'ember' ? new Color(j === 0 || j === 5 ? '#ff8044' : '#504453')
              : wood.clone().lerp(shoulder, .54 + .14 * hash(a.index + j)));
          if (j === 0 || j === 5) for (const side of [-1, 1]) {
            const px = x + side * sideX * .265, pz = z + side * sideZ * .265;
            stamp('post', px, y(px, pz) + .103, pz, .047, .20, .047, bridgeYaw, wood);
          }
        }
      }
      byId.set(edge.id, highlight);
    }
    const xs = [...nodes.values()].map((p) => p.wx), zs = [...nodes.values()].map((p) => p.wz);
    const mx = (Math.min(...xs) + Math.max(...xs)) / 2, mz = (Math.min(...zs) + Math.max(...zs)) / 2;
    const depth = Math.max(...zs) - Math.min(...zs) + 1.4;
    const water: Builder = { xyz: [], rgb: [] };
    // Fill a few natural gaps with separate, clearly unplayable rock formations.
    const voids: { x: number; z: number; gap: number }[] = [];
    const lines = board.edges.flatMap(({ from, to }) => {
      const a = nodes.get(from), b = nodes.get(to);
      return a && b ? [[a, b] as const] : [];
    });
    const clearance = (x: number, z: number) => Math.min(...lines.map(([a, b]) => {
      const dx = b.wx - a.wx, dz = b.wz - a.wz;
      const t = Math.max(0, Math.min(1, ((x - a.wx) * dx + (z - a.wz) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(x - a.wx - t * dx, z - a.wz - t * dz);
    }));
    if (positions.length >= 25) {
      for (let x = Math.min(...xs) + .42; x <= Math.max(...xs) - .42; x += .61) {
        for (let z = Math.min(...zs) + .42; z <= Math.max(...zs) - .42; z += .61) {
          const gap = clearance(x, z);
          if (gap > 1.6 && gap < 3.4) voids.push({ x, z, gap });
        }
      }
    }
    const landmarks: typeof voids = [];
    voids.sort((a, b) => (b.gap + .35 * hash(b.x + b.z * 9)) - (a.gap + .35 * hash(a.x + a.z * 9)));
    for (const site of voids) {
      if (landmarks.length >= (positions.length > 40 ? 4 : 1)) break;
      if (landmarks.some(({ x, z }) => Math.hypot(x - site.x, z - site.z) < 3.2)) continue;
      landmarks.push(site);
    }
    const cascadeTint = new Color(palette.water), foam = cascadeTint.clone().lerp(new Color('#fff3dc'), .68);
    if (themeId === 'canyon') landmarks.forEach(({ x, z, gap }, index) => {
      const r = Math.min(.91, gap - .92), h = -.36 + .16 * hash(index + x);
      const n = 9, angles = Array.from({ length: n }, (_, j) => j * TAU / n + .38);
      const ring = (scale: number, level: number) => angles.map((a, j): V => {
        const s = r * scale * (.85 + .21 * hash(j + index * 13));
        return [x + s * Math.cos(a), level, z + s * Math.sin(a)];
      });
      const levels = [ring(.43, -1.61), ring(.72, -1.24), ring(.57, -.97), ring(.93, -.78), ring(1, h)];
      for (let j = 0; j < n; j++) {
        const k = (j + 1) % n;
        tri(ground, [x, h - .035, z], levels[4][k], levels[4][j], top.clone().lerp(foliage, .2).multiplyScalar(.88 + hash(j) * .21));
        for (let l = 0; l < 4; l++) quad(ground, levels[l][j], levels[l+1][j], levels[l+1][k], levels[l][k], rock.clone().multiplyScalar([.65, 1.07, .76, 1.19][l] + .09 * hash(j + l)));
      }
      const a = -.8 * Math.PI, dx = Math.cos(a), dz = Math.sin(a);
      if (index % 2 === 0) {
        // A shelf pool and a visible spill over the camera-facing edge.
        for (let j = 0; j < 12; j++) {
          const p = (theta: number): V => [x + Math.cos(theta) * r * .51, h + .012, z + Math.sin(theta) * r * .49];
          tri(water, [x, h + .012, z], p((j+1) * TAU / 12), p(j * TAU / 12), cascadeTint.clone().multiplyScalar(.81 + .29 * hash(j + index)));
        }
        const f = (distance: number, side: number, height: number): V => [x + dx * distance - dz * side, height, z + dz * distance + dx * side];
        for (let strip = -2; strip < 2; strip++) {
          const c = strip * .076, d = (strip + 1) * .076;
          const color = strip === -2 || strip === 1 ? foam : cascadeTint;
          quad(water, f(r*.37, c, h+.015), f(r*.37, d, h+.015), f(r*1.05, d, h+.015), f(r*1.05, c, h+.015), color);
          quad(water, f(r*1.05, c, h+.015), f(r*1.05, d, h+.015), f(r*1.19, d*1.35, -1.63), f(r*1.19, c*1.35, -1.63), color.clone().lerp(foam, .18));
          quad(water, f(r*1.19, c*1.35, -1.63), f(r*1.19, d*1.35, -1.63), f(r*1.44, d*1.7, -1.67), f(r*1.44, c*1.7, -1.67), foam);
        }
      } else {
        for (let j = 0; j < 6; j++) {
          const theta = j * TAU / 6 + .6, reach = r * (.2 + .43 * hash(j + index * 100));
          const px = x + reach * Math.cos(theta), pz = z + reach * Math.sin(theta);
          const height = .2 + .44 * hash(j + 42);
          stamp('post', px, h + height * .42, pz, .15, height, .15, theta, rock, .18);
          if (j < 4) stamp('gem', px, h + height, pz, .12, .23, .12, theta, jewel, .37);
        }
      }
      for (let j = 0; j < 4; j++) {
        const theta = a + .8 + j * 1.09;
        stamp('stone', x + Math.cos(theta) * r * .64, h + .036, z + Math.sin(theta) * r * .64, .105, .135, .115, theta, shoulder);
      }
    });
    for (const site of trialSites) {
      const [x,base,z] = site.point, width = site.scale * 2.80;
      stamp('post', x, base-.43, z, width, .84, width, .48, rock);
      stamp('post', x, base-.075, z, width * .98, .15, width * .98, .48, top);
    }
    if (isNewTheme(themeId) && themeId !== 'journey') {
      // Keep ornamental geometry off the gameplay graph and away from its roads.
      const candidate = landmarks[0];
      const x = candidate?.x ?? mx;
      const z = candidate?.z ?? Math.max(...zs) + 1.5;
      const gap = candidate?.gap ?? clearance(x, z);
      const size = Math.max(.41, Math.min(.94, (gap - .04) / 2.46));
      const base = -.37;
      landmark = { point: [x, base, z], size };
      // The lion dances on the front apron of the festival gate.
      if (themeId === 'tet') eruptionVent = [x - .72 * size, base + .05, z - 1.22 * size];
      stamp('post', x, base - .52, z, size * 3.82, 1.02, size * 3.82, .38, rock);
      stamp('post', x, base - .09, z, size * 3.68, .18, size * 3.68, .38, shoulder);
    }
    if (themeId !== 'canyon' && !isNewTheme(themeId)) {
      const wide = (Math.max(...xs) - Math.min(...xs)) / 2;
      const tall = (Math.max(...zs) - Math.min(...zs)) / 2;
      const rings = (target: Builder, x: number, z: number, rx: number, rz: number, levels: readonly { r: number; h: number; color: Color }[], seed: number) => {
        const steps = 30;
        const boundaries = levels.map(({ r, h }) => Array.from({ length: steps }, (_, j): V => {
          const a = j * TAU / steps;
          const jitter = .88 + .20 * hash(seed + j * 13);
          return [x + Math.cos(a) * r * rx * jitter, h, z + Math.sin(a) * r * rz * jitter];
        }));
        levels.slice(1).forEach(({ color }, l) => {
          for (let j = 0; j < steps; j++) {
            const k = (j + 1) % steps;
            quad(target, boundaries[l][j], boundaries[l + 1][j], boundaries[l + 1][k], boundaries[l][k],
              color.clone().multiplyScalar(.79 + hash(j * 31 + seed) * .24));
          }
        });
      };
      if (themeId === 'forest') {
        // A shared moss shelf and a blue-green lake replace the hanging sandstone pillars.
        rings(ground, mx, mz, wide, tall, [
          { r: 0, h: -1.44, color: rock }, { r: .78, h: -1.44, color: rock },
          { r: 1.10, h: -.87, color: rock }, { r: .89, h: -.65, color: foliage },
          { r: .60, h: -.71, color: top }, { r: 0, h: -.79, color: top },
        ], 4);
        rings(water, mx+.36, mz-.33, wide, tall, [
          { r: 0, h: -.57, color: cascadeTint }, { r: .44, h: -.57, color: cascadeTint },
          { r: .58, h: -.59, color: cascadeTint.clone().lerp(foam, .33) },
        ], 11);
        for (let i = 0; i < 92; i++) {
          const a = hash(i * 7 + 90) * TAU, r = .56 + .49 * hash(i * 23);
          const x = mx + wide * r * Math.cos(a), z = mz + tall * r * Math.sin(a);
          if (clearance(x, z) < 1.0) continue;
          const growth = .53 + hash(i * 9) * .68;
          stamp('post', x, -.57 + growth * .25, z, .12, growth * .63, .12, a, wood);
          for (let k = 0; k < 3; k++) stamp('cone', x, -.55 + growth * (.66 + .19*k), z,
            growth * (.33 - .055*k), growth * .52, growth * (.33 - .055*k), a, foliage.clone().lerp(top, .1 + .17*k));
        }
        const shrine = landmarks[0];
        if (shrine) {
          const { x, z } = shrine;
          stamp('box', x, -.49, z, 1.52, .21, 1.22, .32, rock);
          for (const dx of [-.48, .48]) for (const dz of [-.34, .34])
            stamp('post', x+dx, -.11, z+dz, .21, .68, .21, .32, shoulder);
          stamp('box', x, .26, z, 1.24, .14, 1.05, .32, rock);
          stamp('cone', x, .43, z, .76, .38, .60, .32, top);
        }
      } else if (themeId === 'frost') {
        for (let i = 0; i < 8; i++) {
          const a = i * 2.399963, x = mx + Math.cos(a) * wide * .73, z = mz + Math.sin(a) * tall * .7;
          rings(ground, x, z, 1.55 + hash(i * 10), 1.18 + hash(i * 19), [
            { r: .12, h: -1.78, color: rock }, { r: .82, h: -1.19, color: rock },
            { r: 1, h: -.92, color: rock.clone().lerp(shoulder,.46) }, { r: .67, h: -.66, color: shoulder },
            { r: 0, h: -.63, color: top },
          ], 24+i);
        }
        landmarks.forEach(({ x, z }, i) => {
          for (let j = 0; j < 5; j++) {
            const a = j * TAU / 5, h = j === 0 ? 1.69 : .59 + .59 * hash(i * 22 + j);
            const radius = j === 0 ? .22 : .54;
            const px = x + radius * Math.cos(a), pz = z + radius * Math.sin(a);
            stamp('gem', px, -.46 + h / 2, pz, h * .29, h, h * .29, a + .4, jewel.clone().lerp(top, hash(j + i) * .68), .19 + hash(j * 9) * .2);
            stamp('stone', px, -.48, pz, .37, .25, .39, a, top);
          }
        });
      } else {
        const hot = new Color('#ff943b'), pale = new Color('#ffe28b');
        // A broad, low lava basin ties the spiral together without touching playable cells.
        rings(ground, mx, mz, wide, tall, [
          { r: 0, h: -1.74, color: rock }, { r: .77, h: -1.74, color: rock },
          { r: 1.15, h: -1.38, color: rock }, { r: 1.04, h: -1.03, color: top },
          { r: .89, h: -1.14, color: rock }, { r: 0, h: -1.21, color: rock },
        ], 37);
        rings(water, mx, mz, wide, tall, [
          { r: 0, h: -1.04, color: hot }, { r: .54, h: -1.04, color: hot },
          { r: .88, h: -1.04, color: cascadeTint }, { r: .94, h: -1.065, color: new Color('#aa392f') },
        ], 27);
        const cone = landmarks[0];
        eruptionVent = cone ? [cone.x, .33, cone.z] : [mx, -1.01, mz];
        if (cone) {
          const { x, z } = cone, r = Math.min(1.34, cone.gap - .53);
          rings(ground, x, z, r, r, [
            { r: 1, h: -1.01, color: rock }, { r: .78, h: -.56, color: rock },
            { r: .63, h: -.23, color: top }, { r: .44, h: .39, color: rock },
            { r: .32, h: .36, color: top }, { r: .255, h: .18, color: rock },
          ], 79);
          rings(water, x, z, r, r, [
            { r: 0, h: .224, color: pale }, { r: .285, h: .224, color: hot },
          ], 79);
        }
        for (let i = 0; i < 43; i++) {
          const a = hash(i * 24) * TAU, r = .2 + .69 * hash(i * 19 + 9);
          const x = mx + wide * r * Math.cos(a), z = mz + tall * r * Math.sin(a);
          const glow = i % 4 === 0 ? pale : hot;
          quad(water, [x-.13,-1.025,z-.027],[x+.14,-1.025,z+.034],[x+.27,-1.025,z+.09],[x-.08,-1.025,z+.022], glow);
          if (clearance(x, z) > 1.12 && i % 3 === 0) {
            const h = .55 + .65 * hash(i);
            stamp('post', x, -1.04 + h*.46, z, .33, h, .32, a, rock, .28);
            stamp('gem', x, -1 + h, z, .16, .29, .16, a, hot, .16);
          }
        }
      }
    }
    if (themeId === 'canyon') for (let i = 0; i < 22; i++) {
      const z1 = mz - depth / 2 + (i / 22) * depth, z2 = z1 + depth / 22;
      const x1 = mx + Math.sin(i * .37) * .98, x2 = mx + Math.sin((i + 1) * .37) * .98;
      const w1 = .58 + .18 * Math.sin(i * .62), w2 = .58 + .18 * Math.sin((i + 1) * .62);
      const base = new Color(palette.water);
      for (let strip = -2; strip < 2; strip++) {
        const a = strip * .65, b = (strip + 1) * .65;
        quad(water, [x1 + w1 * a, -1.58, z1], [x2 + w2 * a, -1.58, z2], [x2 + w2 * b, -1.58, z2], [x1 + w1 * b, -1.58, z1], base.clone().multiplyScalar(.73 + Math.abs(strip + .5) * .17 + hash(i + 4) * .12));
      }
      for (let j = 1; j < 4; j++) {
        const px = x1 + (hash(i * 31 + j) - .5) * w1 * 2, pz = z1 + j * (z2 - z1) * .22;
        quad(water, [px - .11, -1.565, pz], [px - .07, -1.565, pz + .018], [px + .12, -1.565, pz + .048], [px + .06, -1.565, pz + .024], base.clone().lerp(new Color('#fff1dc'), .63));
      }
    }
    brush.dispose();
    return { eruptionVent, landmark, land: meshData(ground), roads: meshData(paths), streams: meshData(water), scenery: meshData(decoration), roadById: new Map([...byId].map(([id, b]) => [id, meshData(b)])) };
  }, [board, spacing, palette, skin, themeId, trialSites, passageId]);
  useLayoutEffect(() => {
    if (!atmosphereVent) return;
    atmosphereVent.current = eruptionVent;
    return () => { atmosphereVent.current = null; };
  }, [atmosphereVent, eruptionVent]);
  useEffect(() => () => { land.dispose(); roads.dispose(); streams.dispose(); scenery.dispose(); roadById.forEach((g) => g.dispose()); }, [land, roads, streams, scenery, roadById]);
  return <>
    {Landmark && landmark && <Landmark position={landmark.point} scale={landmark.size} />}
    {trialSites.length > 0 && <JourneyTrials sites={trialSites} />}
    <mesh geometry={streams}><meshBasicMaterial vertexColors side={DoubleSide} /></mesh>
    <mesh geometry={land} castShadow receiveShadow><meshStandardMaterial vertexColors side={DoubleSide} roughness={.96} /></mesh>
    <mesh geometry={roads} castShadow receiveShadow><meshStandardMaterial vertexColors side={DoubleSide} roughness={.91} /></mesh>
    <mesh geometry={scenery} castShadow receiveShadow><meshStandardMaterial vertexColors side={DoubleSide} roughness={.86} /></mesh>
    {activeEdges.map(({ id, color }) => <mesh key={id} geometry={roadById.get(id)}><meshBasicMaterial color={color} toneMapped={false} side={DoubleSide} /></mesh>)}
  </>;
}

export function FinishGate({ tint }: { tint: string }) {
  return <group rotation={[0, Math.PI / 5, 0]}>
    {[-.36, .36].map((x) => <group key={x} position={[x, 0, -.23]}>
      <mesh position={[0, .245, 0]}><boxGeometry args={[.14, .49, .17]} /><meshStandardMaterial color={tint} roughness={.88} /></mesh>
      <mesh position={[0, .52, 0]}><coneGeometry args={[.13, .16, 4]} /><meshStandardMaterial color="#f0c976" /></mesh>
    </group>)}
    <mesh position={[0, .45, -.23]}><boxGeometry args={[.75, .13, .16]} /><meshStandardMaterial color={tint} roughness={.87} /></mesh>
  </group>;
}
