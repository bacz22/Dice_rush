import { randomUUID } from 'node:crypto';
import { PrismaClient, type Prisma } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SerializedMatch } from '@dice-rush/game-rules';
import { parseGameCommand, type GameEventBatch, type GameSnapshot } from '@dice-rush/shared-types';
import { JourneyService } from '../src/adventure/journey.service';
import { withPlayerLock } from '../src/database';
import { InventoryService } from '../src/progression/inventory.service';
import { ProgressionService } from '../src/progression/progression.service';
import { DICE_CAP, DICE_INTERVAL, readWallet } from '../src/wallet/wallet.service';

const dbUrl = process.env.DICE_RUSH_TEST_DATABASE_URL;
type Move = { type: 'ROLL_DICE'; diceType: 'NORMAL'; automatic?: true } | { type: 'CHOOSE_PATH'; pathId: string; selectionId: string };
const normal = { type: 'ROLL_DICE', diceType: 'NORMAL' } as const;

function command(snapshot: GameSnapshot, action: Move = normal) {
  return { protocolVersion: snapshot.protocolVersion, matchId: snapshot.matchId, roomId: snapshot.roomId,
    requestId: randomUUID(), expectedVersion: snapshot.version, turnNumber: snapshot.state.turnNumber, ...action };
}

describe.skipIf(!dbUrl)('Adventure journey on PostgreSQL', () => {
  let db: PrismaClient;
  beforeAll(() => { db = new PrismaClient({ datasourceUrl: dbUrl }); });
  afterAll(() => db.$disconnect());

  it('serializes rolls and rewards, consumes landed pickups once, and carries a roll into map two', async () => {
    const displayName = 'Người đi đường';
    const actor = await db.user.create({ data: { email: `${randomUUID()}@journey.test`, passwordHash: 'test', profile: { create: { displayName } } } });
    const player = { id: actor.id, displayName };
    let now = new Date('2026-12-04T00:00:00Z');
    let rollValue = 3;
    const progression = new ProgressionService(db);
    const service = new JourneyService(db, new InventoryService(db), progression, { now: () => now, journeyRandom: (max) => max === 6 ? rollValue - 1 : 0 });
    const balance = () => withPlayerLock(db, player.id, (tx) => readWallet(tx, player.id, now));
    const pickupEntries = () => db.walletTransaction.count({ where: { playerId: player.id, reason: 'JOURNEY_PICKUP' } });
    const questEvents = (questId: string) => db.questEvent.count({ where: { playerId: player.id, questId } });

    try {
      const [first, second] = await Promise.all([service.open(player), service.open(player)]);
      const initial = first.snapshot;
      expect(second).toEqual(first);
      expect(initial).toMatchObject({ state: { deadlineAt: null, journey: { completedMaps: 0, collectedDiceNodeIds: [] }, players: [{ doubleUses: 0 }] } });
      expect(initial.board.nodes.filter(({ dicePickup }) => dicePickup)).toHaveLength(6);
      expect(await balance()).toMatchObject({ dice: DICE_CAP, energy: 10, nextDiceAt: null });
      await db.wallet.update({ where: { playerId: player.id }, data: { dice: 1, diceUpdatedAt: now } });
      const id = initial.matchId;
      await expect(service.snapshot({ id: randomUUID(), displayName }, id)).rejects.toMatchObject({ status: 404 });
      await expect(service.updates({ id: randomUUID(), displayName }, id, initial.version)).rejects.toMatchObject({ status: 404 });
      expect(await service.updates(player, id, initial.version)).toEqual({ batches: [] });
      const packets = [command(initial), command(initial)];
      const accepted = await Promise.all(packets.map((packet) => service.command(player, id, packet)));
      const successful = accepted.findIndex(({ ok }) => ok);
      expect(successful).not.toBe(-1);
      expect(accepted.filter(({ ok }) => ok)).toHaveLength(1);
      expect(accepted).toContainEqual(expect.objectContaining({ ok: false, code: 'STALE_STATE' }));
      expect(await service.command(player, id, packets[successful])).toEqual(accepted[successful]);
      expect(await service.command(player, id, { ...packets[successful], turnNumber: 2 })).toMatchObject({ ok: false, code: 'REQUEST_ID_CONFLICT' });
      expect(await service.command(player, id, { ...packets[successful], automatic: true })).toMatchObject({ ok: false, code: 'REQUEST_ID_CONFLICT' });
      expect(await balance()).toMatchObject({ dice: 1, energy: 10, nextDiceAt: now.getTime() + DICE_INTERVAL });
      expect(await pickupEntries()).toBe(1);

      let state = await service.snapshot(player, id);
      expect(state.state.journey?.collectedDiceNodeIds).toEqual(['map1:n3']);
      const firstUpdate = await service.updates(player, id, initial.version);
      expect(firstUpdate.batches[0].events)
        .toContainEqual({ type: 'DICE_PICKED_UP', playerId: 'player', nodeId: 'map1:n3', amount: 1 });
      expect(accepted[successful]).toEqual({ ok: true, requestId: packets[successful].requestId, version: state.version, batches: firstUpdate.batches });
      expect(await service.updates(player, id, state.version)).toEqual({ batches: [] });
      expect(await service.updates(player, id, Number.MAX_SAFE_INTEGER)).toEqual({ batches: [], snapshot: state });

      const forkRoll = command(state, { ...normal, automatic: true });
      const reply = await service.command(player, id, forkRoll);
      expect(reply).toMatchObject({ ok: true, version: state.version + 1 });
      const forkUpdate = await service.updates(player, id, state.version);
      expect(forkUpdate.batches[0].events).toEqual([
        { type: 'DICE_ROLLED', playerId: 'player', diceType: 'NORMAL', base: 3, result: 3 },
        { type: 'JOURNEY_PATH_RANDOMIZED', playerId: 'player', nodeId: 'map1:n3', allowedPathIds: ['map1:e3', 'map1:n3-s0'], pathId: 'map1:e3' },
        { type: 'PLAYER_MOVED', playerId: 'player', path: ['map1:n3', 'map1:n4', 'map1:n5', 'map1:n6'] },
        { type: 'TURN_CHANGED', playerId: 'player', turnNumber: 3 },
      ]);
      expect(reply).toMatchObject({ batches: forkUpdate.batches });
      expect(await service.command(player, id, forkRoll)).toEqual(reply);
      expect(await service.updates(player, id, state.version)).toEqual(forkUpdate);
      state = await service.snapshot(player, id);
      expect(state.state).toMatchObject({ phase: 'WAITING_ROLL', deadlineAt: null, players: [{ nodeId: 'map1:n6' }] });
      expect(state.state.pathSelection).toBeUndefined();
      expect(await service.command(player, id, command(state))).toMatchObject({ ok: false, code: 'INSUFFICIENT_DICE', version: state.version });
      expect(await balance()).toMatchObject({ dice: 0, energy: 10 });
      expect((await progression.listQuests(player.id, now)).quests[0]).toMatchObject({ id: 'roll-20', progress: 1 });
      expect((await progression.listQuests(player.id, now, 'weekly')).quests[0]).toMatchObject({ id: 'weekly-roll-60', progress: 1 });

      now = new Date(now.getTime() + DICE_INTERVAL * 40);
      expect(await balance()).toMatchObject({ dice: DICE_CAP, nextDiceAt: null });
      let crossedWithSteps = false;
      let overshotFinish = false;
      let manualRolls = 1;
      for (let action = 0; action < 45 && state.state.phase !== 'FINISHED'; action++) {
        const nodeId = state.state.players[0].nodeId;
        const node = Number(nodeId.split(':n')[1]);
        rollValue = nodeId === 'map1:n12' ? 5 : node >= 16 ? 6 : 3;
        const packet = command(state);
        const response = await service.command(player, id, packet);
        expect(response).toMatchObject({ ok: true });
        manualRolls++;
        const { batches } = await service.updates(player, id, state.version);
        for (const batch of batches) {
          const events = batch.events;
          const movement = events.find((event) => event.type === 'PLAYER_MOVED');
          if (events.some((event) => event.type === 'JOURNEY_MAP_COMPLETED')) {
            expect(await service.command(player, id, packet)).toEqual(response);
          }
          if (events.some((event) => event.type === 'JOURNEY_MAP_COMPLETED' && event.map === 1)) {
            crossedWithSteps = Boolean(movement?.path.includes('map2:n0') && movement.path.at(-1) !== 'map2:n0');
            expect(await questEvents('win-2')).toBe(0);
          }
          if (events.some((event) => event.type === 'JOURNEY_MAP_COMPLETED' && event.map === 2)) {
            overshotFinish = Boolean(movement && events.some((event) => event.type === 'DICE_ROLLED' && event.result > movement.path.length - 1));
          }
        }
        state = await service.snapshot(player, id);
      }
      expect(crossedWithSteps).toBe(true);
      expect(overshotFinish).toBe(true);
      expect(state.state).toMatchObject({ phase: 'FINISHED', journey: { completedMaps: 2 } });
      expect((await service.open(player)).snapshot).toEqual(state);
      expect(await service.command(player, id, packets[successful])).toEqual(accepted[successful]);
      expect(await db.playerProfile.findUnique({ where: { playerId: player.id } })).toMatchObject({ xp: 50 });
      expect(await balance()).toMatchObject({ gold: 120, energy: 10 });
      expect(await db.walletTransaction.count({ where: { playerId: player.id, reason: 'JOURNEY_MAP_WIN' } })).toBe(2);
      expect(await db.adventureProgress.count({ where: { playerId: player.id } })).toBe(0);
      expect(await db.playerAchievement.findMany({ where: { playerId: player.id }, select: { achievementId: true } }))
        .toEqual([{ achievementId: 'journey-completed' }]);
      expect(await db.walletTransaction.count({ where: { playerId: player.id, reason: 'ACHIEVEMENT', referenceId: 'journey-completed' } }))
        .toBe(1);
      expect(await questEvents('roll-20')).toBe(manualRolls);
      expect(await questEvents('weekly-roll-60')).toBe(manualRolls);
      expect(await questEvents('win-2')).toBe(1);

      const { batches } = await db.adventureJourney.findUniqueOrThrow({ where: { id }, select: { batches: true } });
      const retained = (batches as unknown as GameEventBatch[]).slice(-1);
      await db.adventureJourney.update({ where: { id }, data: { batches: retained as unknown as Prisma.InputJsonValue } });
      expect(await service.command(player, id, packets[successful]))
        .toEqual({ ok: true, requestId: packets[successful].requestId, version: initial.version + 1, batches: [] });
      expect(await service.updates(player, id, initial.version)).toEqual({ batches: [], snapshot: state });
      expect(await questEvents('roll-20')).toBe(manualRolls);
    } finally {
      await db.user.delete({ where: { id: player.id } });
    }
  });

  it('recovers a saved waiting fork once without charging for a second roll', async () => {
    const displayName = 'Tay đua quay lại';
    const { id: playerId } = await db.user.create({ data: { email: `${randomUUID()}@journey.test`, passwordHash: 'test', profile: { create: { displayName } } } });
    const player = { id: playerId, displayName };
    const now = new Date('2026-12-05T00:00:00Z');
    const bounds: number[] = [];
    const service = new JourneyService(db, new InventoryService(db), new ProgressionService(db), {
      now: () => now,
      journeyRandom: (max) => { bounds.push(max); return 0; },
    });

    try {
      const { snapshot } = await service.open(player);
      const id = snapshot.matchId;
      const { game } = await db.adventureJourney.findUniqueOrThrow({ where: { id } });
      const saved = game as unknown as { match: SerializedMatch };
      const { state } = saved.match.progress;
      const forkNode = 'map1:n12';
      const allowedPathIds = snapshot.board.edges.filter(({ from }) => from === forkNode).map(({ id: edge }) => edge);
      const paidRoll = command({ ...snapshot, version: 5, state: { ...snapshot.state, turnNumber: 5 } });
      const parsed = parseGameCommand(paidRoll);
      if (!parsed.ok) throw new Error('Invalid saved roll fixture');

      state.version = 6;
      state.turnNumber = 5;
      state.phase = 'WAITING_PATH';
      state.players[0].nodeId = forkNode;
      state.pathSelection = { nodeId: forkNode, allowedPathIds, selectionId: '5-6', remainingSteps: 5, deadlineAt: null };
      saved.match.progress.nodeHistory[0] = Array.from({ length: 13 }, (_, index) => `map1:n${index}`);
      await db.adventureJourney.update({ where: { id }, data: {
        game: saved as unknown as Prisma.InputJsonValue,
        receipts: [{ requestId: paidRoll.requestId, fingerprint: JSON.stringify(parsed.command), version: 6 }],
      } });
      await db.wallet.create({ data: { playerId, dice: 24, diceUpdatedAt: new Date(now.getTime() - DICE_INTERVAL) } });

      const [opened, restored, replay, updates] = await Promise.all([
        service.open(player), service.snapshot(player, id), service.command(player, id, paidRoll), service.updates(player, id, 6),
      ]);
      expect(opened.snapshot).toEqual(restored);
      expect(restored).toMatchObject({ version: 7, state: { phase: 'WAITING_ROLL', turnNumber: 6,
        players: [{ nodeId: 'map1:n17' }], journey: { collectedDiceNodeIds: ['map1:n17'] } } });
      expect(restored.state.pathSelection).toBeUndefined();
      expect(replay).toEqual({ ok: true, requestId: paidRoll.requestId, version: 6, batches: [] });
      expect(updates.batches).toHaveLength(1);
      expect(updates.batches[0].events).toEqual([
        { type: 'JOURNEY_PATH_RANDOMIZED', playerId: 'player', nodeId: forkNode, allowedPathIds, pathId: 'map1:e12' },
        { type: 'PLAYER_MOVED', playerId: 'player', path: ['map1:n12', 'map1:n13', 'map1:n14', 'map1:n15', 'map1:n16', 'map1:n17'] },
        { type: 'DICE_PICKED_UP', playerId: 'player', nodeId: 'map1:n17', amount: 0 },
        { type: 'TURN_CHANGED', playerId: 'player', turnNumber: 6 },
      ]);
      expect(bounds).toEqual([2]);
      expect(await withPlayerLock(db, playerId, (tx) => readWallet(tx, playerId, now)))
        .toMatchObject({ dice: DICE_CAP, nextDiceAt: null });
      expect(await db.walletTransaction.findMany({ where: { playerId }, select: { reason: true } })).toEqual([{ reason: 'DICE_REGEN' }]);
      expect(await db.questEvent.count({ where: { playerId } })).toBe(0);
    } finally {
      await db.user.delete({ where: { id: playerId } });
    }
  });
});
