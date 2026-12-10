import type { Board } from '@dice-rush/shared-types';
import { resolveStartHousePlacement } from './StartHouseLandmark';

const TAU = Math.PI * 2;
export const FOREST_RIVER_Y = -0.44;
const hash = (n: number) => {
  const v = Math.sin(n * 12.9898 + 2.19) * 43758.5453;
  return v - Math.floor(v);
};

export type IslandBounds = {
  mx: number;
  mz: number;
  wide: number;
  tall: number;
  islandWide: number;
  islandTall: number;
};

export type WaterfallStream = {
  theta: number;
  poolX: number;
  poolZ: number;
  rimX: number;
  rimZ: number;
  ux: number;
  uz: number;
  sx: number;
  sz: number;
  baseY: number;
};

export type SwayTreeSite = {
  x: number;
  y: number;
  z: number;
  scale: number;
  kind: 'pine' | 'goldPine' | 'puff';
  phase: number;
  yaw: number;
};

export type CloudSpec = {
  x: number;
  y: number;
  z: number;
  scale: number;
  speed: number;
  phase: number;
};

export type SupportCloudSpec = {
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  phase: number;
  driftRadius: number;
};

export function forestIslandOrganic(a: number): number {
  return 1 + 0.058 * Math.sin(a * 3 + 2.8) + 0.036 * Math.cos(a * 5 - 4.4);
}

export function forestCliffMod(a: number, rockiness: number): number {
  return forestIslandOrganic(a) * (1 + rockiness * (0.065 * Math.sin(a * 11 + 1.2) + 0.042 * Math.cos(a * 17 - 0.8)));
}

export function computeForestIslandBounds(board: Board, spacing: number): IslandBounds {
  const xs = board.nodes.map((n) => n.x * spacing);
  const zs = board.nodes.map((n) => n.y * spacing);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);
  const mx = (minX + maxX) / 2;
  const mz = (minZ + maxZ) / 2;
  const wide = Math.max(2.2, (maxX - minX) / 2);
  const tall = Math.max(2.2, (maxZ - minZ) / 2);
  return {
    mx,
    mz,
    wide,
    tall,
    islandWide: wide + 2.85,
    islandTall: tall + 2.85,
  };
}

export function computeForestWaterfalls(bounds: IslandBounds): WaterfallStream[] {
  const { mx, mz, wide, tall, islandWide, islandTall } = bounds;
  const poolX = mx + wide * 0.08;
  const poolZ = mz - tall * 0.08;
  const angles = [-Math.PI * 0.56, Math.PI * 0.92] as const;

  return angles.map((theta) => {
    const edgeMod = forestIslandOrganic(theta) * 1.055;
    const rimX = mx + Math.cos(theta) * islandWide * edgeMod;
    const rimZ = mz + Math.sin(theta) * islandTall * edgeMod;
    const dirX = rimX - poolX;
    const dirZ = rimZ - poolZ;
    const len = Math.hypot(dirX, dirZ) || 1;
    const ux = dirX / len;
    const uz = dirZ / len;
    return {
      theta,
      poolX,
      poolZ,
      rimX,
      rimZ,
      ux,
      uz,
      sx: -uz,
      sz: ux,
      baseY: -2.05,
    };
  });
}

export function sampleRiverCenter(wf: WaterfallStream, t: number): [number, number] {
  const bend = Math.sin(t * Math.PI) * 0.34;
  return [
    wf.poolX + (wf.rimX - wf.poolX) * t + wf.sx * bend,
    wf.poolZ + (wf.rimZ - wf.poolZ) * t + wf.sz * bend,
  ];
}

export function createBoardClearance(board: Board, spacing: number) {
  const nodes = new Map(board.nodes.map((n) => [n.id, { wx: n.x * spacing, wz: n.y * spacing }]));
  const lines = board.edges.flatMap(({ from, to }) => {
    const a = nodes.get(from);
    const b = nodes.get(to);
    return a && b ? [[a, b] as const] : [];
  });

  return (x: number, z: number) => {
    if (!lines.length) {
      return Math.min(...[...nodes.values()].map((n) => Math.hypot(x - n.wx, z - n.wz)));
    }
    return Math.min(
      ...lines.map(([a, b]) => {
        const dx = b.wx - a.wx;
        const dz = b.wz - a.wz;
        const t = Math.max(0, Math.min(1, ((x - a.wx) * dx + (z - a.wz) * dz) / (dx * dx + dz * dz || 1)));
        return Math.hypot(x - a.wx - t * dx, z - a.wz - t * dz);
      }),
    );
  };
}

export function forestMeadowElevation(
  x: number,
  z: number,
  bounds: IslandBounds,
  trackHeight: (x: number, z: number) => number,
  clearance: (x: number, z: number) => number,
  waterfalls: readonly WaterfallStream[],
  startHouse: { position: [number, number, number] } | null,
): number {
  const { mx, mz, islandWide, islandTall } = bounds;
  const distToTrack = clearance(x, z);
  const trackBlend = Math.max(0, Math.min(1, (distToTrack - 0.52) / 0.85));

  const nx = (x - mx) / islandWide;
  const nz = (z - mz) / islandTall;
  const radial = Math.hypot(nx, nz);

  // Rolling hills rise gently in outer clearings while dropping near the river & cliff rim.
  const hillNoise =
    0.26 * Math.sin(x * 0.42 + 0.7) * Math.cos(z * 0.36 - 0.5)
    + 0.22 * Math.max(0, Math.sin(radial * 2.8 - 0.4));
  const rimFalloff = Math.max(0, (radial - 0.82) / 0.24);
  const baseTrack = trackHeight(x, z) - 0.045;
  const outerMeadow = 0.06 + hillNoise * (1 - Math.min(1, rimFalloff * 0.75)) - rimFalloff * 0.22;

  let height = baseTrack + (outerMeadow - baseTrack) * trackBlend;

  // Gently carve a shallow riverbed along the central pool & waterfall channels below FOREST_RIVER_Y.
  const poolDist = Math.hypot(x - waterfalls[0].poolX, z - waterfalls[0].poolZ);
  const poolCarve = Math.max(0, 1 - poolDist / 1.55);
  let channelCarve = 0;
  for (const wf of waterfalls) {
    for (let s = 1; s <= 6; s++) {
      const [rx, rz] = sampleRiverCenter(wf, s / 6);
      const d = Math.hypot(x - rx, z - rz);
      channelCarve = Math.max(channelCarve, Math.max(0, 1 - d / 0.72));
    }
  }
  const carve = Math.max(poolCarve, channelCarve) * trackBlend;
  if (carve > 0) {
    const bedY = FOREST_RIVER_Y - 0.16;
    height = height + (bedY - height) * Math.min(1, carve * 1.15);
  }

  // Keep the cottage yard flush with the start height so the house sits firmly on the meadow.
  if (startHouse) {
    const dHouse = Math.hypot(x - startHouse.position[0], z - startHouse.position[2]);
    if (dHouse < 1.35) {
      const flatBlend = Math.max(0, 1 - dHouse / 1.35);
      const houseBase = startHouse.position[1] - 0.03;
      height = height + (houseBase - height) * flatBlend * 0.85;
    }
  }

  return height;
}

export function resolveForestLivingAssets(
  board: Board,
  spacing: number,
  trackHeight: (x: number, z: number) => number,
  passageId?: string,
  richValley = false,
): {
  bounds: IslandBounds;
  waterfalls: WaterfallStream[];
  swayTrees: SwayTreeSite[];
  clouds: CloudSpec[];
  supportClouds: SupportCloudSpec[];
} {
  const bounds = computeForestIslandBounds(board, spacing);
  const waterfalls = computeForestWaterfalls(bounds);
  const clearance = createBoardClearance(board, spacing);
  const startHouse = resolveStartHousePlacement(board, spacing, trackHeight);

  const blockedSpots: { x: number; z: number; r: number }[] = [];
  if (startHouse) blockedSpots.push({ x: startHouse.position[0], z: startHouse.position[2], r: 1.25 });
  if (passageId) {
    const nodes = new Map(board.nodes.map((n) => [n.id, n]));
    const gate = nodes.get(passageId);
    if (gate) {
      const edge = board.edges.find(({ from, to }) => (gate.journeyMap === 1 ? to === passageId : from === passageId));
      const prev = edge && nodes.get(gate.journeyMap === 1 ? edge.from : edge.to);
      const angle = prev ? Math.atan2(gate.x - prev.x, gate.y - prev.y) : 0;
      blockedSpots.push({
        x: gate.x * spacing + Math.sin(angle) * 1.65,
        z: gate.y * spacing + Math.cos(angle) * 1.65,
        r: 1.65,
      });
    }
  }

  const nearRiver = (px: number, pz: number) => {
    if (Math.hypot(px - waterfalls[0].poolX, pz - waterfalls[0].poolZ) < 1.35) return true;
    for (const wf of waterfalls) {
      for (let s = 1; s <= 5; s++) {
        const [rx, rz] = sampleRiverCenter(wf, s / 5);
        if (Math.hypot(px - rx, pz - rz) < 0.72) return true;
      }
      if (Math.hypot(px - wf.rimX, pz - wf.rimZ) < 1.15) return true;
    }
    return false;
  };

  const swayTrees: SwayTreeSite[] = [];
  for (let i = 0; i < 48; i++) {
    const a = hash(i * 13 + 31) * TAU;
    const r = 0.56 + 0.42 * hash(i * 29 + 7);
    const org = forestIslandOrganic(a);
    const x = bounds.mx + bounds.islandWide * r * org * Math.cos(a);
    const z = bounds.mz + bounds.islandTall * r * org * Math.sin(a);
    if (clearance(x, z) < 1.05) continue;
    if (blockedSpots.some((s) => Math.hypot(x - s.x, z - s.z) < s.r)) continue;
    if (nearRiver(x, z)) continue;
    if (swayTrees.some((t) => Math.hypot(x - t.x, z - t.z) < 0.68)) continue;

    const y = forestMeadowElevation(x, z, bounds, trackHeight, clearance, waterfalls, startHouse);
    const kind = i % 7 === 0 ? 'goldPine' : i % 2 === 0 ? 'pine' : 'puff';
    swayTrees.push({
      x,
      y,
      z,
      scale: 0.78 + hash(i * 17) * 0.58,
      kind,
      phase: i * 0.91,
      yaw: a,
    });
    if (swayTrees.length >= 26) break;
  }

  const clouds: CloudSpec[] = [
    { x: bounds.mx - bounds.islandWide * 0.75, y: 1.95, z: bounds.mz - bounds.islandTall * 0.72, scale: 1.12, speed: 0.24, phase: 0.4 },
    { x: bounds.mx + bounds.islandWide * 0.48, y: 2.25, z: bounds.mz - bounds.islandTall * 0.88, scale: 0.92, speed: 0.19, phase: 1.8 },
    { x: bounds.mx - bounds.islandWide * 0.92, y: 1.72, z: bounds.mz + bounds.islandTall * 0.35, scale: 1.05, speed: 0.22, phase: 3.1 },
    { x: bounds.mx + bounds.islandWide * 0.85, y: 2.05, z: bounds.mz + bounds.islandTall * 0.62, scale: 0.86, speed: 0.27, phase: 4.4 },
    { x: bounds.mx + bounds.islandWide * 0.15, y: 2.38, z: bounds.mz + bounds.islandTall * 0.92, scale: 1.18, speed: 0.17, phase: 5.2 },
    { x: bounds.mx - bounds.islandWide * 0.28, y: 1.65, z: bounds.mz - bounds.islandTall * 0.96, scale: 0.78, speed: 0.29, phase: 2.5 },
  ];

  const supportClouds: SupportCloudSpec[] = [];
  const rimCloudY = richValley ? -2.26 : -1.70;
  const bellyCloudY = richValley ? -2.84 : -2.18;

  // Outer fluffy cloud collar cradling the lower rocky cliff walls
  for (let i = 0; i < 14; i++) {
    const a = (i * TAU) / 14 + 0.16;
    const org = forestIslandOrganic(a);
    const r = i % 2 === 0 ? 0.93 : 0.78;
    const size = 1.45 + hash(i * 19 + 3) * 0.62;
    supportClouds.push({
      x: bounds.mx + Math.cos(a) * bounds.islandWide * r * org,
      y: rimCloudY + (hash(i * 7 + 5) - 0.5) * 0.34,
      z: bounds.mz + Math.sin(a) * bounds.islandTall * r * org,
      scaleX: size * 1.28,
      scaleY: size * 0.62,
      scaleZ: size * 1.15,
      phase: i * 0.74,
      driftRadius: 0.12 + hash(i * 11) * 0.08,
    });
  }

  // Broad dense cloud pillow directly underneath the island belly
  for (let i = 0; i < 7; i++) {
    const a = (i * TAU) / 6;
    const r = i === 0 ? 0 : 0.42;
    const size = i === 0 ? 2.45 : 1.85 + hash(i * 23) * 0.45;
    supportClouds.push({
      x: bounds.mx + Math.cos(a) * bounds.islandWide * r,
      y: bellyCloudY - (i === 0 ? 0.14 : 0) + (hash(i * 13) - 0.5) * 0.18,
      z: bounds.mz + Math.sin(a) * bounds.islandTall * r,
      scaleX: size * 1.35,
      scaleY: size * 0.68,
      scaleZ: size * 1.25,
      phase: i * 1.12 + 0.5,
      driftRadius: 0.08,
    });
  }

  // Extra soft mist pillows catching each waterfall base
  for (const wf of waterfalls) {
    supportClouds.push({
      x: wf.rimX + wf.ux * 0.56,
      y: wf.baseY - 0.16,
      z: wf.rimZ + wf.uz * 0.56,
      scaleX: 1.52,
      scaleY: 0.64,
      scaleZ: 1.42,
      phase: wf.theta,
      driftRadius: 0.1,
    });
  }

  return { bounds, waterfalls, swayTrees, clouds, supportClouds };
}
