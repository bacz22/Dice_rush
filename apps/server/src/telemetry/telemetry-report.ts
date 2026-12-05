import type { PrismaClient } from '@prisma/client';

type Event = { name: string; occurredAt: Date; playerId?: string | null; matchId?: string | null;
  stageId?: string | null; roomId?: string | null };
const UTC_DAY = 86_400_000;
const day = (date: Date) => Math.floor(date.getTime() / UTC_DAY);
const ratio = (numerator: number, denominator: number) => denominator ? numerator / denominator : null;

function stageMetrics(events: readonly Event[]) {
  const started = new Set<string>();
  const completed = new Set<string>();
  const failed = new Set<string>();
  for (const event of events) {
    if (!event.matchId) continue;
    if (event.name === 'STAGE_STARTED') started.add(event.matchId);
    if (event.name === 'STAGE_COMPLETED') completed.add(event.matchId);
    if (event.name === 'STAGE_FAILED') failed.add(event.matchId);
  }
  return { started: started.size, completed: completed.size, failed: failed.size,
    completionRate: ratio([...completed].filter((id) => started.has(id)).length, started.size) };
}

export function summarizeTelemetry(events: readonly Event[], asOf: Date) {
  const visible = events.filter((event) => event.occurredAt < asOf);
  const signup = new Map<string, number>();
  const activity = new Map<string, Set<number>>();
  const stages = new Map<string, Event[]>();
  const rooms = new Set<string>();
  let joined = 0;
  const started = new Set<string>();
  const completed = new Set<string>();
  const abandoned = new Set<string>();
  const disconnected = new Set<string>();

  for (const event of visible) {
    if (event.name === 'USER_REGISTERED' && event.playerId) {
      const occurredDay = day(event.occurredAt);
      signup.set(event.playerId, Math.min(signup.get(event.playerId) ?? Infinity, occurredDay));
    }
    if (event.name === 'USER_LOGIN' && event.playerId) {
      const visits = activity.get(event.playerId) ?? new Set<number>();
      visits.add(day(event.occurredAt));
      activity.set(event.playerId, visits);
    }
    if (event.stageId) {
      const stage = stages.get(event.stageId) ?? [];
      stage.push(event);
      stages.set(event.stageId, stage);
    }
    if (event.name === 'MATCH_CREATED' && event.roomId) rooms.add(event.roomId);
    if (event.name === 'MATCH_JOINED') joined++;
    if (event.matchId) {
      if (event.name === 'MATCH_STARTED') started.add(event.matchId);
      if (event.name === 'MATCH_COMPLETED') completed.add(event.matchId);
      if (event.name === 'MATCH_ABANDONED') abandoned.add(event.matchId);
      if (event.name === 'MATCH_DISCONNECTED') disconnected.add(event.matchId);
    }
  }
  const stageBreakdown = [...stages.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([stageId, stageEvents]) => ({ stageId, ...stageMetrics(stageEvents) }));

  function retentionAt(offset: number) {
    let eligible = 0;
    let returned = 0;
    for (const [playerId, cohort] of signup) {
      const deadline = cohort + offset;
      if (deadline >= day(asOf)) continue;
      eligible++;
      if (activity.get(playerId)?.has(deadline)) returned++;
    }
    return { eligible, returned, rate: ratio(returned, eligible) };
  }

  return {
    asOf: asOf.toISOString(),
    adventure: { ...stageMetrics(visible), stages: stageBreakdown },
    multiplayer: { created: rooms.size, joined, started: started.size, completed: completed.size, abandoned: abandoned.size,
      withDisconnect: disconnected.size, completionRate: ratio([...completed].filter((id) => started.has(id)).length, started.size),
      disconnectRate: ratio([...disconnected].filter((id) => started.has(id)).length, started.size) },
    retention: { D1: retentionAt(1), D7: retentionAt(7), D30: retentionAt(30) },
  };
}

export async function readTelemetrySummary(db: PrismaClient, asOf: Date = new Date()) {
  const events = await db.telemetryEvent.findMany({ where: { occurredAt: { lt: asOf } },
    select: { name: true, occurredAt: true, playerId: true, matchId: true, stageId: true, roomId: true } });
  return summarizeTelemetry(events, asOf);
}
