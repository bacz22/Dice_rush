import { summarizeTelemetry } from '../telemetry/telemetry-report';
import { formatDay } from './admin-input';

export type DashboardEvent = { name: string; occurredAt: Date; playerId?: string | null; matchId?: string | null;
  stageId?: string | null; roomId?: string | null };
export type LedgerSum = { day: string; currency: string; admin: boolean; issued: number; spent: number; net: number };
type Economy = { issued: number; spent: number; adminAdjust: number };
const DAY = 86_400_000;
const CURRENCIES = ['GOLD', 'ENERGY', 'DICE'] as const;

function distinctPlayers(events: readonly DashboardEvent[], name: string) {
  return new Set(events.filter((event) => event.name === name && event.playerId).map((event) => event.playerId)).size;
}

/**
 * Per-UTC-day admin dashboard. Match and stage counts reuse `summarizeTelemetry` for each day, so they count distinct
 * match ids exactly like the telemetry report. Rates are null when nothing started (the UI shows "—").
 */
export function buildDashboard(events: readonly DashboardEvent[], ledger: readonly LedgerSum[], from: Date, end: Date) {
  const byDay = new Map<string, DashboardEvent[]>();
  for (const event of events) {
    const key = formatDay(event.occurredAt.getTime());
    const list = byDay.get(key) ?? [];
    list.push(event);
    byDay.set(key, list);
  }
  const economyByDay = new Map<string, Record<string, Economy>>();
  for (const row of ledger) {
    const economy = economyByDay.get(row.day) ?? Object.fromEntries(CURRENCIES.map((currency) => [currency, { issued: 0, spent: 0, adminAdjust: 0 }]));
    const entry = economy[row.currency] ??= { issued: 0, spent: 0, adminAdjust: 0 };
    if (row.admin) entry.adminAdjust += row.net;
    else {
      entry.issued += row.issued;
      entry.spent += row.spent;
    }
    economyByDay.set(row.day, economy);
  }

  const days = [];
  for (let time = from.getTime(); time < end.getTime(); time += DAY) {
    const date = formatDay(time);
    const dayEvents = byDay.get(date) ?? [];
    const summary = summarizeTelemetry(dayEvents, new Date(time + DAY));
    const economy = economyByDay.get(date) ?? Object.fromEntries(CURRENCIES.map((currency) => [currency, { issued: 0, spent: 0, adminAdjust: 0 }]));
    days.push({
      date,
      registered: distinctPlayers(dayEvents, 'USER_REGISTERED'),
      loggedIn: distinctPlayers(dayEvents, 'USER_LOGIN'),
      matchesStarted: summary.multiplayer.started,
      matchesCompleted: summary.multiplayer.completed,
      matchesAbandoned: summary.multiplayer.abandoned,
      completionRate: summary.multiplayer.completionRate,
      stagesStarted: summary.adventure.started,
      stagesCompleted: summary.adventure.completed,
      stagePassRate: summary.adventure.completionRate,
      goldIssued: economy.GOLD.issued,
      goldSpent: economy.GOLD.spent,
      adminAdjust: economy.GOLD.adminAdjust,
      economy,
    });
  }
  const overall = summarizeTelemetry(events, end);
  return {
    from: formatDay(from.getTime()),
    to: formatDay(end.getTime() - DAY),
    days,
    stages: overall.adventure.stages.map(({ stageId, started, completed, completionRate }) => ({ stageId, started, completed, passRate: completionRate })),
  };
}
