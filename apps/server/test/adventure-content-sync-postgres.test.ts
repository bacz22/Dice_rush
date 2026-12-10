import { randomInt, randomUUID } from 'node:crypto';
import { Prisma, PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adventureContent, adventureWorlds, RETIRED_SORT_ORDER_BASE, type WorldDefinition } from '../../../packages/game-config/src/adventure';
import { AuthService } from '../src/account/auth.service';
import { AdventureService } from '../src/adventure/adventure.service';
import { applyAdventureContent, ContentValidationError, syncAdventureContent } from '../src/adventure/content-sync';
import { InventoryService } from '../src/progression/inventory.service';
import { ProgressionService } from '../src/progression/progression.service';

const dbUrl = process.env.DICE_RUSH_TEST_DATABASE_URL;
const rollback = new Error('rollback');
const empty = { createdWorlds: [], updatedWorlds: [], retiredWorlds: [], createdStages: [], updatedStages: [], retiredStages: [] };

describe.skipIf(!dbUrl)('Adventure content sync with PostgreSQL', () => {
  let db: PrismaClient;
  const users: string[] = [];
  const worlds: string[] = [];

  beforeAll(async () => {
    db = new PrismaClient({ datasourceUrl: dbUrl });
    await db.$connect();
  });

  afterAll(async () => {
    if (!db) return;
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.adventureStage.deleteMany({ where: { worldId: { in: worlds } } });
    await db.adventureWorld.deleteMany({ where: { id: { in: worlds } } });
    await db.$disconnect();
  });

  /** Runs sync scenarios in a transaction that is always rolled back, so shared content is never changed. */
  async function inRollback(work: (tx: Prisma.TransactionClient) => Promise<void>) {
    await expect(db.$transaction(async (tx) => {
      await work(tx);
      throw rollback;
    }, { maxWait: 15_000, timeout: 60_000 })).rejects.toBe(rollback);
  }

  async function campaignRows(tx: Prisma.TransactionClient) {
    return tx.adventureWorld.findMany({ where: { id: { in: adventureWorlds.map(({ id }) => id) } }, orderBy: { sortOrder: 'asc' },
      include: { stages: { orderBy: { sortOrder: 'asc' } } } });
  }

  it('writes config into the DB and a second run changes nothing (ADV-LB-07)', async () => {
    await inRollback(async (tx) => {
      await applyAdventureContent(tx, adventureContent);
      expect(await campaignRows(tx)).toEqual(adventureWorlds);
      expect(await applyAdventureContent(tx, adventureContent)).toEqual(empty);
    });
  });

  it('reorders stages and worlds in one transaction without breaking unique sort orders', async () => {
    const swapped = structuredClone(adventureContent) as WorldDefinition[];
    const [green, ice] = swapped;
    [green.sortOrder, ice.sortOrder] = [ice.sortOrder, green.sortOrder];
    [green.stages[0].sortOrder, green.stages[1].sortOrder] = [green.stages[1].sortOrder, green.stages[0].sortOrder];
    await inRollback(async (tx) => {
      await applyAdventureContent(tx, adventureContent);
      const report = await applyAdventureContent(tx, swapped);
      expect(report).toMatchObject({ updatedWorlds: ['green', 'ice'], updatedStages: ['green-1', 'green-2'], retiredStages: [] });
      const rows = await campaignRows(tx);
      expect(rows.map(({ id, sortOrder }) => [id, sortOrder])).toEqual([['ice', 1], ['green', 2]]);
      expect(rows[1].stages.slice(0, 2).map(({ id, sortOrder }) => [id, sortOrder])).toEqual([['green-2', 1], ['green-1', 2]]);
      expect(await applyAdventureContent(tx, swapped)).toEqual(empty);
    });
  });

  it('retires removed stages and worlds instead of deleting them, keeping progress and matches', async () => {
    const trimmed = structuredClone(adventureContent) as WorldDefinition[];
    trimmed[0].stages.pop();
    trimmed[1].stages[0].unlock = [{ kind: 'STAGE_WON', stageId: 'green-4' }];
    const orphanWorld = `sync-orphan-${randomUUID()}`;
    await inRollback(async (tx) => {
      await applyAdventureContent(tx, adventureContent);
      const user = await tx.user.create({ data: { email: `sync-${randomUUID()}@example.test`, passwordHash: 'x' } });
      await tx.adventureProgress.create({ data: { playerId: user.id, stageId: 'green-5', bestStars: 3, bestTurns: 9, wins: 1 } });
      await tx.adventureMatch.create({ data: { playerId: user.id, stageId: 'green-5', startRequestId: randomUUID(), status: 'WON',
        game: {}, batches: [], receipts: [] } });
      const template = adventureWorlds[0].stages[0];
      await tx.adventureWorld.create({ data: { id: orphanWorld, title: 'Orphan', description: '', sortOrder: randomInt(50_000, 60_000) } });
      await tx.adventureStage.create({ data: { ...template, id: `${orphanWorld}-1`, worldId: orphanWorld, sortOrder: 1,
        board: template.board, definition: template.definition } });

      const report = await applyAdventureContent(tx, trimmed);
      expect(report.retiredStages).toEqual(expect.arrayContaining(['green-5', `${orphanWorld}-1`]));
      expect(report.retiredWorlds).toContain(orphanWorld);
      const stage = await tx.adventureStage.findUniqueOrThrow({ where: { id: 'green-5' } });
      expect(stage.enabled).toBe(false);
      expect(stage.sortOrder).toBeGreaterThanOrEqual(RETIRED_SORT_ORDER_BASE);
      expect(await tx.adventureWorld.findUniqueOrThrow({ where: { id: orphanWorld } }))
        .toMatchObject({ enabled: false, sortOrder: expect.any(Number) });
      expect((await tx.adventureWorld.findUniqueOrThrow({ where: { id: orphanWorld } })).sortOrder).toBeGreaterThanOrEqual(RETIRED_SORT_ORDER_BASE);
      expect(await tx.adventureProgress.count({ where: { playerId: user.id, stageId: 'green-5' } })).toBe(1);
      expect(await tx.adventureMatch.count({ where: { playerId: user.id, stageId: 'green-5' } })).toBe(1);
      expect((await applyAdventureContent(tx, trimmed)).retiredStages).not.toContain('green-5');

      // Restoring the stage in content enables it again in its old slot.
      expect((await applyAdventureContent(tx, adventureContent)).updatedStages).toContain('green-5');
      expect(await tx.adventureStage.findUniqueOrThrow({ where: { id: 'green-5' } })).toMatchObject({ enabled: true, sortOrder: 5 });
    });
  });

  it('refuses invalid content before writing anything (ADV-LB-01)', async () => {
    const broken = structuredClone(adventureContent) as WorldDefinition[];
    broken[0].stages[1].board.finishNodeId = broken[0].stages[1].board.startNodeId;
    const before = await db.adventureStage.findUniqueOrThrow({ where: { id: 'green-2' } });
    const error = await syncAdventureContent(db, broken).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ContentValidationError);
    expect((error as ContentValidationError).issues).toContainEqual(expect.objectContaining({ code: 'INVALID_BOARD', stageId: 'green-2' }));
    expect(await db.adventureStage.findUniqueOrThrow({ where: { id: 'green-2' } })).toEqual(before);
  });

  it('excludes retired stages from first-world and keeps historical wins for ten-stages (ADV-LB-18)', async () => {
    await inRollback(async (tx) => {
      await applyAdventureContent(tx, adventureContent);
      const player = await tx.user.create({ data: { email: `retire-achievements-${randomUUID()}@example.test`, passwordHash: 'x' } });
      const wonStages = ['green-1', 'green-2', 'green-3', 'green-5', 'ice-5'];
      await tx.adventureProgress.createMany({
        data: wonStages.map((stageId) => ({ playerId: player.id, stageId, bestStars: 1, bestTurns: 20, wins: 1 })),
      });

      const retiredContent = structuredClone(adventureContent);
      retiredContent[0].stages[3].enabled = false;
      retiredContent[0].stages[4].unlock = [{ kind: 'STAGE_WON', stageId: 'green-3' }];
      retiredContent[1].stages[4].enabled = false;
      await applyAdventureContent(tx, retiredContent);
      const progression = new ProgressionService(tx as PrismaClient);
      const win = { playerId: player.id, matchId: randomUUID(), at: new Date() };

      await progression.recordWin(tx, win);
      await progression.recordWin(tx, win);
      const { achievements } = await progression.listAchievements(player.id);
      expect(achievements.find(({ id }) => id === 'first-world')).toMatchObject({
        progress: 4, target: 4, unlockedAt: win.at, rewardedAt: win.at,
      });
      expect(achievements.find(({ id }) => id === 'ten-stages')).toMatchObject({ progress: 5, target: 10 });
      expect(await tx.walletTransaction.count({ where: { playerId: player.id, reason: 'ACHIEVEMENT', referenceId: 'first-world' } }))
        .toBe(1);

      await applyAdventureContent(tx, adventureContent);
      const restored = await progression.listAchievements(player.id);
      expect(restored.achievements.find(({ id }) => id === 'first-world')).toMatchObject({
        unlockedAt: win.at, rewardedAt: win.at,
      });
    });
  });

  it('hides retired stages and worlds, returns 404 on start and unlocks past a retired stage (ADV-LB-18)', async () => {
    const live = `retire-live-${randomUUID()}`;
    const gone = `retire-gone-${randomUUID()}`;
    worlds.push(live, gone);
    const template = adventureWorlds[0].stages[0];
    const stage = (worldId: string, sortOrder: number, enabled: boolean) => ({ ...template, id: `${worldId}-${sortOrder}`, worldId, sortOrder,
      enabled, board: template.board as unknown as Prisma.InputJsonValue, definition: template.definition as unknown as Prisma.InputJsonValue });
    await db.adventureWorld.create({ data: { id: live, title: 'Live', description: '', sortOrder: randomInt(2_000_000, 3_000_000) } });
    await db.adventureWorld.create({ data: { id: gone, title: 'Gone', description: '', sortOrder: randomInt(3_000_000, 4_000_000), enabled: false } });
    await db.adventureStage.createMany({ data: [stage(live, 1, true), stage(live, 2, false), stage(live, 3, true), stage(gone, 1, true)] });

    const { profile } = await new AuthService(db).register({ email: `retire-${randomUUID()}@example.test`, password: randomUUID(), displayName: 'Retire QA' });
    users.push(profile.id);
    await db.adventureProgress.create({ data: { playerId: profile.id, stageId: `${live}-1`, bestStars: 1, bestTurns: 20, wins: 1 } });
    const adventure = new AdventureService(db, new ProgressionService(db), new InventoryService(db), { sweepIntervalMs: 0 });

    const listed = await adventure.worlds(profile);
    expect(listed.map(({ id }) => id)).not.toContain(gone);
    expect(listed.find(({ id }) => id === live)?.stages.map(({ id, unlocked }) => [id, unlocked])).toEqual([[`${live}-1`, false], [`${live}-3`, true]]);
    await expect(adventure.stage(profile, `${live}-2`)).rejects.toMatchObject({ status: 404 });
    await expect(adventure.start(profile, `${live}-2`, { requestId: randomUUID() })).rejects.toMatchObject({ status: 404 });
    await expect(adventure.start(profile, `${gone}-1`, { requestId: randomUUID() })).rejects.toMatchObject({ status: 404 });
    expect((await db.wallet.findUnique({ where: { playerId: profile.id } }))?.energy ?? 10).toBe(10);
    expect(await db.walletTransaction.count({ where: { playerId: profile.id } })).toBe(0);
    expect(await db.adventureMatch.count({ where: { playerId: profile.id } })).toBe(0);

    const requestId = randomUUID();
    const active = await adventure.start(profile, `${live}-3`, { requestId });
    await expect(adventure.start(profile, `${live}-3`, { requestId })).resolves.toEqual(active);
    await expect(adventure.start(profile, `${live}-2`, { requestId: randomUUID() })).rejects.toMatchObject({ status: 404 });
    await expect(adventure.start(profile, `${gone}-1`, { requestId: randomUUID() })).rejects.toMatchObject({ status: 404 });
    await expect(adventure.start(profile, `${live}-missing`, { requestId: randomUUID() })).rejects.toMatchObject({ status: 404 });
    await expect(adventure.start(profile, `${live}-3`, { requestId: randomUUID() })).rejects.toMatchObject({
      status: 409, response: { code: 'ACTIVE_MATCH', matchId: active.snapshot.matchId },
    });
    expect(await db.walletTransaction.count({ where: { playerId: profile.id } })).toBe(1);
    expect(await db.adventureMatch.count({ where: { playerId: profile.id } })).toBe(1);
  });
});
