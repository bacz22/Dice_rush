import type { AchievementFrameGrant, AchievementReward, AchievementUnlock, GameSnapshot, Profile } from '@dice-rush/shared-types';
export type { Profile } from '@dice-rush/shared-types';

export type AuthSession = { accessToken: string; profile: Profile };
export type Wallet = {
  gold: number;
  dice: number;
  diceCap: number;
  nextDiceAt: number | null;
  energy: number;
  energyCap: number;
  nextEnergyAt: number | null;
  vip?: boolean;
};
export type Stage = {
  id: string; worldId: string; title: string; description: string; sortOrder: number; mapId: string; mapVersion: number;
  unlocked: boolean; bestStars: number; bestTurns: number | null; maxTurns: number; twoStarTurnLimit: number;
  threeStarMinRunCoins: number; firstWinGold: number; firstWinXp: number; repeatWinGold: number; repeatWinXp: number;
};
export type World = { id: string; title: string; description: string; sortOrder: number; stages: Stage[] };
export type Slot = 'pawn' | 'dice' | 'board';
export type Equipped = Record<Slot, string>;
export type Palette = { primary: string; accent: string };
export type Appearance = Partial<Record<Slot, Palette & { id: string }>>;
export type Cosmetic = { id: string; slot: Slot; name: string; description: string; owned: boolean; colors: Palette; price?: number };
export type Inventory = { items: Cosmetic[]; equipped: Equipped };
export type AdventureSession = { snapshot: GameSnapshot; stage: Stage; cosmetics: Equipped };
export type AdventureJourneySession = { snapshot: GameSnapshot; cosmetics: Equipped };
export type AdventureOutcome = {
  matchId: string; stageId: string; status: 'WON' | 'LOST' | 'ABANDONED';
  stars: number; turns: number; runCoins: number; gold: number; xp: number; firstWin: boolean;
  unlockedAchievements?: AchievementUnlock[];
};
export type Quest = {
  id: string; name: string; description: string; target: number; progress: number; rewardGold: number;
  claimedAt: string | number | null; canClaim: boolean;
};
export type QuestList = { periodId: string; resetAt: string | number; quests: Quest[] };
export type QuestCycle = 'daily' | 'weekly';
export type AchievementTier = 'BRONZE' | 'SILVER' | 'GOLD' | 'DIAMOND';
export type Achievement = {
  id: string; name: string; description: string; target: number; progress: number; rewardGold: number;
  unlockedAt: string | number | null; rewardedAt: string | number | null;
  /** Null for a locked hidden achievement. `rewardGold` includes any duplicate-frame conversion. */
  reward?: (AchievementReward & { frame?: AchievementFrameGrant }) | null;
  groupId?: string; tier?: AchievementTier; hidden?: boolean;
};
