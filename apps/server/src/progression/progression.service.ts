import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, PrismaClient } from '@prisma/client';
import { DB, withPlayerLock } from '../database';
import { changeGold } from '../wallet/wallet.service';
import { listPlayerAchievements, reconcileAchievements } from './achievements';
import { questPeriod, quests, weeklyQuests, type QuestId, type QuestPeriod } from './policy';

type AdventureWin = { playerId: string; matchId: string; at: Date };

@Injectable()
export class ProgressionService {
  constructor(@Inject(DB) private readonly db: PrismaClient) {}

  async listQuests(playerId: string, now = new Date(), period: QuestPeriod = 'daily') {
    const { periodId, resetAt } = questPeriod(now, period);
    const definitions = period === 'weekly' ? weeklyQuests : quests;
    const rows = await this.db.questProgress.findMany({ where: { playerId, periodId, questId: { in: definitions.map(({ id }) => id) } } });
    return { periodId, resetAt, quests: definitions.map((quest) => {
      const row = rows.find((row) => row.questId === quest.id);
      const progress = Math.min(row?.count ?? 0, quest.target);
      return { ...quest, progress, claimedAt: row?.claimedAt ?? null, canClaim: progress === quest.target && !row?.claimedAt };
    }) };
  }

  async claim(playerId: string, questId: string, periodId: unknown, now?: Date) {
    const weekly = weeklyQuests.find((quest) => quest.id === questId);
    const quest = weekly ?? quests.find((quest) => quest.id === questId);
    if (!quest) throw new NotFoundException('Không tìm thấy nhiệm vụ.');
    if (typeof periodId !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(periodId)) {
      throw new BadRequestException('Kỳ nhiệm vụ không hợp lệ.');
    }
    const where = { playerId_questId_periodId: { playerId, questId, periodId } };
    return withPlayerLock(this.db, playerId, async (tx) => {
      const row = await tx.questProgress.findUnique({ where });
      if (row?.claimedAt) return { questId, periodId, rewardGold: quest.rewardGold, claimedAt: row.claimedAt };
      const at = now ?? new Date();
      if (questPeriod(at, weekly ? 'weekly' : 'daily').periodId !== periodId) throw new ConflictException('Kỳ nhiệm vụ đã kết thúc.');
      if (!row || row.count < quest.target) throw new ConflictException('Bạn chưa hoàn thành nhiệm vụ.');
      await changeGold(tx, playerId, quest.rewardGold, weekly ? 'WEEKLY_QUEST' : 'DAILY_QUEST', `${questId}:${periodId}`, at);
      await tx.questProgress.update({ where, data: { claimedAt: at } });
      return { questId, periodId, rewardGold: quest.rewardGold, claimedAt: at };
    });
  }

  listAchievements(playerId: string) {
    return listPlayerAchievements(this.db, playerId);
  }

  async recordRoll(tx: Prisma.TransactionClient, { playerId, eventKey, at, automatic }: { playerId: string; eventKey: string; at: Date; automatic?: true }) {
    if (automatic) return;
    await this.recordQuestEvent(tx, playerId, 'roll-20', eventKey, at);
    await this.recordQuestEvent(tx, playerId, 'weekly-roll-60', eventKey, at, 'weekly');
  }

  async recordQuestWin(tx: Prisma.TransactionClient, { playerId, matchId, at }: AdventureWin) {
    await this.recordQuestEvent(tx, playerId, 'win-2', matchId, at);
  }

  async recordWin(tx: Prisma.TransactionClient, win: AdventureWin) {
    await this.recordQuestWin(tx, win);
    return reconcileAchievements(tx, win.playerId, win.at);
  }

  private async recordQuestEvent(tx: Prisma.TransactionClient, playerId: string, questId: QuestId, eventKey: string, at: Date, period: QuestPeriod = 'daily') {
    const { periodId } = questPeriod(at, period);
    if (!(await tx.questEvent.createMany({ data: [{ playerId, questId, eventKey }], skipDuplicates: true })).count) return;
    await tx.questProgress.upsert({
      where: { playerId_questId_periodId: { playerId, questId, periodId } },
      create: { playerId, questId, periodId, count: 1 }, update: { count: { increment: 1 } },
    });
  }
}
