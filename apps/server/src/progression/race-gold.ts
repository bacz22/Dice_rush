const values = {
  demo: { win: 30, completed: 15 },
  multiplayer: { win: 40, completed: 20 },
  adventure: { win: 0, completed: 10 },
} as const;

export function raceGold(mode: keyof typeof values, won: boolean, runCoins: number, active: boolean) {
  if (!active) return 0;
  return (won ? values[mode].win : values[mode].completed) + Math.min(10, Math.max(0, runCoins));
}

export function recentlyRolled(lastManualTurn: number | undefined, finalTurn: number, players: number) {
  return lastManualTurn !== undefined && lastManualTurn >= finalTurn - 2 * players;
}

export const DEMO_RACE_REWARD = 'DEMO_MATCH_COMPLETED';
export const MULTIPLAYER_RACE_REWARD = 'MULTIPLAYER_MATCH_COMPLETED';
