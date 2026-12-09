import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameSnapshot } from '@dice-rush/shared-types';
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
      expect((await service.updates(player, id, initial.version)).batches[0].events)
        .toContainEqual({ type: 'DICE_PICKED_UP', playerId: 'player', nodeId: 'map1:n3', amount: 1 });

      expect(await service.command(player, id, command(state, { ...normal, automatic: true }))).toMatchObject({ ok: true });
      state = await service.snapshot(player, id);
      expect(state.state).toMatchObject({ phase: 'WAITING_PATH', deadlineAt: null, pathSelection: { deadlineAt: null } });
      const { selectionId, allowedPathIds } = state.state.pathSelection!;
      expect(await service.command(player, id, command(state, { type: 'CHOOSE_PATH', selectionId, pathId: allowedPathIds[0] }))).toMatchObject({ ok: true });
      state = await service.snapshot(player, id);
      expect(await service.command(player, id, command(state))).toMatchObject({ ok: false, code: 'INSUFFICIENT_DICE', version: state.version });
      expect(await balance()).toMatchObject({ dice: 0, energy: 10 });
      expect((await progression.listQuests(player.id, now)).quests[0]).toMatchObject({ id: 'roll-20', progress: 1 });
      expect((await progression.listQuests(player.id, now, 'weekly')).quests[0]).toMatchObject({ id: 'weekly-roll-60', progress: 1 });

      now = new Date(now.getTime() + DICE_INTERVAL * 40);
      expect(await balance()).toMatchObject({ dice: DICE_CAP, nextDiceAt: null });
      let crossedWithSteps = false;
      let overshotFinish = false;
      let collectedAtCap = false;
      let manualRolls = 1;
      for (let action = 0; action < 45 && state.state.phase !== 'FINISHED'; action++) {
        const nodeId = state.state.players[0].nodeId;
        const node = Number(nodeId.split(':n')[1]);
        const selection = state.state.pathSelection;
        if (selection && nodeId === 'map1:n12') now = new Date(now.getTime() + DICE_INTERVAL * DICE_CAP);
        rollValue = nodeId === 'map1:n12' ? 5 : node >= 16 ? 6 : 3;
        const packet = selection ? command(state, { type: 'CHOOSE_PATH', selectionId: selection.selectionId, pathId: selection.allowedPathIds[0] }) : command(state);
        const response = await service.command(player, id, packet);
        expect(response).toMatchObject({ ok: true });
        if (packet.type === 'ROLL_DICE') manualRolls++;
        const { batches } = await service.updates(player, id, state.version);
        for (const batch of batches) {
          const events = batch.events;
          const movement = events.find((event) => event.type === 'PLAYER_MOVED');
          if (events.some((event) => event.type === 'JOURNEY_MAP_COMPLETED')) {
            expect(await service.command(player, id, packet)).toEqual(response);
          }
          if (events.some((event) => event.type === 'DICE_PICKED_UP' && event.nodeId === 'map1:n17' && event.amount === 0)) {
            collectedAtCap = true;
            expect(await balance()).toMatchObject({ dice: DICE_CAP, nextDiceAt: null });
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
      expect(collectedAtCap).toBe(true);
      expect(state.state).toMatchObject({ phase: 'FINISHED', journey: { completedMaps: 2 } });
      expect((await service.open(player)).snapshot).toEqual(state);
      expect(await service.command(player, id, packets[successful])).toEqual(accepted[successful]);
      expect(await db.playerProfile.findUnique({ where: { playerId: player.id } })).toMatchObject({ xp: 50 });
      expect(await balance()).toMatchObject({ gold: 70, energy: 10 });
      expect(await db.walletTransaction.count({ where: { playerId: player.id, reason: 'JOURNEY_MAP_WIN' } })).toBe(2);
      expect(await db.adventureProgress.count({ where: { playerId: player.id } })).toBe(0);
      expect(await db.playerAchievement.count({ where: { playerId: player.id } })).toBe(0);
      expect(await questEvents('roll-20')).toBe(manualRolls);
      expect(await questEvents('weekly-roll-60')).toBe(manualRolls);
      expect(await questEvents('win-2')).toBe(1);
    } finally {
      await db.user.delete({ where: { id: player.id } });
    }
  });
});
