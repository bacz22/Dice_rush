import type { Board, RaceLength } from '@dice-rush/shared-types';
import type { Appearance, Equipped } from '../adventure/types';

type Tile = Board['nodes'][number]['tile'];

export const boardThemes = {
  canyon: {
    name: 'Hẻm Núi Trên Mây', mood: 'Vách sa thạch, thác nước và đảo nổi',
    mist: '#ccaa7a', sky: '#455db0', rim: '#be854d', earth: '#79523c', path: '#734a34',
    ambient: '#f5e9e1', sun: '#fff1d1', prop: '#864f38', detail: '#f3b971',
    tiles: { NORMAL: '#b48a57', BOOST: '#47a69a', TRAP: '#b75348', COIN: '#ddad4d', MYSTERY: '#a88dc0' },
  },
  forest: {
    name: 'Rừng Cổ Tích', mood: 'Đảo nổi xanh mát, nhà gỗ, dòng suối và hang đá',
    mist: '#69a7aa', sky: '#396f77', rim: '#6ca643', earth: '#4b413d', path: '#b89766',
    ambient: '#f1f9e6', sun: '#fff4d4', prop: '#4b8a42', detail: '#9fd865',
    tiles: { NORMAL: '#74ab47', BOOST: '#35acaa', TRAP: '#d6533c', COIN: '#e5b148', MYSTERY: '#9e86c7' },
  },
  frost: {
    name: 'Vương Quốc Băng', mood: 'Sống núi băng và cầu qua vực',
    mist: '#375b77', sky: '#131e36', rim: '#71afcc', earth: '#2a455c', path: '#83b6d2',
    ambient: '#cfeaff', sun: '#e6fbff', prop: '#66c4ed', detail: '#ccf5ff',
    tiles: { NORMAL: '#8bb7ce', BOOST: '#3d999e', TRAP: '#c16d83', COIN: '#e1aa51', MYSTERY: '#8f7ec2' },
  },
  ember: {
    name: 'Miệng Núi Lửa', mood: 'Đá đen và hồ dung nham',
    mist: '#663128', sky: '#211722', rim: '#a05038', earth: '#382a35', path: '#b67457',
    ambient: '#e3d8ec', sun: '#ffe0be', prop: '#553742', detail: '#ff864c',
    tiles: { NORMAL: '#7b5b65', BOOST: '#43b1a6', TRAP: '#d66e58', COIN: '#f9ac53', MYSTERY: '#ad86cb' },
  },
  dragon: {
    name: 'Vương Quốc Rồng', mood: 'Rồng canh pháo đài đá, trên những mỏm ngọc bích và đồng cổ.',
    mist: '#a6b895', sky: '#1d3441', rim: '#4ca887', earth: '#484346', path: '#392b33',
    ambient: '#c7e1f2', sun: '#e8f1db', prop: '#d3a34f', detail: '#79eed7',
    tiles: { NORMAL: '#2f7568', BOOST: '#43b1a6', TRAP: '#d66e58', COIN: '#f9ac53', MYSTERY: '#ad86cb' },
  },
  future: {
    name: 'Công Nghệ Tương Lai', mood: 'Tháp neon bao quanh lõi năng lượng lơ lửng giữa thành phố tương lai.',
    mist: '#747cbf', sky: '#131a3c', rim: '#506bad', earth: '#242644', path: '#211c54',
    ambient: '#e4efff', sun: '#e4efff', prop: '#a186ff', detail: '#52f2ff',
    tiles: { NORMAL: '#526598', BOOST: '#43b1a6', TRAP: '#d66e58', COIN: '#f9ac53', MYSTERY: '#ad86cb' },
  },
  journey: {
    name: 'Tây Du Ký 1986', mood: 'Núi đá mờ sương, mái chùa nhiều tầng và mây vàng, lấy cảm hứng từ Tây Du Ký 1986.',
    mist: '#ede0b5', sky: '#456b82', rim: '#8d956b', earth: '#6a5f51', path: '#584638',
    ambient: '#fff4bf', sun: '#fff4bf', prop: '#b96845', detail: '#ffc86c',
    tiles: { NORMAL: '#81905f', BOOST: '#43b1a6', TRAP: '#d66e58', COIN: '#f9ac53', MYSTERY: '#ad86cb' },
  },
  tet: {
    name: 'Tết Nguyên Đán', mood: 'Cổng hội, đèn lồng đỏ, hoa mai và bánh chưng giữa sắc xuân.',
    mist: '#df8c76', sky: '#48273e', rim: '#aa544b', earth: '#602e35', path: '#483435',
    ambient: '#fff1bf', sun: '#fff1bf', prop: '#f1ac42', detail: '#ffd572',
    tiles: { NORMAL: '#a36150', BOOST: '#43b1a6', TRAP: '#d66e58', COIN: '#f9ac53', MYSTERY: '#ad86cb' },
  },
  dino: {
    name: 'Đảo Khủng Long', mood: 'Đảo nổi tiền sử: núi lửa, thác nước, tổ trứng và khủng long giữa rừng cọ.',
    mist: '#d8ecf4', sky: '#6fa9d6', rim: '#6f9a3c', earth: '#6b4a32', path: '#8a6a45',
    ambient: '#fff6dc', sun: '#fff1cf', prop: '#a5713f', detail: '#f2c14e',
    tiles: { NORMAL: '#c9a45a', BOOST: '#43b1a6', TRAP: '#d66e58', COIN: '#f2c14e', MYSTERY: '#ad86cb' },
  },
} satisfies Record<string, { name: string; mood: string; mist: string; sky: string; rim: string; earth: string;
  path: string; ambient: string; sun: string; prop: string; detail: string; tiles: Record<Tile, string> }>;

export const pawnSkins = {
  'pawn-classic': { id: 'pawn-classic', name: 'Kỵ Sĩ Vàng', detail: 'Giáp vàng, áo choàng đỏ và khiên mặt trời', shape: 'classic', primary: '#ffbd55', accent: '#ffe7a8' },
  'pawn-ember': { id: 'pawn-ember', name: 'Thợ Mỏ Tàn Lửa', detail: 'Mũ đèn, kính bảo hộ và quặng phát sáng', shape: 'flame', primary: '#fb6c4c', accent: '#ffc577' },
  'pawn-jade': { id: 'pawn-jade', name: 'Kiểm Lâm Ngọc Bích', detail: 'Mũ lá, áo choàng xanh và ống tên', shape: 'crystal', primary: '#49cfa5', accent: '#c3ffe1' },
  'pawn-comet': { id: 'pawn-comet', name: 'Pháp Sư Sao Chổi', detail: 'Mũ chóp lệch và trượng tinh thể', shape: 'comet', primary: '#9c8efa', accent: '#e3d7ff' },
} as const satisfies Record<string, NonNullable<Appearance['pawn']> & { name: string; shape: string; detail: string }>;

export type ThemeId = keyof typeof boardThemes;
export type NewTheme = Extract<ThemeId, 'dragon' | 'future' | 'journey' | 'tet'>;
export type PawnSkinId = keyof typeof pawnSkins;
export type PawnShape = typeof pawnSkins[PawnSkinId]['shape'];
export type BoardTheme = typeof boardThemes[ThemeId];
export const boardSkinThemes = { 'board-classic': 'forest', 'board-sandstone': 'canyon', 'board-frost': 'frost', 'board-ember': 'ember', 'board-dragon': 'dragon', 'board-future': 'future', 'board-journey': 'journey', 'board-tet': 'tet', 'board-dino': 'dino' } as const satisfies Record<string, ThemeId>;
export const starterLoadout: Equipped = { board: 'board-classic', pawn: 'pawn-classic', dice: 'dice-classic' };
const boardPalettes = {
  'board-classic': { primary: '#53744c', accent: '#244032' },
  'board-sandstone': { primary: '#ab744e', accent: '#4c322c' },
  'board-frost': { primary: '#71afcc', accent: '#2a455c' },
  'board-ember': { primary: '#a05038', accent: '#382a35' },
  'board-dragon': { primary: '#4ca887', accent: '#b67847' },
  'board-future': { primary: '#506bad', accent: '#56dbea' },
  'board-journey': { primary: '#8d956b', accent: '#ddae66' },
  'board-tet': { primary: '#aa544b', accent: '#f6b958' },
  'board-dino': { primary: '#6f9a3c', accent: '#c9a45a' },
} as const;
const dicePalettes = {
  'dice-classic': { primary: '#ffbf69', accent: '#332719' },
  'dice-midnight': { primary: '#4e3a80', accent: '#f3e9ff' },
  'dice-emerald': { primary: '#28866c', accent: '#e7ffe4' },
  'dice-royal': { primary: '#274a97', accent: '#ffe5a3' },
} as const;
const courseKey = 'dice-rush:course:v1';
const has = (record: object, key: unknown): key is string => typeof key === 'string' && Object.prototype.hasOwnProperty.call(record, key);
export function pawnShape(id?: string): PawnShape {
  return has(pawnSkins, id) ? pawnSkins[id as PawnSkinId].shape : 'classic';
}
export function themeForBoard(id?: string, stageTheme?: ThemeId): ThemeId {
  if (has(boardThemes, stageTheme) && (id === undefined || id === 'board-classic')) return stageTheme;
  return has(boardSkinThemes, id) ? boardSkinThemes[id as keyof typeof boardSkinThemes] : 'forest';
}

export function equippedAppearance(loadout: Equipped = starterLoadout): Appearance {
  const pawn = has(pawnSkins, loadout.pawn) ? pawnSkins[loadout.pawn as PawnSkinId] : pawnSkins['pawn-classic'];
  const board = has(boardPalettes, loadout.board) ? loadout.board as keyof typeof boardPalettes : 'board-classic';
  const dice = has(dicePalettes, loadout.dice) ? loadout.dice as keyof typeof dicePalettes : 'dice-classic';
  return { pawn, board: { id: board, ...boardPalettes[board] }, dice: { id: dice, ...dicePalettes[dice] } };
}

export function readRaceLength(): RaceLength {
  try { return localStorage.getItem(courseKey) === 'standard' ? 'standard' : 'expedition'; }
  catch { return 'expedition'; }
}
export function saveRaceLength(length: RaceLength) {
  try { localStorage.setItem(courseKey, length); } catch { /* a new race still works */ }
}
