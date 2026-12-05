type Seat = { playerId: string | null; isBot: boolean; connected: boolean; ready: boolean; slot: number; joinedAt: Date };
type QueueEntry = { joinedAt: Date; sequence: bigint };

export const lobbyDisconnectWindowMs = 30_000;

export function canStartRoom(seats: readonly Seat[]) {
  return seats.length >= 2 && seats.length <= 4 && seats.some((seat) => !seat.isBot)
    && seats.every((seat) => seat.isBot || (seat.ready && seat.connected));
}

export function nextHost(seats: readonly Seat[]) {
  return seats.filter(({ isBot }) => !isBot)
    .sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime() || a.slot - b.slot)[0]?.playerId ?? null;
}

export function selectQuickMatch<T extends QueueEntry>(entries: readonly T[], now: Date) {
  const players = [...entries].sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime()
    || (a.sequence < b.sequence ? -1 : a.sequence > b.sequence ? 1 : 0)).slice(0, 4);
  if (!players.length) return null;
  const age = now.getTime() - players[0].joinedAt.getTime();
  if (players.length === 4 || (players.length >= 2 && age >= 10_000)) return { players, addBot: false };
  if (players.length === 1 && age >= 30_000) return { players, addBot: true };
  return null;
}
