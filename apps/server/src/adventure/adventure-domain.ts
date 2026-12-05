export type OutcomeStatus = 'WON' | 'LOST' | 'ABANDONED';

export type StageGoal = {
  twoStarTurnLimit: number;
  threeStarMinRunCoins: number;
  firstWinGold: number;
  firstWinXp: number;
  repeatWinGold: number;
  repeatWinXp: number;
};

export type Progress = { bestStars: number; bestTurns: number | null; wins: number };

export function calculateStageOutcome(goal: StageGoal, status: OutcomeStatus, turns: number, runCoins: number, previouslyWon: boolean) {
  if (status !== 'WON') return { stars: 0, gold: 0, xp: 0, firstWin: false };
  let stars = 1;
  if (turns <= goal.twoStarTurnLimit) stars = runCoins >= goal.threeStarMinRunCoins ? 3 : 2;
  return {
    stars,
    gold: previouslyWon ? goal.repeatWinGold : goal.firstWinGold,
    xp: previouslyWon ? goal.repeatWinXp : goal.firstWinXp,
    firstWin: !previouslyWon,
  };
}

export function updatedBest(previous: Progress | null, stars: number, turns: number): Progress {
  return {
    bestStars: Math.max(previous?.bestStars ?? 0, stars),
    bestTurns: Math.min(previous?.bestTurns ?? turns, turns),
    wins: (previous?.wins ?? 0) + 1,
  };
}

export function isStageUnlocked(sequence: string[], progress: ReadonlyMap<string, Pick<Progress, 'wins'>>, stageId: string): boolean {
  const index = sequence.indexOf(stageId);
  return index === 0 || (index > 0 && (progress.get(sequence[index - 1])?.wins ?? 0) > 0);
}
