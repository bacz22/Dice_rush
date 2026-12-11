import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adventureContent, type UnlockRule, type WorldDefinition } from '@dice-rush/game-config/adventure';
import { AdventureService } from '../src/adventure/adventure.service';
import { lockAdventureContentForPublish } from '../src/adventure/adventure-content-lock';
import { applyAdventureContent, syncAdventureContent } from '../src/adventure/content-sync';
import { InventoryService } from '../src/progression/inventory.service';
import { ProgressionService } from '../src/progression/progression.service';

const dbUrl = process.env.DICE_RUSH_TEST_DATABASE_URL;
const starGate = (value: number): UnlockRule => ({ kind: 'TOTAL_STARS_AT_LEAST', value });
const winGate = (stageId: string): UnlockRule => ({ kind: 'STAGE_WON', stageId });

describe.skipIf(!dbUrl)('Adventure unlock rules with PostgreSQL', () => {
  let db: PrismaClient;
  let adventure: AdventureService;
  const users: string[] = [];
  const worlds: string[] = [];

  beforeAll(async () => {
    db = new PrismaClient({ datasourceUrl: dbUrl });
    await db.$connect();
    adventure = new AdventureService(db, new ProgressionService(db), new InventoryService(db), {
      now: () => new Date('2030-01-02T12:00:00Z'), createSeed: () => 42, sweepIntervalMs: 0,
    });
  });

  afterAll(async () => {
    if (!db) return;
    try {
      await db.$transaction(async (tx) => {
        await lockAdventureContentForPublish(tx);
        await tx.user.deleteMany({ where: { id: { in: users } } });
        await tx.adventureStageUnlock.deleteMany({ where: { stage: { worldId: { in: worlds } } } });
        await tx.adventureStage.deleteMany({ where: { worldId: { in: worlds } } });
        await tx.adventureWorld.deleteMany({ where: { id: { in: worlds } } });
      });
    } finally {
      await db.$disconnect();
    }
  });

  async function createPlayer() {
    const user = await db.user.create({ data: { email: `unlock-${randomUUID()}@example.test`, passwordHash: 'test',
      profile: { create: { displayName: 'Adventure unlock QA' } } } });
    users.push(user.id);
    return { id: user.id, displayName: 'Adventure unlock QA' };
  }

  function createWorld(...conditions: (UnlockRule[] | undefined)[]): WorldDefinition {
    const id = `unlock-${randomUUID()}`;
    worlds.push(id);
    const template = adventureContent[0].stages[0];
    return {
      ...adventureContent[0], id, sortOrder: 92_000 + worlds.length,
      stages: conditions.map((unlock, index) => ({
        ...template, worldId: id, id: `${id}-${index + 1}`, sortOrder: index + 1, unlock,
      })),
    };
  }

  function publish(...content: WorldDefinition[]) {
    return syncAdventureContent(db, content, { retireMissing: false });
  }

  function win(playerId: string, stageId: string, bestStars: number) {
    return db.adventureProgress.upsert({ where: { playerId_stageId: { playerId, stageId } },
      update: { bestStars, wins: { increment: 1 } }, create: { playerId, stageId, bestStars, wins: 1 } });
  }

  it('checks for an entry stage across the merged campaign on a partial publish', async () => {
    const gated = createWorld([]);
    gated.unlock = [starGate(1)];
    await expect(publish(gated)).resolves.toMatchObject({ createdWorlds: [gated.id] });

    const rollback = new Error('test rollback');
    await expect(db.$transaction(async (tx) => {
      await applyAdventureContent(tx, []);
      await expect(applyAdventureContent(tx, [gated], { retireMissing: false })).rejects.toMatchObject({
        issues: [expect.objectContaining({ code: 'UNLOCK_NO_ENTRY_STAGE' })],
      });
      throw rollback;
    })).rejects.toBe(rollback);
  });

  it('requires both named wins and the world star threshold without debiting a locked start (ADV-LB-09/12)', async () => {
    const qualifying = createWorld([], [], []);
    const [first, unrelated, last] = qualifying.stages;
    const gated = createWorld([winGate(first.id), winGate(last.id)]);
    gated.unlock = [starGate(4)];
    const target = gated.stages[0];
    await publish(qualifying, gated);
    const player = await createPlayer();

    await win(player.id, first.id, 1);
    await win(player.id, unrelated.id, 2);
    await win(player.id, last.id, 1);
    expect(await adventure.stage(player, target.id)).toMatchObject({ unlocked: true });
    expect(await db.adventureStageUnlock.count({ where: { playerId: player.id } })).toBe(0);
    const below = await createPlayer();
    await win(below.id, first.id, 1);
    await win(below.id, last.id, 2);
    expect(await adventure.stage(below, target.id)).toMatchObject({ unlocked: false });
    const other = await createPlayer();
    await win(other.id, unrelated.id, 3);
    await win(other.id, last.id, 1);
    expect(await adventure.stage(other, target.id)).toMatchObject({ unlocked: false });
    await expect(adventure.start(other, target.id, { requestId: randomUUID() })).rejects.toMatchObject({
      status: 403, response: { code: 'STAGE_LOCKED' },
    });
    expect(await db.walletTransaction.count({ where: { playerId: other.id } })).toBe(0);
    expect(await db.adventureMatch.count({ where: { playerId: other.id } })).toBe(0);
    await expect(adventure.start(player, target.id, { requestId: randomUUID() })).resolves.toMatchObject({
      stage: { id: target.id, unlocked: true },
    });
  });

  it('keeps unplayed stages unlocked through insertion and subsequent changes to explicit gates (ADV-LB-10/17)', async () => {
    const world = createWorld([], undefined, [starGate(2)]);
    const [first, successor, starStage] = world.stages;
    await publish(world);
    const player = await createPlayer();
    await win(player.id, first.id, 1);

    const inserted = { ...first, id: `${world.id}-inserted`, sortOrder: 2, unlock: [starGate(6)] };
    successor.sortOrder = 3;
    starStage.sortOrder = 4;
    world.stages.splice(1, 0, inserted);
    await publish(world);
    expect(await adventure.stage(player, successor.id)).toMatchObject({ unlocked: true });

    await win(player.id, first.id, 2);
    starStage.unlock = [starGate(6)];
    await publish(world);
    expect(await adventure.stage(player, starStage.id)).toMatchObject({ unlocked: true });
    expect(await db.adventureMatch.count({ where: { playerId: player.id } })).toBe(0);

    const other = await createPlayer();
    await win(other.id, first.id, 2);
    expect(await adventure.stage(other, successor.id)).toMatchObject({ unlocked: false });
    expect(await adventure.stage(other, starStage.id)).toMatchObject({ unlocked: false });
  });

  it('skips a retired default predecessor, preserves a match replay and restores access when re-enabled (ADV-LB-15/18)', async () => {
    const world = createWorld([], undefined, undefined);
    const [first, middle, successor] = world.stages;
    await publish(world);
    const player = await createPlayer();
    await win(player.id, first.id, 1);
    const requestId = randomUUID();
    const started = await adventure.start(player, middle.id, { requestId });

    middle.enabled = false;
    await publish(world);
    const fresh = await createPlayer();
    await win(fresh.id, first.id, 1);
    expect(await adventure.stage(fresh, successor.id)).toMatchObject({ unlocked: true });
    await expect(adventure.stage(player, middle.id)).rejects.toMatchObject({ status: 404 });
    await expect(adventure.start(player, middle.id, { requestId: randomUUID() })).rejects.toMatchObject({ status: 404 });
    await expect(adventure.start(player, middle.id, { requestId })).resolves.toEqual(started);
    expect(await db.walletTransaction.count({ where: { playerId: player.id, currency: 'ENERGY' } })).toBe(1);

    await adventure.abandon(player, started.snapshot.matchId);
    middle.enabled = true;
    middle.unlock = [starGate(5)];
    await publish(world);
    expect(await adventure.stage(player, middle.id)).toMatchObject({ unlocked: true });
    expect(await adventure.stage(fresh, middle.id)).toMatchObject({ unlocked: false });
  });

  it('honors a finishing win that started before publication tightens the next stage (ADV-LB-07/17)', async () => {
    const world = createWorld([], undefined);
    const [first, next] = world.stages;
    const board = { id: first.board.id, version: 1, seed: 42, startNodeId: 'n0', finishNodeId: 'n1',
      nodes: [{ id: 'n0', x: 0, y: 0, tile: 'NORMAL' as const }, { id: 'n1', x: 1, y: 0, tile: 'NORMAL' as const }],
      edges: [{ id: 'e0', from: 'n0', to: 'n1', priority: 0 }] };
    first.board = board;
    first.layout = { kind: 'authored', board };
    first.stars = { twoStarTurnLimit: 4, threeStarMinRunCoins: 0 };
    await publish(world);
    const player = await createPlayer();
    const service = new AdventureService(db, new ProgressionService(db), new InventoryService(db), {
      now: () => new Date('2030-01-02T12:00:00Z'), random: () => 0, sweepIntervalMs: 0,
    });
    const { snapshot } = await service.start(player, first.id, { requestId: randomUUID() });

    let locked!: (pid: number) => void;
    let release!: () => void;
    const lockedPid = new Promise<number>((resolve) => { locked = resolve; });
    const resume = new Promise<void>((resolve) => { release = resolve; });
    const rowLock = db.$transaction(async (tx) => {
      const [backend] = await tx.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() AS pid FROM "users" WHERE "id" = ${player.id} FOR UPDATE`;
      locked(backend.pid);
      await resume;
    }, { timeout: 10_000 });
    const holder = await lockedPid;
    const winning = service.command(player, snapshot.matchId, {
      protocolVersion: snapshot.protocolVersion, roomId: snapshot.roomId, matchId: snapshot.matchId,
      requestId: randomUUID(), expectedVersion: snapshot.version, turnNumber: snapshot.state.turnNumber,
      type: 'ROLL_DICE', diceType: 'NORMAL',
    });
    let publishing: ReturnType<typeof publish> | undefined;
    const blockedBy = async (blocker: number) => {
      const [waiting] = await db.$queryRaw<{ pid: number }[]>`
        SELECT pid FROM pg_stat_activity WHERE datname = current_database() AND ${blocker}::int = ANY(pg_blocking_pids(pid))
      `;
      return waiting?.pid;
    };
    try {
      let waitingWinner: number | undefined;
      await expect.poll(async () => { waitingWinner = await blockedBy(holder); return waitingWinner; }).toBeDefined();
      next.unlock = [starGate(4)];
      publishing = publish(world);
      await expect.poll(() => blockedBy(waitingWinner!), { timeout: 2_500 }).toBeDefined();
    } finally {
      release();
      await Promise.allSettled([rowLock, winning, publishing]);
    }
    await expect(winning).resolves.toMatchObject({ ok: true });
    await expect(publishing).resolves.toMatchObject({ updatedStages: [next.id] });
    await expect(service.finish(player, snapshot.matchId)).resolves.toMatchObject({ status: 'WON', stars: 3 });
    expect(await adventure.stage(player, next.id)).toMatchObject({ unlocked: true });
    const later = await createPlayer();
    await win(later.id, first.id, 3);
    expect(await adventure.stage(later, next.id)).toMatchObject({ unlocked: false });
  }, 10_000);
});
