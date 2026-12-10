import { useEffect, useLayoutEffect, useRef, type AnimationEvent, type MouseEvent } from 'react';
import { PVP_PATH, type LobbyModePath } from '../routes';
import { PvpSparks } from './PvpSparks';

const fireTongues = [
  ['left-edge', 'rear'], ['left-high', 'rear'], ['left-inner', 'rear'], ['center', 'rear'], ['right-inner', 'rear'], ['right-high', 'rear'],
  ['near-left', 'front'], ['amber-left', 'front'], ['gold-fork', 'front'], ['low-center', 'front'], ['amber-right', 'front'], ['near-right', 'front'],
] as const;
const cloudPuffs = ['left-cap', 'left-base', 'right-cap', 'right-base', 'high-bank', 'far-bank',
  'left-front', 'right-front', 'low-bank', 'foreground', 'high-center', 'upper-right'] as const;
const cloudAccents = [
  ['left-rear', 'rear', 'streak'], ['right-rear', 'rear', 'streak'],
  ['left-lead', 'front', 'streak'], ['left-small', 'front', 'tuft'], ['left-low', 'front', 'tuft'],
  ['right-high', 'front', 'tuft'], ['right-trail', 'front', 'streak'], ['right-low', 'front', 'tuft'],
] as const;

export type TransitionPhase = 'cover' | 'flags' | 'covered' | 'reveal';

export function isPlainLink(event: MouseEvent<HTMLAnchorElement>) {
  return !event.defaultPrevented && event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
}

export function ModeTransition({ mode, phase, onEnd }: { mode: LobbyModePath; phase: TransitionPhase; onEnd: () => void }) {
  const status = useRef<HTMLParagraphElement>(null);
  const subject = useRef<HTMLDivElement>(null);
  const pvp = mode === PVP_PATH;
  const cloudPhase = phase === 'reveal' ? 'reveal' : 'cover';
  const animation = pvp ? (phase === 'flags' ? 'pvp-flags-cross' : phase === 'reveal' ? 'pvp-fire-reveal' : 'pvp-fire-rise')
    : `pve-cloud-${cloudPhase}`;

  useLayoutEffect(() => status.current?.focus({ preventScroll: true }), []);

  useEffect(() => {
    if (phase === 'covered') return;
    let secondFrame = 0;
    let timer = 0;
    function finishIfIdle() {
      const current = subject.current?.getAnimations().find((entry) =>
        'animationName' in entry && entry.animationName === animation);
      if (current?.pending || current?.playState === 'running' || current?.playState === 'paused') {
        timer = window.setTimeout(finishIfIdle, 250);
      } else {
        onEnd();
      }
    }
    // Give the browser a chance to paint the overlay before starting the fallback clock.
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        timer = window.setTimeout(finishIfIdle, 2000);
      });
    });
    return () => {
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
      window.clearTimeout(timer);
    };
  }, [animation, phase, onEnd]);

  function finishAnimation(event: AnimationEvent<HTMLDivElement>) {
    if (phase !== 'covered' && event.target === event.currentTarget && event.animationName === animation) onEnd();
  }

  return <>
    <p className="pve-transition-status" ref={status} tabIndex={-1} role="status">Đang mở sảnh {pvp ? 'PvP' : 'PvE'}…</p>
    {pvp ? <div className="pvp-fire-transition" data-testid="pvp-fire-transition" data-phase={phase} aria-hidden="true">
      <div className="pvp-fire-sheet" ref={phase !== 'flags' ? subject : undefined} onAnimationEnd={finishAnimation}>
        <div className="pvp-fire-backplate" />
        <div className="pvp-fire-tongues">
          {fireTongues.map(([tongue, depth]) => <span className="pvp-fire-tongue" data-tongue={tongue} data-depth={depth} key={tongue}>
            <span className="pvp-fire-lick" />
          </span>)}
        </div>
      </div>
      <PvpSparks />
      {phase !== 'cover' && <div className="pvp-crossed-flags" data-testid="pvp-crossed-flags"
        ref={phase === 'flags' ? subject : undefined} onAnimationEnd={finishAnimation}>
        <span className="pvp-flag pvp-flag-left"><span className="pvp-flag-cloth" /></span>
        <span className="pvp-flag pvp-flag-right"><span className="pvp-flag-cloth" /></span>
      </div>}
    </div> : <div className="pve-cloud-transition" data-testid="pve-cloud-transition" data-phase={cloudPhase}
      data-covered={phase === 'covered' || undefined} aria-hidden="true">
      <div className="pve-cloud-bank" ref={subject} onAnimationEnd={finishAnimation}>
        {cloudPuffs.map((puff) => <span className="pve-cloud-puff" data-puff={puff} key={puff} />)}
        {cloudAccents.map(([accent, depth, shape]) => <span key={accent} data-accent={accent} data-depth={depth} data-shape={shape}
          className={`pve-cloud-accent ${shape === 'tuft' ? 'pve-cloud-puff' : 'pve-cloud-streak'}`} />)}
      </div>
    </div>}
  </>;
}
