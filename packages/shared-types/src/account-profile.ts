export const PROFILE_XP_PER_LEVEL = 100;
export const PROFILE_NAME_CHANGE_COST = 100;

export const profileAvatarIds = ['initials', 'knight', 'scout', 'mage'] as const;
/** Frames everyone owns. Earlier releases let every player pick these, so they stay free. */
export const defaultProfileFrameIds = ['plain', 'gold', 'jade', 'ice'] as const;
/** Frames only granted by achievements (D17 Q10). Ownership lives in `player_frames`. */
export const rewardProfileFrameIds = ['champion', 'starlight'] as const;
export const profileFrameIds = [...defaultProfileFrameIds, ...rewardProfileFrameIds] as const;

export type ProfileAvatarId = typeof profileAvatarIds[number];
export type ProfileFrameId = typeof profileFrameIds[number];
export type RewardProfileFrameId = typeof rewardProfileFrameIds[number];

export const isDefaultProfileFrame = (frameId: ProfileFrameId) =>
  (defaultProfileFrameIds as readonly ProfileFrameId[]).includes(frameId);

/** `GET /players/me/frames`: owned state and, for locked frames, the achievement that grants them. */
export type ProfileFrameOption = {
  id: ProfileFrameId;
  owned: boolean;
  unlock: { achievementId: string; name: string } | null;
};

export type Profile = {
  id: string;
  email: string;
  displayName: string;
  xp: number;
  level: number;
  avatarId: ProfileAvatarId;
  frameId: ProfileFrameId;
};

export type ProfileUpdate =
  | { displayName: string; requestId: string }
  | { avatarId: ProfileAvatarId }
  | { frameId: ProfileFrameId };
