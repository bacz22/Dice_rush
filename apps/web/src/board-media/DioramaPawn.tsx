import { useEffect, useMemo } from 'react';
import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DodecahedronGeometry,
  Euler, ExtrudeGeometry, IcosahedronGeometry, Matrix4, OctahedronGeometry, Quaternion, Shape, TorusGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PawnShape } from './style-catalog';

type Vec = [number, number, number];
type Paint = 'main' | 'trim' | 'dark' | 'silver' | 'leather' | 'skin' | 'cloak' | 'light';
const zero: Vec = [0, 0, 0];
const one: Vec = [1, 1, 1];
export const DIORAMA_PAWN_BASE_YAW = -2.22;

function buildPawn(shape: PawnShape, primary: string, accent: string) {
  const paints: Record<Paint, Color> = {
    main: new Color(primary), trim: new Color(accent), dark: new Color('#263040'),
    silver: new Color('#e8e6e1'), leather: new Color('#49313b'), skin: new Color('#e9b78c'),
    cloak: new Color({ classic: '#943858', flame: '#562c38', crystal: '#145b51', comet: '#372b69' }[shape]),
    light: new Color(accent).lerp(new Color('#ffffff'), .35),
  };
  const parts: BufferGeometry[] = [], glows: BufferGeometry[] = [];
  const add = (source: BufferGeometry, p: Vec, paint: Paint, r = zero, s = one) => {
    const g = source.index ? source.toNonIndexed() : source;
    if (g !== source) source.dispose();
    const m = new Matrix4().compose(new Vector3(...p), new Quaternion().setFromEuler(new Euler(...r)), new Vector3(...s));
    const rgb = new Float32Array(g.getAttribute('position').count * 3);
    const base = paints[paint];
    for (let i = 0; i < rgb.length; i += 3) {
      rgb[i] = base.r; rgb[i + 1] = base.g; rgb[i + 2] = base.b;
    }
    g.setAttribute('color', new BufferAttribute(rgb, 3));
    g.applyMatrix4(m);
    (paint === 'light' ? glows : parts).push(g);
  };
  const box = (p: Vec, dim: Vec, c: Paint, r = zero) => add(new BoxGeometry(...dim), p, c, r);
  const tube = (p: Vec, a: number, b: number, h: number, c: Paint, sides = 8, r = zero, s = one) => add(new CylinderGeometry(a, b, h, sides), p, c, r, s);
  const faceted = (p: Vec, size: number, c: Paint, s = one, r = zero) => add(new DodecahedronGeometry(size), p, c, r, s);
  const gem = (p: Vec, size: number, c: Paint, s = one, r = zero) => add(new OctahedronGeometry(size), p, c, r, s);
  const ring = (p: Vec, radius: number, width: number, c: Paint, r = zero, s = one) =>
    add(new TorusGeometry(radius, width, 5, 16), p, c, r, s);
  const panel = (points: readonly [number, number][], p: Vec, c: Paint, r = zero, s = one) => {
    const curve = new Shape();
    curve.moveTo(...points[0]);
    for (const point of points.slice(1)) curve.lineTo(...point);
    curve.closePath();
    const g = new ExtrudeGeometry(curve, { depth: .022, bevelEnabled: true, bevelThickness: .008, bevelSize: .008, bevelSegments: 1 });
    add(g, p, c, r, s);
  };
  const star = (p: Vec, size: number, c: Paint) => {
    const points = Array.from({ length: 8 }, (_, i): [number, number] => {
      const a = Math.PI / 2 + i * Math.PI / 4, r = size * (i % 2 ? .38 : 1);
      return [Math.cos(a) * r, Math.sin(a) * r];
    });
    panel(points, p, c);
  };
  const cape: [number, number][] = [[-.085,.10],[.082,.10],[.15,-.17],[.04,-.132],[-.115,-.182]];
  const shield: [number, number][] = [[-.081,.092],[.077,.092],[.086,.021],[.056,-.06],[0,-.104],[-.057,-.059],[-.086,.019]];
  const visor: [number, number][] = [[-.082,.023],[.082,.023],[.064,-.017],[0,-.03],[-.064,-.017]];
  const mould = (bend: number, side: number, top: number, c: Paint) => {
    const s = Math.sign(side);
    tube([side, .313, .048], .044, .045, .126, c, 7, [bend, 0, s * .22]);
    faceted([side + .016*s, .257, .081], .044, c, [1,.95,1.02]);
    faceted([side, top, .031], .066, 'main', [1.17,.80,.97]);
  };

  // A two-tier game-piece base keeps the silhouette clear on every map.
  tube([0,.022,0],.199,.216,.044,'dark',12);
  tube([0,.052,0],.178,.203,.025,'trim',12);
  tube([0,.068,0],.172,.179,.014,'cloak',12);
  for (const x of [-.104,.104]) gem([x,.056,.158],.022,'light',[1,.72,.70]);

  if (shape === 'classic') {
    for (const x of [-.064,.064]) {
      box([x,.113,.038],[.09,.08,.137],'dark');
      box([x,.123,.094],[.078,.053,.047],'trim');
      tube([x,.19,.021],.039,.044,.105,'silver',6,[.08,0,0]);
    }
    tube([0,.287,0],.144,.106,.24,'main',7,zero,[1,1,.78]);
    panel(cape,[0,.291,-.107],'cloak',[.18,0,.14],[1.21,1.15,1]);
    panel([[-.098,.076],[.096,.076],[.064,-.055],[0,-.083],[-.062,-.055]],[0,.311,.102],'trim');
    star([0,.323,.133],.045,'main');
    mould(.15,.148,.358,'silver'); mould(.22,-.148,.358,'silver');
    faceted([0,.491,.012],.122,'silver',[1.08,1.13,1.06]);
    panel(visor,[0,.485,.122],'dark');
    box([0,.509,.129],[.149,.021,.024],'trim');
    box([0,.466,.142],[.023,.049,.029],'trim',[.08,0,0]);
    panel([[-.039,-.017],[-.075,.05],[-.073,.103],[-.030,.145],[.034,.143],[.022,.035],[.052,-.021]],[0,.603,-.029],'cloak',[0,Math.PI/2,0]);
    tube([0,.605,0],.045,.068,.033,'trim',8);
    panel(shield,[-.177,.27,.139],'dark',[.05,-.22,-.16],[1.18,1.16,1]);
    panel(shield,[-.177,.27,.157],'main',[.05,-.22,-.16]);
    star([-.174,.27,.19],.054,'light');
    gem([.169,.324,.114],.05,'trim',[.82,1,.65]);
  } else if (shape === 'flame') {
    for (const x of [-.079,.079]) box([x,.117,.052],[.113,.086,.15],'leather');
    tube([0,.264,0],.14,.159,.263,'main',8,zero,[1,1,.82]);
    box([0,.279,.114],[.213,.034,.035],'dark');
    box([0,.281,.139],[.052,.051,.028],'trim');
    box([0,.315,-.128],[.225,.19,.106],'leather');
    for (const x of [-.071,.071]) box([x,.349,.111],[.025,.12,.026],'trim',[.10,0,x*2]);
    mould(.09,.165,.34,'leather'); mould(.12,-.165,.34,'leather');
    faceted([0,.432,.027],.112,'skin',[1.10,.97,1.09]);
    box([0,.46,.132],[.177,.035,.025],'leather');
    for (const x of [-.043,.043]) {
      ring([x,.461,.149],.038,.009,'trim');
      faceted([x,.459,.15],.036,'dark',[1,1,.32]);
      gem([x-.012,.47,.158],.012,'silver');
    }
    panel([[-.059,.013],[0,.027],[.059,.013],[.050,-.03],[0,-.052],[-.050,-.03]],[0,.405,.113],'leather');
    tube([0,.536,.023],.101,.142,.103,'main',9);
    tube([0,.49,.025],.149,.157,.026,'trim',10,zero,[1,1,.85]);
    box([0,.529,.152],[.083,.073,.034],'dark');
    ring([0,.53,.178],.038,.009,'trim');
    faceted([0,.53,.181],.029,'light',[1,1,.56]);
    gem([-.179,.267,.134],.069,'light',[.64,1.13,.78],[0,.38,-.36]);
    gem([-.182,.237,.151],.05,'main',[.79,.89,.8],[0,0,.45]);
    tube([.188,.264,.13],.014,.017,.224,'leather',6,[.06,0,-.28]);
    box([.22,.392,.131],[.147,.064,.065],'dark',[0,.08,-.20]);
    box([.251,.394,.132],[.044,.054,.061],'silver',[0,.08,-.20]);
  } else if (shape === 'crystal') {
    for (const x of [-.063,.063]) box([x,.112,.057],[.083,.079,.135],'leather');
    tube([0,.253,0],.103,.132,.242,'main',7,zero,[1,1,.81]);
    panel(cape,[0,.279,-.105],'cloak',[.20,0,-.16],[1.25,1.1,1]);
    tube([0,.353,0],.094,.161,.096,'cloak',7,zero,[1,1,.8]);
    panel([[-.122,.028],[.117,.051],[.069,-.044],[0,-.081],[-.053,-.051]],[0,.353,.098],'main');
    gem([.047,.343,.14],.033,'trim',[.89,1.07,.43],[0,0,-.55]);
    tube([0,.218,0],.119,.115,.029,'leather',7,zero,[1,1,.88]);
    mould(.12,.118,.326,'cloak'); mould(.22,-.118,.326,'cloak');
    faceted([0,.471,-.011],.132,'cloak',[1.03,1.18,1.1]);
    faceted([0,.456,.065],.091,'skin',[.82,.95,1.02]);
    tube([-.018,.57,-.019],.006,.138,.183,'main',7,[.23,0,.18]);
    panel([[-.118,.02],[0,.081],[.117,.023],[.07,-.042],[0,.004],[-.07,-.039]],[0,.503,.108],'trim');
    box([-.034,.463,.139],[.022,.012,.013],'dark'); box([.034,.463,.139],[.022,.012,.013],'dark');
    ring([-.181,.333,.114],.107,.017,'leather',[0,.07,-.26],[.75,1.38,1]);
    ring([-.180,.332,.123],.101,.006,'trim',[0,.07,-.26],[.75,1.38,1]);
    tube([.133,.328,-.083],.036,.037,.25,'leather',7,[.18,0,-.34]);
    for (const [x,z] of [[.142,-.075],[.172,-.099],[.204,-.088]]) {
      tube([x,.446,z],.008,.01,.126,'silver',5,[.16,0,-.27]);
      gem([x+.016,.504,z-.01],.024,'main',[.65,1.35,.46]);
    }
  } else {
    tube([0,.217,0],.107,.173,.257,'cloak',8,zero,[1,1,.87]);
    tube([0,.116,0],.153,.168,.026,'trim',8,zero,[1,1,.88]);
    panel(cape,[0,.279,-.092],'main',[.18,0,-.15],[1.23,1.14,1]);
    panel([[-.052,.081],[.066,.083],[.04,-.108],[0,-.126],[-.031,-.089]],[0,.256,.104],'main');
    star([0,.245,.133],.05,'trim');
    mould(.13,.133,.342,'main'); mould(.2,-.131,.333,'main');
    faceted([0,.435,.034],.107,'skin',[.9,.96,1]);
    panel([[-.071,.014],[-.039,.023],[0,.004],[.04,.022],[.07,.014],[.045,-.077],[0,-.117],[-.046,-.078]],[0,.428,.115],'silver');
    box([.027,.457,.125],[.027,.014,.019],'dark'); box([-.027,.457,.125],[.027,.014,.019],'dark');
    tube([0,.53,.021],.156,.183,.064,'cloak',10,[.09,0,-.095],[1,1,.92]);
    tube([-.02,.588,.006],.092,.134,.099,'main',8,[.03,0,.26]);
    tube([-.054,.676,-.005],.026,.094,.184,'main',7,[.03,0,.40]);
    gem([-.086,.765,-.008],.04,'main',[.60,1.45,.61]);
    tube([-.007,.563,.009],.128,.148,.026,'trim',8,[.03,0,.11]);
    gem([.018,.581,.129],.034,'light',[.73,1.16,.64]);
    tube([.186,.322,.126],.015,.023,.468,'leather',6,[.02,0,-.12]);
    ring([.22,.592,.129],.077,.012,'trim',[.10,.29,-.22]);
    ring([.22,.593,.129],.065,.009,'main',[.71,-.49,0]);
    gem([.22,.594,.13],.046,'light',[.78,1.32,.76],[0,.22,-.1]);
    for (const [x,y,z] of [[.284,.662,.141],[.164,.638,.144],[.27,.533,.16]]) gem([x,y,z],.014,'light');
  }
  const solid = mergeGeometries(parts), light = mergeGeometries(glows);
  parts.forEach((g) => g.dispose());
  glows.forEach((g) => g.dispose());
  return { solid, light };
}

export function DioramaPawn({ shape, primary, accent, turn = 0 }: { shape: PawnShape; primary: string; accent: string; turn?: number }) {
  const { solid, light } = useMemo(() => buildPawn(shape, primary, accent), [shape, primary, accent]);
  useEffect(() => () => { solid.dispose(); light.dispose(); }, [solid, light]);
  return <group rotation={[0, DIORAMA_PAWN_BASE_YAW + turn, 0]}>
    <mesh geometry={solid} castShadow><meshStandardMaterial vertexColors roughness={.62} metalness={.12} /></mesh>
    <mesh geometry={light}><meshBasicMaterial vertexColors toneMapped={false} /></mesh>
  </group>;
}
