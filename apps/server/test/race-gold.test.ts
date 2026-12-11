import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Board, GameSnapshot } from '@dice-rush/shared-types';
import { AuthService } from '../src/account/auth.service';
import { DemoController } from '../src/demo/demo.controller';
import { DemoMatches } from '../src/demo/demo-matches';
import { MultiplayerMatchService, lockMultiplayerRoom } from '../src/multiplayer/match/multiplayer-match.service';
import { InventoryService, defaultEquipment } from '../src/progression/inventory.service';
import { ProgressionService } from '../src/progression/progression.service';
import { DEMO_RACE_REWARD, MULTIPLAYER_RACE_REWARD, raceGold, recentlyRolled } from '../src/progression/race-gold';
import { ShopController } from '../src/shop/shop.controller';

const dbUrl = process.env.DICE_RUSH_TEST_DATABASE_URL;
function line(size: number, id: string): Board {
  return { id, version: 1, seed: 1, startNodeId: 'n0', finishNodeId: `n${size - 1}`,
    nodes: Array.from({ length: size }, (_, x) => ({ id: `n${x}`, x, y: 0, tile: 'NORMAL' })),
    edges: Array.from({ length: size - 1 }, (_, x) => ({ id: `e${x}`, from: `n${x}`, to: `n${x + 1}`, priority: 0 })),
  };
}

function roll({ roomId, matchId, version, protocolVersion, state }: GameSnapshot, diceType: 'NORMAL' | 'SHIELD' = 'NORMAL') {
  return { roomId, matchId, protocolVersion, expectedVersion: version, requestId: randomUUID(), turnNumber: state.turnNumber,
    type: 'ROLL_DICE', diceType } as const;
}

it('requires recent participation and caps the contribution from tiles', () => {
  expect(recentlyRolled(undefined, 1, 2)).toBe(false);
  expect(recentlyRolled(1, 6, 2)).toBe(false);
  expect(recentlyRolled(2, 6, 2)).toBe(true);
  expect(raceGold('demo', true, 100, false)).toBe(0);
  expect(raceGold('demo', true, 100, true)).toBe(40);
  expect(raceGold('multiplayer', false, 2, true)).toBe(22);
});

describe.skipIf(!dbUrl)('server-owned race gold and cosmetics', () => {
  let db: PrismaClient;
  const accounts: string[] = [];
  const rooms: string[] = [];
  let demo: DemoMatches | undefined;

  beforeAll(async () => {
    db = new PrismaClient({ datasourceUrl: dbUrl });
    await db.$connect();
  });

  afterEach(async () => {
    demo?.onModuleDestroy();
    const roomIds = rooms.splice(0);
    const playerIds = accounts.splice(0);
    await db.telemetryEvent.deleteMany({ where: { roomId: { in: roomIds } } });
    await db.multiplayerRoom.deleteMany({ where: { id: { in: roomIds } } });
    await db.user.deleteMany({ where: { id: { in: playerIds } } });
  });
  afterAll(() => db?.$disconnect());

  async function account() {
    const auth = new AuthService(db);
    const credentials = { email: `${randomUUID()}@race-with-gold.test`, password: randomUUID(), displayName: 'Race gold QA' };
    const { profile } = await auth.register(credentials);
    accounts.push(profile.id);
    const { accessToken } = await auth.login(credentials);
    return { id: profile.id, bearer: `Bearer ${accessToken}`, auth };
  }

  async function racePlayer() {
    const { id } = await db.user.create({ data: { email: `${randomUUID()}@race-with-gold.test`, passwordHash: 'test' } });
    accounts.push(id);
    return { id };
  }

  it('auto-credits a bot race finish once, then buys and equips locked cosmetics with the same wallet', async () => {
    const player = await account();
    const outsider = await account();
    const inventory = new InventoryService(db);
    demo = new DemoMatches({ random: () => 0, createBoard: (theme) => line(2, theme) }, db);
    const controller = new DemoController(demo, player.auth, inventory, db);
    const shop = new ShopController(db, player.auth);
    const catalog = await shop.catalog(player.bearer);
    expect(catalog.items.map(({ id }) => id)).toEqual(expect.arrayContaining(['board-frost', 'board-ember', 'board-sandstone', 'pawn-jade', 'pawn-comet', 'pawn-ember']));
    expect(catalog.items.every(({ owned }) => !owned)).toBe(true);
    expect(await inventory.list(player.id)).toMatchObject({ equipped: defaultEquipment });
    await expect(inventory.equip(player.id, { itemId: 'pawn-jade' })).rejects.toMatchObject({ status: 403 });
    expect((await controller.create({ theme: 'ember' })).snapshot.board.id).toBe('forest');

    for (let i = 0; i < 4; i++) {
      const { token, snapshot, cosmetics } = await controller.create({ theme: 'ember' }, player.bearer);
      expect(snapshot.board.id).toBe('forest');
      expect(cosmetics).toEqual(defaultEquipment);
      await expect(controller.reward(snapshot.matchId, player.bearer)).rejects.toMatchObject({ status: 409 });
      expect(demo.command(snapshot.matchId, token, roll(snapshot)).ok).toBe(true);
      // No receipt call before the wallet changes: the server settles at terminal.
      await expect.poll(async () => (await db.wallet.findUniqueOrThrow({ where: { playerId: player.id } })).gold).toBe((i + 1) * 30);
      const receipts = await Promise.all(Array.from({ length: 2 }, () => controller.reward(snapshot.matchId, player.bearer)));
      expect(receipts).toEqual([{ gold: 30 }, { gold: 30 }]);
      await expect(controller.reward(snapshot.matchId, outsider.bearer)).rejects.toMatchObject({ status: 404 });
      const restarted = new DemoMatches({}, db);
      await expect(restarted.reward(snapshot.matchId, player.id)).resolves.toEqual({ gold: 30 });
    }
    expect(await db.walletTransaction.count({ where: { playerId: player.id, reason: DEMO_RACE_REWARD } })).toBe(4);

    expect(await shop.purchase(player.bearer, { itemId: 'pawn-jade', expectedPrice: 100, requestId: randomUUID() })).toMatchObject({ gold: 20 });
    expect(await inventory.list(player.id)).toMatchObject({ equipped: defaultEquipment });
    await inventory.equip(player.id, { itemId: 'pawn-jade', slot: 'pawn' });
    expect(await controller.create({}, player.bearer)).toMatchObject({ cosmetics: { pawn: 'pawn-jade' },
      snapshot: { cosmeticsByPlayer: { player: { pawn: 'pawn-jade' }, bot: { pawn: 'pawn-classic' } } } });
  });

  it('persists starting loadouts and settles multiplayer Gold and achievements during a concurrent shop purchase', async () => {
    const [first, second, outsider] = await Promise.all([racePlayer(), account(), racePlayer()]);
    const inventory = new InventoryService(db);
    await db.playerCosmetic.create({ data: { playerId: second.id, cosmeticId: 'board-frost' } });
    await inventory.equip(second.id, { itemId: 'board-frost' });
    const service = new MultiplayerMatchService(db, {
      sweepIntervalMs: 0, createSeed: () => 1, createBoard: () => line(3, 'forest-standard'), random: () => 0,
    });
    const room = await db.multiplayerRoom.create({ data: { hostId: first.id, status: 'WAITING', mode: 'PRIVATE', code: randomUUID() } });
    rooms.push(room.id);
    const match = await db.$transaction(async (tx) => {
      await lockMultiplayerRoom(tx, room.id);
      const members = await Promise.all([first, second].map(({ id }, slot) => tx.multiplayerMember.create({ data: {
        roomId: room.id, playerId: id, displayName: `Player ${slot + 1}`, slot, ready: true, connected: true,
      } })));
      const created = await service.createMatchRecord(tx, room, members);
      await tx.multiplayerRoom.update({ where: { id: room.id }, data: { status: 'ACTIVE', matchId: created.id } });
      return created;
    });
    const [p1, p2] = match.snapshot.state.players;
    expect(match.snapshot.cosmeticsByPlayer).toMatchObject({ [p1.id]: defaultEquipment, [p2.id]: { board: 'board-frost' } });
    await inventory.equip(second.id, { itemId: 'board-classic' });
    await db.wallet.upsert({ where: { playerId: second.id }, create: { playerId: second.id, gold: 100 }, update: { gold: 100 } });
    const shop = new ShopController(db, second.auth);
    const restored = new MultiplayerMatchService(db, { sweepIntervalMs: 0, random: () => 0 });
    expect((await restored.getSnapshot(second.id, match.id)).cosmeticsByPlayer?.[p2.id].board).toBe('board-frost');
    await expect(restored.reward(first.id, match.id)).rejects.toMatchObject({ status: 409 });
    let snapshot: GameSnapshot = match.snapshot;
    for (const [index, player] of [first, second, first].entries()) {
      const command = roll(snapshot, index === 2 ? 'SHIELD' : 'NORMAL');
      const [{ ack: firstAck }, { ack: retryAck }, purchase] = await Promise.all([
        service.command(player.id, match.id, command), restored.command(player.id, match.id, command),
        index === 2 ? shop.purchase(second.bearer, { itemId: 'pawn-jade', expectedPrice: 100, requestId: randomUUID() }) : undefined,
      ]);
      expect(firstAck.ok).toBe(true);
      expect(retryAck).toEqual(firstAck);
      if (index === 2) expect(purchase).toMatchObject({ itemId: 'pawn-jade', price: 100 });
      snapshot = await restored.getSnapshot(player.id, match.id);
    }
    expect(snapshot.state.result?.winnerId).toBe(p1.id);
    expect(await service.reward(first.id, match.id)).toEqual({ gold: 40 });
    expect(await service.reward(second.id, match.id)).toEqual({ gold: 20 });
    expect(await db.wallet.findUnique({ where: { playerId: second.id } })).toMatchObject({ gold: 20 });
    await expect(service.reward(outsider.id, match.id)).rejects.toMatchObject({ status: 404 });
    expect(await db.walletTransaction.count({ where: { reason: MULTIPLAYER_RACE_REWARD, referenceId: match.id } })).toBe(2);
    const progression = new ProgressionService(db);
    expect((await progression.listAchievements(first.id)).achievements).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'competitor-wins-3', progress: 1 }),
      expect.objectContaining({ id: 'strategist-skill-10', progress: 1 }),
    ]));
    expect((await progression.listAchievements(second.id)).achievements).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'competitor-wins-3', progress: 0 }),
      expect.objectContaining({ id: 'strategist-skill-10', progress: 0 }),
    ]));
  });
});
