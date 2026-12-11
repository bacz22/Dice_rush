import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, PrismaClient } from '@prisma/client';
import { DB } from '../database';
import type { CosmeticLoadout, RaceTheme } from '@dice-rush/shared-types';

type Slot = 'pawn' | 'dice' | 'board';
type Equipped = CosmeticLoadout;
type CosmeticsQuery = Pick<Prisma.TransactionClient, 'playerCosmetic' | 'playerEquipment'>;

export const defaultEquipment = { pawn: 'pawn-classic', dice: 'dice-classic', board: 'board-classic' } satisfies Equipped;

export function equipmentTheme(id: string | undefined): RaceTheme {
  switch (id) {
    case 'board-sandstone': return 'canyon';
    case 'board-frost': return 'frost';
    case 'board-ember': return 'ember';
    default: return 'forest';
  }
}

export const cosmetics = [
  { id: 'pawn-classic', slot: 'pawn', name: 'Kỵ Sĩ Vàng', description: 'Quân cờ mặc định với giáp vàng và khiên mặt trời.', colors: { primary: '#fbbf69', accent: '#fff0cb' } },
  { id: 'dice-classic', slot: 'dice', name: 'Xúc xắc mật ong', description: 'Xúc xắc tông mật ong với chấm đen.', colors: { primary: '#ffbf69', accent: '#332719' } },
  { id: 'board-classic', slot: 'board', name: 'Rừng Cổ Tích', description: 'Bản đồ mặc định với rừng xanh, hồ và đền phủ rêu.', colors: { primary: '#53744c', accent: '#244032' } },
  { id: 'pawn-ember', slot: 'pawn', name: 'Thợ Mỏ Tàn Lửa', description: 'Mũ đèn, kính bảo hộ và quặng phát sáng.', colors: { primary: '#ff805d', accent: '#ffdc9c' }, price: 130 },
  { id: 'pawn-jade', slot: 'pawn', name: 'Kiểm Lâm Ngọc Bích', description: 'Mũ lá, áo choàng xanh và ống tên.', colors: { primary: '#57d9a3', accent: '#d9ffe8' }, price: 100 },
  { id: 'pawn-comet', slot: 'pawn', name: 'Pháp Sư Sao Chổi', description: 'Mũ chóp lệch và trượng tinh thể.', colors: { primary: '#9c8efa', accent: '#e3d7ff' }, price: 180 },
  { id: 'dice-midnight', slot: 'dice', name: 'Xúc xắc Đêm', description: 'Mặt tím sẫm với chấm màu bạc.', colors: { primary: '#4e3a80', accent: '#f3e9ff' }, price: 150 },
  { id: 'dice-emerald', slot: 'dice', name: 'Ngọc lục bảo', description: 'Mặt xanh ngọc với chấm sáng.', colors: { primary: '#28866c', accent: '#e7ffe4' } },
  { id: 'dice-royal', slot: 'dice', name: 'Hoàng gia', description: 'Mặt xanh hoàng gia với chấm vàng.', colors: { primary: '#274a97', accent: '#ffe5a3' } },
  { id: 'board-sandstone', slot: 'board', name: 'Hẻm Núi Trên Mây', description: 'Đảo sa thạch trôi giữa mây và những thác nước.', colors: { primary: '#ab744e', accent: '#4c322c' }, price: 250 },
  { id: 'board-frost', slot: 'board', name: 'Vương Quốc Băng', description: 'Sông băng, cầu tuyết và tinh thể xanh lạnh.', colors: { primary: '#71afcc', accent: '#2a455c' }, price: 300 },
  { id: 'board-ember', slot: 'board', name: 'Miệng Núi Lửa', description: 'Đá đen và những dòng dung nham phát sáng.', colors: { primary: '#a05038', accent: '#382a35' }, price: 350 },

  { id: 'board-dragon', slot: 'board', name: 'Vương Quốc Rồng', description: 'Rồng canh pháo đài đá, trên những mỏm ngọc bích và đồng cổ.', colors: { primary: '#4ca887', accent: '#b67847' }, price: 420 },
  { id: 'board-future', slot: 'board', name: 'Công Nghệ Tương Lai', description: 'Tháp neon bao quanh lõi năng lượng lơ lửng giữa thành phố tương lai.', colors: { primary: '#506bad', accent: '#56dbea' }, price: 400 },
  { id: 'board-journey', slot: 'board', name: 'Tây Du Ký 1986', description: 'Núi đá mờ sương, mái chùa nhiều tầng và mây vàng, lấy cảm hứng từ Tây Du Ký 1986.', colors: { primary: '#8d956b', accent: '#ddae66' }, price: 400 },
  { id: 'board-tet', slot: 'board', name: 'Tết Nguyên Đán', description: 'Cổng hội, đèn lồng đỏ, hoa mai và bánh chưng giữa sắc xuân.', colors: { primary: '#aa544b', accent: '#f6b958' }, price: 350 },
  { id: 'board-dino', slot: 'board', name: 'Đảo Khủng Long', description: 'Đảo nổi tiền sử: núi lửa, thác nước, tổ trứng và khủng long giữa rừng cọ.', colors: { primary: '#6f9a3c', accent: '#c9a45a' }, price: 420 },
] as const satisfies ReadonlyArray<{ id: string; slot: Slot; name: string; description: string; colors: { primary: string; accent: string }; price?: number }>;

export const shopCosmetics = cosmetics.filter((item) => 'price' in item);

export async function initializeInventory(tx: CosmeticsQuery, playerId: string) {
  await tx.playerCosmetic.createMany({
    data: Object.values(defaultEquipment).map((cosmeticId) => ({ playerId, cosmeticId })), skipDuplicates: true,
  });
  await tx.playerEquipment.createMany({
    data: Object.entries(defaultEquipment).map(([slot, cosmeticId]) => ({ playerId, slot, cosmeticId })), skipDuplicates: true,
  });
}

export async function getEquipped(db: CosmeticsQuery, playerId: string): Promise<Equipped> {
  const equipped: Equipped = { ...defaultEquipment };
  const rows = await db.playerEquipment.findMany({ where: { playerId }, select: { slot: true, cosmeticId: true } });
  for (const row of rows) {
    const item = cosmetics.find((item) => item.id === row.cosmeticId && item.slot === row.slot);
    if (item) equipped[item.slot] = item.id;
  }
  return equipped;
}

@Injectable()
export class InventoryService {
  constructor(@Inject(DB) private readonly db: PrismaClient) {}

  getEquipped = getEquipped;

  async list(playerId: string, db: CosmeticsQuery = this.db) {
    const [ownedRows, equipped] = await Promise.all([
      db.playerCosmetic.findMany({ where: { playerId }, select: { cosmeticId: true } }),
      this.getEquipped(db, playerId),
    ]);
    const owned = new Set(ownedRows.map((row) => row.cosmeticId));
    return { equipped, items: cosmetics.map((item) => ({ ...item, owned: owned.has(item.id) })) };
  }

  async equip(playerId: string, input: { itemId?: unknown; slot?: unknown } | null | undefined) {
    const item = cosmetics.find((item) => item.id === input?.itemId);
    if (!item) throw new NotFoundException('Không tìm thấy vật phẩm.');
    if (input?.slot !== undefined && input.slot !== item.slot) throw new BadRequestException('Vật phẩm không thuộc ô trang bị này.');
    return this.db.$transaction(async (tx) => {
      const owned = await tx.playerCosmetic.findUnique({ where: { playerId_cosmeticId: { playerId, cosmeticId: item.id } } });
      if (!owned) throw new ForbiddenException('Bạn chưa sở hữu vật phẩm này.');
      await tx.playerEquipment.upsert({
        where: { playerId_slot: { playerId, slot: item.slot } },
        create: { playerId, slot: item.slot, cosmeticId: item.id },
        update: { cosmeticId: item.id },
      });
      return this.list(playerId, tx);
    });
  }
}
