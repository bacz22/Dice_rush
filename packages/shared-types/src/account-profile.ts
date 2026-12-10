export const PROFILE_XP_PER_LEVEL = 100;
export const PROFILE_NAME_CHANGE_COST = 100;

export const profileAvatarIds = ['initials', 'knight', 'scout', 'mage'] as const;
export const profileFrameIds = ['plain', 'gold', 'jade', 'ice'] as const;

export type ProfileAvatarId = typeof profileAvatarIds[number];
export type ProfileFrameId = typeof profileFrameIds[number];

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
