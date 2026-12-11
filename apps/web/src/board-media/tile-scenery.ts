import type { Board, JourneyMap } from '@dice-rush/shared-types';
import type { ThemeId } from './style-catalog';

export const EFFECT_TILE_KINDS = ['TRAP', 'BOOST', 'COIN', 'MYSTERY'] as const;
export type EffectTileKind = (typeof EFFECT_TILE_KINDS)[number];

export function trapSceneForTheme(themeId: ThemeId): 'vortex' | 'avalanche' | 'magma' {
  if (themeId === 'frost') return 'avalanche';
  if (themeId === 'ember') return 'magma';
  return 'vortex';
}

export function isEffectTileKind(tile: string): tile is EffectTileKind {
  return tile === 'TRAP' || tile === 'BOOST' || tile === 'COIN' || tile === 'MYSTERY';
}

export type TileSceneryPalette = {
  pad: string;
  padRim: string;
  TRAP: { primary: string; spike: string; core: string; emissive: string; emissiveIntensity: number };
  BOOST: { primary: string; streak: string; highlight: string; emissive: string; emissiveIntensity: number };
  COIN: { gold: string; rim: string; base: string; emissive: string; emissiveIntensity: number };
  MYSTERY: { crystal: string; halo: string; core: string; emissive: string; emissiveIntensity: number };
};

const sharedBoost = { primary: '#1dcbb9', streak: '#76faea', highlight: '#dcfff9', emissive: '#34ecd7', emissiveIntensity: 0.36 };
const sharedCoin = { gold: '#ffd44d', rim: '#de911d', base: '#6ca354', emissive: '#ffbd2e', emissiveIntensity: 0.22 };
const sharedMystery = { crystal: '#a770f7', halo: '#e4c9ff', core: '#f6ebff', emissive: '#9355f2', emissiveIntensity: 0.45 };
const sharedTrap = { primary: '#d93829', spike: '#ff6d2b', core: '#ffc345', emissive: '#ff491c', emissiveIntensity: 0.56 };

export const tileSceneryPalettes: Record<ThemeId, TileSceneryPalette> = {
  forest: {
    pad: '#69a544',
    padRim: '#99cb5d',
    TRAP: { primary: '#d63327', spike: '#ff6b26', core: '#ffc447', emissive: '#ff481a', emissiveIntensity: 0.60 },
    BOOST: sharedBoost,
    COIN: { ...sharedCoin, base: '#6ca749' },
    MYSTERY: sharedMystery,
  },
  frost: {
    pad: '#4f7ea3',
    padRim: '#9ed5ec',
    TRAP: { primary: '#d93d4a', spike: '#ff7052', core: '#ffd066', emissive: '#ff5247', emissiveIntensity: 0.52 },
    BOOST: { primary: '#26d2c9', streak: '#8efcf1', highlight: '#ebfffd', emissive: '#45f0e2', emissiveIntensity: 0.38 },
    COIN: { ...sharedCoin, base: '#79b2cf' },
    MYSTERY: { ...sharedMystery, crystal: '#9e7eff', halo: '#ead9ff' },
  },
  canyon: {
    pad: '#8c5c3e',
    padRim: '#d7a86e',
    TRAP: { primary: '#c72c24', spike: '#ff5e28', core: '#ffd257', emissive: '#ff441c', emissiveIntensity: 0.54 },
    BOOST: sharedBoost,
    COIN: { ...sharedCoin, base: '#b0824b' },
    MYSTERY: sharedMystery,
  },
  ember: {
    pad: '#4a353f',
    padRim: '#9a5a4e',
    TRAP: { primary: '#ff3424', spike: '#ff8a2b', core: '#ffe26a', emissive: '#ff511f', emissiveIntensity: 0.62 },
    BOOST: { ...sharedBoost, emissiveIntensity: 0.44 },
    COIN: { ...sharedCoin, base: '#6f4852' },
    MYSTERY: { ...sharedMystery, emissiveIntensity: 0.52 },
  },
  dragon: {
    pad: '#346358',
    padRim: '#6bc4a2',
    TRAP: sharedTrap,
    BOOST: sharedBoost,
    COIN: { ...sharedCoin, base: '#4b8f78' },
    MYSTERY: sharedMystery,
  },
  future: {
    pad: '#313d69',
    padRim: '#66d7eb',
    TRAP: { ...sharedTrap, emissiveIntensity: 0.62 },
    BOOST: { ...sharedBoost, emissiveIntensity: 0.48 },
    COIN: { ...sharedCoin, base: '#495a8f' },
    MYSTERY: { ...sharedMystery, emissiveIntensity: 0.54 },
  },
  journey: {
    pad: '#5a6e59',
    padRim: '#c5a56d',
    TRAP: sharedTrap,
    BOOST: sharedBoost,
    COIN: { ...sharedCoin, base: '#6d835d' },
    MYSTERY: sharedMystery,
  },
  dino: {
    pad: '#7a6a45',
    padRim: '#e2c27a',
    TRAP: sharedTrap,
    BOOST: sharedBoost,
    COIN: { ...sharedCoin, base: '#8f7a4c' },
    MYSTERY: sharedMystery,
  },
  tet: {
    pad: '#7a4146',
    padRim: '#e09a64',
    TRAP: { primary: '#c92328', spike: '#ff6629', core: '#ffdc66', emissive: '#ff4721', emissiveIntensity: 0.56 },
    BOOST: sharedBoost,
    COIN: { ...sharedCoin, base: '#9e5c52' },
    MYSTERY: sharedMystery,
  },
};

// Preferred back shoulder, mirrored onto another shoulder when edges crowd this corner.
export const TILE_SCENERY_ANCHOR = [0.35, 0.44] as const;
// Front corner (-X, -Z) facing the camera for compact fallback icon badges.
export const TILE_SIGN_CORNER_OFFSET = [-0.28, -0.36] as const;

export const CAMERA_FACING_YAW = Math.atan2(-11.6, -14.8);

export type TileSceneryPlacement = {
  id: string;
  kind: EffectTileKind;
  position: [number, number, number];
  yaw: number;
  seed: number;
  scale: number;
  radius: number;
  journeyMap?: JourneyMap;
};

// Sample surface height at the back-shoulder anchor so props sit flush on sloped ground.
export const TILE_SCENERY_SURFACE_OFFSET = 0.018;

const modelRadius: Record<EffectTileKind, number> = { TRAP: .25, BOOST: .25, COIN: .24, MYSTERY: .24 };
const laneClearance = .245;
const pawnAndBranchClearance = .45;
type Footprint = { x: number; z: number; radius: number };
type BoardPoint = { x: number; z: number };

function distanceToEdge(point: BoardPoint, a: BoardPoint, b: BoardPoint) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(point.x - a.x - t * dx, point.z - a.z - t * dz);
}

export function resolveEffectTileScenery(
  board: Board,
  spacing: number,
  lift: (x: number, z: number) => number,
  passageId?: string,
): TileSceneryPlacement[] {
  const nodes = new Map(board.nodes.map((node) => [node.id, { ...node, x: node.x * spacing, z: node.y * spacing }]));
  const outgoing = new Map<string, Board['edges'][number]>();
  const segments = board.edges.flatMap((edge) => {
    if ((outgoing.get(edge.from)?.priority ?? Infinity) > edge.priority) outgoing.set(edge.from, edge);
    const a = nodes.get(edge.from), b = nodes.get(edge.to);
    return a && b ? [[a, b] as const] : [];
  });
  const occupied: Footprint[] = Array.from(nodes.values(), (node) => ({
    x: node.x, z: node.z, radius: node.id === passageId ? .64 : pawnAndBranchClearance,
  }));
  for (const node of nodes.values()) {
    if (isEffectTileKind(node.tile) || node.dicePickup) {
      occupied.push({ x: node.x + TILE_SIGN_CORNER_OFFSET[0], z: node.z + TILE_SIGN_CORNER_OFFSET[1], radius: .24 });
    }
  }
  const preferredHeading = Math.atan2(TILE_SCENERY_ANCHOR[1], TILE_SCENERY_ANCHOR[0]);
  const shoulders = [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, 6].map((turn) => preferredHeading + turn * Math.PI / 6);
  const placements: TileSceneryPlacement[] = [];

  for (let index = 0; index < board.nodes.length; index++) {
    const node = board.nodes[index];
    if (node.id === board.startNodeId || node.id === board.finishNodeId || node.id === passageId) continue;
    if (!isEffectTileKind(node.tile)) continue;

    const wx = node.x * spacing, wz = node.y * spacing;
    let chosen: (Footprint & { scale: number }) | undefined;
    for (const scale of [1, .82, .68]) {
      const radius = modelRadius[node.tile] * scale;
      for (const heading of shoulders) {
        for (const reach of [.52 * spacing, .58 * spacing, .46 * spacing]) {
          const point = { x: wx + Math.cos(heading) * reach, z: wz + Math.sin(heading) * reach };
          const hitsScenery = occupied.some((other) => Math.hypot(point.x - other.x, point.z - other.z) < radius + other.radius);
          if (hitsScenery || segments.some(([a, b]) => distanceToEdge(point, a, b) < laneClearance + radius)) continue;
          chosen = { ...point, scale, radius };
          break;
        }
        if (chosen) break;
      }
      if (chosen) break;
    }
    // Keep the node's fallback icon when every legal shoulder is crowded.
    if (!chosen) continue;
    occupied.push({ ...chosen, radius: chosen.radius + .07 });

    let yaw = CAMERA_FACING_YAW;
    if (node.tile === 'BOOST') {
      const edge = outgoing.get(node.id);
      const next = edge && nodes.get(edge.to);
      if (next) {
        yaw = Math.atan2(next.x - wx, next.z - wz);
      } else {
        yaw = Math.PI / 4;
      }
    } else if (node.tile === 'COIN') {
      yaw = CAMERA_FACING_YAW + ((index % 3) - 1) * 0.16;
    }

    placements.push({
      id: node.id,
      kind: node.tile,
      position: [chosen.x, lift(chosen.x, chosen.z) + TILE_SCENERY_SURFACE_OFFSET, chosen.z],
      yaw,
      seed: index * 1.37,
      scale: chosen.scale,
      radius: chosen.radius,
      journeyMap: node.journeyMap,
    });
  }

  return placements;
}
