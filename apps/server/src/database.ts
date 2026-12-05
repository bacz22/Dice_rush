import { NotFoundException, type OnModuleDestroy } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

export const DB = Symbol('Database');
const localDatabase = 'postgresql://dice_rush:dice_rush_dev@127.0.0.1:5432/dice_rush?schema=public&connect_timeout=2';

export class Database extends PrismaClient implements OnModuleDestroy {
  constructor() {
    super({ datasourceUrl: process.env.DATABASE_URL ?? localDatabase });
  }

  onModuleDestroy() {
    return this.$disconnect();
  }
}

export async function lockPlayer(tx: Prisma.TransactionClient, playerId: string): Promise<void> {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM users WHERE id = ${playerId} FOR UPDATE`;
  if (!rows.length) throw new NotFoundException('Player not found');
}

export function withPlayerLock<T>(db: PrismaClient, playerId: string, work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return db.$transaction(async (tx) => {
    await lockPlayer(tx, playerId);
    return work(tx);
  });
}
