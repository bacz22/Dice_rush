import type { CSSProperties, MutableRefObject } from 'react';
import type { EffectQuality } from '../effect-settings/preferences';
import type { AtmospherePoint } from './BoardAtmosphere';
import type { NewTheme } from './style-catalog';
import './expansion-atmosphere.css';
import { ScenicActor } from './ScenicActor';

const motifs = { dragon: 'dragon-sparks', future: 'neon-signals', journey: 'golden-clouds', tet: 'spring-lanterns' } as const;
const cloudBands = [68, 83, 94];

export function ExpansionAtmosphere({ theme, replay, anchor, project, quality = 'high' }: {
  theme: NewTheme; replay: number; quality?: Exclude<EffectQuality, 'low'>; anchor: MutableRefObject<AtmospherePoint | null>;
  project: (point: AtmospherePoint) => readonly [number, number] | undefined;
}) {
  const full = quality === 'high';
  const bands = full ? cloudBands : cloudBands.filter((_, index) => index % 2 === 0);
  const particleCount = (theme === 'tet' ? 12 : 16) / (full ? 1 : 2);
  return <div className={`board-atmosphere expansion-atmo expansion-${theme}`} data-atmosphere={motifs[theme]} aria-hidden="true">
    {theme === 'journey' ? bands.map((band, i) => <svg className="expansion-cloud" key={band}
      viewBox="0 0 200 54" style={{ '--band': band + '%', '--delay': `${-4 - i * 3}s`, '--time': `${15 + i * 3}s` } as CSSProperties}>
      <path d="M7 35q0-12 28-11 11-15 32-10 16-14 43-3 19-9 39 4 28-2 39 11 22 15-25 17H42Q7 45 7 35Z" />
      <path d="M19 33q19 5 39-2t40 0 39 0 41 0" />
    </svg>) : Array.from({ length: particleCount }, (_, i) => <i className={`expansion-mote${theme === 'tet' && i < 4 ? ' expansion-lantern' : ''}`} key={i} style={{
      '--particle-x': `${i % 2 ? 76 + (i * 13) % 22 : 4 + (i * 11) % 24}%`,
      '--particle-y': `${17 + (i * 19) % 65}%`,
      '--travel': `${i % 2 ? -27 - i * 2 : 19 + i * 3}px`, '--delay': `${-.84 * i}s`, '--time': `${6 + i % 6}s`,
      '--particle-size': `${3 + i % 5}px`,
    } as CSSProperties} />)}
    {/* Only the future map keeps a DOM flyby; Tây Du, dragon and Tết have none. */}
    {full && theme === 'future' && <ScenicActor theme={theme} replay={replay} anchor={anchor} project={project} />}
  </div>;
}
