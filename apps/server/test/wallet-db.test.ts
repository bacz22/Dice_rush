import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { withPlayerLock } from '../src/database';
import { ENERGY_INTERVAL } from '../src/wallet/energy';
import { changeGold, readWallet, spendEnergy } from '../src/wallet/wallet.service';

const dbUrl = process.env.DICE_RUSH_TEST_DATABASE_URL;

describe.skipIf(!dbUrl)('wallet on PostgreSQL', () => {
  let db: PrismaClient;
  let playerId: string;
  const origin = new Date('2026-12-04T00:00:00Z');

  beforeAll(() => { db = new PrismaClient({ datasourceUrl: dbUrl }); });
  beforeEach(async () => {
    ({ id: playerId } = await db.user.create({ data: { email: `${randomUUID()}@wallet.test`, passwordHash: 'test' } }));
  });
  afterEach(async () => { if (playerId) await db.user.delete({ where: { id: playerId } }); });
  afterAll(async () => { await db.$disconnect(); });

  it('rolls back debit and ledger together if stage creation fails', async () => {
    await expect(withPlayerLock(db, playerId, async (tx) => {
      await spendEnergy(tx, playerId, 'match-rollback', origin);
      throw new Error('stage creation failed');
    })).rejects.toThrow('stage creation failed');
    expect(await db.walletTransaction.count({ where: { playerId } })).toBe(0);
    expect(await withPlayerLock(db, playerId, (tx) => readWallet(tx, playerId, origin))).toMatchObject({ energy: 10, gold: 0 });
  });

  it('serializes two requests spending the last Energy', async () => {
    await db.wallet.create({ data: { playerId, energy: 1, energyUpdatedAt: origin } });
    const start = (id: string) => withPlayerLock(db, playerId, (tx) => spendEnergy(tx, playerId, id, origin));
    const result = await Promise.allSettled([start('match-one'), start('match-two')]);
    expect(result.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    expect(await db.walletTransaction.count({ where: { playerId } })).toBe(1);
    expect(await withPlayerLock(db, playerId, (tx) => readWallet(tx, playerId, new Date(origin.getTime() + ENERGY_INTERVAL))))
      .toMatchObject({ energy: 1 });
  });

  it('awards one Gold ledger entry for simultaneous retries', async () => {
    const award = () => withPlayerLock(db, playerId, (tx) => changeGold(tx, playerId, 30, 'ADVENTURE_WIN', 'one-match', origin));
    await expect(Promise.all([award(), award()])).resolves.toEqual([30, 30]);
    expect(await db.walletTransaction.count({ where: { playerId, currency: 'GOLD' } })).toBe(1);
  });
});
