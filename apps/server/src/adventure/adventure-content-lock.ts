import type { Prisma, PrismaClient } from '@prisma/client';
import { lockPlayer } from '../database';

// The content lock always precedes a player lock. A publisher may need the user's FK
// key lock while recording the previous rules' grants for all qualifying players.
const ADVENTURE_CONTENT_LOCK = 28_610_301;

export async function lockAdventureContentForRead(tx: Prisma.TransactionClient) {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock_shared(${ADVENTURE_CONTENT_LOCK}::bigint)`;
}

export async function lockAdventureContentForPublish(tx: Prisma.TransactionClient) {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(${ADVENTURE_CONTENT_LOCK}::bigint)`;
}

export function withAdventurePlayerLock<T>(db: PrismaClient, playerId: string, work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return db.$transaction(async (tx) => {
    await lockAdventureContentForRead(tx);
    await lockPlayer(tx, playerId);
    return work(tx);
  });
}
