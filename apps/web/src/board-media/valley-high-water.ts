import { Color, MathUtils } from 'three';
import { FOREST_RIVER_Y, sampleRiverCenter, type WaterfallStream } from './forest-world';

type Point = [number, number, number];
type ShadeQuad = (a: Point, b: Point, c: Point, d: Point, ca: Color, cb: Color, cc: Color, cd: Color) => void;

const tau = Math.PI * 2;
const lakeWidth = 1.94;
const lakeDepth = .88;
const trackSkirt = .76;
const waterSurface = FOREST_RIVER_Y + .036;
const deepWater = new Color('#226c82');
const riverWater = new Color('#42a9ae');
const shallowWater = new Color('#7ed0ab');
const wetShore = new Color('#7fae71');
const litWater = new Color('#b8e9c9');
const foam = new Color('#f2fcf1');

const shoreShape = (angle: number) =>
  1 - .27 * Math.cos(angle) + .14 * Math.sin(angle * 2 + .7) + .09 * Math.cos(angle * 3 - 1.2) + .04 * Math.sin(angle * 7);
// Open the western basin between the two rows of tiles, away from the cottages.
const lakeCenterX = (stream: WaterfallStream) => stream.poolX - .71;
const lakeCenterZ = (stream: WaterfallStream) => stream.poolZ - .42;
const channelWidth = (t: number) =>
  .39 + .11 * t + .055 * Math.sin(t * tau * 1.5) + .09 * t ** 8;

function valleyRiverCenter(stream: WaterfallStream, t: number) {
  const [x, z] = sampleRiverCenter(stream, t);
  const bend = .22 * Math.sin(t * tau * 1.5 + stream.theta) * Math.sin(t * Math.PI) ** 2;
  return [x + stream.sx * bend, z + stream.sz * bend] as const;
}

export function sampleValleyChannel(stream: WaterfallStream, t: number, across: number, height = waterSurface - .006): Point {
  const [x, z] = valleyRiverCenter(stream, t);
  const offset = channelWidth(t) * across;
  return [x + stream.sx * offset, height - Math.abs(across) ** 6 * .018, z + stream.sz * offset];
}

export function richValleyMeadowHeight(
  x: number, z: number, originalHeight: number, trackGap: number, waterfalls: readonly WaterfallStream[],
) {
  const first = waterfalls[0];
  if (!first || trackGap <= trackSkirt) return originalHeight;

  const dx = (x - lakeCenterX(first)) / lakeWidth;
  const dz = (z - lakeCenterZ(first)) / lakeDepth;
  const lakeDistance = Math.hypot(dx, dz) / shoreShape(Math.atan2(dz, dx));
  let cut = 1 - MathUtils.smoothstep(lakeDistance, .98, 1.25);
  for (const stream of waterfalls) {
    const streamLength = Math.hypot(stream.rimX - stream.poolX, stream.rimZ - stream.poolZ) || 1;
    const along = ((x - stream.poolX) * stream.ux + (z - stream.poolZ) * stream.uz) / streamLength;
    const t = MathUtils.clamp(along, .08, 1.07);
    const [centerX, centerZ] = valleyRiverCenter(stream, t);
    const distance = Math.hypot(x - centerX, z - centerZ);
    const width = channelWidth(t);
    cut = Math.max(cut, 1 - MathUtils.smoothstep(distance, width * .96, width + .29));
  }
  // Keep the bed below bridges and out of the ground directly supporting the tiles.
  const safeBlend = MathUtils.smoothstep(trackGap, trackSkirt, 1.01);
  return MathUtils.lerp(originalHeight, Math.min(originalHeight, waterSurface - .37), cut * safeBlend);
}

function shadeLake(center: WaterfallStream, quad: ShadeQuad) {
  const point = (radius: number, angle: number, height = waterSurface): Point => {
    const shore = radius * shoreShape(angle);
    return [lakeCenterX(center) + lakeWidth * shore * Math.cos(angle), height, lakeCenterZ(center) + lakeDepth * shore * Math.sin(angle)];
  };
  const rings = [
    { radius: 0, height: waterSurface, tint: deepWater },
    { radius: .38, height: waterSurface, tint: deepWater.clone().lerp(riverWater, .26) },
    { radius: .72, height: waterSurface, tint: riverWater },
    { radius: .91, height: waterSurface - .003, tint: shallowWater },
    { radius: 1, height: waterSurface - .012, tint: litWater },
    { radius: 1.05, height: waterSurface - .033, tint: wetShore },
  ];
  const surfaceTint = (tint: Color, radius: number, angle: number) => {
    const reflectedLight = .08 + .06 * Math.cos(angle + .72) + .04 * Math.sin(angle * 5 + radius * 4);
    return tint.clone().lerp(litWater, reflectedLight * Math.min(1, radius * 2));
  };
  for (let i = 1; i < rings.length; i++) {
    const inner = rings[i - 1], outer = rings[i];
    for (let segment = 0; segment < 48; segment++) {
      const a = tau * segment / 48, b = tau * (segment + 1) / 48;
      quad(
        point(inner.radius, a, inner.height), point(outer.radius, a, outer.height),
        point(outer.radius, b, outer.height), point(inner.radius, b, inner.height),
        surfaceTint(inner.tint, inner.radius, a), surfaceTint(outer.tint, outer.radius, a),
        surfaceTint(outer.tint, outer.radius, b), surfaceTint(inner.tint, inner.radius, b),
      );
    }
  }

  // Irregular, tapered reflections at mixed distances from the curved shore.
  for (let index = 0; index < 22; index++) {
    const angle = index * 2.39996;
    const nearShore = index % 3 === 0;
    const radius = nearShore ? .925 : .20 + .132 * (index % 5);
    const length = nearShore ? .29 + .17 * Math.sin(index) : .22 + .12 * Math.cos(index);
    const base = nearShore ? shallowWater : riverWater;
    const glint = base.clone().lerp(foam, nearShore ? .66 : .63);
    for (let piece = 0; piece < 5; piece++) {
      const a = piece / 5, b = (piece + 1) / 5;
      const taperA = Math.sin(a * Math.PI), taperB = Math.sin(b * Math.PI);
      const angleA = angle + length * a, angleB = angle + length * b;
      const width = nearShore ? .017 : .023;
      quad(
        point(radius, angleA, waterSurface + .009), point(radius, angleB, waterSurface + .009),
        point(radius + width * taperB, angleB, waterSurface + .009), point(radius + width * taperA, angleA, waterSurface + .009),
        base.clone().lerp(glint, taperA), base.clone().lerp(glint, taperB), base, base,
      );
    }
  }
}

function shadeChannel(stream: WaterfallStream, quad: ShadeQuad) {
  const point = (t: number, across: number, height?: number) => sampleValleyChannel(stream, t, across, height);
  const color = (t: number, across: number) => {
    const bank = Math.abs(across + .08 * Math.sin(t * tau));
    const reflecting = .085 + .07 * Math.sin(t * 24 + across * 6);
    const tint = deepWater.clone().lerp(riverWater, .37 + .63 * MathUtils.smoothstep(bank, .05, .72))
      .lerp(shallowWater, MathUtils.smoothstep(bank, .47, .96))
      .lerp(wetShore, MathUtils.smoothstep(bank, .87, 1) * .66);
    return tint.lerp(litWater, reflecting);
  };
  for (let step = 0; step < 32; step++) {
    const a = .11 + .89 * step / 32, b = .11 + .89 * (step + 1) / 32;
    for (let strip = 0; strip < 10; strip++) {
      const x = strip / 5 - 1, y = (strip + 1) / 5 - 1;
      quad(point(a, x), point(b, x), point(b, y), point(a, y),
        color(a, x), color(b, x), color(b, y), color(a, y));
    }
  }
  for (let track = 0; track < 3; track++) {
    for (let streak = 0; streak < 6; streak++) {
      const start = .15 + streak * .136 + track * .02;
      const across = (track - 1) * .43 + .12 * Math.sin(streak * 2.6);
      const length = .028 + .055 * Math.abs(Math.sin(streak * 3.1 + track));
      for (let part = 0; part < 4; part++) {
        const a = part / 4, b = (part + 1) / 4;
        const t1 = start + a * length, t2 = start + b * length;
        const x = across + .09 * a, y = across + .09 * b;
        const width1 = .065 * Math.sin(a * Math.PI), width2 = .065 * Math.sin(b * Math.PI);
        const tint1 = color(t1, x), tint2 = color(t2, y);
        quad(point(t1, x, waterSurface + .009), point(t2, y, waterSurface + .009),
          point(t2, y + width2, waterSurface + .009), point(t1, x + width1, waterSurface + .009),
          tint1.clone().lerp(foam, width1 * 7.7), tint2.clone().lerp(foam, width2 * 7.7), tint2, tint1);
      }
    }
  }
}

function shadeFalls(stream: WaterfallStream, quad: ShadeQuad) {
  const outAt = (t: number) => .39 * (1 - (1 - t) ** 2.7) + .18 * t;
  const impact = outAt(1);
  const fallPoint = (t: number, across: number, extra = 0): Point => {
    const width = channelWidth(1) * (1 - .27 * Math.sin(t * Math.PI) + .12 * t ** 4);
    const drift = .044 * Math.sin(9 * t + stream.theta) * t;
    const fold = .028 * Math.cos(across * 18 + t * 6) * t;
    const offset = across * width + drift;
    const out = outAt(t) + fold + extra;
    return [
      stream.rimX + stream.ux * out + stream.sx * offset,
      MathUtils.lerp(waterSurface - .006 - Math.abs(across) ** 6 * .018, stream.baseY, t ** 1.64),
      stream.rimZ + stream.uz * out + stream.sz * offset,
    ];
  };
  const fallingColor = (across: number, t: number) => {
    const ripple = .5 + .5 * Math.cos(across * 19 + t * 7 + .7 * Math.sin(t * 13));
    const aeration = Math.max(.15 + ripple * .47, (1 - t) ** 12 * .48, t ** 7 * .86, Math.abs(across) ** 10 * .68);
    return riverWater.clone().lerp(deepWater, .16 + .12 * Math.sin(across * 6)).lerp(foam, aeration);
  };
  for (let row = 0; row < 16; row++) {
    const a = row / 16, b = (row + 1) / 16;
    for (let strip = 0; strip < 14; strip++) {
      const x = strip / 7 - 1, y = (strip + 1) / 7 - 1;
      quad(fallPoint(a, x), fallPoint(b, x), fallPoint(b, y), fallPoint(a, y),
        fallingColor(x, a), fallingColor(x, b), fallingColor(y, b), fallingColor(y, a));
    }
  }

  // Thin strands taper into the curtain and spread near its base.
  for (let stripe = 0; stripe < 7; stripe++) {
    const center = (stripe - 3) * .26;
    const start = .04 + .11 * Math.abs(Math.sin(stripe * 2.2));
    const end = .83 + .14 * Math.abs(Math.cos(stripe * 1.7));
    for (let step = 0; step < 10; step++) {
      const a = step / 10, b = (step + 1) / 10;
      const t1 = MathUtils.lerp(start, end, a), t2 = MathUtils.lerp(start, end, b);
      const x = center + .043 * Math.sin(a * 6 + stripe), y = center + .043 * Math.sin(b * 6 + stripe);
      const widthA = .036 * Math.sin(a * Math.PI), widthB = .036 * Math.sin(b * Math.PI);
      const baseA = fallingColor(x, t1), baseB = fallingColor(y, t2);
      quad(fallPoint(t1, x, .01), fallPoint(t2, y, .01), fallPoint(t2, y + widthB, .01), fallPoint(t1, x + widthA, .01),
        baseA.clone().lerp(foam, widthA * 21), baseB.clone().lerp(foam, widthB * 21), baseB, baseA);
    }
  }

  const spray = (radius: number, angle: number, height = stream.baseY + .006): Point => {
    const spread = radius * (1 + .14 * Math.sin(angle * 3 + stream.theta) + .10 * Math.cos(angle * 5));
    const out = impact + spread * .42 * Math.sin(angle);
    const side = spread * .72 * Math.cos(angle);
    return [stream.rimX + stream.ux * out + stream.sx * side, height,
      stream.rimZ + stream.uz * out + stream.sz * side];
  };
  const splashTone = riverWater.clone().lerp(foam, .72);
  for (let i = 0; i < 32; i++) {
    const a = tau * i / 32, b = tau * (i + 1) / 32;
    quad(spray(0, a), spray(.65, a), spray(.65, b), spray(0, b), foam, splashTone, splashTone, foam);
    quad(spray(.65, a), spray(1, a), spray(1, b), spray(.65, b), splashTone, shallowWater, shallowWater, splashTone);
    if (i % 7 > 4) continue;
    const edge = .91 + .055 * Math.sin(i * 2.2);
    quad(spray(edge, a, stream.baseY + .018), spray(edge + .032, a, stream.baseY + .018),
      spray(edge + .032, b, stream.baseY + .018), spray(edge, b, stream.baseY + .018),
      foam, splashTone, splashTone, foam);
  }
}

export function shadeValleyWater(waterfalls: readonly WaterfallStream[], quad: ShadeQuad) {
  const first = waterfalls[0];
  if (!first) return;
  shadeLake(first, quad);
  for (const stream of waterfalls) {
    shadeChannel(stream, quad);
    shadeFalls(stream, quad);
  }
}
