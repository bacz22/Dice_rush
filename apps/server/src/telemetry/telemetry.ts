import type { Prisma } from '@prisma/client';
import type { CommandErrorCode } from '@dice-rush/shared-types';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const contentId = /^[a-z0-9][a-z0-9-]{0,63}$/;
type SeenAt = { occurredAt?: Date };
type ActivityEvent = SeenAt & { name: 'USER_REGISTERED' | 'USER_LOGIN'; playerId: string; occurrenceId?: string };
type StageEvent = SeenAt & { name: 'STAGE_STARTED' | 'STAGE_COMPLETED' | 'STAGE_FAILED'; playerId: string;
  stageId: string; matchId: string; turns?: number; stars?: number; reason?: 'WON' | 'LOST' | 'ABANDONED' };
type RoomEvent = SeenAt & { name: 'MATCH_CREATED' | 'MATCH_JOINED'; roomId: string; playerId?: string;
  occurrenceId?: string; mode?: 'PRIVATE' | 'QUICK' };
type MatchEvent = SeenAt & { name: 'MATCH_STARTED' | 'MATCH_COMPLETED' | 'MATCH_ABANDONED'; roomId: string; matchId: string;
  seats?: number; humans?: number; turns?: number; reason?: 'EXACT_FINISH' | 'TURN_LIMIT' | 'ABANDONED' };
type DisconnectEvent = SeenAt & { name: 'MATCH_DISCONNECTED'; roomId: string; matchId: string; playerId: string; occurrenceId?: string };
type AchievementEvent = SeenAt & { name: 'ACHIEVEMENT_UNLOCKED'; playerId: string; achievementId: string; definitionVersion: number };
export type TelemetryInput = ActivityEvent | StageEvent | RoomEvent | MatchEvent | DisconnectEvent | AchievementEvent;

function opaqueId(value: string) {
  if (!uuid.test(value)) throw new Error('Telemetry requires an opaque UUID');
  return value;
}

function count(value: number | undefined, limit: number) {
  return value !== undefined && Number.isInteger(value) && value >= 0 && value <= limit ? value : undefined;
}

function dedupeKey(name: string, ...parts: string[]) {
  return [name, ...parts].join(':');
}

export function telemetryRecord(input: TelemetryInput): Prisma.TelemetryEventCreateManyInput {
  const { name } = input;
  const occurredAt = input.occurredAt ?? new Date();
  if (!Number.isFinite(occurredAt.getTime())) throw new Error('Telemetry requires a valid occurrence time');
  const base = { name, occurredAt };
  switch (input.name) {
    case 'USER_REGISTERED':
    case 'USER_LOGIN': {
      const playerId = opaqueId(input.playerId);
      const key = input.name === 'USER_REGISTERED' ? dedupeKey(name, playerId)
        : input.occurrenceId ? dedupeKey(name, playerId, opaqueId(input.occurrenceId)) : undefined;
      return { ...base, playerId, dedupeKey: key };
    }
    case 'STAGE_STARTED':
    case 'STAGE_COMPLETED':
    case 'STAGE_FAILED': {
      const playerId = opaqueId(input.playerId);
      const matchId = opaqueId(input.matchId);
      const stageId = input.stageId;
      if (!contentId.test(stageId)) throw new Error('Invalid stage telemetry identifier');
      const reason = input.reason === 'WON' || input.reason === 'LOST' || input.reason === 'ABANDONED' ? input.reason : undefined;
      return { ...base, playerId, matchId, stageId, dedupeKey: dedupeKey(name, matchId),
        data: { turns: count(input.turns, 100), stars: count(input.stars, 3), reason } };
    }
    case 'MATCH_CREATED':
    case 'MATCH_JOINED': {
      const roomId = opaqueId(input.roomId);
      const playerId = input.playerId === undefined ? undefined : opaqueId(input.playerId);
      if (input.name === 'MATCH_JOINED' && !playerId) throw new Error('Joined room telemetry requires a player');
      const key = input.name === 'MATCH_CREATED' ? dedupeKey(name, roomId)
        : dedupeKey(name, roomId, input.occurrenceId ? opaqueId(input.occurrenceId) : playerId!);
      const mode = input.mode === 'PRIVATE' || input.mode === 'QUICK' ? input.mode : undefined;
      return { ...base, roomId, playerId, dedupeKey: key, data: { mode } };
    }
    case 'MATCH_STARTED':
    case 'MATCH_COMPLETED':
    case 'MATCH_ABANDONED': {
      const roomId = opaqueId(input.roomId);
      const matchId = opaqueId(input.matchId);
      const reason = input.reason === 'EXACT_FINISH' || input.reason === 'TURN_LIMIT' || input.reason === 'ABANDONED' ? input.reason : undefined;
      return { ...base, roomId, matchId, dedupeKey: dedupeKey(name, matchId), data: {
        seats: count(input.seats, 4), humans: count(input.humans, 4), turns: count(input.turns, 100), reason,
      } };
    }
    case 'MATCH_DISCONNECTED': {
      const roomId = opaqueId(input.roomId);
      const matchId = opaqueId(input.matchId);
      const playerId = opaqueId(input.playerId);
      const key = dedupeKey(name, matchId, playerId, input.occurrenceId ? opaqueId(input.occurrenceId) : String(occurredAt.getTime()));
      return { ...base, roomId, matchId, playerId, dedupeKey: key };
    }
    case 'ACHIEVEMENT_UNLOCKED': {
      const playerId = opaqueId(input.playerId);
      const { achievementId, definitionVersion } = input;
      if (!contentId.test(achievementId)) throw new Error('Invalid achievement telemetry identifier');
      if (!count(definitionVersion, 0x7fffffff)) throw new Error('Invalid achievement definition version');
      return { ...base, playerId, dedupeKey: dedupeKey(name, playerId, achievementId), data: { achievementId, definitionVersion } };
    }
    default: throw new Error('Unsupported telemetry event');
  }
}

export async function recordTelemetry(tx: Prisma.TransactionClient, input: TelemetryInput) {
  await tx.telemetryEvent.createMany({ data: [telemetryRecord(input)], skipDuplicates: true });
}

export function matchCommandTrace(input: { roomId: string; matchId: string; requestId: string | null; code: CommandErrorCode }) {
  return JSON.stringify({ event: 'match.command.rejected', roomId: opaqueId(input.roomId), matchId: opaqueId(input.matchId),
    requestId: input.requestId && uuid.test(input.requestId) ? input.requestId : undefined, code: input.code });
}
