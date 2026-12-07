import { useEffect, useRef, type MutableRefObject } from 'react';
import type { AtmospherePoint } from './BoardAtmosphere';
import { DragonFlyby } from './DragonFlyby';
import { SpaceshipFlyby } from './SpaceshipFlyby';
import { MonkeyCloudFlyby } from './MonkeyCloudFlyby';
import { LionDanceActor } from './LionDanceActor';
import { ScenicEffects } from './ScenicEffects';
import type { NewTheme } from './style-catalog';
import './scenic-actors.css';

const actors = { dragon: DragonFlyby, future: SpaceshipFlyby, journey: MonkeyCloudFlyby, tet: LionDanceActor };

export function ScenicActor({ theme, replay, anchor, project }: {
  theme: NewTheme; replay: number; anchor: MutableRefObject<AtmospherePoint | null>;
  project: (point: AtmospherePoint) => readonly [number, number] | undefined;
}) {
  const Art = actors[theme];
  const actor = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (theme !== 'tet') return;
    let frame = 0, last = '', nextCheck = 0;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = (time: number) => {
      if (time >= nextCheck) {
        nextCheck = time + 40;
        const element = actor.current;
        const parent = element?.parentElement;
        const point = anchor.current ? project(anchor.current) : undefined;
        if (point && element && parent) {
          const x = Math.round(point[0]), y = Math.round(point[1]), coords = `${x}/${y}`;
          if (coords !== last) {
            last = coords;
            element.style.setProperty('--lion-x', `${x}px`);
            element.style.setProperty('--lion-y', `${y}px`);
            element.style.visibility = x >= 0 && x <= parent.clientWidth && y >= 0 && y <= parent.clientHeight ? 'visible' : 'hidden';
          }
        } else if (element && last) {
          last = '';
          element.style.removeProperty('--lion-x');
          element.style.removeProperty('--lion-y');
          element.style.visibility = '';
        }
      }
      frame = requestAnimationFrame(update);
    };
    function reset() {
      cancelAnimationFrame(frame);
      if (!motion.matches) frame = requestAnimationFrame(update);
    }
    reset();
    motion.addEventListener('change', reset);
    return () => { cancelAnimationFrame(frame); motion.removeEventListener('change', reset); };
  }, [theme, replay, anchor, project]);
  return <div ref={actor} className={`scenic-actor scenic-${theme}`} data-scenic-actor={theme} aria-hidden="true" key={replay}>
    {theme === 'tet' && <span className="scenic-lion-shadow" />}
    <div className="scenic-pose">
      {theme !== 'tet' && <ScenicEffects theme={theme} />}
      <Art />
    </div>
    {theme === 'tet' && <ScenicEffects theme={theme} />}
  </div>;
}
