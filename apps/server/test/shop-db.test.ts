import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AuthService } from '../src/account/auth.service';
import { InventoryService } from '../src/progression/inventory.service';
import { ShopController } from '../src/shop/shop.controller';

const url = process.env.DICE_RUSH_TEST_DATABASE_URL;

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
});
