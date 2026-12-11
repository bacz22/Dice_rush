import { ForbiddenException } from '@nestjs/common';
import { frameRewardAchievement } from '@dice-rush/game-config/achievements';
import {
  isDefaultProfileFrame, profileFrameIds, type ProfileFrameId, type ProfileFrameOption,
} from '@dice-rush/shared-types';
import type { Prisma, PrismaClient } from '@prisma/client';

type Db = PrismaClient | Prisma.TransactionClient;

/** Default frames are always owned; achievement frames need a `player_frames` row (D17 Q10). */
export async function ownsProfileFrame(db: Db, playerId: string, frameId: ProfileFrameId) {
  if (isDefaultProfileFrame(frameId)) return true;
  return (await db.playerFrame.count({ where: { playerId, frameId } })) > 0;
}

export async function assertProfileFrameOwned(db: Db, playerId: string, frameId: ProfileFrameId) {
  if (await ownsProfileFrame(db, playerId, frameId)) return;
  throw new ForbiddenException({ code: 'FRAME_NOT_OWNED', message: 'Bạn chưa mở khóa khung viền này.' });
}

export async function listProfileFrames(db: Db, playerId: string): Promise<ProfileFrameOption[]> {
  const owned = new Set<ProfileFrameId>((await db.playerFrame.findMany({ where: { playerId }, select: { frameId: true } }))
    .map(({ frameId }) => frameId));
  return profileFrameIds.map((id) => {
    const isOwned = isDefaultProfileFrame(id) || owned.has(id);
    // Hidden sources are never named (the validator also rejects hidden frame rewards).
    const source = isOwned ? undefined : frameRewardAchievement(id);
    return { id, owned: isOwned, unlock: source && !source.hidden ? { achievementId: source.id, name: source.name } : null };
  });
}
