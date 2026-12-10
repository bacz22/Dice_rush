import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AuthService } from '../src/account/auth.service';
import { withPlayerLock } from '../src/database';
import { InventoryService } from '../src/progression/inventory.service';
import { ShopController } from '../src/shop/shop.controller';
import { applyShopAction, parseShopRequest, readShopHub } from '../src/shop/shop-hub';
import { readWallet } from '../src/wallet/wallet.service';

const url = process.env.DICE_RUSH_TEST_DATABASE_URL;

it('validates shop actions without coercing a count, price, product or request ID', () => {
  const requestId = randomUUID();
  const draw = { requestId, kind: 'draw', bannerId: 'pawn', count: 1, expectedPrice: 150 };
  for (const input of [
    { ...draw, requestId: '__proto__' }, { ...draw, bannerId: 'board' }, { ...draw, count: '10' },
    { ...draw, expectedPrice: -150 }, { ...draw, expectedPrice: 150.5 }, { requestId, kind: 'redeem', productId: '__proto__' },
  ]) expect(() => parseShopRequest(input)).toThrow();
  expect(parseShopRequest(draw)).toEqual({ requestId, action: { kind: 'draw', bannerId: 'pawn', count: 1, expectedPrice: 150 } });
});

describe.skipIf(!url)('Gold shop on PostgreSQL', () => {
  let db: PrismaClient;
  const accounts: string[] = [];
  beforeAll(() => { db = new PrismaClient({ datasourceUrl: url }); });
  afterEach(async () => { await db.user.deleteMany({ where: { id: { in: accounts.splice(0) } } }); });
  afterAll(async () => db.$disconnect());

  async function account(gold: number) {
    const auth = new AuthService(db);
    const input = { email: `${randomUUID()}@shop.test`, password: randomUUID(), displayName: 'Gold QA' };
    const { profile: { id } } = await auth.register(input);
    accounts.push(id);
    await db.wallet.upsert({ where: { playerId: id }, create: { playerId: id, gold }, update: { gold } });
    const { accessToken } = await auth.login(input);
    return { id, bearer: `Bearer ${accessToken}`, shop: new ShopController(db, auth) };
  }

  it('confirms the current price and rolls back when the wallet is too small', async () => {
    const { id, bearer, shop } = await account(99);
    const purchase = { itemId: 'pawn-jade', expectedPrice: 50, requestId: randomUUID() };
    await expect(shop.purchase(bearer, purchase)).rejects.toMatchObject({ response: { code: 'PRICE_CHANGED', price: 100 } });
    await expect(shop.purchase(bearer, { ...purchase, expectedPrice: 100 }))
      .rejects.toMatchObject({ response: { code: 'INSUFFICIENT_GOLD' } });
    expect(await db.wallet.findUnique({ where: { playerId: id } })).toMatchObject({ gold: 99 });
    expect(await db.walletTransaction.count({ where: { playerId: id } })).toBe(0);
  });

  it('debits once under concurrent purchase and never equips automatically', async () => {
    const { id, bearer, shop } = await account(300);
    const input = { itemId: 'pawn-jade', expectedPrice: 100, requestId: randomUUID() };
    const results = await Promise.all([shop.purchase(bearer, input), shop.purchase(bearer, input)]);
    expect(results).toEqual([{ itemId: 'pawn-jade', price: 100, gold: 200 }, { itemId: 'pawn-jade', price: 100, gold: 200 }]);
    await expect(shop.purchase(bearer, { ...input, requestId: randomUUID() }))
      .rejects.toMatchObject({ response: { code: 'COSMETIC_ALREADY_OWNED' } });
    await expect(shop.purchase(bearer, { ...input, itemId: 'dice-midnight', expectedPrice: 150 }))
      .rejects.toMatchObject({ response: { code: 'REQUEST_ID_CONFLICT' } });
    expect(await db.walletTransaction.count({ where: { playerId: id } })).toBe(1);
    expect(await new InventoryService(db).getEquipped(db, id)).toMatchObject({ pawn: 'pawn-classic' });
    expect((await shop.catalog(bearer)).items.find(({ id: itemId }) => itemId === input.itemId)).toMatchObject({ owned: true });
  });

  it('unlocks Collector once when a direct shop purchase becomes the tenth owned cosmetic', async () => {
    const { id, bearer, shop } = await account(300);
    await db.playerCosmetic.createMany({ data: [
      'pawn-ember', 'pawn-comet', 'board-sandstone', 'board-frost', 'board-ember', 'board-tet',
    ].map((cosmeticId) => ({ playerId: id, cosmeticId })) });
    const input = { itemId: 'pawn-jade', expectedPrice: 100, requestId: randomUUID() };
    const [first, replay] = await Promise.all([shop.purchase(bearer, input), shop.purchase(bearer, input)]);
    expect(replay).toEqual(first);
    expect(await db.wallet.findUnique({ where: { playerId: id } })).toMatchObject({ gold: 250 });
    expect(await db.walletTransaction.count({ where: { playerId: id, reason: 'ACHIEVEMENT', referenceId: 'collector-10' } })).toBe(1);
  });

  it('includes the Collector payout in the saved receipt for a draw that adds a new cosmetic', async () => {
    const { id, bearer, shop } = await account(300);
    await db.playerCosmetic.createMany({ data: [
      'pawn-ember', 'pawn-jade', 'pawn-comet', 'board-sandstone', 'board-frost', 'board-ember',
    ].map((cosmeticId) => ({ playerId: id, cosmeticId })) });
    const input = { kind: 'draw', bannerId: 'dice', count: 1, expectedPrice: 150, requestId: randomUUID() };
    const first = await shop.actions(bearer, input);
    expect(first).toMatchObject({ rewards: [{ kind: 'cosmetic', duplicate: false }], gold: 200 });
    expect(await shop.actions(bearer, input)).toEqual(first);
    expect(await db.walletTransaction.count({ where: { playerId: id, reason: 'ACHIEVEMENT', referenceId: 'collector-10' } })).toBe(1);
  });

  it('charges a ten-draw once, compensates repeated items and replays the stored results', async () => {
    const { id, bearer, shop } = await account(1_500);
    const input = { kind: 'draw', bannerId: 'dice', count: 10, expectedPrice: 1_200, requestId: randomUUID() };
    await expect(shop.actions(bearer, { ...input, expectedPrice: 150 })).rejects.toMatchObject({ response: { code: 'PRICE_CHANGED', price: 1_200 } });
    expect(await db.walletTransaction.count({ where: { playerId: id } })).toBe(0);
    const [first, replay] = await Promise.all([shop.actions(bearer, input), shop.actions(bearer, input)]);
    expect(replay).toEqual(first);
    expect(first.rewards).toHaveLength(10);

    const seen = new Set<string>();
    for (const reward of first.rewards) {
      if (reward.kind !== 'cosmetic') throw new Error('Expected a cosmetic draw');
      expect(['dice-midnight', 'dice-emerald', 'dice-royal']).toContain(reward.item.id);
      const duplicate = seen.has(reward.item.id);
      expect(reward).toMatchObject({ duplicate, compensation: duplicate ? 50 : 0 });
      seen.add(reward.item.id);
    }
    const compensation = (10 - seen.size) * 50;
    expect(first.gold).toBe(1_500 - 1_200 + compensation);
    expect((await db.walletTransaction.findMany({ where: { playerId: id } })).map(({ amount }) => amount).sort((a, b) => a - b))
      .toEqual([-1_200, compensation]);
    const inventory = await new InventoryService(db).list(id);
    expect(inventory.equipped.dice).toBe('dice-classic');
    expect(inventory.items.filter((item) => seen.has(item.id) && item.owned)).toHaveLength(seen.size);
    const legacyShop = await shop.catalog(bearer);
    const saleIds = legacyShop.items.map(({ id }) => id);
    expect(saleIds).not.toContain('dice-emerald');
    expect(saleIds).not.toContain('dice-royal');

    await expect(shop.actions(bearer, { ...input, count: 1, expectedPrice: 150 })).rejects.toMatchObject({ response: { code: 'REQUEST_ID_CONFLICT' } });
    await expect(shop.actions(bearer, { ...input, requestId: randomUUID() })).rejects.toMatchObject({ response: { code: 'INSUFFICIENT_GOLD' } });
    expect(await db.shopActionRecord.count({ where: { playerId: id } })).toBe(1);
  });

  it('credits only available dice, uses successful UTC-day claims and resets at midnight', async () => {
    const { id } = await account(0);
    const beforeMidnight = new Date('2026-12-09T23:59:59.000Z');
    const afterMidnight = new Date('2026-12-10T00:00:00.000Z');
    const ad = (now: Date, requestId = randomUUID()) => withPlayerLock(db, id, (tx) => applyShopAction(tx, id, parseShopRequest({ kind: 'redeem', productId: 'ad-dice', requestId }), now));
    const catalog = (now: Date) => withPlayerLock(db, id, (tx) => readShopHub(tx, id, now));
    const setDice = (dice: number) => db.wallet.update({ where: { playerId: id }, data: { dice, diceUpdatedAt: beforeMidnight } });

    await setDice(24);
    const requestId = randomUUID();
    const first = await ad(beforeMidnight, requestId);
    expect(first).toMatchObject({ rewards: [{ kind: 'dice', amount: 1 }], dice: 25 });
    await expect(ad(beforeMidnight)).rejects.toMatchObject({ response: { code: 'DICE_FULL' } });
    expect((await catalog(beforeMidnight)).offers.find(({ id }) => id === 'ad-dice')).toMatchObject({ remaining: 2, limit: 3 });
    await setDice(0);
    await expect(ad(beforeMidnight, requestId)).resolves.toEqual(first);
    await expect(ad(beforeMidnight)).resolves.toMatchObject({ dice: 3 });
    await expect(ad(beforeMidnight)).resolves.toMatchObject({ dice: 6 });
    await expect(ad(beforeMidnight)).rejects.toMatchObject({ response: { code: 'OFFER_LIMIT_REACHED' } });
    expect((await catalog(afterMidnight)).offers.find(({ id }) => id === 'ad-dice')).toMatchObject({ remaining: 3 });
    await expect(ad(afterMidnight)).resolves.toMatchObject({ dice: 9 });
    expect(await db.shopActionRecord.count({ where: { playerId: id, actionKey: 'redeem:ad-dice' } })).toBe(4);
  });

  it('serializes one-time offers and exposes the durable VIP flag in the wallet', async () => {
    const { id, bearer, shop } = await account(0);
    const redeem = (productId: string) => shop.actions(bearer, { kind: 'redeem', productId, requestId: randomUUID() });
    const results = await Promise.allSettled([redeem('gold-demo'), redeem('gold-demo')]);
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    expect(results.find(({ status }) => status === 'rejected')).toMatchObject({ reason: { response: { code: 'OFFER_ALREADY_CLAIMED' } } });
    await expect(redeem('vip-demo')).resolves.toMatchObject({ rewards: [{ kind: 'entitlement', productId: 'vip-demo' }] });
    await expect(redeem('adventure-pass')).resolves.toMatchObject({ rewards: [{ kind: 'entitlement', productId: 'adventure-pass' }] });
    await expect(redeem('adventure-pass')).rejects.toMatchObject({ response: { code: 'OFFER_ALREADY_CLAIMED' } });
    expect(await withPlayerLock(db, id, (tx) => readWallet(tx, id))).toMatchObject({ vip: true, gold: 1_200 });
    expect((await shop.hub(bearer)).offers).toEqual(expect.arrayContaining([
      { id: 'vip-demo', remaining: 0, limit: 1, owned: true },
      { id: 'adventure-pass', remaining: 0, limit: 1, owned: true },
    ]));
  });
});
