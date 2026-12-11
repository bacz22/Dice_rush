import type { Achievement, AchievementTier } from './types';

export const tierNames: Record<AchievementTier, string> = { BRONZE: 'Đồng', SILVER: 'Bạc', GOLD: 'Vàng', DIAMOND: 'Kim cương' };
const tierRank: AchievementTier[] = ['BRONZE', 'SILVER', 'GOLD', 'DIAMOND'];

export type AchievementCard = {
  key: string;
  /** Entry whose name, progress and reward the card shows: the next locked tier, or the top tier once all are open. */
  shown: Achievement;
  /** Highest unlocked tier of a group. */
  current?: Achievement;
  /** Lowest locked tier of a group. */
  next?: Achievement;
  tiers: number;
  unlockedTiers: number;
  done: boolean;
};

const unlocked = (entry: Achievement) => entry.unlockedAt != null;

/** One card per ungrouped achievement and one per tier group, in server order (D17 Q9). */
export function groupAchievementCards(data: readonly Achievement[]): AchievementCard[] {
  const cards: AchievementCard[] = [];
  const groups = new Map<string, Achievement[]>();
  for (const entry of data) {
    if (!entry.groupId) {
      cards.push({ key: entry.id, shown: entry, tiers: 1, unlockedTiers: unlocked(entry) ? 1 : 0, done: unlocked(entry) });
      continue;
    }
    let members = groups.get(entry.groupId);
    if (!members) {
      members = [];
      groups.set(entry.groupId, members);
      cards.push({ key: entry.groupId, shown: entry, tiers: 0, unlockedTiers: 0, done: false });
    }
    members.push(entry);
  }
  return cards.map((card) => {
    const members = groups.get(card.key);
    if (!members || card.shown.groupId !== card.key) return card;
    const ordered = [...members].sort((a, b) => tierRank.indexOf(a.tier!) - tierRank.indexOf(b.tier!));
    const current = ordered.filter(unlocked).at(-1);
    const next = ordered.find((entry) => !unlocked(entry));
    const unlockedTiers = ordered.filter(unlocked).length;
    return {
      key: card.key, shown: next ?? ordered.at(-1)!, current, next,
      tiers: ordered.length, unlockedTiers, done: !next,
    };
  });
}
