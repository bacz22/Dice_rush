import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, PrismaClient } from '@prisma/client';
import { DB, withPlayerLock } from '../database';
import { changeGold } from '../wallet/wallet.service';
import { achievementProgress, achievementReward, achievements, questPeriod, quests, type QuestId } from './policy';

@Injectable()
export class ProgressionService {
  constructor(@Inject(DB) private readonly db: PrismaClient) {}

  async listQuests(playerId: string, now = new Date()) {
    const { periodId, resetAt } = questPeriod(now);
    const rows = await this.db.questProgress.findMany({ where: { playerId, periodId } });
    return { periodId, resetAt, quests: quests.map((quest) => {
      const row = rows.find((row) => row.questId === quest.id);
      const progress = Math.min(row?.count ?? 0, quest.target);
      return { ...quest, progress, claimedAt: row?.claimedAt ?? null, canClaim: progress === quest.target && !row?.claimedAt };
    }) };
  }

  async claim(playerId: string, questId: string, periodId: unknown, now = new Date()) {
    const quest = quests.find((quest) => quest.id === questId);
    if (!quest) throw new NotFoundException('Không tìm thấy nhiệm vụ.');
    if (typeof periodId !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(periodId)) {
      throw new BadRequestException('Kỳ nhiệm vụ không hợp lệ.');
    }
    const where = { playerId_questId_periodId: { playerId, questId, periodId } };
    return withPlayerLock(this.db, playerId, async (tx) => {
      const row = await tx.questProgress.findUnique({ where });
      if (row?.claimedAt) return { questId, periodId, rewardGold: quest.rewardGold, claimedAt: row.claimedAt };
      if (questPeriod(now).periodId !== periodId) throw new ConflictException('Kỳ nhiệm vụ đã kết thúc.');
      if (!row || row.count < quest.target) throw new ConflictException('Bạn chưa hoàn thành nhiệm vụ.');
      await changeGold(tx, playerId, quest.rewardGold, 'DAILY_QUEST', `${questId}:${periodId}`, now);
      await tx.questProgress.update({ where, data: { claimedAt: now } });
      return { questId, periodId, rewardGold: quest.rewardGold, claimedAt: now };
    });
  }

  async listAchievements(playerId: string) {
    const [progress, earned] = await Promise.all([
      this.readAchievementProgress(this.db, playerId),
      this.db.playerAchievement.findMany({ where: { playerId } }),
    ]);
    return { achievements: achievements.map((definition) => {
      const recorded = earned.find((row) => row.achievementId === definition.id);
      const stats = progress[definition.id];
      return { ...definition, progress: Math.min(stats.progress, stats.target), target: stats.target, rewardGold: achievementReward,
        unlockedAt: recorded?.unlockedAt ?? null, rewardedAt: recorded?.rewardedAt ?? null };
    }) };
  }

  async recordRoll(tx: Prisma.TransactionClient, input: { playerId: string; eventKey: string; at: Date }) {
    await this.recordQuestEvent(tx, input.playerId, 'roll-20', input.eventKey, input.at);
  }

  async recordWin(tx: Prisma.TransactionClient, { playerId, matchId, at }: { playerId: string; matchId: string; at: Date }) {
    await this.recordQuestEvent(tx, playerId, 'win-2', matchId, at);
    const progress = await this.readAchievementProgress(tx, playerId);
    for (const { id } of achievements) {
      if (progress[id].progress < progress[id].target) continue;
      const { count } = await tx.playerAchievement.createMany({
        data: [{ playerId, achievementId: id, unlockedAt: at, rewardedAt: at }], skipDuplicates: true,
      });
      if (!count) continue;
      await changeGold(tx, playerId, achievementReward, 'ACHIEVEMENT', id, at);
    }
  }

  private async recordQuestEvent(tx: Prisma.TransactionClient, playerId: string, questId: QuestId, eventKey: string, at: Date) {
    const { periodId } = questPeriod(at);
    if (!(await tx.questEvent.createMany({ data: [{ playerId, questId, eventKey }], skipDuplicates: true })).count) return;
    await tx.questProgress.upsert({
      where: { playerId_questId_periodId: { playerId, questId, periodId } },
      create: { playerId, questId, periodId, count: 1 }, update: { count: { increment: 1 } },
    });
  }

  private async readAchievementProgress(db: Prisma.TransactionClient, playerId: string) {
    const [firstWorld, rows] = await Promise.all([
      db.adventureWorld.findFirst({ orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], select: { id: true } }),
      db.adventureProgress.findMany({ where: { playerId }, select: { stageId: true, wins: true, bestStars: true } }),
    ]);
    const stages = firstWorld ? await db.adventureStage.findMany({ where: { worldId: firstWorld.id }, select: { id: true } }) : [];
    return achievementProgress(rows, stages.map(({ id }) => id));
  }
}
