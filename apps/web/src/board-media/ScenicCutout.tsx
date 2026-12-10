import { useId, type CSSProperties, type ReactNode } from 'react';

export const useScenicId = () => 'scenic-' + useId().replace(/[^a-zA-Z0-9_-]/g, '_');

// Each piece keeps its painted pixels. A joint only rotates/translates that piece
// and its descendants; there is no raster-mesh displacement or stretching.
export function ScenicCutout({ sheet, id, shape }: { sheet: string; id: string; shape: string }) {
  return <>
    <defs><clipPath id={id}><path d={shape} /></clipPath></defs>
    <g clipPath={`url(#${id})`}><use href={`#${sheet}`} /></g>
  </>;
}

export function ScenicJoint({ name, x, y, children }: {
  name: string; x: number; y: number; children: ReactNode;
}) {
  return <g className="scenic-joint" data-joint={name} style={{ '--pivot': `${x}px ${y}px` } as CSSProperties}>{children}</g>;
}
