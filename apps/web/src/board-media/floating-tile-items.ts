import type { Board } from '@dice-rush/shared-types';
import type { ThemeId } from './style-catalog';
import type { TileSceneryPlacement } from './tile-scenery';
import { signForNode } from './tile-signs';

export type FloatingItemKind = 'COIN' | 'MYSTERY' | 'DICE_PICKUP';
export type FloatingTileItem = {
  id: string;
  kind: FloatingItemKind;
  position: [number, number, number];
  groundY: number;
  seed: number;
};

const hoverHeight = .56;
const floatingItemThemes = new Set<ThemeId>(['forest', 'frost', 'canyon', 'journey', 'ember', 'dragon', 'future', 'tet', 'dino']);

export function resolveFloatingTileItems(
  board: Board,
  spacing: number,
  lift: (x: number, z: number) => number,
  collected?: ReadonlySet<string>,
  passageId?: string,
  themeId: ThemeId = 'forest',
): FloatingTileItem[] {
  if (!floatingItemThemes.has(themeId)) return [];
  const items: FloatingTileItem[] = [];
  for (const [index, node] of board.nodes.entries()) {
    if (node.id === passageId) continue;
    const kind = signForNode(board, node, collected);
    if (kind !== 'COIN' && kind !== 'MYSTERY' && kind !== 'DICE_PICKUP') continue;
    const x = node.x * spacing, z = node.y * spacing;
    const groundY = lift(x, z);
    items.push({ id: node.id, kind, position: [x, groundY + hoverHeight, z], groundY, seed: index * 1.17 });
  }
  return items;
}

export function resolveGroundTilePlacements(
  placements: readonly TileSceneryPlacement[],
  floatingById: ReadonlyMap<string, FloatingTileItem>,
): readonly TileSceneryPlacement[] {
  return floatingById.size === 0 ? placements
    : placements.filter(({ id, kind }) => floatingById.get(id)?.kind !== kind);
}
