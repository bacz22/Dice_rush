import { randomUUID } from 'node:crypto';
import { PrismaClient, type Prisma } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { UnlockRule } from '@dice-rush/game-config/adventure';
import { preserveAdventureAccess } from '../src/adventure/adventure-access';

const dbUrl = process.env.DICE_RUSH_TEST_DATABASE_URL;
const winGate = (stageId: string): UnlockRule => ({ kind: 'STAGE_WON', stageId });

class Rollback extends Error {}

describe.skipIf(!dbUrl)('preserveAdventureAccess on PostgreSQL', () => {
  let db: PrismaClient;
  let other: PrismaClient;
  const users: string[] = [];

  beforeAll(async () => {
    db = new PrismaClient({ datasourceUrl: dbUrl });
    other = new PrismaClient({ datasourceUrl: dbUrl });
    await Promise.all([db.$connect(), other.$connect()]);
  });

  afterAll(async () => {
    try {
      await db?.user.deleteMany({ where: { id: { in: users } } });
    } finally {
      await Promise.all([db?.$disconnect(), other?.$disconnect()]);
    }
  });

  async function createPlayer(wonStageId?: string) {
    const user = await db.user.create({ data: { email: `access-${randomUUID()}@example.test`, passwordHash: 'test',
      profile: { create: { displayName: 'Access QA' } } } });
    users.push(user.id);
    if (wonStageId) await db.adventureProgress.create({ data: { playerId: user.id, stageId: wonStageId, wins: 1, bestStars: 1 } });
    return user.id;
  }

  /** Runs the work in a transaction that is always rolled back, so shared content stays untouched. */
  async function inRolledBackTx(work: (tx: Prisma.TransactionClient) => Promise<void>) {
    await expect(db.$transaction(async (tx) => {
      await work(tx);
      throw new Rollback();
    }, { maxWait: 15_000, timeout: 30_000 })).rejects.toBeInstanceOf(Rollback);
  }

  it('grants changed stages only to players who qualify and skips accounts without progress', async () => {
    const winner = await createPlayer('green-1');
    const newcomer = await createPlayer();
    await inRolledBackTx(async (tx) => {
      await preserveAdventureAccess(tx, new Map([['green-2', [winGate('green-1')]]]));
      const grants = await tx.adventureStageUnlock.findMany({ where: { playerId: { in: [winner, newcomer] } } });
      expect(grants.map(({ playerId, stageId }) => [playerId, stageId])).toEqual([[winner, 'green-2']]);
    });
  });

  it('still preserves a stage open to everyone for players without progress', async () => {
    const newcomer = await createPlayer();
    await inRolledBackTx(async (tx) => {
      await preserveAdventureAccess(tx, new Map([['green-1', []]]));
      expect(await tx.adventureStageUnlock.count({ where: { playerId: newcomer, stageId: 'green-1' } })).toBe(1);
    });
  });

  it('blocks deleting a scanned account until the publication ends instead of failing the grant', async () => {
    const winner = await createPlayer('green-1');
    await inRolledBackTx(async (tx) => {
      await preserveAdventureAccess(tx, new Map([['green-2', [winGate('green-1')]]]));
      const deletion = other.$transaction(async (otx) => {
        await otx.$executeRawUnsafe(`SET LOCAL lock_timeout = '300ms'`);
        await otx.user.delete({ where: { id: winner } });
      });
      await expect(deletion).rejects.toThrow(/lock timeout|55P03/i);
    });
    expect(await db.user.count({ where: { id: winner } })).toBe(1);
  });

  it('drops a grant for an account whose pending deletion commits during the publication (P2003)', async () => {
    const leaving = await createPlayer('green-1');
    const staying = await createPlayer('green-1');
    let commitDeletion!: () => void;
    const released = new Promise<void>((resolve) => { commitDeletion = resolve; });
    let deleted!: () => void;
    const rowDeleted = new Promise<void>((resolve) => { deleted = resolve; });
    const deletion = other.$transaction(async (otx) => {
      await otx.user.delete({ where: { id: leaving } });
      deleted();
      await released;
    }, { timeout: 30_000 });
    await rowDeleted;
    await inRolledBackTx(async (tx) => {
      const preserve = preserveAdventureAccess(tx, new Map([['green-2', [winGate('green-1')]]]));
      setTimeout(commitDeletion, 300);
      await preserve;
      const grants = await tx.adventureStageUnlock.findMany({ where: { playerId: { in: [leaving, staying] }, stageId: 'green-2' } });
      expect(grants.map(({ playerId }) => playerId)).toEqual([staying]);
    });
    await deletion;
    expect(await db.user.count({ where: { id: leaving } })).toBe(0);
  });

  it('does not lock players who receive no grant', async () => {
    const granted = await createPlayer('green-1');
    const bystander = await createPlayer('green-3');
    await inRolledBackTx(async (tx) => {
      await preserveAdventureAccess(tx, new Map([['green-2', [winGate('green-1')]]]));
      await other.$transaction(async (otx) => {
        await otx.$executeRawUnsafe(`SET LOCAL lock_timeout = '300ms'`);
        await otx.$queryRaw`SELECT id FROM users WHERE id = ${bystander} FOR UPDATE`;
      });
      expect(await tx.adventureStageUnlock.count({ where: { playerId: granted, stageId: 'green-2' } })).toBe(1);
    });
  });
});
