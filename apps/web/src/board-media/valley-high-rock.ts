import { BufferGeometry, Color, Float32BufferAttribute, MathUtils } from 'three';
import type { IslandBounds, WaterfallStream } from './forest-world';

type Point = [number, number, number];
type RockVertex = { pos: Point; color: Color };
type Peak = { x: number; y: number; z: number; r: number; h: number; yaw: number; color: string; snow?: number };
type PeakVertex = RockVertex & { snowDepth: number };

const tau = 2 * Math.PI;
const stoneTints = ['#646b69', '#5b635e', '#515a61', '#414a53', '#394349', '#353d43', '#2c333a'].map((hex) => new Color(hex));
const coolSlate = new Color('#566879');
const warmSlate = new Color('#786d5e');
const mossTint = new Color('#5a813c');

function rockBuffer() {
  const positions: number[] = [];
  const colors: number[] = [];
  return {
    triangle(a: RockVertex, b: RockVertex, c: RockVertex, shade = 1) {
      for (const { pos, color } of [a, b, c]) {
        positions.push(...pos);
        colors.push(color.r * shade, color.g * shade, color.b * shade);
      }
    },
    mesh() {
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
      geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
      geometry.computeVertexNormals();
      return geometry;
    },
  };
}

export function buildValleyCliff(rim: readonly RockVertex[], bounds: IslandBounds, waterfalls: readonly WaterfallStream[]) {
  const { triangle, mesh } = rockBuffer();
  const divisions = rim.length;
  const layers = [
    { radius: 1.007, depth: .20, relief: .018 },
    { radius: .995, depth: .68, relief: .048 },
    { radius: .980, depth: 1.24, relief: .078 },
    { radius: .963, depth: 1.80, relief: .089 },
    { radius: .894, depth: 2.35, relief: .076 },
    { radius: .747, depth: 2.74, relief: .063 },
    { radius: .505, depth: 2.95, relief: .052 },
  ];

  let upper = rim;
  for (const [level, { radius, depth, relief }] of layers.entries()) {
    const lower = rim.map(({ pos: [x, y, z], color }, index): RockVertex => {
      const angle = index * tau / divisions;
      const joint = Math.sin(angle * 13 + .75 * Math.sin(angle * 4)) * .51 + Math.sin(angle * 21 - .53 * level) * .33;
      const ledge = Math.cos(angle * 7 + .37 * level) * .60 + joint;
      const waterGap = Math.max(0, ...waterfalls.map(({ theta }) =>
        1 - MathUtils.smoothstep(Math.acos(Math.cos(angle - theta)), .11, .27)));
      const profile = MathUtils.lerp(radius + relief * ledge, Math.min(radius, .972), waterGap);
      const drift = relief * .46 * Math.sin(angle * 9 + level * .91) * (1 - waterGap);
      const xFromCenter = x - bounds.mx, zFromCenter = z - bounds.mz;
      const px = bounds.mx + xFromCenter * profile - zFromCenter * drift;
      const pz = bounds.mz + zFromCenter * profile + xFromCenter * drift;
      const py = MathUtils.lerp(y, 0, MathUtils.smoothstep(depth, .2, 1.65)) - depth
        + relief * (1.55 * Math.sin(angle * 16 - level) + joint);

      const shade = .92 + .16 * Math.sin(angle * 11 + level * .77) + .08 * joint;
      const temperature = .5 + .5 * Math.sin(angle * 5 + .52 * level);
      const rock = stoneTints[level].clone().lerp(warmSlate, .16 * temperature).lerp(coolSlate, .19 * (1 - temperature));
      const mossLength = .76 + .43 * Math.sin(angle * 8 + 1.1) + .29 * Math.cos(angle * 19 - .6);
      const moss = MathUtils.smoothstep(mossLength - depth, -.26, .23) * (1 - .92 * waterGap);
      const grass = color.clone().lerp(mossTint, Math.min(depth * .7, .9));
      return { pos: [px, py, pz], color: rock.multiplyScalar(shade).lerp(grass, moss) };
    });
    for (let index = 0; index < divisions; index++) {
      const next = (index + 1) % divisions;
      const a = upper[index], b = upper[next], c = lower[next], d = lower[index];
      const split = (index + level) % 3 === 0;
      const tint = level === 0 ? .985 : .94;
      triangle(a, b, split ? d : c);
      triangle(split ? b : a, c, d, tint);
    }
    upper = lower;
  }

  const underside: RockVertex = { pos: [bounds.mx, -3.05, bounds.mz], color: new Color('#303640') };
  for (let index = 0; index < divisions; index++) triangle(upper[index], upper[(index + 1) % divisions], underside);
  return mesh();
}

export function buildValleyPassPeaks(peaks: readonly Peak[]) {
  const { triangle, mesh } = rockBuffer();
  const weatheredRock = new Color('#9b9e94');
  const baseMoss = new Color('#65714d');
  const snowEdge = new Color('#c8dce5');
  const sunlitSnow = new Color('#faf4e8');
  const ringCount = 8;
  const tiers = [
    { radius: 1, height: 0, lean: 0 },
    { radius: .88, height: .32, lean: .09 },
    { radius: .57, height: .63, lean: .20 },
    { radius: .29, height: .86, lean: .32 },
  ];
  function face(a: PeakVertex, b: PeakVertex, c: PeakVertex, shade = 1) {
    // Split along the snowline so an uneven shoulder gets a crisp edge and exposed stone.
    const corners = [a, b, c];
    const stone: RockVertex[] = [];
    const snow: RockVertex[] = [];
    for (let index = 0; index < corners.length; index++) {
      const from = corners[index], to = corners[(index + 1) % corners.length];
      if (from.snowDepth > 0) {
        snow.push({ pos: from.pos, color: snowEdge.clone().lerp(sunlitSnow, Math.min(1, from.snowDepth * 3.1)) });
      } else {
        stone.push(from);
      }
      if ((from.snowDepth > 0) !== (to.snowDepth > 0)) {
        const t = from.snowDepth / (from.snowDepth - to.snowDepth);
        const pos: Point = [MathUtils.lerp(from.pos[0], to.pos[0], t), MathUtils.lerp(from.pos[1], to.pos[1], t), MathUtils.lerp(from.pos[2], to.pos[2], t)];
        stone.push({ pos, color: from.color.clone().lerp(to.color, t) });
        snow.push({ pos, color: snowEdge });
      }
    }
    for (let index = 1; index < stone.length - 1; index++) triangle(stone[0], stone[index], stone[index + 1], shade);
    for (let index = 1; index < snow.length - 1; index++) triangle(snow[0], snow[index], snow[index + 1], .96);
  }

  for (const [index, { x, y, z, r, h, yaw, color, snow }] of peaks.entries()) {
    const stone = new Color(color).lerp(coolSlate, .38);
    const snowCover = snow ?? MathUtils.clamp(1.04 - (z - 1.5) / 3.25, 0, 1);
    const lean = index % 2 === 0 ? .78 : -.64;
    const base = y - h / 2;
    const rings = tiers.map(({ radius, height, lean: offset }, level) => Array.from({ length: ringCount }, (_, j): PeakVertex => {
      const angle = j * tau / ringCount + yaw + level * .085;
      const roughRadius = radius * r * (1 + .15 * Math.sin(j * 3.9 + index) + .10 * Math.cos(j * 2.7 + level));
      const rise = height + (.08 + .02 * level) * Math.sin(j * 2.3 - index * .95 + level * .85);
      const exposed = .10 + .46 * MathUtils.smoothstep(rise, .55, 1) * (.72 + .28 * Math.cos(j * 2.1 + index));
      const tint = stone.clone().lerp(weatheredRock, exposed).multiplyScalar(.92 + .16 * Math.cos(j * 2.7 + index));
      if (level === 0) tint.lerp(baseMoss, .32 + .24 * Math.sin(j * 1.90 + index));
      const snowline = .99 - .26 * snowCover + .11 * Math.sin(angle * 3 + index * 2.1) + .065 * Math.cos(angle * 5 - 1.3 * index);
      return {
        pos: [x + Math.cos(angle) * roughRadius + r * lean * offset, base + h * rise, z + Math.sin(angle) * roughRadius + r * offset * .47],
        color: tint,
        snowDepth: snowCover > .12 ? rise - snowline : -1,
      };
    }));
    for (let level = 1; level < rings.length; level++) {
      for (let j = 0; j < ringCount; j++) {
        const next = (j + 1) % ringCount;
        const a = rings[level][j], b = rings[level][next], c = rings[level - 1][next], d = rings[level - 1][j];
        face(a, b, c);
        face(a, c, d, .91 + .06 * Math.cos(j * 1.8 + index));
      }
    }
    const crest: PeakVertex = {
      pos: [x + r * lean * .44, base + h, z + r * .19],
      color: stone.clone().lerp(weatheredRock, .42),
      snowDepth: .33 * snowCover - .07,
    };
    const cap = rings[rings.length - 1];
    for (let j = 0; j < ringCount; j++) face(crest, cap[(j + 1) % ringCount], cap[j]);
  }
  return mesh();
}
