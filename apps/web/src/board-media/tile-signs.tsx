import type { Board } from '@dice-rush/shared-types';

export type TileSign = Board['nodes'][number]['tile'] | 'START' | 'FINISH' | 'DICE_PICKUP' | 'JOURNEY_GATE';

export const tileSigns = {
  NORMAL: { label: 'Ô thường', bg: '#5f6671', ink: '#eef0ed', path: 'M12 7l5 5-5 5-5-5z' },
  BOOST: { label: 'Tăng tốc', bg: '#78e4db', ink: '#12353b', path: 'M10 21v-9H5l7-9 7 9h-5v9z' },
  TRAP: { label: 'Bẫy', bg: '#ff8c88', ink: '#481e29', path: 'M6 3l6 6 6-6 3 3-6 6 6 6-3 3-6-6-6 6-3-3 6-6-6-6z' },
  COIN: { label: 'Xu', bg: '#ffd469', ink: '#472f16', path: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 4a6 6 0 1 1 0 12 6 6 0 0 1 0-12zm0 2 4 4-4 4-4-4z' },
  MYSTERY: { label: 'Bí ẩn', bg: '#d2b4ff', ink: '#371f56', path: 'M6 8a6 6 0 0 1 12 0c0 3-2 4-3.7 5.2-.9.6-1.3 1.1-1.3 2.3h-3c0-2.4.9-3.5 2.6-4.6C14 10 15 9.4 15 8a3 3 0 1 0-6 0zm7.5 11a2 2 0 1 1-4 0 2 2 0 0 1 4 0z' },
  START: { label: 'Xuất phát', bg: '#c1ee89', ink: '#254023', path: 'M7 3l14 9-14 9z' },
  FINISH: { label: 'Về đích', bg: '#fff2df', ink: '#242137', path: 'M4 3h15v13H7v5H4zm3 2v3h3V5zm3 3h3v3h-3zm3-3v3h4V5zm0 6v3h4v-3zm-6 0v3h3v-3z' },
  DICE_PICKUP: { label: 'Nhặt 1 xúc xắc', bg: '#9becc8', ink: '#173a30', path: 'M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zm1 3a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm5 4.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm5 4.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z' },
  JOURNEY_GATE: { label: 'Sang map kế tiếp', bg: '#c0e4ff', ink: '#274364', path: 'M3 4h3l6 8-6 8H3l6-8zm8 0h3l6 8-6 8h-3l6-8z' },
} satisfies Record<TileSign, { label: string; bg: string; ink: string; path: string }>;

export const tileSignKinds = Object.keys(tileSigns) as TileSign[];
export function signForNode(board: Board, node: Board['nodes'][number], collected?: ReadonlySet<string>): TileSign {
  if (node.id === board.startNodeId) return 'START';
  if (node.id === board.finishNodeId) return 'FINISH';
  if (node.journeyMap === 2 && node.id === 'map2:n0') return 'JOURNEY_GATE';
  if (node.dicePickup && !collected?.has(node.id)) return 'DICE_PICKUP';
  return node.tile;
}

export function TileBadge({ kind }: { kind: TileSign }) {
  const sign = tileSigns[kind];
  return <svg className="tile-badge" aria-hidden="true" focusable="false" data-tile-sign={kind} viewBox="0 0 32 32">
    <circle cx="16" cy="16" r="15" fill="#231f28" />
    <circle cx="16" cy="16" r="13" fill={sign.bg} />
    <path transform="translate(6.4 6.4) scale(.8)" d={sign.path} fill={sign.ink} fillRule="evenodd" />
  </svg>;
}
