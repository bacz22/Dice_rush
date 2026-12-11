import type { Prisma } from '@prisma/client';
import { resolveAdventureUnlockRules, type StoredStageDefinition, type UnlockRule } from '@dice-rush/game-config/adventure';

type Tx = Prisma.TransactionClient;
type StageRules = ReadonlyMap<string, readonly UnlockRule[]>;
type WorldRow = { id: string; sortOrder: number; enabled: boolean; unlock: unknown };
type StageRow = { id: string; worldId: string; sortOrder: number; enabled: boolean; definition: unknown };
type ProgressRow = { stageId: string; wins: number; bestStars: number };

export function rulesFromAdventureRows(worlds: readonly WorldRow[], stages: readonly StageRow[]): StageRules {
  return resolveAdventureUnlockRules(worlds.map((world) => ({
    ...world,
    unlock: world.unlock as UnlockRule[],
    stages: stages.filter(({ worldId }) => worldId === world.id).map((stage) => ({
      ...stage,
      unlock: (stage.definition as StoredStageDefinition | null)?.unlock,
    })),
  })));
}

async function currentRules(tx: Tx): Promise<StageRules> {
  const [worlds, stages] = await Promise.all([
    tx.adventureWorld.findMany({
      where: { enabled: true }, select: { id: true, sortOrder: true, enabled: true, unlock: true },
    }),
    tx.adventureStage.findMany({
      where: { enabled: true, world: { enabled: true } },
      select: { id: true, worldId: true, sortOrder: true, enabled: true, definition: true },
    }),
  ]);
  return rulesFromAdventureRows(worlds, stages);
}

function createAccess(progress: readonly ProgressRow[], grants: readonly { stageId: string }[]) {
  const wonStages = new Set(progress.filter(({ wins }) => wins > 0).map(({ stageId }) => stageId));
  const totalStars = progress.reduce((total, row) => total + row.bestStars, 0);
  const granted = new Set(grants.map(({ stageId }) => stageId));
  const qualifies = (rules: readonly UnlockRule[]) => rules.every((rule) =>
    rule.kind === 'STAGE_WON' ? wonStages.has(rule.stageId) : totalStars >= rule.value);
  return { granted, qualifies };
}

export async function readAdventureAccess(tx: Tx, playerId: string, rules?: StageRules) {
  const [progress, grants, effectiveRules] = await Promise.all([
    tx.adventureProgress.findMany({ where: { playerId } }),
    tx.adventureStageUnlock.findMany({ where: { playerId }, select: { stageId: true } }),
    rules ?? currentRules(tx),
  ]);
  const access = createAccess(progress, grants);
  return {
    progress: new Map(progress.map((row) => [row.stageId, row])),
    isUnlocked(stageId: string) {
      const conditions = effectiveRules.get(stageId);
      return conditions !== undefined && (access.granted.has(stageId) || access.qualifies(conditions));
    },
    newGrants() {
      return eligibleGrants(playerId, effectiveRules, access);
    },
  };
}

function eligibleGrants(playerId: string, rules: StageRules, access: ReturnType<typeof createAccess>) {
  return Array.from(rules).filter(([stageId, conditions]) => !access.granted.has(stageId) && access.qualifies(conditions))
    .map(([stageId]) => ({ playerId, stageId }));
}

export async function grantNewAdventureAccess(tx: Tx, playerId: string) {
  const { newGrants } = await readAdventureAccess(tx, playerId);
  const data = newGrants();
  if (data.length) await tx.adventureStageUnlock.createMany({ data, skipDuplicates: true });
}

const PRESERVE_BATCH = 500;

/**
 * Saves eligible access under the outgoing rules before a content publication changes them.
 * The caller holds the exclusive content publish lock, so Adventure play that could add progress
 * has either committed or waits. Only players about to receive a grant are locked, with KEY SHARE:
 * an account deleted concurrently is dropped instead of failing the grant's foreign key, and a
 * locked account cannot be deleted until the publication commits. Other players are not locked,
 * so their shop, wallet and match transactions do not wait for the publication.
 */
export async function preserveAdventureAccess(tx: Tx, rules: StageRules) {
  if (!rules.size) return;
  const stageIds = [...rules.keys()];
  // Without progress a player only qualifies for stages open to everyone. Scan every account
  // only when such a stage changes; otherwise players without Adventure progress gain nothing.
  const scanAll = eligibleGrants('', rules, createAccess([], [])).length > 0;
  let after = '';
  while (true) {
    const batch = await tx.$queryRaw<{ id: string }[]>`
      SELECT u.id FROM users u
      WHERE u.id > ${after}
        AND (${scanAll} OR EXISTS (SELECT 1 FROM adventure_progress p WHERE p."playerId" = u.id))
      ORDER BY u.id
      LIMIT ${PRESERVE_BATCH}`;
    if (!batch.length) return;
    const ids = batch.map(({ id }) => id);
    const [progress, unlocks] = await Promise.all([
      tx.adventureProgress.findMany({ where: { playerId: { in: ids } }, select: { playerId: true, stageId: true, wins: true, bestStars: true } }),
      tx.adventureStageUnlock.findMany({ where: { playerId: { in: ids }, stageId: { in: stageIds } }, select: { playerId: true, stageId: true } }),
    ]);
    const byPlayer = <T extends { playerId: string }>(rows: readonly T[]) => rows.reduce((groups, row) =>
      groups.set(row.playerId, [...(groups.get(row.playerId) ?? []), row]), new Map<string, T[]>());
    const progressBy = byPlayer(progress), unlocksBy = byPlayer(unlocks);
    const data = ids.flatMap((id) => eligibleGrants(id, rules, createAccess(progressBy.get(id) ?? [], unlocksBy.get(id) ?? [])));
    if (data.length) {
      const grantees = [...new Set(data.map(({ playerId }) => playerId))].sort();
      const present = new Set((await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM users WHERE id = ANY(${grantees}::text[]) ORDER BY id FOR KEY SHARE`).map(({ id }) => id));
      const kept = data.filter(({ playerId }) => present.has(playerId));
      if (kept.length) await tx.adventureStageUnlock.createMany({ data: kept, skipDuplicates: true });
    }
    if (batch.length < PRESERVE_BATCH) return;
    after = ids[ids.length - 1];
  }
}
