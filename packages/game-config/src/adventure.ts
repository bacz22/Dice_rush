import type { Board } from '@dice-rush/shared-types';
import { createDemoBoard, validateBoard } from './index';
import { proceduralRaceVersion } from './procedural-race';
import {
  compileAdventureContent, type AuthoredStageLayout, type Difficulty, type ProceduralStageLayout, type StageDefinition, type WorldDefinition,
} from './adventure-content';

export * from './adventure-content';

type StageInput = {
  id: string; sortOrder: number; enabled?: boolean; contentVersion?: number;
  title: string; description: string; difficulty: Difficulty; maxTurns: number;
  twoStarTurnLimit: number; threeStarMinRunCoins: number; firstWin: { gold: number; xp: number };
} & (
  | { seed: number; boardVersion?: number; layout?: Partial<ProceduralStageLayout> }
  | { seed?: never; boardVersion?: never; layout: AuthoredStageLayout }
);
type WorldInput = Omit<WorldDefinition, 'stages' | 'contentVersion' | 'enabled'> & {
  layout: ProceduralStageLayout; rotate: boolean; stages: StageInput[]; enabled?: boolean; contentVersion?: number;
};

const repeatWin = { gold: 10, xp: 10 };

/** Stage IDs identify player progress and match history. Keep them when changing sort order. */
const campaign: WorldInput[] = [
  {
    id: 'green', title: 'Thung lũng Xanh', description: 'Đường mòn qua đồng cỏ và những chiếc cầu gỗ.', sortOrder: 1, theme: 'forest',
    layout: { kind: 'procedural', generator: 'race', theme: 'forest', length: 'standard', campaign: true, generatorVersion: proceduralRaceVersion },
    rotate: false,
    stages: [
      { id: 'green-1', sortOrder: 1, title: 'Đường mòn ban mai', description: 'Làm quen với nhánh rẽ và về đích đúng số bước.', difficulty: 1,
        seed: 42, maxTurns: 24, twoStarTurnLimit: 14, threeStarMinRunCoins: 2, firstWin: { gold: 30, xp: 20 } },
      { id: 'green-2', sortOrder: 2, title: 'Cầu gỗ', description: 'Chọn đường qua khúc cua và thu xu trên đường.', difficulty: 1,
        seed: 62, maxTurns: 24, twoStarTurnLimit: 13, threeStarMinRunCoins: 2, firstWin: { gold: 32, xp: 22 } },
      { id: 'green-3', sortOrder: 3, title: 'Bãi cỏ quanh co', description: 'Tìm đường tránh bẫy và dùng ô tăng tốc.', difficulty: 2,
        seed: 117, maxTurns: 24, twoStarTurnLimit: 13, threeStarMinRunCoins: 2, firstWin: { gold: 34, xp: 24 } },
      { id: 'green-4', sortOrder: 4, title: 'Rìa khu rừng', description: 'Quản lý Xúc xắc kép trước khi tiến vào đường cuối.', difficulty: 2,
        seed: 155, maxTurns: 23, twoStarTurnLimit: 12, threeStarMinRunCoins: 2, firstWin: { gold: 36, xp: 26 } },
      { id: 'green-5', sortOrder: 5, title: 'Vòng đua thung lũng', description: 'Kết thúc hành trình thung lũng bằng một lượt về đích chính xác.', difficulty: 3,
        seed: 230, maxTurns: 23, twoStarTurnLimit: 12, threeStarMinRunCoins: 2, firstWin: { gold: 38, xp: 28 } },
    ],
  },
  {
    id: 'ice', title: 'Vương quốc Băng', description: 'Sân đua giữa hồ đóng băng và những cổng pha lê.', sortOrder: 2, theme: 'frost',
    layout: { kind: 'procedural', generator: 'race', theme: 'frost', length: 'standard', campaign: true, generatorVersion: proceduralRaceVersion },
    // Reference boards of the ice world are turned a quarter so Journey continues the green course.
    rotate: true,
    stages: [
      { id: 'ice-1', sortOrder: 1, title: 'Lối vào vương quốc', description: 'Đi qua sân băng và thu đủ xu trước khi về đích.', difficulty: 3,
        seed: 314, maxTurns: 23, twoStarTurnLimit: 12, threeStarMinRunCoins: 2, firstWin: { gold: 40, xp: 30 } },
      { id: 'ice-2', sortOrder: 2, title: 'Hồ đóng băng', description: 'Cân nhắc đường vòng khi có nhiều nhánh khả thi.', difficulty: 3,
        seed: 379, maxTurns: 23, twoStarTurnLimit: 12, threeStarMinRunCoins: 2, firstWin: { gold: 42, xp: 32 } },
      { id: 'ice-3', sortOrder: 3, title: 'Đèo tuyết', description: 'Vượt bẫy, tận dụng tăng tốc và giữ lượt dùng Xúc xắc kép.', difficulty: 4,
        seed: 423, maxTurns: 22, twoStarTurnLimit: 11, threeStarMinRunCoins: 2, firstWin: { gold: 44, xp: 34 } },
      { id: 'ice-4', sortOrder: 4, boardVersion: 2, title: 'Cổng pha lê', description: 'Canh số bước ở đoạn đường cuối trước khi chạm đích.', difficulty: 4,
        seed: 503, maxTurns: 22, twoStarTurnLimit: 11, threeStarMinRunCoins: 2, firstWin: { gold: 46, xp: 36 } },
      { id: 'ice-5', sortOrder: 5, title: 'Đỉnh băng', description: 'Hoàn thành chặng cuối với đúng số bước và đủ xu.', difficulty: 5,
        seed: 658, maxTurns: 22, twoStarTurnLimit: 11, threeStarMinRunCoins: 2, firstWin: { gold: 50, xp: 40 } },
    ],
  },
];

function referenceBoard(id: string, seed: number, rotate: boolean, version = 1): Board {
  const board = { ...createDemoBoard(seed), id: `adventure-${id}`, version };
  if (rotate) board.nodes = board.nodes.map((node) => ({ ...node, x: 6 - node.y, y: node.x }));
  validateBoard(board);
  return board;
}

function buildContent(worlds: WorldInput[]): WorldDefinition[] {
  let previous: string | null = null;
  return [...worlds].sort((a, b) => a.sortOrder - b.sortOrder).map(({ layout, rotate, stages, contentVersion = 1, enabled = true, ...world }) => ({
    ...world, contentVersion, enabled,
    stages: [...stages].sort((a, b) => a.sortOrder - b.sortOrder).map(
      ({ seed, boardVersion, layout: stageLayout, twoStarTurnLimit, threeStarMinRunCoins, firstWin,
        contentVersion = 1, enabled: stageEnabled = true, ...stage }): StageDefinition => {
        const playable = enabled && stageEnabled;
        const unlock = playable && previous ? [{ kind: 'STAGE_WON' as const, stageId: previous }] : [];
        if (playable) previous = stage.id;
        return {
          ...stage, worldId: world.id, contentVersion, enabled: stageEnabled,
          layout: seed === undefined ? structuredClone(stageLayout) : { ...layout, ...stageLayout },
          board: seed === undefined ? structuredClone(stageLayout.board) : referenceBoard(stage.id, seed, rotate, boardVersion),
          stars: { twoStarTurnLimit, threeStarMinRunCoins }, rewards: { firstWin, repeatWin: { ...repeatWin } }, unlock,
        };
      },
    ),
  }));
}

/** Typed source of truth for Adventure worlds and stages. */
export const adventureContent: WorldDefinition[] = buildContent(campaign);

/** Database rows derived from `adventureContent` (the shape `adventure_worlds`/`adventure_stages` hold after sync). */
export const adventureWorlds = compileAdventureContent(adventureContent);
