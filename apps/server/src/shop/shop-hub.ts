import { randomInt } from 'node:crypto';
import { BadRequestException, ConflictException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { ShopAction, ShopActionReceipt, ShopBannerId, ShopBannerItem, ShopHubCatalog, ShopHubOffer, ShopProductId, ShopReward } from '@dice-rush/shared-types';
import { reconcileAchievements } from '../progression/achievements';
import { cosmetics } from '../progression/inventory.service';
import { changeGold, creditDice, ensureWallet, readWallet } from '../wallet/wallet.service';

type Tx = Prisma.TransactionClient;
type ShopRequest = { requestId: string; action: ShopAction };

export const requestIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const prices = { 1: 150, 10: 1_200 } as const;
const duplicateGold = 50;
const offers = [
  { id: 'ad-dice', limit: 3, amount: 3 },
  { id: 'gold-demo', limit: 1, amount: 1_200 },
  { id: 'vip-demo', limit: 1 },
  { id: 'adventure-pass', limit: 1 },
] as const satisfies ReadonlyArray<Pick<ShopHubOffer, 'id' | 'limit' | 'amount'>>;

function bannerItems(ids: readonly (typeof cosmetics)[number]['id'][]): ShopBannerItem[] {
  return ids.map((id) => {
    const cosmetic = cosmetics.find((item) => item.id === id);
    if (!cosmetic) throw new Error(`Missing shop banner cosmetic: ${id}`);
    return { id, name: cosmetic.name, colors: cosmetic.colors };
  });
}

const pools: Record<ShopBannerId, ShopBannerItem[]> = {
  pawn: bannerItems(['pawn-ember', 'pawn-jade', 'pawn-comet']),
  dice: bannerItems(['dice-midnight', 'dice-emerald', 'dice-royal']),
};
const banners: ShopHubCatalog['banners'] = [
  { id: 'pawn', items: pools.pawn }, { id: 'dice', items: pools.dice },
];

const redeemKey = (productId: ShopProductId) => `redeem:${productId}`;
const oneTimeKeys = offers.filter(({ id }) => id !== 'ad-dice').map(({ id }) => redeemKey(id));

function utcDay(now: Date) {
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  return { gte: start, lt: new Date(start.getTime() + 86_400_000) };
}

export function parseShopRequest(body: unknown): ShopRequest {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BadRequestException({ code: 'INVALID_SHOP_ACTION' });
  const { requestId, kind, bannerId, count, expectedPrice, productId } = body as Record<string, unknown>;
  if (typeof requestId !== 'string' || !requestIdPattern.test(requestId)) throw new BadRequestException({ code: 'INVALID_SHOP_ACTION' });
  if (kind === 'draw' && (bannerId === 'pawn' || bannerId === 'dice') && (count === 1 || count === 10) &&
    typeof expectedPrice === 'number' && Number.isSafeInteger(expectedPrice) && expectedPrice > 0) {
    return { requestId: requestId.toLowerCase(), action: { kind, bannerId, count, expectedPrice } };
  }
  const offer = kind === 'redeem' && offers.find(({ id }) => id === productId);
  if (offer) return { requestId: requestId.toLowerCase(), action: { kind: 'redeem', productId: offer.id } };
  throw new BadRequestException({ code: 'INVALID_SHOP_ACTION' });
}

// Both entry points run under the same player lock as wallet and direct shop operations.
export async function readShopHub(tx: Tx, playerId: string, now = new Date()): Promise<ShopHubCatalog> {
  const { gold, dice, diceCap } = await readWallet(tx, playerId, now);
  const rows = await tx.shopActionRecord.groupBy({
    by: ['actionKey'], _count: true,
    where: { playerId, OR: [
      { actionKey: redeemKey('ad-dice'), createdAt: utcDay(now) },
      { actionKey: { in: oneTimeKeys } },
    ] },
  });
  const used = new Map(rows.map(({ actionKey, _count }) => [actionKey, _count]));
  return {
    prices, duplicateGold, banners, wallet: { gold, dice, diceCap },
    offers: offers.map((offer) => {
      const remaining = Math.max(0, offer.limit - (used.get(redeemKey(offer.id)) ?? 0));
      const isEntitlement = offer.id === 'vip-demo' || offer.id === 'adventure-pass';
      return { ...offer, remaining, ...(isEntitlement ? { owned: remaining === 0 } : {}) };
    }),
  };
}

async function draw(tx: Tx, playerId: string, requestId: string, action: Extract<ShopAction, { kind: 'draw' }>, now: Date): Promise<ShopReward[]> {
  const price = prices[action.count];
  if (price !== action.expectedPrice) throw new ConflictException({ code: 'PRICE_CHANGED', price });
  await changeGold(tx, playerId, -price, `SHOP_DRAW:${action.bannerId}`, requestId, now);

  const pool = pools[action.bannerId];
  const rolled = Array.from({ length: action.count }, () => pool[randomInt(pool.length)]);
  const ownedRows = await tx.playerCosmetic.findMany({
    where: { playerId, cosmeticId: { in: rolled.map(({ id }) => id) } }, select: { cosmeticId: true },
  });
  const owned = new Set(ownedRows.map(({ cosmeticId }) => cosmeticId));
  const acquired: Array<{ playerId: string; cosmeticId: string }> = [];
  const rewards = rolled.map((item): ShopReward => {
    const duplicate = owned.has(item.id);
    if (!duplicate) {
      owned.add(item.id);
      acquired.push({ playerId, cosmeticId: item.id });
    }
    return { kind: 'cosmetic', item, duplicate, compensation: duplicate ? duplicateGold : 0 };
  });
  if (acquired.length) await tx.playerCosmetic.createMany({ data: acquired });
  const refund = (rolled.length - acquired.length) * duplicateGold;
  if (refund) await changeGold(tx, playerId, refund, 'SHOP_DRAW_DUPLICATE', requestId, now);
  if (acquired.length) await reconcileAchievements(tx, playerId, now);
  return rewards;
}

async function redeem(tx: Tx, playerId: string, requestId: string, productId: ShopProductId, now: Date): Promise<ShopReward[]> {
  const offer = offers.find(({ id }) => id === productId);
  if (!offer) throw new BadRequestException({ code: 'INVALID_SHOP_ACTION' });
  const daily = offer.id === 'ad-dice';
  const used = await tx.shopActionRecord.count({ where: { playerId, actionKey: redeemKey(offer.id), ...(daily && { createdAt: utcDay(now) }) } });
  if (used >= offer.limit) throw new ConflictException({ code: daily ? 'OFFER_LIMIT_REACHED' : 'OFFER_ALREADY_CLAIMED' });

  if (offer.id === 'ad-dice') {
    const amount = await creditDice(tx, playerId, offer.amount, 'SHOP_AD_DICE', requestId, now);
    if (amount === 0) throw new ConflictException({ code: 'DICE_FULL' });
    return [{ kind: 'dice', amount }];
  }
  if (offer.id === 'gold-demo') {
    await changeGold(tx, playerId, offer.amount, 'SHOP_DEMO_TOPUP', requestId, now);
    return [{ kind: 'gold', amount: offer.amount }];
  }
  if (offer.id === 'vip-demo') {
    await ensureWallet(tx, playerId, now);
    await tx.wallet.update({ where: { playerId }, data: { vip: true } });
  }
  return [{ kind: 'entitlement', productId: offer.id }];
}

export async function applyShopAction(tx: Tx, playerId: string, { requestId, action }: ShopRequest, now = new Date()): Promise<ShopActionReceipt> {
  const fingerprint = JSON.stringify(action);
  const prior = await tx.shopActionRecord.findUnique({ where: { playerId_requestId: { playerId, requestId } } });
  if (prior) {
    if (prior.fingerprint !== fingerprint) throw new ConflictException({ code: 'REQUEST_ID_CONFLICT' });
    return prior.receipt as ShopActionReceipt;
  }
  const rewards = action.kind === 'draw'
    ? await draw(tx, playerId, requestId, action, now)
    : await redeem(tx, playerId, requestId, action.productId, now);
  const { gold, dice } = await readWallet(tx, playerId, now);
  const receipt = { action, rewards, gold, dice };
  const actionKey = action.kind === 'draw' ? `draw:${action.bannerId}` : redeemKey(action.productId);
  await tx.shopActionRecord.create({ data: { playerId, requestId, actionKey, fingerprint, receipt, createdAt: now } });
  return receipt;
}
