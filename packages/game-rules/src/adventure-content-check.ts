import {
  createStageBoard, playableStageOrder, validateAdventureContent, type ContentIssue, type StageDefinition, type WorldDefinition,
} from '@dice-rush/game-config/adventure';
import type { Board, GameCommand } from '@dice-rush/shared-types';
import { createMatch, executeCommand, getSnapshot } from './index';

type StarGoal = { maxTurns: number; twoStarTurnLimit: number; threeStarMinRunCoins: number };

/** Board seeds sampled for layouts with variation. Fixed so CI results are reproducible. */
export const contentCheckBoardSeeds = Array.from({ length: 8 }, (_, i) => Math.imul(i + 1, 0x9e3779b1) >>> 0);

/** Tries random but reproducible routes and returns true when one of them earns three stars (D07). */
export function canEarnThreeStars(board: Board, goal: StarGoal, attempts = 150): boolean {
  for (let seed = 1; seed <= attempts; seed++) {
    let rng = Math.imul(seed, 0x9e3779b9) >>> 0;
    const random = (max: number) => {
      rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
      return Math.floor((rng / 2 ** 32) * max);
    };
    const match = createMatch({ board, maxTurns: goal.maxTurns,
      matchId: 'check', roomId: 'check', now: 0, players: [{ id: 'player', name: 'Player', isBot: false }] });
    for (let action = 1; action < 100; action++) {
      const { state } = getSnapshot(match);
      if (state.result) {
        if (state.result.winnerId === 'player' && state.turnNumber <= goal.twoStarTurnLimit
          && state.players[0].runCoins >= goal.threeStarMinRunCoins) return true;
        break;
      }
      if (state.turnNumber > goal.twoStarTurnLimit) break;
      const envelope = { protocolVersion: 1 as const, roomId: 'check', matchId: 'check',
        expectedVersion: state.version, turnNumber: state.turnNumber, requestId: '00000000-0000-4000-8000-000000000001' };
      const path = state.pathSelection;
      const command: GameCommand = path
        ? { ...envelope, type: 'CHOOSE_PATH', selectionId: path.selectionId, pathId: path.allowedPathIds[random(path.allowedPathIds.length)] }
        : { ...envelope, type: 'ROLL_DICE', diceType: state.turnNumber === 1 && seed % 2 === 0 ? 'DOUBLE' : 'NORMAL' };
      const accepted = executeCommand(match, 'player', command, action, random);
      if (!accepted.ok) throw new Error(`Simulation rejected ${command.type}: ${accepted.code}`);
    }
  }
  return false;
}

/** Boards the runtime can build: one fixed authored board, or a reproducible sample of variants. */
export function stageRuntimeBoards(stage: Pick<StageDefinition, 'board' | 'layout'>): Board[] {
  const { layout } = stage;
  if (layout.kind === 'authored' && !layout.variation?.length) return [createStageBoard(stage, layout.board.seed)];
  return contentCheckBoardSeeds.map((seed) => createStageBoard(stage, seed));
}

/** Simulates every enabled stage on the boards the server would build; each must allow three stars. */
export function simulateAdventureContent(worlds: readonly WorldDefinition[]): ContentIssue[] {
  const issues: ContentIssue[] = [];
  for (const stage of playableStageOrder(worlds)) {
    const goal = { maxTurns: stage.maxTurns, ...stage.stars };
    const failing = stageRuntimeBoards(stage).filter((board) => !canEarnThreeStars(board, goal));
    if (failing.length) {
      issues.push({ code: 'THREE_STARS_UNREACHABLE', worldId: stage.worldId, stageId: stage.id,
        message: `No simulated route earned three stars on board seed(s) ${failing.map(({ seed }) => seed).join(', ')}` });
    }
  }
  return issues;
}

/** Full content gate used by CI, `content:check` and `content:sync`. Simulation runs only on statically valid content. */
export function checkAdventureContent(worlds: readonly WorldDefinition[], options?: { requireEntry?: boolean }): ContentIssue[] {
  const issues = validateAdventureContent(worlds, options);
  return issues.length ? issues : simulateAdventureContent(worlds);
}
