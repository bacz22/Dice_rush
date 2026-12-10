export type ShopBannerId = 'pawn' | 'dice';
export type ShopDrawCount = 1 | 10;
export type ShopProductId = 'ad-dice' | 'gold-demo' | 'vip-demo' | 'adventure-pass';

export type ShopBannerItem = {
  id: string;
  name: string;
  colors: { primary: string; accent: string };
};

export type ShopHubOffer = {
  id: ShopProductId;
  remaining: number;
  limit: number;
  amount?: number;
  owned?: boolean;
};

export type ShopHubCatalog = {
  prices: Record<ShopDrawCount, number>;
  duplicateGold: number;
  banners: Array<{ id: ShopBannerId; items: ShopBannerItem[] }>;
  offers: ShopHubOffer[];
  wallet: { gold: number; dice: number; diceCap: number };
};

export type ShopAction =
  | { kind: 'draw'; bannerId: ShopBannerId; count: ShopDrawCount; expectedPrice: number }
  | { kind: 'redeem'; productId: ShopProductId };

export type ShopReward =
  | { kind: 'cosmetic'; item: ShopBannerItem; duplicate: boolean; compensation: number }
  | { kind: 'gold' | 'dice'; amount: number }
  | { kind: 'entitlement'; productId: 'vip-demo' | 'adventure-pass' };

export type ShopActionReceipt = {
  action: ShopAction;
  rewards: ShopReward[];
  gold: number;
  dice: number;
};
