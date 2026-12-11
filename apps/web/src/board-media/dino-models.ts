import { ConeGeometry, CylinderGeometry, IcosahedronGeometry, SphereGeometry } from 'three';
import { limb, membrane, type Point, type Put } from './dino-kit';

/* Low-poly dinosaurs built in a local frame: forward +x, up +y, feet at y = 0. */

const eye = (put: Put, at: Point, s: number) => {
  put(new IcosahedronGeometry(.022 * s, 0), at, '#f4ecd2', .02);
  put(new IcosahedronGeometry(.013 * s, 0), [at[0] + .008 * s, at[1], at[2] + Math.sign(at[2]) * .008 * s], '#1a1410', .02);
};

function leg(put: Put, x: number, z: number, hip: number, s: number, tone: string, claw: string, thick = .055) {
  limb(put, [x * s, hip * s, z * s], [(x + .02) * s, hip * .45 * s, z * s], thick * s, tone, .8);
  limb(put, [(x + .02) * s, hip * .45 * s, z * s], [x * s, .02 * s, z * s], thick * .85 * s, tone, .9);
  put(new IcosahedronGeometry(thick * 1.1 * s, 0).scale(1.3, .5, 1.1), [(x + .03) * s, .025 * s, z * s], claw, .05);
}

export function triceratops(put: Put, s: number) {
  const hide = '#8a6446', dark = '#664730', belly = '#c9a47c', frill = '#b4523a';
  put(new IcosahedronGeometry(1, 1).scale(.34 * s, .2 * s, .21 * s), [0, .32 * s, 0], hide, .08);
  put(new IcosahedronGeometry(1, 1).scale(.28 * s, .1 * s, .17 * s), [.02 * s, .24 * s, 0], belly, .05);
  for (let i = 0; i < 5; i++) put(new IcosahedronGeometry(.05 * s, 0).scale(1.4, .5, 1), [(-.2 + i * .1) * s, .5 * s, 0], dark, .1);
  for (const x of [-.19, .17]) for (const z of [-.12, .12]) leg(put, x, z, .3, s, dark, '#3d2c20', .06);
  put(new ConeGeometry(.1 * s, .38 * s, 6).rotateZ(Math.PI / 2 - .25), [-.46 * s, .27 * s, 0], hide, .08);
  put(new IcosahedronGeometry(1, 1).scale(.15 * s, .12 * s, .12 * s), [.4 * s, .34 * s, 0], hide, .06);
  put(new ConeGeometry(.06 * s, .1 * s, 5).rotateZ(-Math.PI / 2 - .3), [.56 * s, .29 * s, 0], '#4f3a28', .04);
  put(new CylinderGeometry(.22 * s, .22 * s, .06 * s, 12).rotateZ(Math.PI / 2 - .55), [.31 * s, .47 * s, 0], frill, .08);
  for (let k = 0; k < 9; k++) {
    const a = -Math.PI * .9 + k * Math.PI * 1.8 / 8;
    put(new ConeGeometry(.025 * s, .06 * s, 4).rotateX(a).rotateZ(-.55), [.29 * s - Math.sin(.55) * Math.cos(a) * .2 * s, .46 * s + Math.cos(.55) * Math.cos(a) * .2 * s, Math.sin(a) * .2 * s], '#ecd9a8', .04);
  }
  for (const z of [-.06, .06]) put(new ConeGeometry(.026 * s, .2 * s, 5).rotateZ(-Math.PI / 2 + .55), [.5 * s, .48 * s, z * s], '#f0e2bf', .03);
  put(new ConeGeometry(.022 * s, .1 * s, 5).rotateZ(-Math.PI / 2 + .7), [.56 * s, .38 * s, 0], '#f0e2bf', .03);
  for (const z of [-.085, .085]) eye(put, [.46 * s, .4 * s, z * s], s);
}

export function stegosaurus(put: Put, s: number) {
  const hide = '#7d9b4a', dark = '#5a7634', belly = '#c8c78a', plate = ['#d9783a', '#bf5f2c', '#e89a4a'];
  put(new IcosahedronGeometry(1, 1).scale(.36 * s, .22 * s, .19 * s), [0, .34 * s, 0], hide, .08);
  put(new IcosahedronGeometry(1, 1).scale(.3 * s, .1 * s, .15 * s), [0, .24 * s, 0], belly, .05);
  for (const x of [-.18, .18]) for (const z of [-.11, .11]) leg(put, x, z, x < 0 ? .32 : .26, s, dark, '#3a4a22', .06);
  for (let i = 0; i < 7; i++) {
    const t = i / 6, x = (-.3 + t * .55) * s, h = (.1 + .1 * Math.sin(t * Math.PI)) * s;
    put(new ConeGeometry(h * .6, h, 4).scale(1, 1, .28), [x, .5 * s + h * .35 + Math.sin(t * Math.PI) * .04 * s, (i % 2 ? .03 : -.03) * s], plate[i % 3], .08);
  }
  limb(put, [-.3 * s, .33 * s, 0], [-.6 * s, .2 * s, 0], .08 * s, hide, .4);
  for (const z of [-1, 1]) for (const k of [0, 1]) put(new ConeGeometry(.018 * s, .12 * s, 4).rotateX(z * 1.1), [(-.56 + k * .06) * s, .26 * s, z * .05 * s], '#efe2bf', .03);
  limb(put, [.3 * s, .32 * s, 0], [.46 * s, .24 * s, 0], .06 * s, hide, .8);
  put(new IcosahedronGeometry(1, 1).scale(.09 * s, .06 * s, .06 * s), [.5 * s, .23 * s, 0], hide, .05);
  for (const z of [-.045, .045]) eye(put, [.53 * s, .26 * s, z * s], s * .7);
}

export function raptor(put: Put, s: number, tone = '#6c9a3e') {
  const dark = '#45682a', belly = '#cfd59a';
  put(new IcosahedronGeometry(1, 1).scale(.15 * s, .08 * s, .075 * s).rotateZ(.25), [0, .33 * s, 0], tone, .08);
  for (let i = 0; i < 3; i++) put(new IcosahedronGeometry(.03 * s, 0).scale(1, .3, 2.2), [(-.06 + i * .06) * s, .41 * s - i * .01 * s, 0], dark, .05);
  put(new IcosahedronGeometry(1, 1).scale(.12 * s, .05 * s, .055 * s), [.01 * s, .29 * s, 0], belly, .04);
  limb(put, [.1 * s, .37 * s, 0], [.17 * s, .47 * s, 0], .035 * s, tone, .8);
  put(new IcosahedronGeometry(1, 1).scale(.08 * s, .04 * s, .04 * s), [.22 * s, .49 * s, 0], tone, .06);
  put(new ConeGeometry(.03 * s, .08 * s, 4).rotateZ(-Math.PI / 2), [.31 * s, .48 * s, 0], dark, .04);
  for (const z of [-.035, .035]) eye(put, [.24 * s, .51 * s, z * s], s * .55);
  put(new ConeGeometry(.055 * s, .34 * s, 5).rotateZ(Math.PI / 2 - .15), [-.27 * s, .35 * s, 0], tone, .08);
  for (const z of [-.05, .05]) {
    limb(put, [-.02 * s, .3 * s, z * s], [.04 * s, .16 * s, z * s], .035 * s, tone, .7);
    limb(put, [.04 * s, .16 * s, z * s], [0, .02 * s, z * s], .022 * s, dark, .8);
    put(new ConeGeometry(.012 * s, .05 * s, 3).rotateZ(-1.2), [.03 * s, .02 * s, z * s], '#e8dcc0', .02);
    limb(put, [.1 * s, .33 * s, z * s], [.15 * s, .27 * s, z * s], .013 * s, dark, .8);
  }
}

/** Baby dinosaur peeking from a cracked egg. */
export function hatchling(put: Put, s: number, tone = '#8fc35a') {
  put(new SphereGeometry(.07 * s, 8, 6, 0, Math.PI * 2, Math.PI * .45, Math.PI * .55).scale(1, 1.3, 1), [0, .09 * s, 0], '#f2ead2', .04);
  put(new IcosahedronGeometry(.045 * s, 1), [0, .13 * s, 0], tone, .05);
  put(new IcosahedronGeometry(.04 * s, 1).scale(1.3, .9, 1), [.03 * s, .19 * s, 0], tone, .05);
  for (const z of [-.025, .025]) put(new IcosahedronGeometry(.008 * s, 0), [.06 * s, .2 * s, z * s], '#1a1410', .02);
}

/** Static parts of a T-rex: body, legs, arms and tail. Head and jaw are animated separately. */
export function tyrannosaurBody(put: Put, s: number) {
  const hide = '#c8743a', stripe = '#8a4622', belly = '#efd2a2';
  put(new IcosahedronGeometry(1, 1).scale(.34 * s, .2 * s, .19 * s).rotateZ(.32), [0, .66 * s, 0], hide, .07);
  put(new IcosahedronGeometry(1, 1).scale(.26 * s, .12 * s, .15 * s).rotateZ(.4), [.05 * s, .6 * s, 0], belly, .04);
  for (let i = 0; i < 5; i++) put(new IcosahedronGeometry(.05 * s, 0).scale(.6, 1.6, 2.6), [(-.2 + i * .1) * s, (.76 + i * .035) * s, 0], stripe, .06);
  limb(put, [.24 * s, .78 * s, 0], [.32 * s, .9 * s, 0], .12 * s, hide, .75);
  put(new ConeGeometry(.15 * s, .72 * s, 6).rotateZ(Math.PI / 2 - .28), [-.55 * s, .52 * s, 0], hide, .07);
  for (let i = 0; i < 4; i++) put(new IcosahedronGeometry(.04 * s, 0).scale(.6, 1.4, 2), [(-.4 - i * .1) * s, (.62 - i * .03) * s, 0], stripe, .06);
  for (const z of [-.12, .12]) {
    put(new IcosahedronGeometry(.13 * s, 1).scale(1.2, 1.3, .8), [-.02 * s, .5 * s, z * s], hide, .06);
    limb(put, [0, .42 * s, z * s], [.06 * s, .2 * s, z * s], .07 * s, hide, .8);
    limb(put, [.06 * s, .2 * s, z * s], [.02 * s, .04 * s, z * s], .05 * s, stripe, .85);
    put(new IcosahedronGeometry(.07 * s, 0).scale(1.5, .45, 1), [.08 * s, .03 * s, z * s], '#5a3218', .04);
    for (const c of [-.03, 0, .03]) put(new ConeGeometry(.012 * s, .05 * s, 3).rotateZ(-Math.PI / 2), [.18 * s, .025 * s, (z + c) * s], '#efe2bf', .02);
    limb(put, [.24 * s, .62 * s, z * .7 * s], [.32 * s, .55 * s, z * .7 * s], .025 * s, hide, .8);
    put(new ConeGeometry(.01 * s, .04 * s, 3).rotateZ(-Math.PI / 2 - .6), [.34 * s, .53 * s, z * .7 * s], '#efe2bf', .02);
  }
}

/** T-rex skull with the pivot at the neck; jaw excluded. */
export function tyrannosaurSkull(put: Put, s: number) {
  const hide = '#c8743a', stripe = '#8a4622';
  put(new IcosahedronGeometry(1, 1).scale(.2 * s, .1 * s, .1 * s), [.12 * s, .04 * s, 0], hide, .06);
  put(new IcosahedronGeometry(1, 1).scale(.13 * s, .06 * s, .085 * s), [.25 * s, .02 * s, 0], hide, .06);
  put(new IcosahedronGeometry(.04 * s, 0).scale(1.6, .6, 2.4), [.08 * s, .13 * s, 0], stripe, .05);
  for (const z of [-.07, .07]) {
    eye(put, [.13 * s, .09 * s, z * s], s * 1.1);
    put(new IcosahedronGeometry(.025 * s, 0).scale(1.6, .5, 1), [.12 * s, .12 * s, z * s], stripe, .04);
  }
  for (let i = 0; i < 6; i++) for (const z of [-.06, .06]) put(new ConeGeometry(.009 * s, .035 * s, 3).rotateX(Math.PI), [(.14 + i * .04) * s, -.03 * s, z * s], '#fbf3dc', .02);
  put(new IcosahedronGeometry(.012 * s, 0), [.36 * s, .05 * s, .03 * s], '#3b2416', .02);
  put(new IcosahedronGeometry(.012 * s, 0), [.36 * s, .05 * s, -.03 * s], '#3b2416', .02);
}

export function tyrannosaurJaw(put: Put, s: number) {
  put(new IcosahedronGeometry(1, 1).scale(.2 * s, .04 * s, .08 * s), [.14 * s, -.04 * s, 0], '#b8652f', .05);
  put(new IcosahedronGeometry(1, 1).scale(.17 * s, .025 * s, .06 * s), [.14 * s, -.01 * s, 0], '#9c3b30', .04);
  for (let i = 0; i < 5; i++) for (const z of [-.05, .05]) put(new ConeGeometry(.008 * s, .03 * s, 3), [(.08 + i * .045) * s, .0, z * s], '#fbf3dc', .02);
}

/** Long-neck sauropod body; the neck and head are a separate swaying piece. */
export function sauropodBody(put: Put, s: number) {
  const hide = '#7fa04a', dark = '#5c7a34', belly = '#c7cf8e', spot = '#a5c35e';
  put(new IcosahedronGeometry(1, 1).scale(.5 * s, .3 * s, .28 * s), [0, .84 * s, 0], hide, .07);
  put(new IcosahedronGeometry(1, 1).scale(.44 * s, .16 * s, .24 * s), [0, .7 * s, 0], belly, .04);
  for (let i = 0; i < 7; i++) put(new IcosahedronGeometry((.05 + .03 * (i % 3)) * s, 0).scale(1.4, .4, 1.2), [(-.32 + i * .1) * s, (1.08 + .05 * Math.sin(i)) * s, ((i % 2) - .5) * .22 * s], spot, .06);
  for (const x of [-.3, .3]) for (const z of [-.17, .17]) {
    limb(put, [x * s, .8 * s, z * s], [x * s, .02 * s, z * s], .13 * s, dark, .8, 7);
    put(new CylinderGeometry(.11 * s, .12 * s, .05 * s, 7), [x * s, .025 * s, z * s], '#45592a', .04);
  }
  let tail: Point = [-.4 * s, .9 * s, 0];
  for (let i = 1; i <= 6; i++) {
    const t = i / 6;
    const next: Point = [(-.4 - t * 1.0) * s, (.9 - t * .7 + t * t * .25) * s, Math.sin(t * 2.4) * .14 * s];
    limb(put, tail, next, (.2 - t * .16) * s, i % 2 ? hide : '#759640', .78, 7);
    tail = next;
  }
}

/** Neck and head, pivoting at the shoulder. */
export function sauropodNeck(put: Put, s: number) {
  const hide = '#7fa04a', belly = '#c7cf8e';
  let prev: Point = [0, 0, 0];
  for (let i = 1; i <= 7; i++) {
    const t = i / 7;
    const next: Point = [(.22 + Math.sin(t * 1.2) * .34) * s, t * 1.4 * s, 0];
    limb(put, prev, next, (.13 - t * .07) * s, i % 2 ? hide : '#759640', .85, 7);
    put(new IcosahedronGeometry((.11 - t * .065) * s, 0).scale(.6, 1, .8), [next[0] - .03 * s, next[1], 0], belly, .04);
    prev = next;
  }
  put(new IcosahedronGeometry(1, 1).scale(.12 * s, .07 * s, .075 * s), [prev[0] + .08 * s, prev[1] + .02 * s, 0], hide, .05);
  put(new IcosahedronGeometry(1, 1).scale(.06 * s, .03 * s, .05 * s), [prev[0] + .18 * s, prev[1] - .01 * s, 0], '#6a8a3a', .04);
  for (const z of [-.06, .06]) eye(put, [prev[0] + .12 * s, prev[1] + .05 * s, z * s], s * .9);
}

export function pterosaurBody(put: Put, s: number) {
  const hide = '#a65a34', belly = '#d9a070';
  put(new IcosahedronGeometry(1, 1).scale(.14 * s, .05 * s, .05 * s), [0, 0, 0], hide, .06);
  put(new IcosahedronGeometry(1, 1).scale(.1 * s, .03 * s, .035 * s), [0, -.02 * s, 0], belly, .04);
  limb(put, [.1 * s, .01 * s, 0], [.18 * s, .04 * s, 0], .022 * s, hide, .8);
  put(new IcosahedronGeometry(.04 * s, 1).scale(1.2, .9, .8), [.2 * s, .05 * s, 0], hide, .05);
  put(new ConeGeometry(.02 * s, .2 * s, 4).rotateZ(-Math.PI / 2 + .05), [.32 * s, .045 * s, 0], '#e6c08a', .04);
  put(new ConeGeometry(.018 * s, .16 * s, 4).rotateZ(Math.PI / 2 - .5), [.12 * s, .1 * s, 0], '#c4542e', .05);
  put(new ConeGeometry(.02 * s, .14 * s, 4).rotateZ(Math.PI / 2), [-.18 * s, 0, 0], hide, .05);
  for (const z of [-.025, .025]) eye(put, [.22 * s, .07 * s, z * s], s * .5);
}

/** One wing membrane, pivoting at the shoulder, extending toward +z (mirror for the other side). */
export function pterosaurWing(put: Put, s: number, side: 1 | -1) {
  const w = membrane([[.07 * s, 0, 0], [.06 * s, .01 * s, .3 * side * s], [-.02 * s, .03 * s, .62 * side * s], [-.12 * s, 0, .34 * side * s], [-.12 * s, 0, .03 * side * s]]);
  put(w, [0, 0, 0], '#b8683c', .08);
  limb(put, [.07 * s, 0, 0], [-.02 * s, .03 * s, .62 * side * s], .014 * s, '#7a3e22', .5, 4);
}
