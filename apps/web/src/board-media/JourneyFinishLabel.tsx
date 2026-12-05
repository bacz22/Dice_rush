import { useLayoutEffect, useRef, type RefObject } from 'react';
import './journey-landmarks.css';

export function JourneyFinishLabel({ target, goal, point: [x,y,z], project }: {
  target: RefObject<HTMLDivElement>; goal: string; point: readonly [number,number,number];
  project: (p: readonly [number,number,number]) => readonly [number, number] | undefined;
}) {
  const label = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = label.current, surface = target.current;
    if (!node || !surface) return;
    let frame = 0, last = '', nextCheck = 0;
    const update = (time: number) => {
      if (time >= nextCheck) {
        nextCheck = time + 48;
        const flat = surface.querySelector('.flat-board');
        let at: readonly [number,number] | undefined;
        if (flat?.getClientRects().length) {
          const tile = Array.from(flat.querySelectorAll<HTMLElement>('[data-board-node]')).find((t) => t.dataset.boardNode === goal);
          if (tile) {
            const rect = tile.getBoundingClientRect(), root = surface.getBoundingClientRect();
            at = [rect.left + rect.width / 2 - root.left, rect.top - root.top];
          }
        } else at = project([x,y,z]);
        const visible = !!at && at[0] > 0 && at[0] < surface.clientWidth && at[1] > -5 && at[1] < surface.clientHeight;
        const value = visible && at
          ? `${Math.round(Math.max(42, Math.min(surface.clientWidth-42, at[0])))}px ${Math.round(Math.max(26, at[1]))}px` : '';
        if (value !== last) {
          last = value;
          node.style.visibility = value ? 'visible' : 'hidden';
          if (value) node.style.translate = value;
        }
      }
      frame = requestAnimationFrame(update);
    };
    update(0);
    return () => cancelAnimationFrame(frame);
  }, [target, goal, x, y, z, project]);
  return <div className="journey-finish-label" ref={label} data-testid="journey-finish-label" aria-hidden="true">
    <span>⚑</span> Linh Sơn
  </div>;
}
