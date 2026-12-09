import { useLayoutEffect, useRef, type CSSProperties, type RefObject } from 'react';
import type { BoardTileConfig } from '@dice-rush/shared-types';
import { describeBoardItem, type InspectableBoardItem } from './tile-item-info';
import { TileBadge } from './tile-signs';
import './tile-item-tooltip.css';

type Project = (point: readonly [number, number, number]) => readonly [number, number] | undefined;

export function TileItemTooltip({
  item,
  config,
  target,
  project3D,
  onClose,
}: {
  item: InspectableBoardItem;
  config?: Partial<BoardTileConfig>;
  target: RefObject<HTMLDivElement>;
  project3D: Project;
  onClose: () => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const info = describeBoardItem(item, config);

  useLayoutEffect(() => {
    let raf = 0;
    const sync = () => {
      const card = cardRef.current;
      const surface = target.current;
      if (!card || !surface) return;

      let coords: readonly [number, number] | undefined;
      const flat = surface.querySelector('.flat-board');
      if (flat && flat.getClientRects().length) {
        const tile = Array.from(flat.querySelectorAll<HTMLElement>('[data-board-node]')).find(
          (node) => node.dataset.boardNode === item.id,
        );
        if (tile) {
          const tileRect = tile.getBoundingClientRect();
          const bounds = surface.getBoundingClientRect();
          coords = [tileRect.left - bounds.left + tileRect.width / 2, tileRect.top - bounds.top + tileRect.height / 2];
        }
      } else {
        coords = project3D(item.point);
      }

      const width = surface.clientWidth;
      const height = surface.clientHeight;
      const visible = coords && coords[0] >= 0 && coords[1] >= 0 && coords[0] <= width && coords[1] <= height;
      card.style.visibility = visible ? 'visible' : 'hidden';

      if (visible && coords) {
        const [x, y] = coords;
        const halfW = Math.min(126, width / 2 - 12);
        const clampedX = Math.max(halfW, Math.min(width - halfW, x));
        card.style.translate = `${x}px ${y}px`;
        card.style.setProperty('--tip-shift', `${clampedX - x}px`);
        card.dataset.tipEdge = y < Math.min(130, height * 0.36) ? 'top' : 'above';
      }

      raf = requestAnimationFrame(sync);
    };

    sync();
    return () => cancelAnimationFrame(raf);
  }, [item, target, project3D]);

  return (
    <div
      ref={cardRef}
      className="tile-item-popover"
      role="status"
      aria-live="polite"
      data-testid="tile-item-tooltip"
      data-item-kind={info.kind}
      data-item-node={item.id}
      style={{ '--item-accent': info.accent, visibility: 'hidden' } as CSSProperties}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
    >
      <div className="tile-item-popover-head">
        <TileBadge kind={info.sign} />
        <div className="tile-item-popover-title">
          <strong>{info.title}</strong>
          <span className="tile-item-popover-badge">{info.badge}</span>
        </div>
        <button
          type="button"
          className="tile-item-popover-close"
          aria-label="Đóng thông tin vật phẩm"
          onClick={onClose}
        >
          ×
        </button>
      </div>
      <p className="tile-item-popover-desc">{info.summary}</p>
    </div>
  );
}
