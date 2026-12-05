import { describe, expect, it } from 'vitest';
import { adventureWorlds } from '../../game-config/src/adventure';
import { createMatch, executeCommand, getSnapshot } from '../src/index';
import type { GameCommand } from '@dice-rush/shared-types';

function canEarnThreeStars(stage: (typeof adventureWorlds)[number]['stages'][number]) {
  for (let seed = 1; seed <= 150; seed++) {
    let rng = Math.imul(seed, 0x9e3779b9) >>> 0;
    const random = (max: number) => {
      rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
      return Math.floor((rng / 2 ** 32) * max);
    };
    const match = createMatch({ board: stage.board, maxTurns: stage.maxTurns,
      matchId: 'test', roomId: 'test', now: 0, players: [{ id: 'player', name: 'Player', isBot: false }] });
    for (let action = 1; action < 100; action++) {
      const { state } = getSnapshot(match);
      if (state.result) {
        if (state.result.winnerId === 'player' && state.turnNumber <= stage.twoStarTurnLimit &&
          state.players[0].runCoins >= stage.threeStarMinRunCoins) return true;
        break;
      }
      if (state.turnNumber > stage.twoStarTurnLimit) break;
      const envelope = { protocolVersion: 1 as const, roomId: 'test', matchId: 'test',
        expectedVersion: state.version, turnNumber: state.turnNumber, requestId: '00000000-0000-4000-8000-000000000001' };
      const path = state.pathSelection;
      const command: GameCommand = path
        ? { ...envelope, type: 'CHOOSE_PATH', selectionId: path.selectionId, pathId: path.allowedPathIds[random(path.allowedPathIds.length)] }
        : { ...envelope, type: 'ROLL_DICE', diceType: state.turnNumber === 1 && seed % 2 === 0 ? 'DOUBLE' : 'NORMAL' };
      const accepted = executeCommand(match, 'player', command, action, random);
      if (!accepted.ok) throw new Error(`${stage.id}: ${accepted.code}`);
    }
  }
  return false;
}

describe('Adventure MVP stage content', () => {
  it('provides ten separately ordered stages with stable map versions', () => {
    expect(adventureWorlds.map((world) => world.stages.length)).toEqual([5, 5]);
    const stages = adventureWorlds.flatMap((world) => world.stages);
    expect(new Set(stages.map((stage) => stage.board.id)).size).toBe(10);
    expect(stages.every((stage) => stage.mapVersion === stage.board.version)).toBe(true);
  });

  for (const world of adventureWorlds) {
    it.each(world.stages)('has a playable three-star route in $id', (stage) => {
      expect(canEarnThreeStars(stage)).toBe(true);
    });
  }
});
