import { useEffect, useRef, type CSSProperties, type MutableRefObject } from 'react';
import type { EffectQuality } from '../effect-settings/preferences';
import type { ThemeId } from './style-catalog';
import { ExpansionAtmosphere } from './ExpansionAtmosphere';
import './board-atmosphere.css';

export type AtmospherePoint = readonly [number, number, number];
const weather = { frost: 'snow', ember: 'embers', forest: 'fireflies', canyon: 'clouds' } as const;
const count = { snow: 32, embers: 18, fireflies: 17, clouds: 4 } as const;
const sample = (n: number) => { const v = Math.sin(n * 21.1687 + .71) * 43276.95; return v - Math.floor(v); };
const fxNodes = Object.fromEntries(Object.entries(count).map(([kind, total]) => [kind, Array.from({ length: total }, (_, i) => {
  const a = sample(i + 1), b = sample(i * 9 + 3), c = sample(i * 21 + 6), d = sample(i * 15 + 11);
  const isFlies = kind === 'fireflies' || kind === 'embers';
  return { '--at-x': `${isFlies ? 10 + 80 * a : 100 * a}%`,
    '--at-y': `${kind === 'clouds' ? [5, 76, 89, 23][i] : 25 + 66 * b}%`, '--at-size': `${2.2 + 4.8 * c}px`,
    '--at-time': `${(kind === 'clouds' ? 14 : 8) + 7 * d}s`, '--at-delay': `${-(kind === 'clouds' ? [4.5, 9, 8.5, 4][i] : 19 * b)}s`,
    '--at-drift': `${20 + 82 * d}px` } as CSSProperties;
})])) as Record<(typeof weather)[keyof typeof weather], CSSProperties[]>;

function Cloud() {
  return <svg viewBox="0 0 240 88" preserveAspectRatio="none" focusable="false">
    <path className="atmo-cloud-body" d="M14 68C5 58 15 47 38 45c5-13 24-20 43-15C96 5 126 3 149 24c19-9 45-2 51 13 23-1 39 7 36 20-2 17-29 24-58 23H56C35 80 20 77 14 68Z" />
    <path className="atmo-cloud-light" d="M20 61c2-8 14-12 30-13 8-14 27-15 37-10 14-24 38-26 59-7 17-9 39-4 48 10 20-1 36 5 35 13-17-3-37 3-49 0-26-8-45 7-65 3-17-4-38 5-52 4-16-2-29 2-43 0Z" />
    <path className="atmo-cloud-wisp" d="M2 72c40 12 78 5 111 4s75 5 114-3c-18 8-43 11-72 11H53C27 84 9 80 2 72Z" />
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

function Eruption({ vent, project }: {
  vent: MutableRefObject<AtmospherePoint | null>;
  project: (point: AtmospherePoint) => readonly [number, number] | undefined;
}) {
  const mark = useRef<HTMLDivElement>(null);
  useEffect(() => {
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
  }, [project, vent]);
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

export function BoardAtmosphere({ theme, vent, project, quality = 'high', scenicReplay = 0 }: {
  theme: ThemeId; quality?: Exclude<EffectQuality, 'low'>; scenicReplay?: number; vent: MutableRefObject<AtmospherePoint | null>;
  project: (point: AtmospherePoint) => readonly [number, number] | undefined;
}) {
  if (theme === 'dragon' || theme === 'future' || theme === 'journey' || theme === 'tet') {
    return <ExpansionAtmosphere theme={theme} quality={quality} replay={scenicReplay} anchor={vent} project={project} />;
  }
  const kind = weather[theme];
  const full = quality === 'high';
  const particles = full ? fxNodes[kind] : fxNodes[kind].filter((_, index) => index % 2 === 0);
  return <div className={`board-atmosphere atmo-${kind}`} data-atmosphere={kind} aria-hidden="true">
    {full && <ScenicAccent kind={kind} />}
    {particles.map((style, index) => <i key={index} className="atmo-particle" style={style}>{kind === 'clouds' && <Cloud />}</i>)}
    {full && kind === 'embers' && <Eruption vent={vent} project={project} />}
  </div>;
}
