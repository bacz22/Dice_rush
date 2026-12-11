import { useEffect, useId, useRef, type CSSProperties, type MutableRefObject } from 'react';
import type { EffectQuality } from '../effect-settings/preferences';
import type { ThemeId } from './style-catalog';
import { ExpansionAtmosphere } from './ExpansionAtmosphere';
import './board-atmosphere.css';

export type AtmospherePoint = readonly [number, number, number];
const weather = { frost: 'snow', ember: 'embers', forest: 'fireflies', canyon: 'clouds', dino: 'clouds' } as const;
const count = { snow: 32, embers: 18, fireflies: 17, clouds: 4 } as const;
const sample = (n: number) => { const v = Math.sin(n * 21.1687 + .71) * 43276.95; return v - Math.floor(v); };
const fxNodes = Object.fromEntries(Object.entries(count).map(([kind, total]) => [kind, Array.from({ length: total }, (_, i) => {
  const a = sample(i + 1), b = sample(i * 9 + 3), c = sample(i * 21 + 6), d = sample(i * 15 + 11);
  const isFlies = kind === 'fireflies' || kind === 'embers';
  return { '--at-x': `${isFlies ? 10 + 80 * a : 100 * a}%`,
    '--at-y': `${kind === 'clouds' ? [4, 78, 88, 15][i] : 25 + 66 * b}%`, '--at-size': `${2.2 + 4.8 * c}px`,
    '--at-time': `${(kind === 'clouds' ? 14 : 8) + 7 * d}s`, '--at-delay': `${-(kind === 'clouds' ? [4.5, 10, 4.5, 12.5][i] : 19 * b)}s`,
    '--at-drift': `${20 + 82 * d}px` } as CSSProperties;
})])) as Record<(typeof weather)[keyof typeof weather], CSSProperties[]>;

function Cloud() {
  const tint = useId();
  return <svg viewBox="0 0 240 104" focusable="false">
    <defs>
      <linearGradient id={tint} x2=".2" y2="1">
        <stop stopColor="#fffaea" />
        <stop offset=".55" stopColor="#f8eddf" />
        <stop offset="1" stopColor="#b2cddb" />
      </linearGradient>
    </defs>
    <path className="atmo-cloud-body" fill={`url(#${tint})`} d="M20 83C3 73 13 54 37 52c1-14 17-22 36-19C79 14 94 5 110 8c17-3 34 8 37 22 21-8 43 3 45 17 23-4 41 8 40 22-1 19-26 26-57 25H64c-17 1-36-4-44-11Z" />
    <path fill="#fffbec" opacity=".63" d="M26 65c8-9 18-8 28-8 4-11 19-17 32-14 6-18 18-26 29-23 9 1 18 6 22 16-9-5-19-5-28 1 7 2 11 7 13 12-18-8-34-3-45 8-15-4-33-3-51 8Z" />
    <path fill="#d4e1e6" opacity=".73" d="M150 57c10-11 26-12 39-8-9 0-14 7-16 13 17-6 38-5 48 4 8 11-12 19-37 22H67c-18-1-29-4-42-11 42 7 65-10 96-10 10 0 28 2 37-4l-8-6Z" />
  </svg>;
}

function ScenicAccent({ kind }: { kind: (typeof weather)[keyof typeof weather] }) {
  switch (kind) {
    case 'clouds':
      return <div className="atmo-flock" data-atmo-accent="flock">
        {[0, 1, 2, 3].map((index) => <svg key={index} viewBox="0 0 32 14" className="atmo-bird">
          <path d="M2 8c5-2 10-1 14 3 3-5 8-8 14-8" />
        </svg>)}
      </div>;
    case 'snow':
      return <div className="atmo-aurora" data-atmo-accent="aurora">
        <span /><span />
        <svg viewBox="0 0 500 98" preserveAspectRatio="none" focusable="false">
          <path className="atmo-aurora-tail" d="M-20 18C59 28 67 61 137 53s90-47 149-41 98 51 234 18v13c-136 36-181-14-234-19s-83 31-145 40S53 41-20 29Z" />
          <path className="atmo-aurora-ribbon" d="M-20 18C59 28 67 61 137 53s90-47 149-41 98 51 234 18" />
        </svg>
      </div>;
    case 'fireflies':
      return <div className="atmo-sunbeams" data-atmo-accent="sunbeams"><span /><span /><span /></div>;
    default:
      return null;
  }
}

function Eruption({ vent, project, paused }: {
  vent: MutableRefObject<AtmospherePoint | null>;
  project: (point: AtmospherePoint) => readonly [number, number] | undefined;
  paused: boolean;
}) {
  const mark = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (paused) return;
    let frame = 0, last = '';
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      const node = mark.current;
      if (!node) return;
      const p = vent.current && project(vent.current);
      const board = node.parentElement;
      const coords = p && board && p[0] > -100 && p[0] < board.clientWidth + 100
        && p[1] > -100 && p[1] < board.clientHeight + 100 ? `${Math.round(p[0])}px ${Math.round(p[1])}px` : '';
      if (coords !== last) {
        last = coords;
        node.style.visibility = coords ? 'visible' : 'hidden';
        if (coords) node.style.translate = coords;
      }
      frame = window.requestAnimationFrame(update);
    };
    function change() {
      cancelAnimationFrame(frame);
      if (mark.current) mark.current.style.visibility = 'hidden';
      last = '';
      if (!motion.matches) update();
    }
    change();
    motion.addEventListener('change', change);
    return () => { cancelAnimationFrame(frame); motion.removeEventListener('change', change); };
  }, [paused, project, vent]);
  return <div ref={mark} className="atmo-eruption" data-testid="volcano-plume" style={{ visibility: 'hidden' }}>
    <span className="atmo-vent-glow" />
    <div className="atmo-lava-fountain" data-atmo-accent="lava-fountain">
      {[-35, 3, 40].map((x, index) => <span key={x} style={{
        '--jet-tilt': `${x * .65}deg`, '--jet-height': `${54 + (index === 1 ? 25 : 0)}px`,
        '--eruption-delay': `${index * .14}s`,
      } as CSSProperties} />)}
    </div>
    {Array.from({ length: 5 }, (_, index) => <span key={index} className="atmo-smoke" style={{
      '--eruption-delay': `${index * .26}s`, '--eruption-x': `${8 + 38 * sample(index + 14)}px`, '--eruption-height': `${40 + 70 * sample(index + 4)}px`,
    } as CSSProperties} />)}
    {Array.from({ length: 14 }, (_, index) => <span key={index} className="atmo-lava-spark" style={{
      '--eruption-delay': `${.09 * (index % 6)}s`, '--eruption-x': `${(index - 6.5) * (8 + sample(index) * 7)}px`,
      '--eruption-height': `${40 + 105 * sample(index + 81)}px`,
    } as CSSProperties} />)}
  </div>;
}

export function BoardAtmosphere({ theme, vent, project, quality = 'high', scenicReplay = 0, paused = false }: {
  theme: ThemeId; quality?: Exclude<EffectQuality, 'low'>; scenicReplay?: number; vent: MutableRefObject<AtmospherePoint | null>; paused?: boolean;
  project: (point: AtmospherePoint) => readonly [number, number] | undefined;
}) {
  if (theme === 'dragon' || theme === 'future' || theme === 'journey' || theme === 'tet') {
    return <ExpansionAtmosphere theme={theme} quality={quality} replay={scenicReplay} anchor={vent} project={project} />;
  }
  const kind = weather[theme];
  const full = quality === 'high';
  const particles = full ? fxNodes[kind] : fxNodes[kind].filter((_, index) => index % 2 === 0);
  return <div className={`board-atmosphere atmo-${kind}`} data-atmosphere={kind} data-ember-paused={kind === 'embers' && paused || undefined} aria-hidden="true">
    {full && <ScenicAccent kind={kind} />}
    {particles.map((style, index) => <i key={index} className="atmo-particle" style={style}>{kind === 'clouds' && <Cloud />}</i>)}
    {full && kind === 'embers' && <Eruption vent={vent} project={project} paused={paused} />}
  </div>;
}
