import { useLayoutEffect, useRef, type CSSProperties, type RefObject } from 'react';
import type { BranchOption } from './branch-options';
import './branch-markers.css';

type ScreenPoint = readonly [number, number];
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export function BranchMarkers({ routes, target, project3D }: {
  routes: BranchOption[]; target: RefObject<HTMLDivElement>; project3D: (nodeId: string) => ScreenPoint | undefined;
}) {
  const layer = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => {
    const svg = layer.current, surface = target.current;
    if (!svg || !surface) return;
    const marks = Array.from(svg.querySelectorAll<SVGGElement>('[data-branch-marker]'));
    let raf = 0;
    function update() {
      if (!svg || !surface) return;
      const width = surface.clientWidth, height = surface.clientHeight;
      const flat = surface.querySelector('.flat-board');
      const isFlat = Boolean(flat?.getClientRects().length);
      const bounds = isFlat ? surface.getBoundingClientRect() : undefined;
      const cells = isFlat ? Array.from(flat!.querySelectorAll<HTMLElement>('[data-board-node]')) : [];
      const project = (id: string): ScreenPoint | undefined => {
        if (!bounds) return project3D(id);
        const r = cells.find((cell) => cell.dataset.boardNode === id)?.getBoundingClientRect();
        return r && [r.left + r.width / 2 - bounds.left, r.top + r.height / 2 - bounds.top];
      };
      const visible = routes.flatMap(({ from, to }, index) => {
        const mark = marks[index]!;
        const a = project(from), b = project(to);
        if (!b || b[0] < 0 || b[1] < 0 || b[0] > width || b[1] > height) {
          mark.style.visibility = 'hidden';
          return [];
        }
        return [{ mark, a, b, x: clamp(b[0], 18, width - 18), y: clamp(b[1] - 28, 18, height - 18) }];
      });
      // Keep nearby badges separated, but let each stem retain the true destination.
      for (let i = 0; i < visible.length; i++) {
        const first = visible[i]!;
        for (const second of visible.slice(i + 1)) {
          if (Math.hypot(first.x - second.x, first.y - second.y) >= 34) continue;
          const [left, right] = first.b[0] <= second.b[0] ? [first, second] : [second, first];
          const center = clamp((left.x + right.x) / 2, 37, width - 37);
          left.x = center - 18;
          right.x = center + 18;
        }
      }
      for (const { mark, a, b: [x, y], x: bx, y: by } of visible) {
        const [road, stem, pin, badge] = Array.from(mark.children);
        road?.setAttribute('d', isFlat && a ? `M${a[0]} ${a[1]} L${x} ${y}` : '');
        stem?.setAttribute('d', `M${bx} ${by} L${x} ${y}`);
        pin?.setAttribute('transform', `translate(${x} ${y})`);
        badge?.setAttribute('transform', `translate(${bx} ${by})`);
        mark.style.visibility = 'visible';
      }
      raf = requestAnimationFrame(update);
    }
    update();
    return () => cancelAnimationFrame(raf);
  }, [routes, target, project3D]);

  if (!routes.length) return null;
  return <svg ref={layer} className="branch-markers" aria-hidden="true">
    {routes.map(({ id, to, number, color }) => <g key={id} data-branch-marker={id} data-branch-node={to}
      style={{ '--branch-color': color, visibility: 'hidden' } as CSSProperties}>
      <path className="branch-flat-road" />
      <path className="branch-stem" />
      <circle className="branch-pin" r="4" />
      <g className="branch-badge">
        <circle r="14" />
        <text dominantBaseline="central" textAnchor="middle">{number}</text>
      </g>
    </g>)}
  </svg>;
}
