import type { PrismaClient } from '@prisma/client';
import { withAdventurePlayerLock } from '../adventure/adventure-content-lock';
import { importAchievementHistory, reconcileAchievements } from './achievements';

export async function backfillPlayerAchievements(db: PrismaClient, playerId: string, at = new Date()) {
  return withAdventurePlayerLock(db, playerId, async (tx) => {
    const events = await importAchievementHistory(tx, playerId, { rescan: true });
    const unlocks = await reconcileAchievements(tx, playerId, at);
    return { events, unlocked: unlocks.length };
  });
}

export async function backfillAchievements(db: PrismaClient) {
  const report = { players: 0, events: 0, unlocked: 0 };
  let after: string | undefined;
  const at = new Date();
  while (true) {
    const players: { id: string }[] = await db.user.findMany({
      where: after === undefined ? undefined : { id: { gt: after } },
      orderBy: { id: 'asc' }, select: { id: true }, take: 100,
    });
    if (!players.length) return report;
    for (const { id } of players) {
      const result = await backfillPlayerAchievements(db, id, at);
      report.players++;
      report.events += result.events;
      report.unlocked += result.unlocked;
    }
    after = players.at(-1)!.id;
  }
}
