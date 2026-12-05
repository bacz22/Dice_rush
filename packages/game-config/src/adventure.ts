import { createDemoBoard, validateBoard } from './index';

const greenStages = [
  ['Đường mòn ban mai', 'Làm quen với nhánh rẽ và về đích đúng số bước.', 42, 24, 14, 2, 30, 20],
  ['Cầu gỗ', 'Chọn đường qua khúc cua và thu xu trên đường.', 62, 24, 13, 2, 32, 22],
  ['Bãi cỏ quanh co', 'Tìm đường tránh bẫy và dùng ô tăng tốc.', 117, 24, 13, 2, 34, 24],
  ['Rìa khu rừng', 'Quản lý Xúc xắc kép trước khi tiến vào đường cuối.', 155, 23, 12, 2, 36, 26],
  ['Vòng đua thung lũng', 'Kết thúc hành trình thung lũng bằng một lượt về đích chính xác.', 230, 23, 12, 2, 38, 28],
] as const;

const iceStages = [
  ['Lối vào vương quốc', 'Đi qua sân băng và thu đủ xu trước khi về đích.', 314, 23, 12, 2, 40, 30],
  ['Hồ đóng băng', 'Cân nhắc đường vòng khi có nhiều nhánh khả thi.', 379, 23, 12, 2, 42, 32],
  ['Đèo tuyết', 'Vượt bẫy, tận dụng tăng tốc và giữ lượt dùng Xúc xắc kép.', 423, 22, 11, 2, 44, 34],
  ['Cổng pha lê', 'Canh số bước ở đoạn đường cuối trước khi chạm đích.', 503, 22, 11, 2, 46, 36],
  ['Đỉnh băng', 'Hoàn thành chặng cuối với đúng số bước và đủ xu.', 658, 22, 11, 2, 50, 40],
] as const;

export const adventureWorlds = [
  { id: 'green', title: 'Thung lũng Xanh', description: 'Đường mòn qua đồng cỏ và những chiếc cầu gỗ.', sortOrder: 1, layout: greenStages },
  { id: 'ice', title: 'Vương quốc Băng', description: 'Sân đua giữa hồ đóng băng và những cổng pha lê.', sortOrder: 2, layout: iceStages },
].map(({ layout, ...world }) => ({
  ...world,
  stages: layout.map(([title, description, seed, maxTurns, twoStarTurnLimit, threeStarMinRunCoins, firstWinGold, firstWinXp], index) => {
    const id = `${world.id}-${index + 1}`;
    const board = { ...createDemoBoard(seed), id: `adventure-${id}`, version: id === 'ice-4' ? 2 : 1 };
    if (world.id === 'ice') board.nodes = board.nodes.map((node) => ({ ...node, x: 6 - node.y, y: node.x }));
    validateBoard(board);
    return { id, worldId: world.id, title, description, sortOrder: index + 1, board, mapVersion: board.version,
      maxTurns, twoStarTurnLimit, threeStarMinRunCoins, firstWinGold, firstWinXp, repeatWinGold: 10, repeatWinXp: 10 };
  }),
}));
