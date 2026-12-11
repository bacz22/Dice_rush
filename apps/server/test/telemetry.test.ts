import { describe, expect, it } from 'vitest';
import { matchCommandTrace, telemetryRecord } from '../src/telemetry/telemetry';
import { summarizeTelemetry } from '../src/telemetry/telemetry-report';

const playerId = '123e4567-e89b-42d3-a456-426614174000';
const matchId = '123e4567-e89b-42d3-a456-426614174001';
const roomId = '123e4567-e89b-42d3-a456-426614174002';
const date = (day: string) => new Date(`${day}T00:00:00Z`);

describe('MVP telemetry', () => {
  it('records only the allowed fields and stable event identities', () => {
    const input = { name: 'MATCH_STARTED' as const, matchId, roomId, seats: 2, humans: 1,
      authorization: 'Bearer real-secret', email: 'person@example.test', stageId: 'should-not-be-here' };
    const row = telemetryRecord(input);
    expect(row).toMatchObject({ name: input.name, matchId, roomId, data: { seats: 2, humans: 1 } });
    expect(row.dedupeKey).toBe(telemetryRecord(input).dedupeKey);
    expect(row).not.toHaveProperty('stageId');
    expect(JSON.stringify(row)).not.toMatch(/Bearer|real-secret|person@example|should-not/);
    expect(() => telemetryRecord({ name: 'USER_REGISTERED', playerId: 'person@example.test' })).toThrow();
  });

  it('omits malformed request references from technical logs', () => {
    const record = matchCommandTrace({ roomId, matchId, requestId: 'Bearer real-secret', code: 'INVALID_PAYLOAD' });
    expect(JSON.parse(record)).toEqual({ event: 'match.command.rejected', roomId, matchId, code: 'INVALID_PAYLOAD' });
  });

  it('keys achievement telemetry by player and achievement, independent of retries or versions', () => {
    const input = { name: 'ACHIEVEMENT_UNLOCKED' as const, playerId, achievementId: 'first-finish', definitionVersion: 1 };
    expect(telemetryRecord(input)).toMatchObject({ name: input.name, playerId,
      data: { achievementId: 'first-finish', definitionVersion: 1 },
    });
    expect(telemetryRecord(input).dedupeKey).toBe(telemetryRecord({ ...input, definitionVersion: 2 }).dedupeKey);
    expect(telemetryRecord(input).dedupeKey).not.toBe(telemetryRecord({ ...input, achievementId: 'three-star' }).dedupeKey);
    expect(() => telemetryRecord({ ...input, achievementId: 'person@example.test' })).toThrow();
  });

  it('reports distinct matches, failures and completed UTC retention cohorts', () => {
    const events = [
      { name: 'USER_REGISTERED', playerId, occurredAt: date('2026-10-01') },
      { name: 'USER_LOGIN', playerId, occurredAt: date('2026-10-02') },
      { name: 'USER_LOGIN', playerId, occurredAt: date('2026-10-02') },
      { name: 'USER_LOGIN', playerId, occurredAt: date('2026-10-31') },
      { name: 'USER_REGISTERED', playerId: 'late-player', occurredAt: date('2026-11-01') },
      { name: 'USER_LOGIN', playerId: 'late-player', occurredAt: date('2026-11-02') },
      { name: 'STAGE_STARTED', stageId: 'green-1', matchId, occurredAt: date('2026-11-01') },
      { name: 'STAGE_FAILED', stageId: 'green-1', matchId, occurredAt: date('2026-11-01') },
      { name: 'MATCH_STARTED', matchId, occurredAt: date('2026-11-01') },
      { name: 'MATCH_DISCONNECTED', matchId, occurredAt: date('2026-11-01') },
      { name: 'MATCH_DISCONNECTED', matchId, occurredAt: date('2026-11-01') },
      { name: 'MATCH_COMPLETED', matchId, occurredAt: date('2026-11-01') },
    ];
    const report = summarizeTelemetry(events, date('2026-11-02'));
    expect(report.adventure).toMatchObject({ started: 1, completed: 0, failed: 1, completionRate: 0,
      stages: [{ stageId: 'green-1', started: 1, completed: 0, failed: 1, completionRate: 0 }] });
    expect(report.multiplayer).toMatchObject({ started: 1, completed: 1, withDisconnect: 1, disconnectRate: 1 });
    expect(report.retention).toEqual({
      D1: { eligible: 1, returned: 1, rate: 1 },
      D7: { eligible: 1, returned: 0, rate: 0 },
      D30: { eligible: 1, returned: 1, rate: 1 },
    });
  });
});
