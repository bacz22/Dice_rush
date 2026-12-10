import type { CSSProperties } from 'react';
import type { BranchOption } from './branch-options';
import { JOURNEY_BRANCH_SPIN_MS, type JourneyBranchScene } from './roll-presentation';

export function JourneyBranchWheel({ scene, options, playbackRate }: {
  scene: JourneyBranchScene; options: BranchOption[]; playbackRate: number;
}) {
  const selected = options.find((option) => option.id === scene.fork.pathId);
  if (!selected) return null;

  const sectors = options.length === 2 ? [...options, ...options] : options;
  const slice = 360 / sectors.length;
  const stopAngle = 3 * 360 + 360 - (sectors.indexOf(selected) + 0.5) * slice;
  const fill = sectors.map(({ color }, index) =>
    `color-mix(in srgb, ${color} 69%, #7d4e28) ${index * slice}deg ${(index + 1) * slice}deg`).join(', ');
  const style = {
    '--wheel-fill': `conic-gradient(${fill})`,
    '--wheel-stop': `${stopAngle}deg`,
    '--wheel-duration': `${JOURNEY_BRANCH_SPIN_MS / playbackRate}ms`,
    '--wheel-result': selected.color,
  } as CSSProperties;

  return <div className="journey-branch-wheel" data-testid="journey-branch-wheel" data-phase={scene.phase}
    data-path-id={scene.fork.pathId} data-sector-count={sectors.length} style={style}>
    <div className="journey-wheel-frame" aria-hidden="true">
      <div className="journey-wheel-disk">
        {sectors.map((route, index) => {
          const angle = (index + 0.5) * slice;
          const radians = angle * Math.PI / 180;
          return <span key={index} className="journey-wheel-number" style={{
            left: `${50 + Math.sin(radians) * 32}%`, top: `${50 - Math.cos(radians) * 32}%`,
            transform: `translate(-50%, -50%) rotate(${angle}deg)`,
          }}>{route.number}</span>;
        })}
      </div>
      <span className="journey-wheel-axle" />
      <span className="journey-wheel-pointer" />
    </div>
    <div className="journey-wheel-caption" role="status">
      {scene.phase === 'spin' ? 'Đang quay nhánh…' : <><i aria-hidden="true" />Nhánh {selected.number}</>}
    </div>
  </div>;
}
