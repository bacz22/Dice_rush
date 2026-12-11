import { memo, useEffect, useLayoutEffect, useMemo, type MutableRefObject } from 'react';
import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, IcosahedronGeometry, SphereGeometry } from 'three';
import type { Board } from '@dice-rush/shared-types';
import { boardThemes, type ThemeId, type NewTheme } from './style-catalog';
import { isEffectTileKind, TILE_SIGN_CORNER_OFFSET, type TileSceneryPlacement } from './tile-scenery';
import { resolveStartHousePlacement } from './StartHouseLandmark';
import {
  computeForestIslandBounds,
  computeForestWaterfalls,
  createBoardClearance,
  FOREST_RIVER_Y,
  forestCliffMod,
  forestIslandOrganic,
  forestMeadowElevation,
  sampleRiverCenter,
} from './forest-world';
import { richValleyMeadowHeight, shadeValleyWater } from './valley-high-water';
import { buildValleyCliff } from './valley-high-rock';
import { FutureLandmark } from './FutureLandmark';
import { FrostCitadel } from './FrostCitadel';
import { CanyonIsland, type CanyonLandscape } from './CanyonIsland';
import { buildFrozenLake, buildFrostNode, buildFrostSpan, type FrostLayout } from './frost-terrain';
import { JourneyTrials } from './JourneyTrials';
import dragonSky from './dragon-sky.svg';
import futureSky from './future-sky.svg';
import journeySky from './journey-sky.svg';
import tetSky from './tet-sky.svg';
import { journeySites } from './journey-sites';
import { TetLandmark } from './TetLandmark';

const newLandmarks = { future: FutureLandmark, tet: TetLandmark } as const;
const scenicSkies = { dragon: dragonSky, future: futureSky, journey: journeySky, tet: tetSky } as const;
const isNewTheme = (theme: ThemeId): theme is NewTheme =>
  Object.prototype.hasOwnProperty.call(scenicSkies, theme);

type V = [number, number, number];
type Node = Board['nodes'][number];
const TAU = Math.PI * 2;
const hash = (n: number) => { const v = Math.sin(n * 12.9898 + 2.19) * 43758.5453; return v - Math.floor(v); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const landscapes = {
  canyon: { top: '#d6a173', rock: '#a46c4e', road: '#a47652', shoulder: '#e8c69c', water: '#6bc5f2', foliage: '#a88349', twig: '#745137', bg: '#668de4', cloud: '#ffd3ef' },
  forest: { top: '#80b949', rock: '#4b413d', road: '#b69564', shoulder: '#d9c18e', water: '#62c4cb', foliage: '#4a8540', twig: '#744e37', bg: '#6da8ab', cloud: '#dff5ee' },
  frost: { top: '#e0f5fa', rock: '#5079a6', road: '#386380', shoulder: '#a9e1ed', water: '#57bee8', foliage: '#81c6de', twig: '#466988', bg: '#829cdb', cloud: '#eaf8ff' },
  ember: { top: '#4e3b3a', rock: '#392930', road: '#743b2e', shoulder: '#bb7150', water: '#ff692d', foliage: '#704450', twig: '#483240', bg: '#2a1925', cloud: '#c56846' },
  dragon: { top: '#7a9957', rock: '#4c665f', road: '#5d695e', shoulder: '#dedbc3', water: '#79eed7', foliage: '#4ca887', twig: '#785437', bg: '#152d41', cloud: '#a6b895' },
  future: { top: '#2f4475', rock: '#222a4e', road: '#1d2443', shoulder: '#64d7e9', water: '#52f2ff', foliage: '#506bad', twig: '#a186ff', bg: '#131a3c', cloud: '#747cbf' },
  journey: { top: '#779a73', rock: '#505d62', road: '#644942', shoulder: '#edbd7b', water: '#ffc86c', foliage: '#497664', twig: '#824d3d', bg: '#334f59', cloud: '#eadabe' },
  tet: { top: '#b65a3c', rock: '#6e5040', road: '#2f2424', shoulder: '#e8b85a', water: '#ffd572', foliage: '#aa544b', twig: '#f1ac42', bg: '#48273e', cloud: '#df8c76' },
  dino: { top: '#86b844', rock: '#7a4f33', road: '#a8865a', shoulder: '#dcc08a', water: '#5cc6d8', foliage: '#4f8a2e', twig: '#6b4a32', bg: '#9fd0ee', cloud: '#ffffff' },
} as const;

export const dioramaSky = (theme: ThemeId) => {
  if (isNewTheme(theme)) {
    const position = theme === 'dragon' ? '70% 32%' : 'center';
    return `url("${scenicSkies[theme]}") ${position} / cover no-repeat ${landscapes[theme].bg}`;
  }
  const p = landscapes[theme];
  if (theme === 'forest') {
    return `radial-gradient(ellipse at 22% 14%, rgba(255, 246, 209, 0.45) 0%, transparent 38%), radial-gradient(ellipse at 76% 12%, ${p.cloud}a8 0%, transparent 26%), radial-gradient(ellipse at 12% 72%, ${p.cloud}99 0%, transparent 28%), linear-gradient(155deg, #87bfc0 0%, ${p.bg} 55%, ${boardThemes.forest.sky} 128%)`;
  }
  if (theme === 'frost') {
    return 'radial-gradient(ellipse at 77% -4%, #6ba5ba66 0%, transparent 48%), radial-gradient(ellipse at 20% 88%, #427d9666, transparent 51%), linear-gradient(172deg, #141d39 2%, #233f60 59%, #376278 100%)';
  }
  if (theme === 'dino') {
    return 'radial-gradient(ellipse at 18% 18%, #ffffffd9 0%, transparent 22%), radial-gradient(ellipse at 82% 12%, #ffffffc4 0%, transparent 20%), radial-gradient(ellipse at 8% 92%, #ffffff 0%, transparent 30%), radial-gradient(ellipse at 92% 90%, #ffffff 0%, transparent 30%), radial-gradient(ellipse at 50% 108%, #f4f8fb 0%, transparent 45%), linear-gradient(180deg, #7fb6df 0%, #a9d4ef 55%, #e3f1f8 100%)';
  }
  if (theme === 'ember') {
    return [
      'radial-gradient(ellipse at 5% 88%, #4e3b52 0%, #574052a2 12%, transparent 27%)',
      'radial-gradient(ellipse at 91% 88%, #554251 0%, #52374292 16%, transparent 29%)',
      'radial-gradient(ellipse at 27% 100%, #402c42 3%, #604256a8 16%, transparent 34%)',
      'radial-gradient(ellipse at 73% 103%, #602f37ca 0%, #634458a8 12%, transparent 32%)',
      'radial-gradient(ellipse at 45% 109%, #ca532d 1%, #a0433188 25%, transparent 54%)',
      'radial-gradient(ellipse at 92% 55%, #73413b85, transparent 35%)',
      'radial-gradient(ellipse at 10% 49%, #63506661, transparent 39%)',
      'radial-gradient(ellipse at 63% 33%, #8c4a396e, transparent 52%)',
      'linear-gradient(166deg, #191420 7%, #362634 64%, #553039)',
    ].join(', ');
  }
  return `radial-gradient(ellipse at 76% 6%, ${p.cloud}b3 0%, transparent 28%), radial-gradient(ellipse at 9% 51%, ${p.cloud}c9 0%, transparent 27%), radial-gradient(ellipse at 97% 76%, ${p.cloud}e0 0%, transparent 27%), radial-gradient(ellipse at 4% 100%, ${p.cloud} 0%, transparent 26%), linear-gradient(155deg, ${p.bg}, ${boardThemes[theme].sky} 132%)`;
};
export const terrainHeight = (x: number, z: number, goalX: number, goalZ: number, theme: ThemeId = 'canyon') => {
  if (theme === 'forest') return .06 + .24 * Math.sin(x * .31 + z * .24) + .13 * Math.cos(z * .47) + .45 * Math.exp(-((x-goalX)**2 + (z-goalZ)**2) / 3.9);
  if (theme === 'frost') return .18 + .48 * Math.sin(x * .33 - z * .16) + .36 * Math.cos(x * .15 + z * .43) + .92 * Math.exp(-((x-goalX)**2 + (z-goalZ)**2) / 6.8);
  if (theme === 'ember') return .11 + .28 * Math.cos(x * .36 + z * .43) + .23 * Math.sin(x*.64-z*.14) + .65 * Math.exp(-((x-goalX)**2 + (z-goalZ)**2) / 8.6);
  if (theme === 'future') return .07 + .075 * Math.cos((x - z) * .45);
  if (theme === 'tet') return .12 + .12 * Math.sin(x * .48 + z * .24);
  if (theme === 'dragon') return .18 + .24 * Math.sin(x * .48 + z * .22) + .18 * Math.cos(z * .45)
    + .66 * Math.exp(-((x-goalX)**2 + (z-goalZ)**2) / 5.2);
  if (theme === 'journey') return .19 + .27 * Math.cos(x * .56 - z * .36) + .21 * Math.sin(z * .59);
  const ridge = Math.exp(-((x - goalX) ** 2 + (z - goalZ) ** 2) / 4.1);
  return .12 + .21 * Math.sin(x * .56 - z * .31) + .17 * Math.cos(z * .72 + x * .27) + 1.18 * ridge;
};
type Builder = { xyz: number[]; rgb: number[]; nrm?: number[] };
function tri(b: Builder, a: V, c: V, d: V, color: Color) {
  b.xyz.push(...a, ...c, ...d);
  for (let i = 0; i < 3; i++) b.rgb.push(color.r, color.g, color.b);
}
function quad(b: Builder, a: V, c: V, d: V, e: V, color: Color) {
  tri(b, a, c, d, color); tri(b, a, d, e, color);
}
function triGrad(b: Builder, a: V, c: V, d: V, ca: Color, cc: Color, cd: Color) {
  b.xyz.push(...a, ...c, ...d);
  b.rgb.push(ca.r, ca.g, ca.b, cc.r, cc.g, cc.b, cd.r, cd.g, cd.b);
}
function quadGrad(b: Builder, a: V, c: V, d: V, e: V, ca: Color, cc: Color, cd: Color, ce: Color) {
  triGrad(b, a, c, d, ca, cc, cd);
  triGrad(b, a, d, e, ca, cd, ce);
}
// The forest strips are ordered clockwise from above. Shadow bias needs an upward normal on the lit surface.
const upwardQuadGrad: typeof quadGrad = (b, a, c, d, e, ca, cc, cd, ce) => quadGrad(b, a, e, d, c, ca, ce, cd, cc);

// Low, irregular paving follows the terrain so the route stays clear for pawn playback.
const slabOutline = [[-.78, -1], [.52, -.91], [1, -.36], [.74, .92], [-.51, 1], [-1, .27]] as const;
function trailSlab(builder: Builder, center: V, width: number, length: number, yaw: number, stone: Color, seed: number, height: (x: number, z: number) => number) {
  const [x, offset, z] = center;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const bevel = stone.clone().multiplyScalar(.77);
  const pointAt = (u: number, v: number, elevation: number): V => {
    const px = x + u * cos + v * sin, pz = z - u * sin + v * cos;
    return [px, height(px, pz) + elevation, pz];
  };
  const corners = slabOutline.map(([u, v], index) => {
    const jitter = .83 + .26 * hash(seed + index * 83);
    return [u * width * jitter, v * length * jitter] as const;
  });
  const topRing = corners.map(([u, v]) => pointAt(u * .89, v * .89, offset));
  const bottomRing = corners.map(([u, v]) => pointAt(u, v, offset - .025));
  const topCenter = pointAt(0, 0, offset);
  for (let i = 0; i < corners.length; i++) {
    const next = (i + 1) % corners.length;
    tri(builder, topCenter, topRing[next], topRing[i], stone);
    quad(builder, topRing[i], topRing[next], bottomRing[next], bottomRing[i], bevel);
  }
}

function computeSmoothNormals(xyz: readonly number[]): Float32BufferAttribute {
  const accum = new Map<string, [number, number, number]>();
  const keys: string[] = new Array(xyz.length / 3);
  const keyFor = (x: number, y: number, z: number) => `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;
  for (let i = 0; i < xyz.length; i += 9) {
    const ax = xyz[i], ay = xyz[i + 1], az = xyz[i + 2];
    const bx = xyz[i + 3], by = xyz[i + 4], bz = xyz[i + 5];
    const cx = xyz[i + 6], cy = xyz[i + 7], cz = xyz[i + 8];
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const coords = [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] as const;
    for (let k = 0; k < 3; k++) {
      const key = keyFor(coords[k][0], coords[k][1], coords[k][2]);
      keys[i / 3 + k] = key;
      const entry = accum.get(key);
      if (entry) { entry[0] += nx; entry[1] += ny; entry[2] += nz; }
      else accum.set(key, [nx, ny, nz]);
    }
  }
  const normals = new Float32Array(xyz.length);
  for (let v = 0; v < keys.length; v++) {
    const sum = accum.get(keys[v])!;
    const len = Math.hypot(sum[0], sum[1], sum[2]) || 1;
    normals[v * 3] = sum[0] / len;
    normals[v * 3 + 1] = sum[1] / len;
    normals[v * 3 + 2] = sum[2] / len;
  }
  return new Float32BufferAttribute(normals, 3);
}
function meshData(builder: Builder, smooth = false) {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(builder.xyz, 3));
  g.setAttribute('color', new Float32BufferAttribute(builder.rgb, 3));
  if (builder.nrm && builder.nrm.length === builder.xyz.length) {
    g.setAttribute('normal', new Float32BufferAttribute(builder.nrm, 3));
  } else if (smooth) {
    g.setAttribute('normal', computeSmoothNormals(builder.xyz));
  } else {
    g.computeVertexNormals();
  }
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
    pebble: new SphereGeometry(1, 14, 10),
    puff: new SphereGeometry(1, 16, 12),
    pine: new CylinderGeometry(.04, 1, 1, 12),
    roundTrunk: new CylinderGeometry(.38, .64, 1, 12),
    cap: new CylinderGeometry(.88, 1, 1, 18),
    dome: new SphereGeometry(1, 18, 12, 0, TAU, 0, Math.PI * .56),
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
      const a = point(i), b = point(i + 1), d = point(i + 2);
      tri(builder, a, b, d, color.clone().multiplyScalar(.8 + .23 * hash(i * 3.7 + x * 29 + z * 39)));
      if (builder.nrm) {
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const len = Math.hypot(nx, ny, nz) || 1;
        for (let k = 0; k < 3; k++) builder.nrm.push(nx / len, ny / len, nz / len);
      }
    }
  }
  function stampSmooth(kind: keyof typeof shapes, x: number, h: number, z: number, sx: number, sy: number, sz: number, yaw: number, color: Color, lean = 0) {
    const g = shapes[kind], attr = g.getAttribute('position'), norm = g.getAttribute('normal'), idx = g.getIndex();
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const invX = 1 / (sx || 1), invY = 1 / (sy || 1), invZ = 1 / (sz || 1);
    const point = (i: number): V => {
      const j = idx ? idx.getX(i) : i;
      const yy = attr.getY(j) * sy;
      const xx = attr.getX(j) * sx + yy * lean, zz = attr.getZ(j) * sz;
      return [x + c * xx + s * zz, h + yy, z - s * xx + c * zz];
    };
    const normal = (i: number): V => {
      const j = idx ? idx.getX(i) : i;
      const nx0 = norm.getX(j) * invX;
      const ny0 = norm.getY(j) * invY - norm.getX(j) * lean * invX;
      const nz0 = norm.getZ(j) * invZ;
      const rx = c * nx0 + s * nz0, ry = ny0, rz = -s * nx0 + c * nz0;
      const len = Math.hypot(rx, ry, rz) || 1;
      return [rx / len, ry / len, rz / len];
    };
    builder.nrm ??= [];
    for (let i = 0; i < (idx?.count ?? attr.count); i += 3) {
      tri(builder, point(i), point(i + 1), point(i + 2), color);
      builder.nrm.push(...normal(i), ...normal(i + 1), ...normal(i + 2));
    }
  }
  return { stamp, stampSmooth, dispose: () => Object.values(shapes).forEach((shape) => shape.dispose()) };
}

export const DioramaTerrain = memo(function DioramaTerrain({ board, spacing, themeId, activeEdges, highlightRoutes = true, skin, atmosphereVent, passageId, richValley = false, placements, frostLayout, canyonLandscape, animateWaterfalls = false }: {
  board: Board; spacing: number; themeId: ThemeId; activeEdges: readonly { id: string; color: string }[]; highlightRoutes?: boolean; skin?: { primary: string; accent: string }; atmosphereVent?: MutableRefObject<readonly [number, number, number] | null>;
  passageId?: string;
  richValley?: boolean;
  placements: readonly TileSceneryPlacement[];
  frostLayout?: FrostLayout;
  canyonLandscape?: CanyonLandscape;
  animateWaterfalls?: boolean;
}) {
  const palette = landscapes[themeId];
  const skinPrimary = skin?.primary;
  const skinAccent = skin?.accent;
  const Landmark = themeId === 'future' || (themeId === 'tet' && !canyonLandscape) ? newLandmarks[themeId] : undefined;
  const trialSites = useMemo(() => {
    if (themeId !== 'journey') return [];
    const sites = journeySites(board, spacing);
    if (!canyonLandscape) return sites;
    // On the floating isle, seat each diorama on the rendered meadow instead of a sunken plinth.
    return sites.map((site) => {
      const [x, , z] = site.point;
      const ground = canyonLandscape.surfaceHeight(x, z);
      return Number.isFinite(ground) ? { ...site, point: [x, ground - .1 * site.scale, z] as typeof site.point } : site;
    });
  }, [board, spacing, themeId, canyonLandscape]);
  const { land, cliffs, roads, stairs, scenery, streams, roadById, eruptionVent, landmark } = useMemo(() => {
    let eruptionVent: V | null = null;
    let landmark: { point: V; size: number } | undefined;
    let cliffs: BufferGeometry | undefined;
    const chibiForest = themeId === 'forest';
    const forestSurface = richValley ? upwardQuadGrad : quadGrad;
    const ground: Builder = { xyz: [], rgb: [] };
    const paths: Builder = { xyz: [], rgb: [] };
    const stoneSteps: Builder = { xyz: [], rgb: [] };
    const decoration: Builder = { xyz: [], rgb: [], ...(chibiForest ? { nrm: [] } : {}) };
    const brush = sceneryBrush(decoration);
    const { stamp, stampSmooth } = brush;
    const byId = new Map<string, Builder>();
    const nodes = new Map(board.nodes.map((n, i) => [n.id, { ...n, index: i, wx: n.x * spacing, wz: n.y * spacing }]));
    const goal = nodes.get(board.finishNodeId);
    const y = canyonLandscape?.trackHeight ?? ((x: number, z: number) => terrainHeight(x, z, goal?.wx ?? 0, goal?.wz ?? 0, themeId));
    const top = new Color(palette.top), rock = new Color(frostLayout ? '#234461' : palette.rock);
    const journeyIsle = canyonLandscape?.style === 'journey';
    const emberIsle = canyonLandscape?.style === 'ember';
    const dragonIsle = canyonLandscape?.style === 'dragon';
    const sandstoneIsle = canyonLandscape?.style === 'canyon';
    const frostIsle = canyonLandscape?.style === 'frost';
    const forestIsle = canyonLandscape?.style === 'forest';
    const tetIsle = canyonLandscape?.style === 'tet';
    const dinoIsle = canyonLandscape?.style === 'dino';
    const paverIsle = emberIsle || dragonIsle || frostIsle || forestIsle;
    const road = new Color(frostLayout ? '#243750' : frostIsle ? '#8a929d' : forestIsle ? '#b3aa98' : emberIsle ? '#77706c' : dragonIsle ? '#64666b' : journeyIsle ? '#9b958a' : dinoIsle ? '#a8865a' : palette.road);
    const shoulder = new Color(frostLayout ? '#87c2d9' : frostIsle ? '#eef4f9' : forestIsle ? '#d9bb85' : emberIsle ? '#c4b7a1' : dragonIsle ? '#cfc9b8' : journeyIsle ? '#cfc8b4' : dinoIsle ? '#dcc08a' : palette.shoulder);
    if (skinPrimary !== undefined && skinAccent !== undefined) {
      const tint = new Color(skinPrimary);
      top.lerp(tint, .12);
      rock.lerp(tint, .16);
      shoulder.lerp(new Color(skinAccent), .18);
    }
    const frostTop = new Color(landscapes.frost.top), frostRock = new Color(landscapes.frost.rock);
    const frostRoad = new Color(landscapes.frost.road), frostShoulder = new Color(landscapes.frost.shoulder);
    const paving = shoulder.clone().lerp(rock, themeId === 'forest' ? .18 : .28);
    const icePaving = frostShoulder.clone().lerp(frostTop, .36);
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
    const reservedSpots = placements.map(({ position: [x, , z], radius }) => ({ x, z, r: radius + .10 }));
    const startHouse = chibiForest ? resolveStartHousePlacement(board, spacing, y) : null;
    if (chibiForest) {
      if (startHouse) {
        reservedSpots.push({ x: startHouse.position[0], z: startHouse.position[2], r: 1.05 });
      }
      if (passageId) {
        const gate = nodes.get(passageId);
        if (gate) {
          const edge = board.edges.find(({ from, to }) => gate.journeyMap === 1 ? to === passageId : from === passageId);
          const prev = edge && nodes.get(gate.journeyMap === 1 ? edge.from : edge.to);
          const angle = prev ? Math.atan2(gate.x - prev.x, gate.y - prev.y) : 0;
          reservedSpots.push({ x: gate.wx + Math.sin(angle) * 1.6, z: gate.wz + Math.cos(angle) * 1.6, r: 1.45 });
        }
      }
    }
    for (const m of nodes.values()) {
      if (m.id === passageId) continue;
      if (m.id === board.startNodeId || m.id === board.finishNodeId || (m.journeyMap === 2 && m.id === 'map2:n0')) {
        reservedSpots.push({ x: m.wx - .22, z: m.wz - .28, r: .36 });
      } else if (m.dicePickup) {
        reservedSpots.push({ x: m.wx - .25, z: m.wz - .32, r: .34 });
      }
      if (isEffectTileKind(m.tile)) {
        const [sx, sz] = m.dicePickup ? [.28, -.34] : TILE_SIGN_CORNER_OFFSET;
        reservedSpots.push({ x: m.wx + sx, z: m.wz + sz, r: .26 });
      }
    }
    const positions = [...nodes.values()];
    for (const n of nodes.values()) {
      const { wx: x, wz: z, index: i } = n;
      const iced = n.journeyMap === 2;
      const groundTop = iced ? frostTop : top;
      const groundRock = iced ? frostRock : rock;
      const h = y(x, z);
      if (canyonLandscape) {
        const round = (angle: number, radius: number, offset: number): V => {
          const x1 = x + Math.cos(angle) * radius, z1 = z + Math.sin(angle) * radius;
          return [x1, y(x1, z1) + offset, z1];
        };
        const center: V = [x, h + .012, z];
        for (let side = 0; side < 10; side++) {
          const a = (side + .34) * TAU / 10, b = (side + 1.34) * TAU / 10;
          const rockTint = shoulder.clone().lerp(rock, .23 + .36 * hash(i * 17 + side));
          const innerA = round(a, .39, .015), innerB = round(b, .39, .015);
          tri(ground, center, innerB, innerA, rockTint);
          quadGrad(ground, innerA, innerB, round(b, .53, -.17), round(a, .53, -.17), rockTint, rockTint, rock, rock);
        }
        if ((paverIsle || sandstoneIsle) && !canyonLandscape.isDry(x, z)) {
          const bed = canyonLandscape.surfaceHeight(x, z);
          if (Number.isFinite(bed) && h - bed > .17) {
            stamp('post', x, (h + bed) * .5 - .08, z, .86, h - bed + .05, .82, i * .71, rock, .25);
          }
        }
      } else if (frostLayout) {
        buildFrostNode(ground, x, z, i, Math.min(.98, spacing * (.67 + .06 * hash(i + 8))), frostLayout.lakeY, y);
      } else if (chibiForest && !iced) {
        const sides = 16;
        const grass = groundTop.clone().lerp(foliage, .13);
        const forestLayers = [
          { r: .76, level: h - .14, color: groundTop.clone().lerp(foliage, .22), blend: .85 },
          { r: .58, level: h - .025, color: groundTop, blend: .6 },
          { r: .35, level: h + .017, color: grass, blend: .66 },
        ] as const;
        const phase = hash(i + 72) * .45;
        const rings = forestLayers.map(({ r, level, blend }) =>
          Array.from({ length: sides }, (_, side): V => {
            const a = side * TAU / sides + phase;
            const radius = r * (.99 + .09 * Math.sin(a * 4 + i));
            const px = x + Math.cos(a) * radius;
            const pz = z + Math.sin(a) * radius;
            const py = lerp(level, y(px, pz) + (level - h), blend);
            return [px, py, pz];
          }),
        );
        const topRing = forestLayers.length - 1;
        for (let j = 0; j < sides; j++) {
          const k = (j + 1) % sides;
          tri(ground, [x, h + .012, z], rings[topRing][k], rings[topRing][j], grass);
          for (let l = 0; l < topRing; l++) {
            const c0 = forestLayers[l].color, c1 = forestLayers[l + 1].color;
            quadGrad(ground, rings[l][j], rings[l + 1][j], rings[l + 1][k], rings[l][k], c0, c1, c1, c0);
          }
        }
      } else {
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
      }
      if (n.id === board.startNodeId || n.id === board.finishNodeId || n.id === passageId) continue;
      const connections = neighbors.get(n.id) ?? [];
      const next = connections.at(-1);
      if (next && (n.tile === 'NORMAL' || hash(i + 20) > .28)) {
        const yaw = Math.atan2(next.x - n.x, next.y - n.y) + (hash(i + 33) - .5) * .38;
        const stone = (frostLayout ? road.clone().lerp(shoulder, .24) : iced || themeId === 'frost' ? icePaving : paving)
          .clone().multiplyScalar(.81 + .25 * hash(i + 80));
        trailSlab(paths, [x, .067, z], .21 + hash(i + 41) * .09, .135 + hash(i + 92) * .10, yaw, stone, i, y);
      }
      if (canyonLandscape) continue;
      for (let j = 0; j < 12; j++) {
        const a = (j + hash(i * 71)) * TAU / 12;
        const dx = Math.cos(a), dz = Math.sin(a);
        const free = connections.every((other) => {
          const ox = (other.x - n.x) * spacing, oz = (other.y - n.y) * spacing;
          return (dx * ox + dz * oz) / Math.hypot(ox, oz) < .66;
        });
        if (!free) continue;
        const px = x + dx * .52, pz = z + dz * .52;
        const sx = px - dz * .15, sz = pz + dx * .15;
        const outer = px + dx * .19, far = pz + dz * .19;
        const collidesReserved = reservedSpots.some((spot) =>
          Math.hypot(px - spot.x, pz - spot.z) < spot.r
          || Math.hypot(sx - spot.x, sz - spot.z) < spot.r
          || Math.hypot(outer - spot.x, far - spot.z) < spot.r + .08,
        );
        const crowdsNode = positions.some((other) => other.id !== n.id && Math.hypot(outer - other.wx, far - other.wz) < .58);
        if (collidesReserved || crowdsNode) continue;
        sites.push({ x: px, z: pz, h: y(px, pz), seed: i, dx, dz, iced });
        break;
      }
    }
    const placed: { x: number; z: number }[] = [];
    for (const { x, z, h, seed, dx, dz, iced } of sites) {
      const yaw = Math.atan2(dx, dz);
      const outer = x + dx * .19, far = z + dz * .19;
      const groundY = y(outer, far);
      if (frostLayout) {
        if (seed % 3 === 0) {
          stamp('stone', outer, groundY + .013, far, .14, .075, .095, yaw, top.clone().lerp(shoulder, .21));
          if (seed % 9 === 0) stamp('gem', outer - dz * .105, groundY + .074, far + dx * .105,
            .065, .17, .072, yaw + .8, shoulder, .32);
        }
        continue;
      }
      const landmark = themeId === 'canyon' && positions.every((p) => Math.hypot(outer - p.wx, far - p.wz) > .66)
        && placed.every((p) => Math.hypot(outer - p.x, far - p.z) > spacing * 2.4)
        && seed % 6 < 3;
      if (chibiForest && !iced) {
        // Plump rounded river pebbles + mix of stylized pine/puff trees and cozy wooden fences along forest shoulders.
        stampSmooth('pebble', x, h + .038, z, .11, .068, .095, yaw, rock.clone().lerp(shoulder, .32));
        stampSmooth('pebble', x - dz * .14, h + .026, z + dx * .14, .068, .048, .062, yaw + .6, shoulder);
        if (seed % 4 === 0) {
          const goldPine = seed % 8 === 0;
          const pineBase = goldPine ? new Color('#b98c2f') : foliage.clone().lerp(new Color('#2f6435'), .25);
          const pineTip = goldPine ? new Color('#e4bf51') : top.clone().lerp(jewel, .25);
          stampSmooth('roundTrunk', outer, groundY + .11, far, .075, .22, .075, yaw, wood);
          stampSmooth('pine', outer, groundY + .25, far, .20, .24, .20, yaw, pineBase);
          stampSmooth('pine', outer, groundY + .38, far, .15, .20, .15, yaw + .4, pineTip);
          stampSmooth('pine', outer, groundY + .49, far, .10, .16, .10, yaw + .8, pineTip.clone().lerp(new Color('#eef8b8'), .22));
        } else if (seed % 2 === 0) {
          stampSmooth('roundTrunk', outer, groundY + .13, far, .095, .26, .095, yaw, wood);
          stampSmooth('puff', outer, groundY + .30, far, .19, .15, .19, yaw, foliage.clone().lerp(top, .2));
          stampSmooth('puff', outer + dx * .04, groundY + .41, far + dz * .04, .14, .12, .14, yaw, top.clone().lerp(jewel, .25));
          if (seed % 6 === 0) stampSmooth('puff', outer - dz * .09, groundY + .34, far + dx * .09, .055, .05, .055, yaw, cloth);
        } else {
          stampSmooth('puff', outer, groundY + .08, far, .13, .095, .12, yaw, foliage.clone().lerp(top, .25));
          stampSmooth('puff', outer + dz * .09, groundY + .065, far - dx * .09, .09, .072, .09, yaw, top);
          stampSmooth('puff', outer - dz * .07, groundY + .10, far + dx * .07, .07, .06, .07, yaw, shoulder);
        }
        continue;
      }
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
          const crystal = new Color('#c08cff');
          stamp('box', outer, groundY + .48, far, .17, .045, .17, yaw, crystal);
          stamp('box', outer - dx * .069, groundY + .31, far - dz * .069, .057, .17, .017, yaw, crystal);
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
    const terracedIsle = sandstoneIsle || emberIsle || dragonIsle || journeyIsle || tetIsle || dinoIsle;
    let stoneBridgeId: string | undefined;
    if (sandstoneIsle && canyonLandscape) {
      let greatestDrop = .63;
      for (const edge of board.edges) {
        const a = nodes.get(edge.from), b = nodes.get(edge.to);
        if (!a || !b || a.id === board.startNodeId || b.id === board.finishNodeId) continue;
        if (Math.abs(y(a.wx, a.wz) - y(b.wx, b.wz)) > .52) continue;
        const x = (a.wx + b.wx) * .5, z = (a.wz + b.wz) * .5;
        const drop = y(x, z) - canyonLandscape.surfaceHeight(x, z);
        if (canyonLandscape.isDry(x, z) || !(drop > greatestDrop)) continue;
        greatestDrop = drop;
        stoneBridgeId = edge.id;
      }
    }
    for (const edge of board.edges) {
      const a = nodes.get(edge.from), b = nodes.get(edge.to);
      if (!a || !b) continue;
      const dx = b.wx - a.wx, dz = b.wz - a.wz, distance = Math.hypot(dx, dz);
      if (!distance) continue;
      const sideX = -dz / distance, sideZ = dx / distance;
      const iced = a.journeyMap === 2 && b.journeyMap === 2;
      const edgeRoad = !frostLayout && iced ? frostRoad : road;
      const edgeShoulder = !frostLayout && iced ? frostShoulder : shoulder;
      const paveColor = frostLayout ? edgeRoad.clone().lerp(edgeShoulder, .25) : iced || themeId === 'frost' ? icePaving : paving;
      const edgeSeed = a.index * 73 + b.index * 107;
      const highlight: Builder | undefined = highlightRoutes ? { xyz: [], rgb: [] } : undefined;
      const bridgeX = (a.wx + b.wx) / 2, bridgeZ = (a.wz + b.wz) / 2;
      const canyonCrossing = !!canyonLandscape && !canyonLandscape.isDry(bridgeX, bridgeZ);
      const stoneBridge = edge.id === stoneBridgeId;
      const bridge = (canyonCrossing || (!paverIsle && !sandstoneIsle && !tetIsle && a.index % (themeId === 'frost' ? 5 : 7) === 3))
        && a.id !== board.startNodeId && b.id !== board.finishNodeId;
      const startY = y(a.wx, a.wz), endY = y(b.wx, b.wz);
      if (terracedIsle && Math.abs(startY - endY) > .52) {
        const count = Math.max(7, Math.ceil(Math.abs(startY - endY) / .14));
        const spot = (t: number, width: number, height: number): V => [
          lerp(a.wx, b.wx, t) + sideX * width, height, lerp(a.wz, b.wz, t) + sideZ * width,
        ];
        const topAt = (t: number) => y(lerp(a.wx, b.wx, t), lerp(a.wz, b.wz, t)) + .052;
        let last = startY + .052;
        const activeTint = new Color('#ffda78');
        for (let step = 0; step < count; step++) {
          const from = step / count, to = (step + 1) / count;
          const height = topAt((from + to) * .5);
          const tint = (tetIsle ? new Color('#c4a27e') : edgeShoulder).clone().lerp(edgeRoad, (tetIsle ? .02 : .06) + (tetIsle ? .1 : .21) * hash(edgeSeed + step * 23));
          quad(stoneSteps, spot(from, -.31, height), spot(to, -.31, height),
            spot(to, .31, height), spot(from, .31, height), tint);
          quad(stoneSteps, spot(from, -.31, Math.min(last, height) - .032), spot(from, -.31, Math.max(last, height)),
            spot(from, .31, Math.max(last, height)), spot(from, .31, Math.min(last, height) - .032),
            tint.clone().lerp(rock, .55));
          for (const side of [-.31, .31]) {
            quad(stoneSteps, spot(from, side, height - .34), spot(to, side, height - .34),
              spot(to, side, height), spot(from, side, height), rock);
          }
          if (highlight) quad(highlight, spot(from, -.14, height + .035), spot(to, -.14, height + .035),
            spot(to, .14, height + .035), spot(from, .14, height + .035), activeTint);
          last = height;
        }
        if (canyonLandscape) for (const t of [.18, .50, .82]) {
          const x = lerp(a.wx, b.wx, t), z = lerp(a.wz, b.wz, t);
          const bed = canyonLandscape.surfaceHeight(x, z);
          const support = topAt(t) - bed;
          if (Number.isFinite(support) && support > .36) {
            stamp('post', x, bed + support * .5 - .07, z, .39, support + .12, .32,
              Math.atan2(dx, dz), rock.clone().lerp(edgeRoad, .23));
          }
        }
        if (highlight) byId.set(edge.id, highlight);
        continue;
      }
      if (frostLayout) buildFrostSpan(ground, [a.wx, a.wz], [b.wx, b.wz], edgeSeed, frostLayout.lakeY, y);
      if (chibiForest && !iced) {
        const steps = 14;
        const vForest = (step: number, width: number, offset: number): V => {
          const t = step / steps;
          const x = lerp(a.wx, b.wx, t), z = lerp(a.wz, b.wz, t);
          const px = x + sideX * width, pz = z + sideZ * width;
          return [px, y(px, pz) + offset, pz];
        };
        const edgeMoss = top.clone().lerp(foliage, .22);
        const edgeCurb = wood.clone().lerp(shoulder, .54);
        const laneCrown = edgeRoad.clone().lerp(shoulder, .54 + hash(edgeSeed) * .10);
        const laneSide = edgeRoad.clone().lerp(edgeShoulder, .30);
        for (let step = 0; step < steps; step++) {
          const w1 = .34 + .020 * Math.sin(step * 1.4 + a.index), w2 = .34 + .020 * Math.sin((step + 1) * 1.4 + a.index);
          const bank1 = w1 + .13, bank2 = w2 + .13;
          forestSurface(paths, vForest(step, -bank1, -.11), vForest(step + 1, -bank2, -.11), vForest(step + 1, -w2, .008), vForest(step, -w1, .008), top, top, edgeMoss, edgeMoss);
          forestSurface(paths, vForest(step, -w1, .008), vForest(step + 1, -w2, .008), vForest(step + 1, -.22, .038), vForest(step, -.22, .038), edgeMoss, edgeMoss, edgeCurb, edgeCurb);
          forestSurface(paths, vForest(step, -.22, .038), vForest(step + 1, -.22, .038), vForest(step + 1, -.19, .041), vForest(step, -.19, .041), edgeCurb, edgeCurb, laneSide, laneSide);
          forestSurface(paths, vForest(step, -.19, .041), vForest(step + 1, -.19, .041), vForest(step + 1, 0, .052), vForest(step, 0, .052), laneSide, laneSide, laneCrown, laneCrown);
          forestSurface(paths, vForest(step, 0, .052), vForest(step + 1, 0, .052), vForest(step + 1, .19, .041), vForest(step, .19, .041), laneCrown, laneCrown, laneSide, laneSide);
          forestSurface(paths, vForest(step, .19, .041), vForest(step + 1, .19, .041), vForest(step + 1, .22, .038), vForest(step, .22, .038), laneSide, laneSide, edgeCurb, edgeCurb);
          forestSurface(paths, vForest(step, .22, .038), vForest(step + 1, .22, .038), vForest(step + 1, w2, .008), vForest(step, w1, .008), edgeCurb, edgeCurb, edgeMoss, edgeMoss);
          forestSurface(paths, vForest(step, w1, .008), vForest(step + 1, w2, .008), vForest(step + 1, bank2, -.11), vForest(step, bank1, -.11), edgeMoss, edgeMoss, top, top);
          if (highlight) quad(highlight, vForest(step, -.14, .078), vForest(step + 1, -.14, .078), vForest(step + 1, .14, .078), vForest(step, .14, .078), new Color('#ffda78'));
        }
      } else {
        const v = (step: number, width: number, offset: number): V => {
          const t = step / 9;
          const x = lerp(a.wx, b.wx, t), z = lerp(a.wz, b.wz, t);
          const px = x + sideX * width, pz = z + sideZ * width;
          return [px, y(px, pz) + offset, pz];
        };
        for (let step = 0; step < 9; step++) {
          const w1 = .31 + .038 * Math.sin(step * 2.4 + a.index), w2 = .31 + .038 * Math.sin((step + 1) * 2.4 + a.index);
          if (frostLayout) {
            const ice = edgeShoulder.clone().multiplyScalar(.80 + .16 * hash(edgeSeed + step * 37));
            const seam = ice.clone().lerp(edgeRoad, .57);
            const snowLip = ice.clone().lerp(top, .51);
            quadGrad(paths, v(step, -w1, .025), v(step + 1, -w2, .025), v(step + 1, -.195, .025), v(step, -.195, .025), snowLip, snowLip, seam, ice);
            quadGrad(paths, v(step, -.195, .025), v(step + 1, -.195, .025), v(step + 1, .195, .025), v(step, .195, .025), seam, seam, seam, seam);
            quadGrad(paths, v(step, .195, .025), v(step + 1, .195, .025), v(step + 1, w2, .025), v(step, w1, .025), seam, ice, snowLip, snowLip);
          } else if (paverIsle) {
            quad(paths, v(step, -w1, .025), v(step + 1, -w2, .025), v(step + 1, w2, .025), v(step, w1, .025), edgeRoad);
            for (let lane = 0; lane < 3; lane++) {
              const offset = lane === 1 ? .48 : 0;
              const begin = Math.max(0, step - offset + .06), end = Math.min(9, step + 1 - offset - .06);
              const left = (lane - 1.5) * .19 + .008, right = left + .174;
              const shade = hash(edgeSeed + step * 31 + lane * 17);
              const brick = edgeShoulder.clone().lerp(edgeRoad, dragonIsle ? .04 + .19 * shade : .13 + .37 * shade);
              quad(paths, v(begin, left, .047), v(end, left, .047), v(end, right, .047), v(begin, right, .047), brick);
            }
          } else if (((themeId === 'future' || themeId === 'tet') && !canyonLandscape) || tetIsle) {
            // Dark asphalt lane with thin neon kerbs and a dashed centre line.
            const asphalt = edgeRoad.clone().multiplyScalar(.92 + .12 * hash(step + a.index));
            quad(paths, v(step, -w1, .025), v(step + 1, -w2, .025), v(step + 1, w2, .025), v(step, w1, .025), asphalt);
            for (const side of [-1, 1]) {
              const [l1, r1] = side < 0 ? [-(w1 - .025), -(w1 - .055)] : [w1 - .055, w1 - .025];
              const [l2, r2] = side < 0 ? [-(w2 - .025), -(w2 - .055)] : [w2 - .055, w2 - .025];
              quad(paths, v(step, l1, .04), v(step + 1, l2, .04), v(step + 1, r2, .04), v(step, r1, .04), edgeShoulder);
            }
            if (step % 2 === 0) quad(paths, v(step + .2, -.014, .04), v(step + .8, -.014, .04), v(step + .8, .014, .04), v(step + .2, .014, .04), edgeShoulder.clone().lerp(new Color('#ffffff'), .35));
          } else if (sandstoneIsle) {
            quad(paths, v(step, -w1, .025), v(step + 1, -w2, .025), v(step + 1, w2, .025), v(step, w1, .025),
              edgeRoad.clone().lerp(edgeShoulder, .28));
          } else if (canyonLandscape) {
            const flake = edgeShoulder.clone().multiplyScalar(.88 + .18 * hash(edgeSeed + step * 23));
            const pavement = edgeRoad.clone().lerp(edgeShoulder, .40);
            quadGrad(paths, v(step, -w1, .025), v(step + 1, -w2, .025), v(step + 1, -.155, .025), v(step, -.155, .025), flake, flake, pavement, pavement);
            quadGrad(paths, v(step, -.155, .025), v(step + 1, -.155, .025), v(step + 1, .155, .025), v(step, .155, .025), pavement, pavement, pavement, pavement);
            quadGrad(paths, v(step, .155, .025), v(step + 1, .155, .025), v(step + 1, w2, .025), v(step, w1, .025), pavement, pavement, flake, flake);
          } else quad(paths, v(step, -w1, .025), v(step + 1, -w2, .025), v(step + 1, w2, .025), v(step, w1, .025), edgeShoulder);
          if (!paverIsle && !sandstoneIsle && themeId !== 'future' && themeId !== 'tet') quad(paths, v(step, -.165, .034), v(step + 1, -.165, .034), v(step + 1, .165, .034), v(step, .165, .034), edgeRoad.clone().multiplyScalar(.84 + .15 * hash(step + a.index)));
          if (frostLayout && step === 3) {
            const chisel = edgeRoad.clone().lerp(edgeShoulder, .47);
            for (const side of [-1, 1]) {
              quad(paths, v(3.14, side * .17, .044), v(3.84, side * .17, .044),
                v(3.84, side * .21, .044), v(3.14, side * .21, .044), chisel);
            }
          }
          const edgeDepth = stoneBridge ? -.10 : -.38;
          quad(paths, v(step, w1, edgeDepth), v(step, w1, .018), v(step + 1, w2, .018), v(step + 1, w2, edgeDepth), rock);
          quad(paths, v(step + 1, -w2, edgeDepth), v(step + 1, -w2, .018), v(step, -w1, .018), v(step, -w1, edgeDepth), rock);
          if (highlight) quad(highlight, v(step, -.14, .086), v(step + 1, -.14, .086), v(step + 1, .14, .086), v(step, .14, .086), new Color('#ffda78'));
        }
      }
      const edgeYaw = Math.atan2(dx, dz);
      if (sandstoneIsle && (!bridge || stoneBridge)) {
        const rows = Math.max(2, Math.round(distance / .29));
        for (let row = 0; row < rows; row++) {
          const t = (row + .5) / rows;
          const lateral = (hash(edgeSeed + row * 25) - .5) * .08;
          const x = lerp(a.wx, b.wx, t) + sideX * lateral, z = lerp(a.wz, b.wz, t) + sideZ * lateral;
          const tint = edgeShoulder.clone().lerp(edgeRoad, .08 + .21 * hash(edgeSeed + row * 15));
          trailSlab(paths, [x, .074, z], .275, distance / rows * .55, edgeYaw + lateral * 2, tint, edgeSeed + row * 11, y);
        }
      }
      if (stoneBridge && canyonLandscape) {
        const drop = y(bridgeX, bridgeZ) - canyonLandscape.surfaceHeight(bridgeX, bridgeZ);
        const rise = Math.min(.76, drop * .71);
        const voussoirs = 10;
        const archPoint = (angle: number, side: number, inner: boolean): V => {
          const t = .5 + (inner ? .34 : .44) * Math.cos(angle);
          const x = lerp(a.wx, b.wx, t) + sideX * side * .31;
          const z = lerp(a.wz, b.wz, t) + sideZ * side * .31;
          const arch = -.13 - rise * (1 - Math.sin(angle));
          return [x, y(x, z) + arch - (inner ? .11 : 0), z];
        };
        const underside = ([x, , z]: V): V => [x, y(x, z) - .04, z];
        for (let block = 0; block < voussoirs; block++) {
          const start = (block + .027) / voussoirs * Math.PI, end = (block + .973) / voussoirs * Math.PI;
          const lintel = edgeShoulder.clone().lerp(rock, .22 + .29 * hash(edgeSeed + block));
          for (const side of [-1, 1]) {
            const from = archPoint(start, side, false), to = archPoint(end, side, false);
            quad(paths, from, to, archPoint(end, side, true), archPoint(start, side, true), lintel);
            quad(paths, from, to, underside(to), underside(from), rock);
          }
          quad(paths, archPoint(start, -1, true), archPoint(end, -1, true),
            archPoint(end, 1, true), archPoint(start, 1, true), lintel.clone().multiplyScalar(.74));
        }
        for (const t of [.08, .92]) {
          const x = lerp(a.wx, b.wx, t), z = lerp(a.wz, b.wz, t);
          const foot = Math.min(y(x, z) - rise - .24, canyonLandscape.surfaceHeight(x, z));
          const height = y(x, z) - foot;
          if (Number.isFinite(height)) stamp('box', x, foot + height * .46, z, .62, height, distance * .18, edgeYaw, rock);
        }
      } else if (canyonCrossing && canyonLandscape) {
        for (const t of [.21, .79]) {
          const x = lerp(a.wx, b.wx, t), z = lerp(a.wz, b.wz, t);
          const bottom = canyonLandscape.surfaceHeight(x, z);
          const height = y(x, z) - bottom;
          if (height > .22 && Number.isFinite(height)) {
            stamp('post', x, bottom + height * .47, z, .37, height, .33, edgeYaw, rock);
          }
        }
      }
      if (bridge && !stoneBridge) {
        // A short span of planks gives long routes visual rhythm without changing their cells.
        for (let j = 0; j < 6; j++) {
          const t = .27 + .092 * j, x = lerp(a.wx, b.wx, t), z = lerp(a.wz, b.wz, t);
          if (chibiForest && !iced) {
            const plankColor = wood.clone().lerp(shoulder, .48 + .12 * Math.sin(j + a.index));
            stampSmooth('pebble', x, y(x, z) + .064, z, .23, .024, .046, edgeYaw, plankColor);
            if (j === 0 || j === 5) for (const side of [-1, 1]) {
              const px = x + side * sideX * .265, pz = z + side * sideZ * .265;
              const py = y(px, pz);
              stampSmooth('roundTrunk', px, py + .105, pz, .058, .19, .058, edgeYaw, wood);
              stampSmooth('puff', px, py + .21, pz, .042, .038, .042, edgeYaw, shoulder.clone().lerp(cloth, .35));
            }
          } else if (canyonLandscape) {
            const bridgeWood = emberIsle ? new Color('#684529') : tetIsle ? new Color('#a8262a') : wood;
            const timber = bridgeWood.clone().lerp(tetIsle ? new Color('#c8433a') : paverIsle ? new Color('#bc945b') : shoulder, .49 + .26 * hash(a.index * 17 + j));
            stamp('box', x, y(x, z) + (paverIsle || sandstoneIsle ? .068 : .055), z, .56 + hash(j * 11 + a.index) * .038,
              sandstoneIsle ? .062 : .047, paverIsle || sandstoneIsle ? .118 : .100, edgeYaw, timber);
            for (const side of [-1, 1]) {
              const px = x + side * sideX * .22, pz = z + side * sideZ * .22;
              stamp('box', px, y(px, pz) + (paverIsle ? .093 : .082), pz, .023, .02, .023, edgeYaw, bridgeWood);
              if (j === 0 || j === 5) {
                stamp('post', px + side * sideX * .07, y(px, pz) + (sandstoneIsle ? .13 : .087), pz + side * sideZ * .07,
                  .079, sandstoneIsle ? .27 : .19, .078, edgeYaw, bridgeWood);
              }
            }
          } else {
            stamp('box', x, y(x, z) + .041, z, .42, .028, .09, edgeYaw,
              themeId === 'frost' ? shoulder.clone().lerp(jewel, hash(j) * .45)
                : wood.clone().lerp(shoulder, .54 + .14 * hash(a.index + j)));
            if (j === 0 || j === 5) for (const side of [-1, 1]) {
              const px = x + side * sideX * .265, pz = z + side * sideZ * .265;
              stamp('post', px, y(px, pz) + .103, pz, .047, .20, .047, edgeYaw, wood);
            }
          }
        }
        if (sandstoneIsle) for (const side of [-1, 1]) {
          const ropePoint = (step: number, top: boolean): V => {
            const t = .27 + .46 * step / 8;
            const x = lerp(a.wx, b.wx, t) + sideX * side * .29, z = lerp(a.wz, b.wz, t) + sideZ * side * .29;
            return [x, y(x, z) + .25 - .055 * Math.sin(step / 8 * Math.PI) + (top ? .014 : -.014), z];
          };
          for (let i = 0; i < 8; i++) {
            quad(paths, ropePoint(i, true), ropePoint(i + 1, true), ropePoint(i + 1, false), ropePoint(i, false), wood);
          }
        }
      } else if (!paverIsle && !sandstoneIsle && distance > .88 && hash(edgeSeed + 13) > .20) {
        const fraction = .37 + .25 * hash(edgeSeed + 23);
        const lateral = (hash(edgeSeed + 29) - .5) * .17;
        const x = lerp(a.wx, b.wx, fraction) + sideX * lateral;
        const z = lerp(a.wz, b.wz, fraction) + sideZ * lateral;
        const stone = paveColor.clone().multiplyScalar(.79 + .30 * hash(edgeSeed + 41));
        const yaw = edgeYaw + (hash(edgeSeed + 58) - .5) * .79;
        trailSlab(paths, [x, .067, z], .13 + .11 * hash(edgeSeed + 9), .12 + .13 * hash(edgeSeed + 47), yaw, stone, edgeSeed, y);
      }
      if (highlight) byId.set(edge.id, highlight);
    }
    const xs = [...nodes.values()].map((p) => p.wx), zs = [...nodes.values()].map((p) => p.wz);
    const mx = (Math.min(...xs) + Math.max(...xs)) / 2, mz = (Math.min(...zs) + Math.max(...zs)) / 2;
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
    if (themeId !== 'canyon' && positions.length >= 25) {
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
    for (const site of canyonLandscape ? [] : trialSites) {
      const [x,base,z] = site.point, width = site.scale * 2.80;
      stamp('post', x, base-.43, z, width, .84, width, .48, rock);
      stamp('post', x, base-.075, z, width * .98, .15, width * .98, .48, top);
    }
    if (Landmark) {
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
    if ((themeId === 'forest' || themeId === 'frost') && !canyonLandscape) {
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
        const bounds = computeForestIslandBounds(board, spacing);
        const waterfalls = computeForestWaterfalls(bounds);
        const boardClear = createBoardClearance(board, spacing);
        const { islandWide, islandTall } = bounds;
        const meadowY = (px: number, pz: number) => {
          const trackGap = boardClear(px, pz);
          const baseHeight = forestMeadowElevation(px, pz, bounds, y, () => trackGap, waterfalls, startHouse);
          if (!richValley || (startHouse && Math.hypot(px - startHouse.position[0], pz - startHouse.position[2]) < 1.35)) {
            return baseHeight;
          }
          return richValleyMeadowHeight(px, pz, baseHeight, trackGap, waterfalls);
        };

        // Continuous rolling meadow island from center out to overhanging grass lip & sculpted dark rocky cliffs.
        const meadowRadii = richValley
          ? Array.from({ length: 29 }, (_, i) => i * 1.04 / 28)
          : [0, 0.16, 0.34, 0.52, 0.70, 0.86, 0.98, 1.04];
        const steps = richValley ? 80 : 64;
        const sunlitGrass = top.clone().lerp(shoulder, .26);
        const shadedMeadow = new Color('#4e7839');
        const rimGrass = foliage.clone().lerp(top, .52);

        const meadowRings = meadowRadii.map((r) =>
          Array.from({ length: steps }, (_, j): { pos: V; color: Color } => {
            const a = j * TAU / steps;
            const mod = forestIslandOrganic(a);
            const px = mx + Math.cos(a) * r * islandWide * mod;
            const pz = mz + Math.sin(a) * r * islandTall * mod;
            const py = meadowY(px, pz);
            const baseTint = r > 0.96 ? rimGrass : py > 0.14 ? sunlitGrass : top.clone().lerp(sunlitGrass, Math.max(0, (py + 0.2) * 0.8));
            const tint = richValley
              ? baseTint.clone().lerp(shadedMeadow, .19 + .15 * Math.sin(px * 1.33 + Math.sin(pz * 1.6)) * Math.cos(pz * 1.08))
              : baseTint;
            return { pos: [px, py, pz], color: tint };
          }),
        );

        for (let l = 0; l < meadowRings.length - 1; l++) {
          for (let j = 0; j < steps; j++) {
            const k = (j + 1) % steps;
            const a0 = meadowRings[l][j], a1 = meadowRings[l][k];
            const b0 = meadowRings[l + 1][j], b1 = meadowRings[l + 1][k];
            forestSurface(ground, a0.pos, b0.pos, b1.pos, a1.pos, a0.color, b0.color, b1.color, a1.color);
          }
        }

        // Overhanging meadow grass lip + deep multi-tiered dark craggy cliffs tapering downward.
        const rimRing = meadowRings[meadowRings.length - 1];
        if (richValley) {
          cliffs = buildValleyCliff(rimRing, bounds, waterfalls);
        } else {
          const cliffLip = foliage.clone().lerp(top, .22);
          const cliffTopRock = rock.clone().lerp(foliage, .20);
          const cliffDeepRock = rock.clone().multiplyScalar(.64);
          const cliffBaseRock = rock.clone().multiplyScalar(.48);
          const cliffTiers = [
            { r: 1.075, yOff: -.14, color: cliffLip, rockiness: 0.08, fixedY: false },
            { r: 1.035, yOff: -.42, color: cliffTopRock, rockiness: 0.35, fixedY: false },
            { r: 0.93, yOff: -1.24, color: rock, rockiness: 0.72, fixedY: true },
            { r: 0.70, yOff: -1.78, color: cliffDeepRock, rockiness: 0.86, fixedY: true },
            { r: 0.36, yOff: -2.18, color: cliffBaseRock, rockiness: 0.55, fixedY: true },
            { r: 0, yOff: -2.35, color: cliffBaseRock.clone().multiplyScalar(.82), rockiness: 0, fixedY: true },
          ] as const;
          let prevRing = rimRing;
          for (const tier of cliffTiers) {
            const nextRing = Array.from({ length: steps }, (_, j): { pos: V; color: Color } => {
              const a = j * TAU / steps;
              const mod = forestCliffMod(a, tier.rockiness);
              const px = mx + Math.cos(a) * tier.r * islandWide * mod;
              const pz = mz + Math.sin(a) * tier.r * islandTall * mod;
              const py = tier.fixedY ? tier.yOff : rimRing[j].pos[1] + tier.yOff;
              return { pos: [px, py, pz], color: tier.color };
            });
            for (let j = 0; j < steps; j++) {
              const k = (j + 1) % steps;
              const a0 = prevRing[j], a1 = prevRing[k];
              const b0 = nextRing[j], b1 = nextRing[k];
              quadGrad(ground, a0.pos, b0.pos, b1.pos, a1.pos, a0.color, b0.color, b1.color, a1.color);
            }
            prevRing = nextRing;
          }
        }

        // Winding turquoise river + two camera-facing cliffside waterfalls with frothy foam splashes.
        const poolX = waterfalls[0].poolX, poolZ = waterfalls[0].poolZ;
        if (richValley) {
          shadeValleyWater(waterfalls, (a, b, c, d, ca, cb, cc, cd) => quadGrad(water, a, b, c, d, ca, cb, cc, cd));
        } else {
          const poolSteps = 40;
          const poolRings = [
            { r: 0, h: FOREST_RIVER_Y + .01, color: cascadeTint },
            { r: .52, h: FOREST_RIVER_Y + .01, color: cascadeTint.clone().lerp(foam, .18) },
            { r: .84, h: FOREST_RIVER_Y, color: cascadeTint.clone().lerp(foam, .45) },
            { r: 1.02, h: FOREST_RIVER_Y - .02, color: foam.clone().lerp(cascadeTint, .34) },
          ].map(({ r, h, color }) => ({
            color,
            pts: Array.from({ length: poolSteps }, (_, j): V => {
              const a = j * TAU / poolSteps;
              const org = 1 + .16 * Math.sin(a * 2 + .9) + .09 * Math.cos(a * 4 - 1.5);
              return [poolX + Math.cos(a) * r * 1.15 * org, h, poolZ + Math.sin(a) * r * 0.95 * org];
            }),
          }));
          poolRings.slice(1).forEach(({ color, pts }, l) => {
            const prev = poolRings[l];
            for (let j = 0; j < poolSteps; j++) {
              const k = (j + 1) % poolSteps;
              quadGrad(water, prev.pts[j], pts[j], pts[k], prev.pts[k], prev.color, color, color, prev.color);
            }
          });

          for (const wf of waterfalls) {
            const { rimX, rimZ, ux, uz, sx, sz, baseY } = wf;
            const fallSegments = 10;
            for (let seg = 0; seg < fallSegments; seg++) {
              const t0 = .15 + (seg / fallSegments) * .85;
              const t1 = .15 + ((seg + 1) / fallSegments) * .85;
              const [cx0, cz0] = sampleRiverCenter(wf, t0);
              const [cx1, cz1] = sampleRiverCenter(wf, t1);
              const halfW0 = .28 + t0 * .16, halfW1 = .28 + t1 * .16;
              for (const strip of [-2, -1, 0, 1]) {
                const a = strip * .5, b = (strip + 1) * .5;
                const col = strip === -2 || strip === 1 ? foam : cascadeTint.clone().lerp(foam, .25);
                quad(
                  water,
                  [cx0 + sx * halfW0 * a, FOREST_RIVER_Y, cz0 + sz * halfW0 * a],
                  [cx1 + sx * halfW1 * a, FOREST_RIVER_Y - .01, cz1 + sz * halfW1 * a],
                  [cx1 + sx * halfW1 * b, FOREST_RIVER_Y - .01, cz1 + sz * halfW1 * b],
                  [cx0 + sx * halfW0 * b, FOREST_RIVER_Y, cz0 + sz * halfW0 * b],
                  col,
                );
              }
            }
            // Waterfall lip & vertical drop over cliff edge
            const lipOut = .26;
            for (const strip of [-2, -1, 0, 1]) {
              const a = strip * .5, b = (strip + 1) * .5;
              const halfW = .42;
              const c = strip === -2 || strip === 1 ? foam : cascadeTint.clone().lerp(foam, .32);
              const x0a = rimX + sx * halfW * a, z0a = rimZ + sz * halfW * a;
              const x0b = rimX + sx * halfW * b, z0b = rimZ + sz * halfW * b;
              const x1a = rimX + ux * lipOut + sx * halfW * a, z1a = rimZ + uz * lipOut + sz * halfW * a;
              const x1b = rimX + ux * lipOut + sx * halfW * b, z1b = rimZ + uz * lipOut + sz * halfW * b;
              const x2a = rimX + ux * (lipOut + .18) + sx * halfW * 1.2 * a, z2a = rimZ + uz * (lipOut + .18) + sz * halfW * 1.2 * a;
              const x2b = rimX + ux * (lipOut + .18) + sx * halfW * 1.2 * b, z2b = rimZ + uz * (lipOut + .18) + sz * halfW * 1.2 * b;
              quad(water, [x0a, FOREST_RIVER_Y - .01, z0a], [x1a, FOREST_RIVER_Y - .12, z1a], [x1b, FOREST_RIVER_Y - .12, z1b], [x0b, FOREST_RIVER_Y - .01, z0b], foam);
              quad(water, [x1a, FOREST_RIVER_Y - .12, z1a], [x2a, baseY, z2a], [x2b, baseY, z2b], [x1b, FOREST_RIVER_Y - .12, z1b], c);
              quad(water, [x2a, baseY, z2a], [x2a + ux * .32, baseY - .04, z2a + uz * .32], [x2b + ux * .32, baseY - .04, z2b + uz * .32], [x2b, baseY, z2b], foam);
            }
          }
        }

        const isClearOfReserved = (px: number, pz: number, radius = .85) =>
          reservedSpots.every((spot) => Math.hypot(px - spot.x, pz - spot.z) >= spot.r + radius * .6);
        const nearWaterfall = (px: number, pz: number) =>
          Math.hypot(px - poolX, pz - poolZ) < 1.35
          || waterfalls.some((wf) => {
            if (Math.hypot(px - wf.rimX, pz - wf.rimZ) < 1.25) return true;
            for (let s = 1; s <= 5; s++) {
              const [rx, rz] = sampleRiverCenter(wf, s / 5);
              if (Math.hypot(px - rx, pz - rz) < .75) return true;
            }
            return false;
          });

        // Static dense background pine groves, bushes, rocks, cliffside wooden fences & cozy village sheds.
        for (let i = 0; i < 126; i++) {
          const a = hash(i * 7 + 90) * TAU, r = .58 + .41 * hash(i * 23);
          const org = forestIslandOrganic(a);
          const x = mx + islandWide * r * org * Math.cos(a), z = mz + islandTall * r * org * Math.sin(a);
          if (clearance(x, z) < 1.05 || !isClearOfReserved(x, z, .78) || nearWaterfall(x, z)) continue;
          const growth = .52 + hash(i * 9) * .68;
          const base = meadowY(x, z);
          if (i % 7 < 3 && !richValley) {
            // Static pine tree complement (swaying hero trees are rendered in ForestLivingWorld)
            const gold = i % 14 === 0;
            const c1 = gold ? new Color('#b8892d') : foliage.clone().lerp(new Color('#2c5f32'), .35);
            const c2 = gold ? new Color('#d6aa3e') : foliage.clone().lerp(top, .35);
            const c3 = gold ? new Color('#edd061') : top.clone().lerp(jewel, .25);
            stampSmooth('roundTrunk', x, base + growth * .16, z, .11 * growth, growth * .34, .11 * growth, a, wood);
            stampSmooth('pine', x, base + growth * .42, z, growth * .34, growth * .40, growth * .34, a, c1);
            stampSmooth('pine', x, base + growth * .64, z, growth * .26, growth * .34, growth * .26, a + .5, c2);
            stampSmooth('pine', x, base + growth * .82, z, growth * .18, growth * .26, growth * .18, a + 1.1, c3);
          } else if (i % 7 < 5) {
            // Low rounded meadow bushes & wildflower tufts
            stampSmooth('puff', x, base + .08 * growth, z, .22 * growth, .16 * growth, .22 * growth, a, foliage.clone().lerp(top, .3));
            stampSmooth('puff', x + .12 * growth, base + .06 * growth, z - .08 * growth, .14 * growth, .11 * growth, .14 * growth, a + .7, sunlitGrass);
            if (i % 2 === 0) {
              const flower = i % 4 === 0 ? new Color('#ffe49b') : new Color('#ffb7c5');
              stampSmooth('puff', x, base + .18 * growth, z, .055 * growth, .05 * growth, .055 * growth, a, flower);
            }
          } else {
            // Smooth meadow boulders
            stampSmooth('pebble', x, base + .07 * growth, z, .18 * growth, .12 * growth, .16 * growth, a, rock.clone().lerp(shoulder, .38));
            stampSmooth('pebble', x - .11 * growth, base + .04 * growth, z + .09 * growth, .11 * growth, .075 * growth, .10 * growth, a + .6, rock.clone().lerp(top, .25));
          }
        }

        if (richValley) {
          const grassColors = [new Color('#527636'), new Color('#76a344'), new Color('#adc66b')];
          for (let index = 0; index < 210; index++) {
            const angle = hash(index * 27 + 31) * TAU;
            const radius = Math.sqrt(hash(index * 35 + 8)) * .96 * forestIslandOrganic(angle);
            const x = mx + Math.cos(angle) * radius * islandWide;
            const z = mz + Math.sin(angle) * radius * islandTall;
            if (clearance(x, z) < .69 || !isClearOfReserved(x, z, .27) || nearWaterfall(x, z)) continue;
            const height = meadowY(x, z);
            if (height < FOREST_RIVER_Y + .13) continue;
            const tuft = .74 + hash(index * 9 + 15) * .76;
            for (let blade = 0; blade < grassColors.length; blade++) {
              const offset = (blade - 1) * .054 * tuft;
              const size = (.081 + hash(index * 19 + blade) * .068) * tuft;
              stamp('cone', x + Math.cos(angle) * offset, height + size * .38, z + Math.sin(angle) * offset,
                .03 * tuft, size, .021 * tuft, angle, grassColors[blade], offset * 6.5);
            }
          }
        }

        // Cozy wooden cliffside fences along open meadow rims
        for (let f = 0; f < 14; f++) {
          const theta = f * TAU / 14 + .18;
          const org = forestIslandOrganic(theta) * .97;
          const fx = mx + Math.cos(theta) * islandWide * org;
          const fz = mz + Math.sin(theta) * islandTall * org;
          if (clearance(fx, fz) < 1.15 || !isClearOfReserved(fx, fz, .8) || nearWaterfall(fx, fz)) continue;
          const fy = meadowY(fx, fz);
          const tangentYaw = Math.atan2(-Math.sin(theta) * islandTall, Math.cos(theta) * islandWide);
          const fenceWood = wood.clone().lerp(shoulder, .28);
          for (const offset of [-.28, 0, .28]) {
            const px = fx + Math.sin(tangentYaw) * offset;
            const pz = fz + Math.cos(tangentYaw) * offset;
            stamp('box', px, fy + .09, pz, .048, .22, .048, tangentYaw, fenceWood);
          }
          stamp('box', fx, fy + .14, fz, .032, .04, .64, tangentYaw, fenceWood.clone().lerp(shoulder, .2));
          stamp('box', fx, fy + .07, fz, .032, .035, .64, tangentYaw, fenceWood);
        }

        // Secondary cozy village cottages/sheds in open outer meadow clearings
        const villageSpots = [
          { theta: 0.42, r: 0.78 },
          { theta: -2.25, r: 0.80 },
        ];
        for (const spot of villageSpots) {
          const org = forestIslandOrganic(spot.theta);
          const vx = mx + Math.cos(spot.theta) * islandWide * spot.r * org;
          const vz = mz + Math.sin(spot.theta) * islandTall * spot.r * org;
          if (clearance(vx, vz) < 1.45 || !isClearOfReserved(vx, vz, 1.15) || nearWaterfall(vx, vz)) continue;
          const vy = meadowY(vx, vz);
          const vyaw = spot.theta + Math.PI * .7;
          stamp('box', vx, vy + .14, vz, .48, .28, .38, vyaw, new Color('#ebd8b6'));
          stamp('box', vx, vy + .34, vz, .56, .16, .46, vyaw, new Color('#cc693d'));
          stamp('box', vx + .26, vy + .10, vz + .12, .16, .14, .18, vyaw, wood.clone().lerp(shoulder, .25));
        }

        const shrine = landmarks[0];
        if (!richValley && shrine && isClearOfReserved(shrine.x, shrine.z, 1.05) && !nearWaterfall(shrine.x, shrine.z)) {
          const { x, z } = shrine;
          const sy = meadowY(x, z);
          // Cozy village gazebo / stone well shrine in open clearing
          stampSmooth('cap', x, sy + .06, z, .72, .16, .62, .32, rock);
          stampSmooth('cap', x, sy + .18, z, .62, .11, .52, .32, shoulder.clone().lerp(rock, .35));
          for (const dx of [-.34, .34]) for (const dz of [-.26, .26]) {
            stampSmooth('pebble', x + dx * 1.28, sy + .08, z + dz * 1.28, .12, .075, .10, dx + dz, rock.clone().lerp(top, .25));
            stampSmooth('roundTrunk', x + dx, sy + .42, z + dz, .095, .48, .095, .32, wood);
          }
          stampSmooth('cap', x, sy + .68, z, .66, .10, .56, .32, wood.clone().lerp(shoulder, .3));
          stampSmooth('dome', x, sy + .72, z, .56, .34, .46, .32, new Color('#cc693d'));
          stampSmooth('puff', x, sy + 1.08, z, .085, .085, .085, .32, jewel);
        }
      } else if (frostLayout) {
        buildFrozenLake(water, ground, frostLayout, createBoardClearance(board, spacing));
      } else if (themeId === 'frost') {
        const wide = (Math.max(...xs) - Math.min(...xs)) / 2;
        const tall = (Math.max(...zs) - Math.min(...zs)) / 2;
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
      }
    }
    brush.dispose();
    return {
      eruptionVent,
      landmark,
      land: meshData(ground, chibiForest),
      cliffs,
      roads: meshData(paths, chibiForest),
      stairs: stoneSteps.xyz.length ? meshData(stoneSteps) : undefined,
      streams: meshData(water, chibiForest),
      scenery: meshData(decoration, chibiForest),
      roadById: new Map([...byId].map(([id, b]) => [id, meshData(b, chibiForest)])),
    };
  }, [board, spacing, palette, skinPrimary, skinAccent, themeId, trialSites, passageId, richValley, placements, highlightRoutes, frostLayout, canyonLandscape, Landmark]);
  useLayoutEffect(() => {
    if (!atmosphereVent) return;
    atmosphereVent.current = eruptionVent;
    return () => { atmosphereVent.current = null; };
  }, [atmosphereVent, eruptionVent]);
  useEffect(() => () => { land.dispose(); cliffs?.dispose(); roads.dispose(); stairs?.dispose(); streams.dispose(); scenery.dispose(); roadById.forEach((g) => g.dispose()); }, [land, cliffs, roads, stairs, streams, scenery, roadById]);
  return <>
    {Landmark && landmark && <Landmark position={landmark.point} scale={landmark.size} />}
    {frostLayout && <FrostCitadel position={frostLayout.citadel.position} scale={frostLayout.citadel.scale} yaw={frostLayout.citadel.yaw} />}
    {trialSites.length > 0 && <JourneyTrials sites={trialSites} />}
    {canyonLandscape && <CanyonIsland landscape={canyonLandscape} animate={animateWaterfalls} />}
    {!canyonLandscape && <mesh geometry={streams} name={frostLayout ? 'frost-lake' : richValley && themeId === 'forest' ? 'valley-high-water' : undefined}><meshBasicMaterial vertexColors side={DoubleSide} /></mesh>}
    <mesh geometry={land} name={frostLayout ? 'frost-cliffs' : undefined} castShadow receiveShadow><meshStandardMaterial vertexColors side={DoubleSide} roughness={.96} /></mesh>
    {cliffs && <mesh name="valley-high-cliffs" geometry={cliffs} castShadow receiveShadow><meshStandardMaterial vertexColors roughness={.98} /></mesh>}
    <mesh name="board-trail" geometry={roads} castShadow receiveShadow><meshStandardMaterial vertexColors side={DoubleSide} roughness={.91} /></mesh>
    {stairs && <mesh name="canyon-stairs" geometry={stairs} castShadow receiveShadow><meshStandardMaterial vertexColors side={DoubleSide} roughness={.91} /></mesh>}
    <mesh geometry={scenery} castShadow receiveShadow><meshStandardMaterial vertexColors side={DoubleSide} roughness={.86} /></mesh>
    {activeEdges.map(({ id, color }) => <mesh key={id} geometry={roadById.get(id)}><meshBasicMaterial color={color} toneMapped={false} side={DoubleSide} /></mesh>)}
  </>;
});

export function finishGateFoundation(x: number, y: number, z: number, landscape?: CanyonLandscape) {
  if (landscape?.style !== 'ember' && landscape?.style !== 'dragon') return 0;
  const footprint = landscape.style === 'dragon' ? [[0, 0], [-.54, 0], [.54, 0], [0, -.54], [0, .54]] : [[0, 0]];
  const ground = Math.min(...footprint.map(([dx, dz]) => landscape.surfaceHeight(x + dx, z + dz)).filter(Number.isFinite));
  return Number.isFinite(ground) ? Math.max(0, y - ground + .07) : 0;
}

export function FinishGate({ tint, foundation = 0 }: { tint: string; foundation?: number }) {
  return <group rotation={[0, Math.PI / 5, 0]}>
    {foundation > 0 && <mesh name="ember-finish-foundation" position={[0, -foundation / 2 - .009, -.13]} castShadow receiveShadow>
      <cylinderGeometry args={[.56, .65, foundation, 8]} />
      <meshStandardMaterial color="#4b373b" roughness={.94} flatShading />
    </mesh>}
    {[-.36, .36].map((x) => <group key={x} position={[x, 0, -.23]}>
      <mesh position={[0, .245, 0]}><boxGeometry args={[.14, .49, .17]} /><meshStandardMaterial color={tint} roughness={.88} /></mesh>
      <mesh position={[0, .52, 0]}><coneGeometry args={[.13, .16, 4]} /><meshStandardMaterial color="#f0c976" /></mesh>
    </group>)}
    <mesh position={[0, .45, -.23]}><boxGeometry args={[.75, .13, .16]} /><meshStandardMaterial color={tint} roughness={.87} /></mesh>
  </group>;
}
