import type { Board } from '@dice-rush/shared-types';

function smoothstep(t: number) {
  const value = Math.max(0, Math.min(1, t));
  return value * value * (3 - 2 * value);
}

function mix(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

export function createCanyonElevation(board: Board, spacing: number) {
  const finish = board.nodes.find(({ id }) => id === board.finishNodeId);
  const goalX = (finish?.x ?? 0) * spacing, goalZ = (finish?.y ?? 0) * spacing;
  const depth = (x: number, z: number) => .617 * x + .787 * z;
  const across = (x: number, z: number) => .787 * x - .617 * z;
  const along = board.nodes.map(({ x, y }) => depth(x * spacing, y * spacing));
  const low = Math.min(...along), span = Math.max(4, Math.max(...along) - low);
  const firstWall = low + span * .30, secondWall = low + span * .60;
  const seed = ((board.seed ?? 0) % 307) * .16;

  function shelfHeight(x: number, z: number, node: boolean) {
    const s = depth(x, z) + .31 * Math.sin((x - z) * .79 + seed) + .18 * Math.cos(x * .62 + z * .91);
    const rise = (wall: number) => node ? Number(s >= wall) : smoothstep((s - wall + .24) / .48);
    const terrace = .12 + rise(firstWall) * 1.15 + rise(secondWall) * 1.13;
    const distance = Math.hypot((x - goalX) * .96, (z - goalZ) * .91);
    const citadel = 1 - smoothstep((distance - 1.79) / .61);
    return mix(terrace, 3.10, citadel) + .045 * Math.sin(x * .54 - z * .45);
  }

  const nodes = new Map(board.nodes.map(({ id, x, y }) => {
    const px = x * spacing, pz = y * spacing;
    return [id, { x: px, z: pz, height: shelfHeight(px, pz, true) }];
  }));
  const lanes = board.edges.flatMap(({ from, to }) => {
    const a = nodes.get(from), b = nodes.get(to);
    if (!a || !b) return [];
    const dx = b.x - a.x, dz = b.z - a.z;
    return [{ a, b, dx, dz, length2: dx * dx + dz * dz || 1, transverse: across(dx, dz), edgeStart: across(a.x, a.z) }];
  });

  function pathHeight(start: number, end: number, t: number) {
    // Level landings keep the pawn and rings steady at either end of a stepped link.
    return mix(start, end, Math.min(1, Math.max(0, (t - .16) / .68)));
  }

  function elevation(x: number, z: number, ground: boolean) {
    const shelf = shelfHeight(x, z, false);
    const shoulder = ground ? .79 : .53, fade = .48;
    const viewSide = across(x, z), viewDepth = depth(x, z);
    let closest = (shoulder + fade) ** 2, path = shelf;
    let foregroundLimit = shelf;
    for (const { a, b, dx, dz, length2, edgeStart, transverse } of lanes) {
      const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / length2));
      const distance2 = (x - a.x - dx * t) ** 2 + (z - a.z - dz * t) ** 2;
      if (distance2 < closest) {
        closest = distance2;
        path = pathHeight(a.height, b.height, t);
      }
      if (!ground || Math.abs(transverse) < .01) continue;
      const at = Math.min(1, Math.max(0, (viewSide - edgeStart) / transverse));
      const side = Math.abs(viewSide - edgeStart - at * transverse);
      const front = depth(a.x + dx * at, a.z + dz * at) - viewDepth;
      if (side >= .68 || front < .20 || front > 4.8) continue;
      const visible = pathHeight(a.height, b.height, at) + front * .75 + .22;
      foregroundLimit = Math.min(foregroundLimit, mix(visible, shelf, smoothstep((side - .34) / .34)));
    }
    return mix(path, foregroundLimit, smoothstep((Math.sqrt(closest) - shoulder) / fade));
  }

  return {
    track: (x: number, z: number) => elevation(x, z, false),
    ground: (x: number, z: number) => elevation(x, z, true),
  };
}
