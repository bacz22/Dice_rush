import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import type { GameCommand, GameSnapshot } from '@dice-rush/shared-types';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { adventureContent, adventureWorlds } from '../../../packages/game-config/src/adventure';
import { AuthService } from '../src/account/auth.service';
import { AdventureService } from '../src/adventure/adventure.service';
import { syncAdventureContent } from '../src/adventure/content-sync';
import { InventoryService } from '../src/progression/inventory.service';
import { ProgressionService } from '../src/progression/progression.service';

const dbUrl = process.env.DICE_RUSH_TEST_DATABASE_URL;

describe.skipIf(!dbUrl)('Adventure PostgreSQL transactions', () => {
  let db: PrismaClient;
  const players: string[] = [];
  const epoch = new Date('2030-01-02T12:00:00Z');
  const campaignWorldIds = adventureWorlds.map(({ id }) => id);

  beforeAll(async () => {
    db = new PrismaClient({ datasourceUrl: dbUrl });
    await db.$connect();
    // Content sync replaces hand-written INSERTs. Other test files add their own worlds, so leave unknown rows alone here.
    await syncAdventureContent(db, adventureContent, { retireMissing: false });
  }, 60_000);

  afterEach(async () => {
    await db.user.deleteMany({ where: { id: { in: players.splice(0) } } });
  });

  afterAll(async () => db?.$disconnect());

  async function profile() {
    const { profile } = await new AuthService(db).register({
      email: `adventure-${randomUUID()}@example.test`, password: randomUUID(), displayName: 'Adventure QA',
    });
    players.push(profile.id);
    return profile;
  }

  function service(random: (max: number) => number, now: () => Date = () => epoch) {
    return new AdventureService(db, new ProgressionService(db), new InventoryService(db), { now, random, createBoard: (authored) => authored, sweepIntervalMs: 0 });
  }

  function roll(snapshot: GameSnapshot, diceType: 'NORMAL' | 'DOUBLE' = 'NORMAL'): GameCommand {
    const { roomId, matchId, protocolVersion, state } = snapshot;
    return { roomId, matchId, protocolVersion, turnNumber: state.turnNumber, expectedVersion: state.version,
      requestId: randomUUID(), type: 'ROLL_DICE', diceType };
  }

  it('uses the same stage and map versions as the checked content on a synced DB', async () => {
    const stored = await db.adventureWorld.findMany({
      where: { id: { in: campaignWorldIds } },
      orderBy: { sortOrder: 'asc' }, include: { stages: { orderBy: { sortOrder: 'asc' } } },
    });
    expect(stored).toEqual(adventureWorlds);
  });

  it('rolls a new layout for a fresh campaign attempt, not for retries or reloads', async () => {
    const actor = await profile();
    let seed = 1;
    const createService = () => new AdventureService(db, new ProgressionService(db), new InventoryService(db), {
      now: () => epoch, createSeed: () => seed++, sweepIntervalMs: 0,
    });
    const adventure = createService();
    const requestId = randomUUID();
    const first = await adventure.start(actor, 'green-1', { requestId });
    const retry = await adventure.start(actor, 'green-1', { requestId });
    expect(retry.snapshot.board).toEqual(first.snapshot.board);
    expect((await createService().snapshot(actor, first.snapshot.matchId)).board).toEqual(first.snapshot.board);
    await adventure.abandon(actor, first.snapshot.matchId);
    const next = await adventure.start(actor, 'green-1', { requestId: randomUUID() });
    expect(next.stage).toEqual(first.stage);
    expect(next.snapshot.board).toMatchObject({ id: 'adventure-green-1', version: 2, seed: 2 });
    expect(next.snapshot.board.edges).not.toEqual(first.snapshot.board.edges);
    expect(next.snapshot.board.tileConfig).toEqual(first.snapshot.board.tileConfig);
    // mapVersion describes the board actually played, and the match records the seed and versions it started with.
    expect(first.stage.mapVersion).toBe(first.snapshot.board.version);
    expect(next.stage).not.toHaveProperty('definition');
    expect((await adventure.stage(actor, 'green-1')).mapVersion).toBe(next.snapshot.board.version);
    expect(await db.adventureMatch.findUnique({ where: { id: next.snapshot.matchId }, select: { stageVersion: true, mapVersion: true, mapSeed: true } }))
      .toEqual({ stageVersion: 1, mapVersion: next.snapshot.board.version, mapSeed: 2n });
  });

  it('locks competing starts, isolates an account, and preserves a debit and pending branch after reload', async () => {
    const [actor, outsider] = await Promise.all([profile(), profile()]);
    const initial = service(() => 3);
    const campaign = (await initial.worlds(actor)).filter(({ id }) => campaignWorldIds.includes(id));
    expect(campaign.map(({ id, stages }) => [id, stages.map((stage) => stage.id)]))
      .toEqual(adventureWorlds.map(({ id, stages }) => [id, stages.map((stage) => stage.id)]));
    expect(campaign.flatMap(({ stages }) => stages.map(({ unlocked }) => unlocked)))
      .toEqual(adventureWorlds.flatMap(({ stages }) => stages.map(({ id }) => id === 'green-1')));
    await expect(initial.start(actor, 'green-2', { requestId: randomUUID() })).rejects.toMatchObject({ status: 403 });

    const requestId = randomUUID();
    const [first, retry] = await Promise.all([initial.start(actor, 'green-1', { requestId }), initial.start(actor, 'green-1', { requestId })]);
    expect(first.snapshot.matchId).toBe(retry.snapshot.matchId);
    await expect(initial.start(actor, 'green-1', { requestId: randomUUID() })).rejects.toMatchObject({ status: 409 });
    const matchId = first.snapshot.matchId;
    await expect(initial.snapshot(outsider, matchId)).rejects.toMatchObject({ status: 404 });
    await expect(initial.finish(actor, matchId)).rejects.toMatchObject({ status: 409 });
    expect(await db.wallet.findUnique({ where: { playerId: actor.id } })).toMatchObject({ energy: 9 });

    const command = roll(first.snapshot, 'DOUBLE');
    const ack = await initial.command(actor, matchId, command);
    expect(ack).toMatchObject({ ok: true, version: 2 });
    const restarted = service(() => 0);
    const resumed = await restarted.active(actor);
    expect(resumed).toMatchObject({ snapshot: { matchId, version: 2, state: { phase: 'WAITING_PATH' } } });
    expect(await restarted.command(actor, matchId, command)).toEqual(ack);
    expect(await restarted.command(actor, matchId, { ...command, diceType: 'NORMAL' })).toMatchObject({ code: 'REQUEST_ID_CONFLICT' });
    const result = await restarted.abandon(actor, matchId);
    expect(result).toMatchObject({ status: 'ABANDONED', gold: 0, xp: 0 });
    expect(await restarted.abandon(actor, matchId)).toEqual(result);
    expect(await restarted.active(actor)).toBeNull();
    expect(await db.wallet.findUnique({ where: { playerId: actor.id } })).toMatchObject({ energy: 9 });
  });

  it('persists authoritative wins, unlocks the next stage and pays each result exactly once', async () => {
    const actor = await profile();
    let face = 4;
    const adventure = service((max) => max === 6 ? face - 1 : 0);

    async function win() {
      let { snapshot } = await adventure.start(actor, 'green-1', { requestId: randomUUID() });
      for (const [nextFace, diceType] of [[4, 'DOUBLE'], [6, 'NORMAL'], [3, 'NORMAL']] as const) {
        face = nextFace;
        const command = roll(snapshot, diceType);
        expect(await adventure.command(actor, snapshot.matchId, command)).toMatchObject({ ok: true });
        snapshot = await adventure.snapshot(actor, snapshot.matchId);
        while (snapshot.state.pathSelection) {
          const select = snapshot.state.pathSelection;
          const command: GameCommand = { roomId: snapshot.roomId, matchId: snapshot.matchId, protocolVersion: snapshot.protocolVersion,
            expectedVersion: snapshot.version, requestId: randomUUID(), turnNumber: snapshot.state.turnNumber,
            type: 'CHOOSE_PATH', pathId: select.allowedPathIds[0], selectionId: select.selectionId };
          expect(await adventure.command(actor, snapshot.matchId, command)).toMatchObject({ ok: true });
          snapshot = await adventure.snapshot(actor, snapshot.matchId);
        }
      }
      expect(snapshot.state).toMatchObject({ phase: 'FINISHED', result: { reason: 'EXACT_FINISH' } });
      const [first, second] = await Promise.all([adventure.finish(actor, snapshot.matchId), adventure.finish(actor, snapshot.matchId)]);
      expect(second).toEqual(first);
      expect(await adventure.abandon(actor, snapshot.matchId)).toEqual(first);
      return first;
    }

    const first = await win();
    expect(first).toMatchObject({ status: 'WON', firstWin: true, gold: 30, xp: 20, stars: 2,
      unlockedAchievements: [{ id: 'first-finish', reward: { gold: 50 } }] });
    expect(await adventure.stage(actor, 'green-2')).toMatchObject({ unlocked: true });
    const repeat = await win();
    expect(repeat).toMatchObject({ status: 'WON', firstWin: false, gold: 10, xp: 10, stars: 2, unlockedAchievements: [] });
    const entries = await db.walletTransaction.findMany({ where: { playerId: actor.id, reason: 'ADVENTURE_WIN' } });
    expect(entries.map(({ amount }) => amount).sort((a, b) => a - b)).toEqual([10, 30]);
    expect(await db.playerProfile.findUnique({ where: { playerId: actor.id } })).toMatchObject({ xp: 30 });
    expect(await db.adventureProgress.findFirst({ where: { playerId: actor.id } })).toMatchObject({ bestStars: 2, bestTurns: 3, wins: 2 });
    expect(await db.questProgress.findUnique({ where: { playerId_questId_periodId: { playerId: actor.id, questId: 'win-2', periodId: '2030-01-02' } } })).toMatchObject({ count: 2 });
  });

  it('keeps a skill achievement unlocked mid-match in the persisted finish receipt', async () => {
    const actor = await profile();
    const createService = () => new AdventureService(db, new ProgressionService(db), new InventoryService(db), {
      now: () => epoch, random: () => 0, sweepIntervalMs: 0,
      createBoard: (board) => ({
        ...board, finishNodeId: 'n3', nodes: board.nodes.slice(0, 4).map((node) => ({ ...node, tile: 'NORMAL' })),
        edges: board.edges.slice(0, 3),
      }),
    });
    const adventure = createService();
    for (let attempt = 1; attempt <= 10; attempt++) {
      const { snapshot } = await adventure.start(actor, 'green-1', { requestId: randomUUID() });
      const skill = roll(snapshot, 'DOUBLE');
      const accepted = await adventure.command(actor, snapshot.matchId, skill);
      expect(accepted).toMatchObject({ ok: true });
      expect(await adventure.command(actor, snapshot.matchId, skill)).toEqual(accepted);
      if (attempt < 10) {
        await adventure.abandon(actor, snapshot.matchId);
        continue;
      }
      expect(await db.walletTransaction.count({ where: { playerId: actor.id, reason: 'ACHIEVEMENT', referenceId: 'strategist-skill-10' } }))
        .toBe(1);
      const reopened = createService();
      const resumed = await reopened.snapshot(actor, snapshot.matchId);
      expect(resumed.state.phase).toBe('WAITING_ROLL');
      expect(await reopened.command(actor, snapshot.matchId, roll(resumed))).toMatchObject({ ok: true });
      const result = await reopened.finish(actor, snapshot.matchId);
      expect(result.unlockedAchievements.map(({ id }) => id)).toEqual(['strategist-skill-10', 'first-finish']);
      expect(await adventure.finish(actor, snapshot.matchId)).toEqual(result);
    }
  });

  it('advances elapsed turns from persisted time and does not credit automatic rolls to a quest', async () => {
    const actor = await profile();
    let now = epoch;
    const adventure = service(() => 0, () => now);
    const { snapshot } = await adventure.start(actor, 'green-1', { requestId: randomUUID() });
    now = new Date(epoch.getTime() + 20_000);
    const recovered = await adventure.snapshot(actor, snapshot.matchId);
    expect(recovered).toMatchObject({ version: 2, state: { turnNumber: 2, players: [{ nodeId: 'n1' }] } });
    expect(await db.questEvent.count({ where: { playerId: actor.id } })).toBe(0);
    expect(await db.playerStatEvent.count({ where: { playerId: actor.id, metric: 'SKILL_DICE_USED' } })).toBe(0);
  });
});
