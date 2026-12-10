import type { Board, BoardTileConfig } from '@dice-rush/shared-types';
import { resolveFloatingTileItems } from './FloatingTileItems3D';
import type { ThemeId } from './style-catalog';
import { isEffectTileKind, trapSceneForTheme, type TileSceneryPlacement } from './tile-scenery';
import type { TileSign } from './tile-signs';

export type InspectableKind = 'COIN' | 'MYSTERY' | 'DICE_PICKUP' | 'TRAP' | 'BOOST';

export type InspectableBoardItem = {
  id: string;
  kind: InspectableKind;
  sign: TileSign;
  point: readonly [number, number, number];
  theme: ThemeId;
};

export type BoardItemDescription = {
  kind: InspectableKind;
  sign: TileSign;
  title: string;
  badge: string;
  summary: string;
  accent: string;
};

export function resolveInspectableBoardItems(
  board: Board,
  spacing: number,
  lift: (x: number, z: number) => number,
  themeId: ThemeId,
  placements: readonly TileSceneryPlacement[],
  collected?: ReadonlySet<string>,
  passageId?: string,
): InspectableBoardItem[] {
  const items: InspectableBoardItem[] = [];
  const byId = new Map<string, InspectableBoardItem>();
  const placementById = new Map(placements.map((p) => [p.id, p]));

  if (themeId === 'forest') {
    for (const floating of resolveFloatingTileItems(board, spacing, lift, collected, passageId)) {
      const item: InspectableBoardItem = {
        id: floating.id,
        kind: floating.kind,
        sign: floating.kind,
        point: floating.position,
        theme: themeId,
      };
      byId.set(floating.id, item);
      items.push(item);
    }
  }

  for (const node of board.nodes) {
    if (node.id === board.startNodeId || node.id === board.finishNodeId || node.id === passageId) continue;
    if (byId.has(node.id)) continue;

    const wx = node.x * spacing;
    const wz = node.y * spacing;
    const nodeTheme: ThemeId = node.journeyMap === 2 ? 'frost' : themeId;

    if (node.dicePickup && !collected?.has(node.id)) {
      const item: InspectableBoardItem = {
        id: node.id,
        kind: 'DICE_PICKUP',
        sign: 'DICE_PICKUP',
        point: [wx, lift(wx, wz) + 0.16, wz],
        theme: nodeTheme,
      };
      byId.set(node.id, item);
      items.push(item);
      continue;
    }

    if (!isEffectTileKind(node.tile)) continue;
    const placed = placementById.get(node.id);
    const point: readonly [number, number, number] = placed
      ? [placed.position[0], placed.position[1] + 0.14, placed.position[2]]
      : [wx, lift(wx, wz) + 0.16, wz];

    const item: InspectableBoardItem = {
      id: node.id,
      kind: node.tile,
      sign: node.tile,
      point,
      theme: nodeTheme,
    };
    byId.set(node.id, item);
    items.push(item);
  }

  return items;
}

export function findNearestBoardItem(
  items: readonly InspectableBoardItem[],
  tapX: number,
  tapY: number,
  project: (point: readonly [number, number, number]) => readonly [number, number] | undefined,
  maxDistancePx = 38,
): InspectableBoardItem | undefined {
  let best: InspectableBoardItem | undefined;
  let bestDist = maxDistancePx;

  for (const item of items) {
    const coords = project(item.point);
    if (!coords) continue;
    const dist = Math.hypot(coords[0] - tapX, coords[1] - tapY);
    if (dist <= bestDist) {
      bestDist = dist;
      best = item;
    }
  }

  return best;
}

export function describeBoardItem(
  item: Pick<InspectableBoardItem, 'kind' | 'theme'>,
  config?: Partial<BoardTileConfig>,
): BoardItemDescription {
  const boostSteps = config?.boostSteps ?? 2;
  const trapSteps = config?.trapSteps ?? 2;
  const coinValue = config?.coinValue ?? 1;

  switch (item.kind) {
    case 'COIN':
      return {
        kind: 'COIN',
        sign: 'COIN',
        title: 'Đồng xu',
        badge: `+${coinValue} xu`,
        summary: `Đáp vào ô này để nhặt thêm ${coinValue} xu cho lượt đua.`,
        accent: '#ffd469',
      };
    case 'DICE_PICKUP':
      return {
        kind: 'DICE_PICKUP',
        sign: 'DICE_PICKUP',
        title: 'Xúc xắc thưởng',
        badge: '+1 xúc xắc',
        summary: 'Đáp trúng ô để nhận thêm 1 viên xúc xắc (chỉ nhặt một lần).',
        accent: '#8cf2c8',
      };
    case 'MYSTERY':
      return {
        kind: 'MYSTERY',
        sign: 'MYSTERY',
        title: 'Hộp quà bí ẩn',
        badge: 'Ngẫu nhiên',
        summary: 'Mở ngẫu nhiên 1 trong 3 kết quả: Tiến 1 bước, Lùi 1 bước hoặc +1 xu.',
        accent: '#d2b4ff',
      };
    case 'BOOST':
      return {
        kind: 'BOOST',
        sign: 'BOOST',
        title: 'Ô Tăng tốc',
        badge: `Tiến +${boostSteps} ô`,
        summary: `Đẩy quân cờ tiến thêm ${boostSteps} bước theo hướng mũi tên.`,
        accent: '#78e4db',
      };
    case 'TRAP': {
      const hazard = trapSceneForTheme(item.theme);
      const title = hazard === 'avalanche' ? 'Bẫy tuyết lở' : hazard === 'magma' ? 'Bẫy dung nham' : 'Bẫy lốc xoáy';
      return {
        kind: 'TRAP',
        sign: 'TRAP',
        title,
        badge: `Lùi ${trapSteps} ô`,
        summary: `Đáp vào bẫy sẽ bị đẩy lùi ${trapSteps} ô. Có thể đỡ bằng Xúc xắc Khiên.`,
        accent: '#ff8c88',
      };
    }
  }
}
