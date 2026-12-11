import type { Prisma, PrismaClient } from '@prisma/client';
import {
  adventureContent, adventureEntryIssue, compileAdventureContent, formatContentIssue, RETIRED_SORT_ORDER_BASE,
  type AdventureStageRecord, type ContentIssue, type WorldDefinition,
} from '@dice-rush/game-config/adventure';
import { checkAdventureContent } from '@dice-rush/game-rules/adventure-content-check';
import { preserveAdventureAccess, rulesFromAdventureRows } from './adventure-access';
import { lockAdventureContentForPublish } from './adventure-content-lock';

type Tx = Prisma.TransactionClient;

export type ContentSyncReport = {
  createdWorlds: string[]; updatedWorlds: string[]; retiredWorlds: string[];
  createdStages: string[]; updatedStages: string[]; retiredStages: string[];
};

export class ContentValidationError extends Error {
  constructor(readonly issues: ContentIssue[]) {
    super(`Adventure content is invalid:\n${issues.map(formatContentIssue).join('\n')}`);
  }
}

/** Order-independent JSON comparison: jsonb does not keep key order. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical((value as Record<string, unknown>)[key])]));
  }
  return value;
}
const same = (a: unknown, b: unknown) => JSON.stringify(canonical(a ?? null)) === JSON.stringify(canonical(b ?? null));
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

function changed<T extends object>(current: Record<string, unknown>, desired: T): Partial<T> | null {
  const diff = Object.fromEntries(Object.entries(desired).filter(([key, value]) => !same(current[key], value))) as Partial<T>;
  return Object.keys(diff).length ? diff : null;
}

/** Picks the lowest free sort orders in the retired band. */
function retiredOrders(taken: Iterable<number>) {
  const used = new Set(taken);
  let next = RETIRED_SORT_ORDER_BASE;
  return () => {
    while (used.has(next)) next++;
    used.add(next);
    return next;
  };
}

/**
 * Writes typed content into `adventure_worlds`/`adventure_stages` (ADV-LB-07, analysis §5.3). Runs inside the given
 * transaction: rows that change sort order move to a temporary negative band first so the unique sort orders never
 * clash mid-update. Rows missing from content are retired (`enabled = false`, sort order moved to the retired band),
 * never deleted, so progress, ledger and match history stay intact. Running it again on synced data writes nothing.
 */
export async function applyAdventureContent(tx: Tx, worlds: readonly WorldDefinition[], options: { retireMissing?: boolean } = {})
  : Promise<ContentSyncReport> {
  const report: ContentSyncReport = { createdWorlds: [], updatedWorlds: [], retiredWorlds: [], createdStages: [], updatedStages: [], retiredStages: [] };
  const retireMissing = options.retireMissing ?? true;
  await lockAdventureContentForPublish(tx);
  await tx.$executeRawUnsafe('LOCK TABLE "adventure_worlds", "adventure_stages" IN SHARE ROW EXCLUSIVE MODE');
  const [existingWorlds, existingStages] = await Promise.all([tx.adventureWorld.findMany(), tx.adventureStage.findMany()]);
  const worldRows = new Map(existingWorlds.map((row) => [row.id, row]));
  const stageRows = new Map(existingStages.map((row) => [row.id, row]));
  const records = compileAdventureContent(worlds);
  const desiredStages = new Map(records.flatMap(({ stages }) => stages.map((stage) => [stage.id, stage] as const)));
  const desiredWorlds = new Map(records.map((world) => [world.id, world]));

  // Final sort orders: content values for listed rows; retired rows keep a retired-band value or get the next free one.
  const worldOrder = new Map<string, number>(records.map(({ id, sortOrder }) => [id, sortOrder]));
  const missingWorlds = existingWorlds.filter(({ id }) => !desiredWorlds.has(id));
  const retiredWorldIds = retireMissing ? missingWorlds.map(({ id }) => id) : [];
  const nextWorldOrder = retiredOrders([...worldOrder.values(),
    ...missingWorlds.filter(({ sortOrder }) => !retireMissing || sortOrder >= RETIRED_SORT_ORDER_BASE).map(({ sortOrder }) => sortOrder)]);
  for (const row of missingWorlds.filter(() => retireMissing)) {
    worldOrder.set(row.id, row.sortOrder >= RETIRED_SORT_ORDER_BASE ? row.sortOrder : nextWorldOrder());
  }

  const stagePlacement = new Map<string, { worldId: string; sortOrder: number }>(
    [...desiredStages.values()].map(({ id, worldId, sortOrder }) => [id, { worldId, sortOrder }]));
  const missingStages = existingStages.filter(({ id }) => !desiredStages.has(id));
  const retiredStageIds = new Set(retireMissing ? missingStages.map(({ id }) => id) : []);
  for (const worldId of new Set(missingStages.map(({ worldId }) => worldId))) {
    const nextStageOrder = retiredOrders([
      ...[...desiredStages.values()].filter((stage) => stage.worldId === worldId).map(({ sortOrder }) => sortOrder),
      ...missingStages.filter((row) => row.worldId === worldId && (!retireMissing || row.sortOrder >= RETIRED_SORT_ORDER_BASE))
        .map(({ sortOrder }) => sortOrder),
    ]);
    for (const row of missingStages.filter((stage) => stage.worldId === worldId && retiredStageIds.has(stage.id))) {
      stagePlacement.set(row.id, { worldId, sortOrder: row.sortOrder >= RETIRED_SORT_ORDER_BASE ? row.sortOrder : nextStageOrder() });
    }
  }

  const outgoing = rulesFromAdventureRows(existingWorlds, existingStages);
  const incoming = rulesFromAdventureRows(
    [...records, ...missingWorlds.map((world) => ({ ...world, enabled: !retireMissing && world.enabled }))],
    [...desiredStages.values(), ...missingStages.map((stage) => ({ ...stage, enabled: !retireMissing && stage.enabled }))],
  );
  const entryIssue = adventureEntryIssue(incoming);
  if (entryIssue) throw new ContentValidationError([entryIssue]);
  // Keep access under the currently published rules, even if the player never loaded
  // or started the stage. Save only stages whose effective conditions are about to change.
  await preserveAdventureAccess(tx, new Map([...outgoing].filter(([stageId, rules]) => !same(rules, incoming.get(stageId)))));

  // Step 1: move every row whose sort order changes to a unique temporary negative value.
  let temporary = -1_000_000;
  for (const [id, sortOrder] of worldOrder) {
    const row = worldRows.get(id);
    if (row && row.sortOrder !== sortOrder) await tx.adventureWorld.update({ where: { id }, data: { sortOrder: temporary-- } });
  }
  for (const [id, placement] of stagePlacement) {
    const row = stageRows.get(id);
    if (row && (row.sortOrder !== placement.sortOrder || row.worldId !== placement.worldId)) {
      await tx.adventureStage.update({ where: { id }, data: { sortOrder: temporary-- } });
    }
  }

  // Step 2: create or update listed worlds, then retire missing ones.
  for (const { stages: _stages, ...world } of records) {
    const row = worldRows.get(world.id);
    if (!row) {
      await tx.adventureWorld.create({ data: world });
      report.createdWorlds.push(world.id);
      continue;
    }
    const diff = changed(row, world);
    if (diff || row.sortOrder !== world.sortOrder) {
      await tx.adventureWorld.update({ where: { id: world.id }, data: { ...diff, sortOrder: world.sortOrder } });
      report.updatedWorlds.push(world.id);
    }
  }
  for (const id of retiredWorldIds) {
    const row = worldRows.get(id)!;
    const sortOrder = worldOrder.get(id)!;
    if (row.enabled || row.sortOrder !== sortOrder) {
      await tx.adventureWorld.update({ where: { id }, data: { enabled: false, sortOrder } });
      report.retiredWorlds.push(id);
    }
  }

  // Step 3: stages.
  const stageData = (stage: AdventureStageRecord) => ({ ...stage, board: json(stage.board), definition: json(stage.definition) });
  for (const stage of desiredStages.values()) {
    const row = stageRows.get(stage.id);
    if (!row) {
      await tx.adventureStage.create({ data: stageData(stage) });
      report.createdStages.push(stage.id);
      continue;
    }
    const diff = changed(row, stage);
    const moved = row.sortOrder !== stage.sortOrder || row.worldId !== stage.worldId;
    if (diff || moved) {
      const data = Object.fromEntries(Object.entries({ ...diff, sortOrder: stage.sortOrder, worldId: stage.worldId })
        .map(([key, value]) => [key, key === 'board' || key === 'definition' ? json(value) : value]));
      await tx.adventureStage.update({ where: { id: stage.id }, data });
      report.updatedStages.push(stage.id);
    }
  }
  for (const id of retiredStageIds) {
    const row = stageRows.get(id)!;
    const { sortOrder } = stagePlacement.get(id)!;
    if (row.enabled || row.sortOrder !== sortOrder) {
      await tx.adventureStage.update({ where: { id }, data: { enabled: false, sortOrder } });
      report.retiredStages.push(id);
    }
  }
  return report;
}

/** Validates content (static checks and three-star simulation) and syncs it in one transaction. Throws before writing. */
export async function syncAdventureContent(db: PrismaClient, worlds: readonly WorldDefinition[] = adventureContent,
  options: { retireMissing?: boolean } = {}): Promise<ContentSyncReport> {
  const issues = checkAdventureContent(worlds, { requireEntry: options.retireMissing !== false });
  if (issues.length) throw new ContentValidationError(issues);
  return db.$transaction((tx) => applyAdventureContent(tx, worlds, options), { maxWait: 15_000, timeout: 60_000 });
}
