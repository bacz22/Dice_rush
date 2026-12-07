import type { CSSProperties } from 'react';
import type { NewTheme } from './style-catalog';
import './scenic-effects.css';

const styles = {
  dragon: { effect: 'ember-wake', count: 13 },
  future: { effect: 'ion-thrust', count: 12 },
  journey: { effect: 'cloud-wake', count: 11 },
  tet: { effect: 'festival-steps', count: 12 },
} as const;

function spriteParticle(i: number, theme: NewTheme): CSSProperties {
  const side = i % 2 === 0 ? -1 : 1;
  const phase = (i * 7 % 19) / 19;
  const rise = 8 + i * 11 % 28;
  return {
    '--fx-index': i,
    '--fx-delay': `${-phase * (theme === 'dragon' ? 1.32 : theme === 'future' ? .68 : 1.8)}s`,
    '--fx-x': `${side * (20 + i * 13 % 33)}px`,
    '--fx-y': `${-rise}px`,
    '--fx-size': `${2 + i * 3 % 5}px`,
    '--fx-row': `${34 + (i * 17 % 33)}%`,
    '--fx-color': theme === 'tet' ? ['#ffdb72', '#f9a75f', '#ff6a77', '#fff0bd'][i % 4]
      : theme === 'dragon' ? (i % 3 === 0 ? '#9ceacc' : '#ffcc7d')
      : theme === 'future' ? (i % 3 === 0 ? '#b695ff' : '#8ffdff') : '#ffe3a0',
  } as CSSProperties;
}

export function ScenicEffects({ theme }: { theme: NewTheme }) {
  const { effect, count } = styles[theme];
  return <div className={`scenic-effects scenic-effects-${theme}`} data-scenic-fx={effect} aria-hidden="true">
    {theme === 'dragon' && <><span className="scenic-dragon-stream" /><span className="scenic-dragon-stream secondary" /></>}
    {theme === 'future' && <><span className="scenic-thruster" /><span className="scenic-thruster lower" /><span className="scenic-shock-ring" /></>}
    {theme === 'journey' && <><span className="scenic-cloud-streak" /><span className="scenic-cloud-streak secondary" /></>}
    {theme === 'tet' && <><span className="scenic-landing-ring" /><span className="scenic-landing-ring outer" /></>}
    {Array.from({ length: count }, (_, i) => <i key={i} className="scenic-fx-particle" style={spriteParticle(i, theme)} />)}
  </div>;
}
