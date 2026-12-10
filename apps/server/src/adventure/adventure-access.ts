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

/** Saves eligible access under the outgoing rules before a content publication changes them. */
export async function preserveAdventureAccess(tx: Tx, rules: StageRules) {
  if (!rules.size) return;
  const stageIds = [...rules.keys()];
  let after: string | undefined;
  while (true) {
    const players = await tx.user.findMany({
      where: after === undefined ? undefined : { id: { gt: after } },
      orderBy: { id: 'asc' }, take: 100,
      select: {
        id: true,
        progress: { select: { stageId: true, wins: true, bestStars: true } },
        stageUnlocks: { where: { stageId: { in: stageIds } }, select: { stageId: true } },
      },
    });
    const data = players.flatMap(({ id, progress, stageUnlocks }) => eligibleGrants(id, rules, createAccess(progress, stageUnlocks)));
    if (data.length) await tx.adventureStageUnlock.createMany({ data, skipDuplicates: true });
    if (players.length < 100) return;
    after = players[players.length - 1].id;
  }
}
