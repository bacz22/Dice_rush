import { useLayoutEffect, useRef, type CSSProperties, type RefObject } from 'react';
import { impactStyle, outcomeText, type ImpactKind, type TileImpact } from './tile-impacts';
import type { Appearance } from '../adventure/types';
import { pawnShape, type PawnShape } from './style-catalog';
import { PawnImpact } from './PawnImpact';
import './tile-impacts.css';

export type TileImpactAnchor = TileImpact & { point: readonly [number, number, number]; playbackRate: number };
type Project = (impact: TileImpactAnchor) => readonly [number, number] | undefined;

const icon = {
  BOOST: 'M16 5 5 17h6v10h10V17h6z',
  TRAP: 'm16 3 14 24H2z M16 11v7 M16 23h.01',
  COIN: 'M16 3a13 13 0 1 0 0 26 13 13 0 0 0 0-26zm0 6 7 7-7 7-7-7z',
  MYSTERY: 'M9 11c0-8 14-8 14 0 0 6-7 5-7 10m0 5h.01',
  SHIELD: 'M16 3 5 7v8c0 6 4 10 11 14 7-4 11-8 11-14V7z M10 16l4 4 8-9',
} satisfies Record<ImpactKind, string>;

export function ImpactIcon({ kind }: { kind: ImpactKind }) {
  const outline = kind === 'TRAP' || kind === 'SHIELD' || kind === 'MYSTERY';
  return <svg viewBox="0 0 32 32" aria-hidden="true">
    <path d={icon[kind]} fill={outline ? 'none' : 'currentColor'} fillRule="evenodd"
      stroke={outline ? 'currentColor' : 'none'} strokeWidth={2.7} strokeLinejoin="round" strokeLinecap="round" />
  </svg>;
}

function ImpactMark({ impact, project, coinValue, shape }: { impact: TileImpactAnchor; project: Project; coinValue: number; shape: PawnShape }) {
  const marker = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    let raf = 0;
    const update = () => {
      const node = marker.current;
      if (!node) return;
      const coords = project(impact);
      const container = node.parentElement;
      const width = container?.clientWidth ?? 0, height = container?.clientHeight ?? 0;
      const visible = coords && coords[0] >= 0 && coords[1] >= 0 && coords[0] <= width && coords[1] <= height;
      node.style.visibility = visible ? 'visible' : 'hidden';
      if (visible) {
        const [x, y] = coords;
        node.style.translate = `${x}px ${y}px`;
        node.style.setProperty('--label-shift', `${Math.max(70, Math.min(width - 70, x)) - x}px`);
        node.dataset.impactEdge = y < Math.min(108, height * .32) ? 'top' : 'inside';
      }
      raf = requestAnimationFrame(update);
    };
    update();
    return () => cancelAnimationFrame(raf);
  }, [project, impact]);
  const style = impactStyle[impact.kind];
  const title = impact.kind === 'COIN' ? `+${coinValue} xu` : style.title;
  return <div ref={marker} className="tile-impact" data-tile-impact={impact.kind} data-impact-node={impact.nodeId}
    style={{ '--fx': style.color, '--shade': style.shade, '--duration': `${style.lifetime / impact.playbackRate}ms`, visibility: 'hidden' } as CSSProperties}>
    <div className="tile-impact-bloom" />
    <div className="tile-impact-wave" /><div className="tile-impact-wave tile-impact-echo" />
    <div className="tile-impact-motes">
      {Array.from({ length: 12 }, (_, index) => <i key={index} style={{
        '--a': `${index * 30 + 15}deg`, '--delay': `${(index % 4) * 29 / impact.playbackRate}ms`, '--splay': `${(index - 5.5) * 7}px`,
      } as CSSProperties} />)}
    </div>
    <PawnImpact shape={shape} kind={impact.kind} playbackRate={impact.playbackRate} />
    <div className="tile-impact-emblem"><ImpactIcon kind={impact.kind} /></div>
    <div className="tile-impact-title">{impact.outcome ? <>
      <span className="tile-impact-question">{title}</span>
      <span className="tile-impact-reveal">{outcomeText[impact.outcome]}</span>
    </> : title}</div>
  </div>;
}

export function TileImpactLayer({ effects, target, coinValue, project3D, playerAppearances }: {
  effects: TileImpactAnchor[]; target: RefObject<HTMLDivElement>; coinValue: number; project3D: Project; playerAppearances: Record<string, Appearance>;
}) {
  const projectRef = useRef<Project>();
  projectRef.current ??= (impact) => {
    const surface = target.current;
    const flat = surface?.querySelector('.flat-board');
    // R3F leaves its unused fallback inside the canvas DOM, with no layout box.
    if (!surface || !flat || !flat.getClientRects().length) return project3D(impact);
    // Node IDs are supplied by the board. Compare strings without building a selector.
    const tile = Array.from(flat.querySelectorAll<HTMLElement>('[data-board-node]'))
      .find((node) => node.dataset.boardNode === impact.nodeId);
    if (!tile) return undefined;
    const tileRect = tile.getBoundingClientRect(), bounds = surface.getBoundingClientRect();
    return [tileRect.left - bounds.left + tileRect.width / 2, tileRect.top - bounds.top + tileRect.height / 2];
  };
  return <div className="tile-impact-layer" aria-hidden="true">
    {effects.map((impact) => <ImpactMark key={impact.key} impact={impact} project={projectRef.current!} coinValue={coinValue} shape={pawnShape(playerAppearances[impact.playerId]?.pawn?.id)} />)}
  </div>;
}
