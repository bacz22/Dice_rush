import type { CountedAchievementMetric } from '@dice-rush/game-config/achievements';
import type { Prisma } from '@prisma/client';
import { parseGameCommand } from '@dice-rush/shared-types';

function object(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function savedState(game: Prisma.JsonValue) {
  return object(object(object(object(game)?.match)?.progress)?.state);
}

function* manualRolls(receipts: unknown, matchId: string, roomId = matchId, memberId?: string) {
  if (!Array.isArray(receipts)) return;
  for (const value of receipts) {
    const receipt = object(value);
    if (typeof receipt?.fingerprint !== 'string' || (memberId !== undefined && receipt.memberId !== memberId)) continue;
    let payload: unknown;
    try { payload = JSON.parse(receipt.fingerprint); }
    catch { continue; }
    const parsed = parseGameCommand(payload);
    if (!parsed.ok) continue;
    const { command } = parsed;
    if (command.matchId === matchId && command.roomId === roomId && command.requestId === receipt.requestId
      && command.type === 'ROLL_DICE' && !command.automatic) yield command;
  }
}

export function hasManualMultiplayerRoll(receipts: unknown, matchId: string, roomId: string, memberId: string): boolean {
  return manualRolls(receipts, matchId, roomId, memberId).next().done === false;
}

/** Uses accepted command receipts and persisted results to identify the same events as live progression. */
export async function readAchievementHistory(tx: Prisma.TransactionClient, playerId: string): Promise<Record<CountedAchievementMetric, string[]>> {
  const [campaign, journey, members] = await Promise.all([
    tx.adventureMatch.findMany({ where: { playerId }, select: { id: true, receipts: true } }),
    tx.adventureJourney.findUnique({ where: { playerId }, select: { id: true, game: true, receipts: true } }),
    tx.multiplayerMember.findMany({ where: { playerId, isBot: false }, select: {
      id: true, room: { select: { match: { select: { id: true, roomId: true, status: true, result: true, game: true, receipts: true } } } },
    } }),
  ]);
  const skills: string[] = [];
  for (const match of journey ? [...campaign, journey] : campaign) {
    for (const roll of manualRolls(match.receipts, match.id)) {
      if (roll.diceType !== 'NORMAL') skills.push(`${match.id}:${roll.requestId}`);
    }
  }

  const wins: string[] = [];
  for (const { id, room } of members) {
    const match = room.match;
    if (!match) continue;
    let participated = false;
    for (const roll of manualRolls(match.receipts, match.id, match.roomId, id)) {
      participated = true;
      if (roll.diceType !== 'NORMAL') skills.push(`${match.id}:${roll.requestId}`);
    }
    if (!participated || match.status !== 'FINISHED' || object(match.result)?.winnerId !== id) continue;
    const players = savedState(match.game)?.players;
    if (Array.isArray(players) && players.some((value) => {
      const player = object(value);
      return player?.id === id && player.isBot === false;
    })) wins.push(match.id);
  }

  const journeyDone = journey && object(savedState(journey.game)?.journey)?.completedMaps === 2;
  return { JOURNEY_COMPLETED: journeyDone ? [journey.id] : [], MULTIPLAYER_WINS: wins, SKILL_DICE_USED: skills };
}
