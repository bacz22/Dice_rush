import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  AdditiveBlending, BoxGeometry, BufferGeometry, CapsuleGeometry, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry,
  DoubleSide, Float32BufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial, Object3D, SphereGeometry,
  TorusGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Board } from '@dice-rush/shared-types';
import { createBoardClearance } from './forest-world';

type Point = [number, number, number];
type Lift = (x: number, z: number) => number;
const tau = Math.PI * 2;
const hull = ['#1c2a4d', '#22325a', '#18233f', '#273a66'];
const steel = ['#4f5a74', '#5d6984', '#454f67', '#68748f'];
const cyan = '#62f4ff', lilac = '#c79bff', pink = '#ff7bd0', amber = '#ffc76e', red = '#ff4d5e';

function random(seed: number) {
  const value = Math.sin(seed * 41.123 + 3.7) * 43758.5453;
  return value - Math.floor(value);
}
const pick = (palette: readonly string[], key: number) => palette[((Math.floor(key) % palette.length) + palette.length) % palette.length];

/** Sampled closed or open path used for a highway ribbon and the cars that ride it. */
type Lane = { points: Vector3[]; closed: boolean };

function buildCity(board: Board, spacing: number, lift: Lift) {
  const solid: BufferGeometry[] = [], glow: BufferGeometry[] = [], beams: BufferGeometry[] = [];
  const clearTrack = createBoardClearance(board, spacing);
  const nodes = board.nodes.map((n) => ({ id: n.id, x: n.x * spacing, z: n.y * spacing }));
  const cx = nodes.reduce((s, n) => s + n.x, 0) / nodes.length, cz = nodes.reduce((s, n) => s + n.z, 0) / nodes.length;
  const reach = (a: number) => Math.max(...nodes.map((n) => (n.x - cx) * Math.cos(a) + (n.z - cz) * Math.sin(a)));
  const radius = Math.max(...nodes.map((n) => Math.hypot(n.x - cx, n.z - cz)));
  const seed = board.seed ?? 0;

  function add(shape: BufferGeometry, point: Point, color: string, yaw = 0, batch = solid, vary = .16) {
    const mesh = shape.index ? shape.toNonIndexed() : shape;
    if (mesh !== shape) shape.dispose();
    mesh.deleteAttribute('uv');
    if (mesh.getAttribute('normal') === undefined) mesh.computeVertexNormals();
    mesh.rotateY(yaw).translate(...point);
    const tint = new Color(color);
    const count = mesh.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const shade = 1 - vary / 2 + vary * random(Math.floor(i / 3) + point[0] * 13 + point[2] * 7);
      colors.set([tint.r * shade, tint.g * shade, tint.b * shade], i * 3);
    }
    mesh.setAttribute('color', new Float32BufferAttribute(colors, 3));
    batch.push(mesh);
  }
  function beam(from: Point, to: Point, radius: number, color: string, batch = solid) {
    const a = new Vector3(...from), b = new Vector3(...to), length = a.distanceTo(b);
    const shape = new CylinderGeometry(radius, radius, length, 6);
    const dir = b.clone().sub(a).normalize();
    shape.applyMatrix4(new Matrix4().makeRotationFromQuaternion(new Object3D().quaternion.setFromUnitVectors(new Vector3(0, 1, 0), dir)));
    const mid = a.add(b).multiplyScalar(.5);
    add(shape, [mid.x, mid.y, mid.z], color, 0, batch, .1);
  }

  // 1. Undercarriage: support columns and hover thrusters below every hex plate.
  for (const [i, n] of nodes.entries()) {
    const top = lift(n.x, n.z) - .8;
    add(new CylinderGeometry(.2, .26, 1.0, 8), [n.x, top - .45, n.z], pick(hull, i));
    add(new CylinderGeometry(.215, .215, .05, 8), [n.x, top - .3, n.z], cyan, 0, glow);
    if (i % 4 !== 1) continue;
    const y = top - 1.0;
    add(new CylinderGeometry(.34, .24, .32, 8), [n.x, y, n.z], pick(steel, i));
    add(new CylinderGeometry(.2, .2, .03, 12), [n.x, y - .17, n.z], cyan, 0, glow);
    add(new ConeGeometry(.24, 1.9, 12, 1, true).rotateX(Math.PI), [n.x, y - 1.1, n.z], cyan, 0, beams, 0);
  }

  // 2. Control tower beside the far edge, with a lattice frame, a glowing core and spiral rings.
  let tower: Point | undefined;
  for (const extra of [1.25, 1.5, 1.8, 2.1]) {
    for (const da of [0, .25, -.25, .5, -.5, .75]) {
      const a = da;
      const x = cx + Math.cos(a) * (reach(a) + extra), z = cz + Math.sin(a) * (reach(a) + extra);
      if (clearTrack(x, z) < 1.05) continue;
      tower = [x, lift(x, z), z];
      break;
    }
    if (tower) break;
  }
  if (tower) {
    const [x, base, z] = tower;
    const deck = base + 2.3, foot = base - 3.4;
    for (const [px, pz] of [[-.32, -.32], [.32, -.32], [.32, .32], [-.32, .32]] as const) {
      beam([x + px * 1.25, foot, z + pz * 1.25], [x + px, deck, z + pz], .045, '#3a4a6e');
    }
    for (let k = 0; k < 9; k++) {
      const y0 = foot + k * (deck - foot) / 9, y1 = y0 + (deck - foot) / 9;
      const s0 = 1.25 - .25 * (k / 9), s1 = 1.25 - .25 * ((k + 1) / 9);
      const ring = [[-.32, -.32], [.32, -.32], [.32, .32], [-.32, .32]];
      for (let c = 0; c < 4; c++) {
        const [ax, az] = ring[c], [bx, bz] = ring[(c + 1) % 4];
        beam([x + ax * s0, y0, z + az * s0], [x + bx * s1, y1, z + bz * s1], .018, '#4b5d86');
      }
    }
    add(new CylinderGeometry(.14, .14, deck - foot, 10), [x, (deck + foot) / 2, z], cyan, 0, glow);
    add(new CylinderGeometry(.2, .2, deck - foot, 10, 1, true), [x, (deck + foot) / 2, z], '#9ffaff', 0, beams, 0);
    // Deck, cabin and roof.
    add(new CylinderGeometry(.82, .7, .2, 8), [x, deck + .1, z], pick(steel, 2), Math.PI / 8);
    add(new CylinderGeometry(.84, .84, .045, 8), [x, deck + .05, z], cyan, Math.PI / 8, glow);
    add(new TorusGeometry(.6, .018, 4, 32).rotateX(Math.PI / 2), [x, deck + .21, z], amber, 0, glow);
    add(new CylinderGeometry(.38, .48, .52, 8), [x, deck + .46, z], '#34446a', Math.PI / 8);
    add(new CylinderGeometry(.395, .44, .17, 8, 1, true), [x, deck + .55, z], '#8ff7ff', Math.PI / 8, glow);
    add(new CylinderGeometry(.5, .4, .1, 8), [x, deck + .77, z], pick(steel, 1), Math.PI / 8);
    add(new CylinderGeometry(.16, .32, .26, 8), [x, deck + .95, z], '#2a3657', Math.PI / 8);
    add(new CylinderGeometry(.018, .025, .6, 5), [x, deck + 1.38, z], '#8d9bb8');
    add(new CylinderGeometry(.012, .018, .4, 5), [x + .12, deck + 1.2, z + .05], '#8d9bb8');
    add(new SphereGeometry(.045, 8, 6), [x, deck + 1.7, z], red, 0, glow);
    // Glowing spiral rings that wrap the lattice.
    for (let k = 0; k < 3; k++) {
      const y = foot + 1.1 + k * 1.25, r = .95 + .1 * k;
      add(new TorusGeometry(r, .03, 4, 40, Math.PI * 1.35).rotateX(Math.PI / 2 - .12).rotateZ(.08 * k), [x, y, z], cyan, k * 1.9, glow);
      add(new TorusGeometry(r, .09, 4, 40, Math.PI * 1.35).rotateX(Math.PI / 2 - .12).rotateZ(.08 * k), [x, y, z], '#5df0ff', k * 1.9, beams, 0);
    }
    // A stair down from the deck toward the board edge.
    const dx = cx - x, dz = cz - z, len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len;
    const yaw = Math.atan2(ux, uz);
    for (let s = 0; s < 12; s++) {
      const t = s / 12;
      add(new BoxGeometry(.32, .05, .14), [x + ux * (.8 + t * .9), deck - t * (deck - base - .05), z + uz * (.8 + t * .9)], '#6c7896', yaw);
    }
    for (const side of [-1, 1]) {
      beam([x + ux * .8 - uz * .17 * side, deck + .25, z + uz * .8 + ux * .17 * side],
        [x + ux * 1.7 - uz * .17 * side, base + .3, z + uz * 1.7 + ux * .17 * side], .012, cyan, glow);
    }
    beam([x + ux * .8, base - .1, z + uz * .8], [x + ux * .8, deck - .05, z + uz * .8], .05, '#2d3b60');
  }

  // 3. Curved elevated highways looping around and below the platform.
  const lanes: Lane[] = [];
  const ring = (offset: number, height: (a: number) => number, from = 0, to = tau, steps = 220) => {
    const closed = to - from >= tau - 1e-3;
    const pts: Vector3[] = [];
    const knots = 28;
    for (let k = 0; k <= knots - (closed ? 1 : 0); k++) {
      const a = from + (to - from) * k / knots;
      const r = reach(a) + offset;
      pts.push(new Vector3(cx + Math.cos(a) * r, height(a), cz + Math.sin(a) * r));
    }
    const curve = new CatmullRomCurve3(pts, closed, 'centripetal');
    return { points: curve.getSpacedPoints(steps), closed };
  };
  lanes.push(ring(1.5, (a) => -.95 + .32 * Math.sin(2 * a + seed)));
  lanes.push(ring(3.3, (a) => -2.35 + .4 * Math.cos(3 * a), Math.PI * .35, Math.PI * 1.95, 180));
  for (const [li, lane] of lanes.entries()) {
    const width = li === 0 ? .52 : .6;
    const edge = li === 0 ? cyan : '#2fb5d6';
    const count = lane.points.length - (lane.closed ? 0 : 1);
    for (let s = 0; s < count; s++) {
      const a = lane.points[s], b = lane.points[(s + 1) % lane.points.length];
      const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len, nz = dx / len, yaw = Math.atan2(dx, dz);
      const mid: Point = [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2];
      const pitch = Math.atan2(b.y - a.y, len);
      const slab = (w: number, h: number, l: number) => new BoxGeometry(w, h, l * 1.06).rotateX(-pitch);
      add(slab(width, .12, len), mid, s % 2 ? '#26324f' : '#222d48', yaw, solid, .05);
      add(slab(width * .9, .01, len), [mid[0], mid[1] + .062, mid[2]], '#2f3c5f', yaw, solid, .05);
      for (const side of [-1, 1]) {
        add(slab(.035, .04, len), [mid[0] + nx * side * width * .5, mid[1] + .07, mid[2] + nz * side * width * .5], edge, yaw, glow, 0);
        add(slab(.02, .05, len), [mid[0] + nx * side * width * .51, mid[1] - .01, mid[2] + nz * side * width * .51], '#3fd8ff', yaw, glow, 0);
      }
      if (s % 3 === 0) add(slab(.03, .012, len * .6), [mid[0], mid[1] + .07, mid[2]], '#bff9ff', yaw, glow, 0);
      if (s % 14 === 0) {
        add(new CylinderGeometry(.09, .12, mid[1] + 9, 8), [mid[0], (mid[1] - 9) / 2, mid[2]], '#2c3a5e');
        add(new BoxGeometry(width * .8, .1, .16), [mid[0], mid[1] - .1, mid[2]], '#3b4a72', yaw);
        add(new CylinderGeometry(.125, .125, .04, 8), [mid[0], mid[1] - .9, mid[2]], cyan, 0, glow);
      }
    }
  }
  // A long skyway crossing in front, low between the towers.
  {
    const dir = new Vector3(-8, 0, 6).normalize();
    const origin = new Vector3(cx, -3.6, cz).add(new Vector3(-1, 0, -1).normalize().multiplyScalar(radius + 4.2));
    const pts = Array.from({ length: 60 }, (_, k) => origin.clone().add(dir.clone().multiplyScalar((k / 59 - .5) * 34)));
    lanes.push({ points: pts, closed: false });
    for (let s = 0; s < pts.length - 1; s++) {
      const a = pts[s], b = pts[s + 1], yaw = Math.atan2(b.x - a.x, b.z - a.z), len = a.distanceTo(b);
      const mid: Point = [(a.x + b.x) / 2, a.y, (a.z + b.z) / 2];
      add(new BoxGeometry(.9, .14, len * 1.02), mid, '#1f2944', yaw, solid, .05);
      for (const side of [-1, 1]) add(new BoxGeometry(.03, .04, len), [mid[0] - dir.z * side * .45, a.y + .08, mid[2] + dir.x * side * .45], '#55e8ff', yaw, glow, 0);
      if (s % 5 === 0) add(new CylinderGeometry(.12, .14, 8, 6), [mid[0], a.y - 4, mid[2]], '#232d4b');
    }
  }

  // 4. A grey start plaza with its tram pod.
  const start = nodes.find((n) => n.id === board.startNodeId);
  let tram: { point: Point; yaw: number } | undefined;
  if (start) {
    let low = Infinity;
    for (let k = 0; k < 16; k++) for (const r of [0, .7, 1.3]) {
      const a = k * tau / 16;
      low = Math.min(low, lift(start.x + Math.cos(a) * r, start.z + Math.sin(a) * r));
    }
    const top = low - .07;
    add(new CylinderGeometry(1.45, 1.3, .42, 8), [start.x, top - .21, start.z], '#5a6178', Math.PI / 8, solid, .08);
    add(new CylinderGeometry(1.46, 1.46, .05, 8), [start.x, top - .12, start.z], cyan, Math.PI / 8, glow, 0);
    add(new CylinderGeometry(1.2, .9, .5, 8), [start.x, top - .66, start.z], '#3c4560', Math.PI / 8);
    for (let k = 0; k < 8; k++) {
      const a = k * tau / 8 + Math.PI / 8 + Math.PI / 8;
      add(new BoxGeometry(.4, .045, .02), [start.x + Math.cos(a) * 1.355, top - .3, start.z + Math.sin(a) * 1.355], '#9cf7ff', -a + Math.PI / 2, glow, 0);
    }
    for (let k = 0; k < 3; k++) {
      const a = k * tau / 3 + .4, px = start.x + Math.cos(a) * .7, pz = start.z + Math.sin(a) * .7;
      add(new CylinderGeometry(.24, .18, .3, 8), [px, top - 1.05, pz], pick(steel, k));
      add(new ConeGeometry(.2, 1.7, 12, 1, true).rotateX(Math.PI), [px, top - 2.05, pz], cyan, 0, beams, 0);
    }
    for (let k = 0; k < 24 && !tram; k++) {
      const a = k * tau / 24, r = 1.0 + .1 * (k % 3);
      const x = start.x + Math.cos(a) * r, z = start.z + Math.sin(a) * r;
      if (clearTrack(x, z) < .6) continue;
      tram = { point: [x, top, z], yaw: a + Math.PI / 2 };
    }
    if (tram) {
      const [x, y, z] = tram.point, yaw = tram.yaw;
      add(new BoxGeometry(.24, .06, .62), [x, y + .03, z], '#2a3350', yaw);
      add(new CapsuleGeometry(.15, .42, 4, 10).rotateX(Math.PI / 2).scale(1, .95, 1), [x, y + .21, z], '#e3e9f4', yaw, solid, .06);
      add(new CapsuleGeometry(.152, .3, 4, 10).rotateX(Math.PI / 2).scale(1.01, .45, 1), [x, y + .26, z], '#7ff6ff', yaw, glow, 0);
      add(new BoxGeometry(.18, .1, .22), [x, y + .38, z], '#cfd7e6', yaw);
      add(new BoxGeometry(.26, .02, .66), [x, y + .02, z], cyan, yaw, glow, 0);
    }
  }

  // 5. Dome bollards and purple beacons on the open rims of the plates.
  for (const [i, n] of nodes.entries()) {
    for (let k = 0; k < 6; k++) {
      const a = k * tau / 6 + i * .7, r = .58 * spacing;
      const x = n.x + Math.cos(a) * r, z = n.z + Math.sin(a) * r;
      if (clearTrack(x, z) < .5 || (start && Math.hypot(x - start.x, z - start.z) < 1.6)) continue;
      if (tower && Math.hypot(x - tower[0], z - tower[2]) < 1.2) continue;
      const y = lift(x, z);
      if (random(i * 7 + k + seed) > .45) continue;
      add(new CylinderGeometry(.07, .085, .07, 8), [x, y + .03, z], '#1d2848');
      add(new SphereGeometry(.06, 10, 6, 0, tau, 0, Math.PI / 2), [x, y + .065, z], '#2c3b66');
      add(new CylinderGeometry(.062, .062, .015, 10), [x, y + .07, z], random(i + k) > .5 ? cyan : lilac, 0, glow, 0);
      break;
    }
  }

  // 6. City towers far below and around, with window grids facing the camera.
  const skyline = .35 * Math.max(...nodes.map((n) => .415 * (n.x - cx) + .533 * (n.z - cz)));
  for (let i = 0; i < 56; i++) {
    const a = random(i * 3.1 + 1) * tau;
    const r = reach(a) + 3.4 + 9 * random(i * 5.7 + 2);
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    const back = ((x - cx) + (z - cz)) / (r || 1) * .7071;
    if (lanes.slice(0, 2).some((lane) => lane.points.some((p) => Math.hypot(p.x - x, p.z - z) < 1.0))) continue;
    const w = .7 + .8 * random(i * 9.3), d = .7 + .7 * random(i * 4.9);
    const dist = r - reach(a);
    // Keep every rooftop below the middle of the board on screen so the sky and platform stay clear.
    const screen = .415 * (x - cx) + .533 * (z - cz);
    const ceiling = (skyline - screen) / .737;
    const topY = Math.min((back > 0 ? -1.3 - .42 * dist : -3.2 - .3 * dist) + .9 * random(i * 2.3), ceiling - .6 * random(i * 6.1));
    const baseY = -30, height = topY - baseY;
    add(new BoxGeometry(w, height, d), [x, baseY + height / 2, z], pick(hull, i + 1), 0, solid, .04);
    add(new BoxGeometry(w * 1.02, .05, d * 1.02), [x, topY - .05, z], random(i) > .5 ? cyan : lilac, 0, glow, 0);
    if (random(i * 8.1) > .5) {
      add(new BoxGeometry(w * .55, .35, d * .55), [x, topY + .17, z], pick(hull, i));
      add(new CylinderGeometry(.012, .02, .55, 4), [x, topY + .6, z], '#8592ad');
      add(new SphereGeometry(.035, 6, 4), [x, topY + .88, z], red, 0, glow, 0);
    }
    const tones = ['#4fd8f0', '#8fdcff', '#2a3a62', '#33467a', '#2a3a62', '#4fd8f0', '#9a86e8', '#2a3a62'];
    const floors = Math.min(18, Math.floor(height / .32));
    for (let f = 0; f < floors; f++) {
      const y = topY - .28 - f * .3;
      for (const face of [0, 1]) {
        const span = face ? w : d, cols = Math.max(2, Math.floor(span / .2));
        for (let c = 0; c < cols; c++) {
          const tone = pick(tones, Math.floor(random(i * 31 + f * 7 + c * 3 + face) * 8));
          const off = (c - (cols - 1) / 2) * span / cols;
          const shape = new BoxGeometry(face ? span / cols * .55 : .01, .12, face ? .01 : span / cols * .55);
          add(shape, face ? [x + off, y, z - d / 2 - .006] : [x - w / 2 - .006, y, z + off], tone, 0, glow, 0);
        }
      }
    }
  }

  const merge = (pieces: BufferGeometry[]) => {
    const result = pieces.length ? mergeGeometries(pieces) : null;
    pieces.forEach((piece) => piece.dispose());
    return result;
  };
  return { solid: merge(solid), glow: merge(glow), beams: merge(beams), lanes };
}

const CARS = 44;
function Traffic({ lanes, animate }: { lanes: readonly Lane[]; animate: boolean }) {
  const mesh = useRef<InstancedMesh>(null);
  const cars = useMemo(() => Array.from({ length: CARS }, (_, i) => ({
    lane: i % lanes.length, offset: random(i * 13.7), speed: (.012 + .01 * random(i * 3.3)) * (i % 2 ? 1 : -1),
    color: new Color([cyan, pink, amber, '#ffffff', lilac][i % 5]),
  })), [lanes]);
  const dummy = useMemo(() => new Object3D(), []);
  const place = (time: number) => {
    const target = mesh.current;
    if (!target) return;
    for (const [i, car] of cars.entries()) {
      const lane = lanes[car.lane], n = lane.points.length;
      let t = (car.offset + time * car.speed) % 1;
      if (t < 0) t += 1;
      const f = t * (lane.closed ? n : n - 1), k = Math.floor(f) % n, next = lane.closed ? (k + 1) % n : Math.min(k + 1, n - 1);
      const a = lane.points[k], b = lane.points[next], u = f - Math.floor(f);
      dummy.position.set(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u + .1, a.z + (b.z - a.z) * u);
      const side = car.speed > 0 ? 1 : -1, dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1;
      dummy.position.x += -dz / len * .14 * side;
      dummy.position.z += dx / len * .14 * side;
      dummy.rotation.set(0, Math.atan2(dx, dz), 0);
      dummy.updateMatrix();
      target.setMatrixAt(i, dummy.matrix);
    }
    target.instanceMatrix.needsUpdate = true;
  };
  useEffect(() => {
    const target = mesh.current;
    if (!target) return;
    cars.forEach((car, i) => target.setColorAt(i, car.color));
    if (target.instanceColor) target.instanceColor.needsUpdate = true;
    place(0);
  });
  useFrame(({ clock }) => { if (animate) place(clock.getElapsedTime()); });
  return <instancedMesh ref={mesh} name="future-traffic" args={[undefined, undefined, CARS]}>
    <boxGeometry args={[.11, .06, .2]} />
    <meshBasicMaterial toneMapped={false} />
  </instancedMesh>;
}

export function FutureScenery({ board, spacing, lift, animate = true }: {
  board: Board; spacing: number; lift: Lift; animate?: boolean;
}) {
  const { solid, glow, beams, lanes } = useMemo(() => buildCity(board, spacing, lift), [board, spacing, lift]);
  useEffect(() => () => { solid?.dispose(); glow?.dispose(); beams?.dispose(); }, [solid, glow, beams]);
  const beamMaterial = useRef<MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    if (!animate || !beamMaterial.current) return;
    beamMaterial.current.opacity = .2 + .06 * Math.sin(clock.getElapsedTime() * 3.1);
  });
  return <group name="future-city">
    {solid && <mesh name="future-structures" geometry={solid} receiveShadow>
      <meshStandardMaterial vertexColors flatShading roughness={.55} metalness={.35} />
    </mesh>}
    {glow && <mesh name="future-neon" geometry={glow}>
      <meshBasicMaterial vertexColors toneMapped={false} />
    </mesh>}
    {beams && <mesh name="future-thrust" geometry={beams}>
      <meshBasicMaterial ref={beamMaterial} vertexColors transparent opacity={.22} depthWrite={false} blending={AdditiveBlending} side={DoubleSide} toneMapped={false} />
    </mesh>}
    <Traffic lanes={lanes} animate={animate} />
  </group>;
}
