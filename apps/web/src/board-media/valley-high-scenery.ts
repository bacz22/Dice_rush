import type { Board } from '@dice-rush/shared-types';
import {
  createBoardClearance,
  forestIslandOrganic,
  forestMeadowElevation,
  FOREST_RIVER_Y,
  resolveForestLivingAssets,
  sampleRiverCenter,
} from './forest-world';
import { resolveStartHousePlacement } from './StartHouseLandmark';

export type ValleySite = { x: number; y: number; z: number; yaw: number };
type Plot = { x: number; z: number; radius: number };

const viewYaw = -2.16;
const pointDistance = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

export function resolveValleyHighScenery(board: Board, spacing: number, lift: (x: number, z: number) => number, passageId?: string) {
  const { bounds, waterfalls, swayTrees } = resolveForestLivingAssets(board, spacing, lift, passageId);
  const clear = createBoardClearance(board, spacing);
  const startHouse = resolveStartHousePlacement(board, spacing, lift);
  const occupied: Plot[] = [];
  if (startHouse) occupied.push({ x: startHouse.position[0], z: startHouse.position[2], radius: 1.1 });
  const gate = board.nodes.find(({ id }) => id === passageId);
  if (gate) {
    const entry = board.edges.find(({ to }) => to === gate.id);
    const before = board.nodes.find(({ id }) => id === entry?.from);
    const direction = before ? Math.atan2(gate.x - before.x, gate.y - before.y) : 0;
    occupied.push({ x: gate.x * spacing + 1.75 * Math.sin(direction), z: gate.y * spacing + 1.75 * Math.cos(direction), radius: 1.75 });
  }

  // Avoid adding a second house on top of the existing outer-rim cottages.
  for (const [angle, radius] of [[.42, .78], [-2.25, .8]]) {
    const radial = radius * forestIslandOrganic(angle);
    occupied.push({ x: bounds.mx + Math.cos(angle) * bounds.islandWide * radial,
      z: bounds.mz + Math.sin(angle) * bounds.islandTall * radial, radius: .51 });
  }

  const pool = { x: waterfalls[0].poolX, z: waterfalls[0].poolZ };
  const river = waterfalls.flatMap((stream) => Array.from({ length: 17 }, (_, step) => {
    const [x, z] = sampleRiverCenter(stream, step / 16);
    return { x, z };
  }));
  const heightAt = (x: number, z: number) => forestMeadowElevation(x, z, bounds, lift, clear, waterfalls, startHouse);
  const onMeadow = (plot: Plot, trackMargin: number) => {
    const nx = (plot.x - bounds.mx) / bounds.islandWide;
    const nz = (plot.z - bounds.mz) / bounds.islandTall;
    const radial = Math.hypot(nx, nz) + plot.radius / Math.min(bounds.islandWide, bounds.islandTall);
    return radial < .98 * forestIslandOrganic(Math.atan2(nz, nx))
      && clear(plot.x, plot.z) > plot.radius + trackMargin
      && pointDistance(plot, pool) > plot.radius + 1.23
      && river.every((point) => pointDistance(plot, point) > plot.radius + .49)
      && occupied.every((point) => pointDistance(plot, point) > plot.radius + point.radius)
      && heightAt(plot.x, plot.z) > FOREST_RIVER_Y + .11;
  };

  function findPlot(target: { x: number; z: number }, radius: number, reach: number, angle: number): ValleySite | null {
    let best: { point: Plot; score: number } | undefined;
    for (let ring = 0; ring <= reach; ring += .28) {
      const samples = ring === 0 ? 1 : Math.ceil(8 + ring * 7);
      for (let sample = 0; sample < samples; sample++) {
        const yaw = sample * Math.PI * 2 / samples;
        const point = { x: target.x + Math.cos(yaw) * ring, z: target.z + Math.sin(yaw) * ring, radius };
        if (!onMeadow(point, .64)) continue;
        const nearestTree = Math.min(...swayTrees.map((tree) => pointDistance(tree, point) - .23 * tree.scale));
        if (nearestTree < radius * .64) continue;
        const grade = Math.max(
          Math.abs(heightAt(point.x + radius * .6, point.z) - heightAt(point.x - radius * .6, point.z)),
          Math.abs(heightAt(point.x, point.z + radius * .6) - heightAt(point.x, point.z - radius * .6)),
        );
        const score = ring + grade * 2.8 + Math.max(0, radius + .35 - nearestTree) * 1.8;
        if (!best || score < best.score) best = { point, score };
      }
    }
    if (!best) return null;
    occupied.push({ ...best.point, radius: radius + .10 });
    return { x: best.point.x, y: heightAt(best.point.x, best.point.z), z: best.point.z, yaw: angle };
  }

  const cave = findPlot({ x: bounds.mx + bounds.wide * .78, z: bounds.mz + bounds.tall * .83 }, 1.05, 1.87, viewYaw);
  const cottages: ValleySite[] = [];
  const house = findPlot({ x: pool.x + 1.9, z: pool.z - .34 }, .59, 1.28, viewYaw - .17);
  if (house) {
    cottages.push(house);
    const neighbor = findPlot({ x: house.x + 1.32, z: house.z + .15 }, .43, .9, viewYaw + .24);
    if (neighbor) cottages.push(neighbor);
  }

  const details: (ValleySite & { kind: 'meadow' | 'stone' })[] = [];
  for (const [index, site] of [...cottages, ...(cave ? [cave] : [])].entries()) {
    for (let sample = 0; sample < 14; sample++) {
      const angle = sample * 2.39996 + index * 1.32;
      const radius = (site === cave ? 1.25 : .75) + (sample % 4) * .13;
      const point = { x: site.x + radius * Math.cos(angle), z: site.z + radius * Math.sin(angle), radius: .10 };
      if (!onMeadow(point, .48) || details.some((detail) => pointDistance(detail, point) < .22)) continue;
      details.push({ x: point.x, z: point.z, y: heightAt(point.x, point.z), yaw: angle, kind: sample % 3 ? 'meadow' : 'stone' });
    }
  }
  const steps: ValleySite[] = [];
  if (house) {
    for (let index = 0; index < 7; index++) {
      const length = .52 + index * .17;
      const offset = Math.sin(index * .38) * .12;
      const x = house.x + Math.sin(house.yaw) * length + Math.cos(house.yaw) * offset;
      const z = house.z + Math.cos(house.yaw) * length - Math.sin(house.yaw) * offset;
      const point = { x, z, radius: .08 };
      if (index > 1 && !onMeadow(point, .42)) break;
      if (heightAt(x, z) <= FOREST_RIVER_Y + .11) break;
      steps.push({ x, z, y: heightAt(x, z) + .027, yaw: house.yaw });
    }
  }
  return { cave, cottages, details, steps };
}
