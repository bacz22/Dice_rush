import { useFrame } from '@react-three/fiber';
import { useRef, type ReactNode } from 'react';
import type { Group } from 'three';
import type { Board } from '@dice-rush/shared-types';
import type { CanyonLandscape } from './CanyonIsland';
import { createBoardClearance } from './forest-world';
import { journeySites } from './journey-sites';

type V3 = [number, number, number];
export type PilgrimSite = { point: V3; yaw: number; radius: number };

/** Find a flat meadow beside the trail, away from the trials and the finish temple, for the four travellers. */
export function findPilgrimSite(board: Board, spacing: number, landscape: CanyonLandscape): PilgrimSite | undefined {
  const clear = createBoardClearance(board, spacing);
  const nodes = new Map(board.nodes.map((n) => [n.id, { x: n.x * spacing, z: n.y * spacing }]));
  const goal = nodes.get(board.finishNodeId), start = nodes.get(board.startNodeId);
  const sites = journeySites(board, spacing);
  const cx = [...nodes.values()].reduce((s, n) => s + n.x, 0) / nodes.size;
  const cz = [...nodes.values()].reduce((s, n) => s + n.z, 0) / nodes.size;
  const radius = .74;
  let best: { site: PilgrimSite; score: number } | undefined;
  for (const edge of board.edges) {
    const a = nodes.get(edge.from), b = nodes.get(edge.to);
    if (!a || !b) continue;
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1;
    for (const t of [.35, .5, .65]) for (const side of [-1, 1]) for (const off of [.95, 1.1, 1.3]) {
      const x = a.x + dx * t - dz / len * side * off, z = a.z + dz * t + dx / len * side * off;
      if (clear(x, z) < radius + .2) continue;
      if (goal && Math.hypot(x - goal.x, z - goal.z) < 2.0) continue;
      if (start && Math.hypot(x - start.x, z - start.z) < 1.4) continue;
      if (sites.some(({ point, scale }) => Math.hypot(x - point[0], z - point[2]) < 1.6 * scale + radius)) continue;
      const probe = [[0, 0], [radius, 0], [-radius, 0], [0, radius], [0, -radius], [.45, .45], [-.45, -.45], [.45, -.45], [-.45, .45]];
      if (probe.some(([px, pz]) => !landscape.isDry(x + px, z + pz))) continue;
      const heights = probe.map(([px, pz]) => landscape.surfaceHeight(x + px, z + pz));
      if (heights.some((h) => !Number.isFinite(h)) || Math.max(...heights) - Math.min(...heights) > .14) continue;
      // Prefer the front half of the board (toward the camera) and its middle, where the group reads best.
      const front = -((x - cx) * .6 + (z - cz) * .8);
      // Tile signs float above their tiles and draw over the scene; skip spots where one would cover the group on screen.
      const gy = Math.min(...heights);
      const hidden = [...nodes.values()].some((n) => {
        const ny = landscape.trackHeight?.(n.x, n.z) ?? gy;
        const across = (n.x - x) * -.8 + (n.z - z) * .6;
        const rise = (n.x - x) * .415 + (ny + .9 - gy) * .737 + (n.z - z) * .533;
        return Math.abs(across) < .85 && rise > -.2 && rise < 1.9;
      });
      if (hidden) continue;
      // Face the camera, turned a little toward where the trail leads on screen.
      const across = (dx * -.8 + dz * .6) / len;
      const yaw = .64 + .45 * Math.sign(across || 1);
      const score = -Math.hypot(x - cx, z - cz) * .5 + front * .35;
      if (!best || score > best.score) best = { site: { point: [x, Math.min(...heights) - .01, z], yaw, radius }, score };
    }
  }
  return best?.site;
}

type MatProps = { color: string; rough?: number; metal?: number; glow?: string };
function Mat({ color, rough = .78, metal = 0, glow }: MatProps) {
  return <meshStandardMaterial color={color} roughness={rough} metalness={metal} emissive={glow ?? '#000000'} emissiveIntensity={glow ? .4 : 0} flatShading />;
}
function Ball({ p, r, s = [1, 1, 1], c, rot, detail = 1, ...m }: { p: V3; r: number; s?: V3; c: string; rot?: V3; detail?: number } & Omit<MatProps, 'color'>) {
  return <mesh position={p} scale={s} rotation={rot} castShadow><icosahedronGeometry args={[r, detail]} /><Mat color={c} {...m} /></mesh>;
}
function Box({ p, d, c, rot, ...m }: { p: V3; d: V3; c: string; rot?: V3 } & Omit<MatProps, 'color'>) {
  return <mesh position={p} rotation={rot} castShadow><boxGeometry args={d} /><Mat color={c} {...m} /></mesh>;
}
function Cyl({ p, r0, r1, h, c, rot, seg = 10, ...m }: { p: V3; r0: number; r1: number; h: number; c: string; rot?: V3; seg?: number } & Omit<MatProps, 'color'>) {
  return <mesh position={p} rotation={rot} castShadow><cylinderGeometry args={[r1, r0, h, seg]} /><Mat color={c} {...m} /></mesh>;
}
function Eyes({ y, z, gap = .032, r = .014 }: { y: number; z: number; gap?: number; r?: number }) {
  return <>
    {[-1, 1].map((s) => <group key={s}>
      <Ball p={[s * gap, y, z]} r={r} c="#1c1414" detail={0} />
      <Ball p={[s * gap + .005, y + .006, z - .008]} r={r * .35} c="#ffffff" detail={0} />
    </group>)}
  </>;
}

/** Bobbing walk cycle shared by the travellers. */
function Walker({ position, phase, children, bob = .018 }: { position: V3; phase: number; children: ReactNode; bob?: number }) {
  const ref = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (!ref.current || bob === 0) return;
    const t = clock.getElapsedTime() * 4.2 + phase;
    ref.current.position.y = position[1] + Math.abs(Math.sin(t)) * bob;
    ref.current.rotation.z = Math.sin(t) * .045;
  });
  return <group ref={ref} position={position}>{children}</group>;
}

// ——— The Tang monk on the white dragon-horse ———
function MonkOnHorse() {
  const white = '#f3f1ea', shade = '#d9d6cc', mane = '#c9ccd3';
  return <group>
    {/* Horse */}
    <Ball p={[0, .22, 0]} r={.11} s={[.85, .8, 1.6]} c={white} />
    {[[-.055, -.11], [.055, -.11], [-.055, .11], [.055, .11]].map(([x, z], i) => <group key={i}>
      <Cyl p={[x, .1, z]} r0={.022} r1={.028} h={.2} c={white} seg={6} />
      <Cyl p={[x, .012, z]} r0={.026} r1={.024} h={.025} c="#6b5a4a" seg={6} />
    </group>)}
    <Cyl p={[0, .31, -.15]} r0={.045} r1={.035} h={.16} c={white} rot={[-.6, 0, 0]} seg={8} />
    <Ball p={[0, .38, -.215]} r={.055} s={[.8, .85, 1.25]} c={white} />
    <Ball p={[0, .36, -.275]} r={.033} s={[.9, .8, 1]} c={shade} />
    {[-1, 1].map((s) => <group key={s}>
      <Box p={[s * .024, .44, -.2]} d={[.016, .04, .012]} c={white} rot={[0, 0, s * .2]} />
      <Ball p={[s * .03, .395, -.255]} r={.009} c="#1c1414" detail={0} />
    </group>)}
    <Box p={[0, .37, -.13]} d={[.03, .12, .1]} c={mane} rot={[-.6, 0, 0]} />
    <Cyl p={[0, .24, .2]} r0={.012} r1={.03} h={.17} c={mane} rot={[.9, 0, 0]} seg={6} />
    {/* Saddle cloth and bridle */}
    <Box p={[0, .3, .01]} d={[.2, .02, .16]} c="#b8322a" />
    <Box p={[0, .298, .01]} d={[.205, .012, .165]} c="#e3b547" metal={.4} />
    <Box p={[0, .245, .01]} d={[.212, .1, .12]} c="#c8442f" />
    <Cyl p={[0, .38, -.24]} r0={.06} r1={.06} h={.012} c="#9a3b2a" rot={[1.2, 0, 0]} seg={8} />
    {/* Monk */}
    <group position={[0, .31, .01]}>
      <Cyl p={[0, .09, 0]} r0={.1} r1={.06} h={.18} c="#d9472f" seg={8} />
      <Box p={[-.03, .1, -.046]} d={[.07, .16, .02]} c="#f0c04a" rot={[0, 0, .35]} />
      <Cyl p={[0, .09, 0]} r0={.101} r1={.061} h={.02} c="#f0c04a" seg={8} />
      {[-1, 1].map((s) => <group key={s}>
        <Cyl p={[s * .075, .1, -.02]} r0={.03} r1={.025} h={.1} c="#d9472f" rot={[.5, 0, s * .4]} seg={6} />
        <Box p={[s * .085, .02, -.03]} d={[.045, .09, .06]} c="#d9472f" rot={[0, 0, s * .3]} />
      </group>)}
      <Ball p={[0, .07, -.075]} r={.022} c="#f2cfae" />
      <Box p={[0, .06, -.095]} d={[.03, .012, .03]} c="#7b4a2a" />
      <Ball p={[0, .25, 0]} r={.085} c="#f4d3b3" />
      <Ball p={[-.085, .25, 0]} r={.022} c="#f0c8a6" detail={0} />
      <Ball p={[.085, .25, 0]} r={.022} c="#f0c8a6" detail={0} />
      <Eyes y={.25} z={-.078} />
      <Ball p={[0, .215, -.08]} r={.012} s={[1.4, .5, .6]} c="#c4705c" detail={0} />
      {/* Five-panel crown */}
      <Cyl p={[0, .31, 0]} r0={.072} r1={.07} h={.03} c="#d7a83c" metal={.5} rough={.4} />
      {[-2, -1, 0, 1, 2].map((k) => <group key={k} rotation={[0, k * .42, 0]}>
        <Box p={[0, .37, -.066]} d={[.05, .08, .01]} c={k % 2 ? '#c63a2d' : '#e8b84a'} rot={[-.18, 0, 0]} metal={.3} />
        <Ball p={[0, .418, -.074]} r={.012} c="#f5d566" detail={0} metal={.5} />
      </group>)}
      <Ball p={[0, .325, -.07]} r={.012} c="#3fa0d8" detail={0} glow="#3fa0d8" />
    </group>
  </group>;
}

// ——— Wukong with the golden-banded staff ———
function Monkey() {
  const fur = '#b5772f', face = '#f3c99a';
  return <group>
    {[-1, 1].map((s) => <group key={s}>
      <Cyl p={[s * .035, .05, 0]} r0={.025} r1={.022} h={.1} c="#e2a33a" seg={6} />
      <Box p={[s * .036, .012, -.012]} d={[.04, .024, .065]} c="#5a3b24" />
    </group>)}
    <Cyl p={[0, .14, 0]} r0={.08} r1={.055} h={.11} c="#e39a2a" seg={8} />
    <Cyl p={[0, .098, 0]} r0={.088} r1={.075} h={.05} c="#e3a33a" seg={8} />
    {[0, 1, 2].map((k) => <Box key={k} p={[-.04 + k * .04, .1, -.082]} d={[.012, .04, .01]} c="#2a1c14" rot={[0, 0, .3]} />)}
    <Cyl p={[0, .123, 0]} r0={.081} r1={.081} h={.014} c="#c53a2a" seg={8} />
    <Box p={[0, .16, -.05]} d={[.07, .07, .02]} c="#c53a2a" />
    {[-1, 1].map((s) => <Cyl key={s} p={[s * .07, .18, -.01]} r0={.022} r1={.02} h={.1} c="#e39a2a" rot={[.3, 0, s * .9]} seg={6} />)}
    <Ball p={[0, .3, 0]} r={.095} c={fur} />
    <Ball p={[0, .29, -.05]} r={.066} s={[1.15, .95, .8]} c={face} />
    {[-1, 1].map((s) => <Ball key={s} p={[s * .1, .3, 0]} r={.03} s={[.6, 1, 1]} c={face} />)}
    <Eyes y={.305} z={-.098} gap={.028} />
    <Ball p={[0, .26, -.1]} r={.016} s={[1.6, .6, .7]} c="#c26a4b" detail={0} />
    <mesh position={[0, .365, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[.078, .011, 6, 18]} /><Mat color="#f0c54a" metal={.6} rough={.35} /></mesh>
    <Ball p={[0, .37, -.08]} r={.014} c="#f0c54a" detail={0} metal={.6} />
    {/* Tail */}
    <mesh position={[.02, .14, .1]} rotation={[.4, 0, -.3]}><torusGeometry args={[.07, .013, 5, 12, Math.PI * 1.3]} /><Mat color={fur} /></mesh>
    {/* Staff across the shoulders */}
    <group position={[0, .22, -.02]} rotation={[0, 0, -.5]}>
      <Cyl p={[0, 0, 0]} r0={.012} r1={.012} h={.62} c="#b8322a" rot={[0, 0, Math.PI / 2]} seg={6} />
      {[-1, 1].map((s) => <Cyl key={s} p={[s * .3, 0, 0]} r0={.017} r1={.017} h={.06} c="#f0c54a" rot={[0, 0, Math.PI / 2]} metal={.6} rough={.35} seg={6} />)}
    </group>
  </group>;
}

// ——— Bajie with the nine-tooth rake ———
function Pig() {
  const skin = '#f2b3b0', dark = '#e09694';
  return <group>
    {[-1, 1].map((s) => <group key={s}>
      <Cyl p={[s * .045, .045, 0]} r0={.032} r1={.03} h={.09} c="#2c2c35" seg={6} />
      <Box p={[s * .046, .012, -.012]} d={[.05, .024, .07]} c="#3a2a22" />
    </group>)}
    <Ball p={[0, .17, 0]} r={.11} s={[1, .95, .9]} c="#2f2f3a" />
    <Ball p={[0, .17, -.06]} r={.07} s={[.9, 1, .6]} c={skin} />
    <Box p={[0, .1, -.09]} d={[.2, .025, .02]} c="#c99b3a" />
    {[-1, 1].map((s) => <group key={s}>
      <Cyl p={[s * .1, .2, 0]} r0={.03} r1={.028} h={.1} c="#2f2f3a" rot={[0, 0, s * .6]} seg={6} />
      <Ball p={[s * .13, .15, -.02]} r={.025} c={skin} detail={0} />
    </group>)}
    <Ball p={[0, .33, 0]} r={.095} s={[1.1, 1, 1]} c={skin} />
    <Ball p={[0, .31, -.095]} r={.04} s={[1.1, .8, .6]} c={dark} />
    {[-1, 1].map((s) => <group key={s}>
      <Ball p={[s * .014, .31, -.12]} r={.008} c="#7a3b3b" detail={0} />
      <Ball p={[s * .1, .4, -.01]} r={.045} s={[.9, .5, 1]} c={dark} rot={[0, 0, s * -.7]} detail={0} />
    </group>)}
    <Eyes y={.355} z={-.09} gap={.036} r={.012} />
    <Cyl p={[0, .425, 0]} r0={.075} r1={.06} h={.035} c="#24242c" seg={8} />
    {/* Rake on the shoulder */}
    <group position={[.06, .25, .02]} rotation={[0, 0, .75]}>
      <Cyl p={[0, 0, 0]} r0={.011} r1={.011} h={.5} c="#7b5a3a" seg={6} />
      <Box p={[0, .25, 0]} d={[.14, .025, .02]} c="#9aa3ad" metal={.6} rough={.4} />
      {[...Array(9)].map((_, k) => <Box key={k} p={[-.064 + k * .016, .285, 0]} d={[.008, .05, .008]} c="#c3cad2" metal={.6} rough={.4} />)}
    </group>
  </group>;
}

// ——— Wujing with the luggage pole ———
function Sandy() {
  const robe = '#4f6f63', skin = '#e6b892';
  return <group>
    {[-1, 1].map((s) => <group key={s}>
      <Cyl p={[s * .04, .05, 0]} r0={.026} r1={.024} h={.1} c="#3c4a45" seg={6} />
      <Box p={[s * .04, .012, -.012]} d={[.045, .024, .07]} c="#3a2a22" />
    </group>)}
    <Cyl p={[0, .17, 0]} r0={.1} r1={.065} h={.2} c={robe} seg={8} />
    <Cyl p={[0, .135, 0]} r0={.092} r1={.09} h={.02} c="#a5843d" seg={8} />
    {[...Array(9)].map((_, k) => {
      const a = (k - 4) * .32;
      return <Ball key={k} p={[Math.sin(a) * .075, .24 - Math.cos(a) * .03, -Math.cos(a) * .06]} r={.014} c="#efe9d8" detail={0} />;
    })}
    {[-1, 1].map((s) => <Cyl key={s} p={[s * .08, .2, -.01]} r0={.026} r1={.024} h={.1} c={robe} rot={[.4, 0, s * .5]} seg={6} />)}
    <Ball p={[0, .33, 0]} r={.085} c={skin} />
    <Ball p={[0, .3, -.045]} r={.065} s={[1.05, .95, .75]} c="#3b2a22" />
    <Ball p={[0, .335, -.075]} r={.04} s={[1, .55, .4]} c={skin} />
    <Eyes y={.345} z={-.082} gap={.028} r={.012} />
    {[-1, 1].map((s) => <Box key={s} p={[s * .03, .37, -.08]} d={[.035, .01, .01]} c="#2a1c14" rot={[0, 0, s * -.25]} />)}
    <Ball p={[0, .39, .005]} r={.07} s={[1, .4, 1]} c="#3b2a22" />
    {/* Carrying pole with two bundles */}
    <group position={[0, .27, .03]} rotation={[0, .15, -.15]}>
      <Cyl p={[0, 0, 0]} r0={.01} r1={.01} h={.5} c="#8a6a42" rot={[0, 0, Math.PI / 2]} seg={6} />
      {[-1, 1].map((s) => <group key={s} position={[s * .22, -.07, 0]}>
        <Cyl p={[0, .045, 0]} r0={.003} r1={.003} h={.06} c="#5a4632" seg={4} />
        <Box p={[0, -.02, 0]} d={[.09, .08, .08]} c={s < 0 ? '#c8a56a' : '#7f5b3a'} />
        <Box p={[0, -.02, 0]} d={[.095, .015, .085]} c="#5a4632" />
      </group>)}
    </group>
  </group>;
}

export function JourneyPilgrims({ site, animate = true }: { site: PilgrimSite; animate?: boolean }) {
  const [x, y, z] = site.point;
  return <group name="journey-pilgrims" position={[x, y, z]} rotation={[0, site.yaw, 0]} scale={1.4}>
    <Walker position={[0, 0, .05]} phase={0} bob={animate ? .012 : 0}><group scale={1.2}><MonkOnHorse /></group></Walker>
    <Walker position={[-.08, 0, -.42]} phase={1.3} bob={animate ? .02 : 0}><Monkey /></Walker>
    <Walker position={[.36, 0, -.02]} phase={2.1} bob={animate ? .016 : 0}><Sandy /></Walker>
    <Walker position={[-.38, 0, -.04]} phase={3.4} bob={animate ? .016 : 0}><Pig /></Walker>
  </group>;
}
