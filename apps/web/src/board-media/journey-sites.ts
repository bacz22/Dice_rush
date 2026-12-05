import type { Board } from '@dice-rush/shared-types';

export const trials = [
  { id: 'five-peaks', name: 'Ngũ Hành Sơn', color: '#d9cd92' },
  { id: 'flame-mountain', name: 'Hỏa Diệm Sơn', color: '#ff935c' },
  { id: 'silk-cave', name: 'Bàn Tơ Động', color: '#d8bdff' },
] as const;
export type TrialId = typeof trials[number]['id'];
export type TrialSite = { id: TrialId; point: [number, number, number]; scale: number };

type Candidate = { x: number; z: number; gap: number; exterior: boolean };
export function journeySites(board: Board, spacing: number): TrialSite[] {
  if (!board.nodes.length) return [];
  const nodes = board.nodes.map(({ id,x,y }) => ({ id,x:x*spacing,z:y*spacing }));
  const byId = new Map(nodes.map((n) => [n.id,n]));
  const roads = board.edges.flatMap(({ from,to }) => {
    const a = byId.get(from), b = byId.get(to);
    return a && b ? [[a,b] as const] : [];
  });
  const goal = byId.get(board.finishNodeId);
  const minX = Math.min(...nodes.map((n) => n.x)), maxX = Math.max(...nodes.map((n) => n.x));
  const minZ = Math.min(...nodes.map((n) => n.z)), maxZ = Math.max(...nodes.map((n) => n.z));
  const c: Candidate[] = [];
  function add(x: number, z: number) {
    if (goal && Math.hypot(x - goal.x, z - goal.z) < 2.2) return;
    let gap = Math.min(...nodes.map((n) => Math.hypot(x - n.x, z - n.z)));
    for (const [a,b] of roads) {
      const dx = b.x-a.x, dz = b.z-a.z;
      const t = Math.max(0, Math.min(1, ((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1)));
      gap = Math.min(gap, Math.hypot(x-a.x-t*dx, z-a.z-t*dz));
    }
    if (gap >= 1.22) c.push({ x,z,gap,exterior:x<minX||x>maxX||z<minZ||z>maxZ });
  }
  for (let x=minX-.45; x<=maxX+.46; x+=.51) {
    for (let z=minZ-.45; z<=maxZ+.46; z+=.51) add(x,z);
  }
  // A compact run may have fewer gaps than the decorative preview.
  // Anchor an exterior ledge instead of narrowing a playable lane.
  for (const x of [minX-1.58,maxX+1.58]) for (const z of [minZ,(minZ+maxZ)/2,maxZ]) add(x,z);
  for (const z of [minZ-1.58,maxZ+1.58]) add((minX+maxX)/2,z);

  const chosen: Candidate[] = [];
  for (let i=0; i<trials.length; i++) {
    const spread = (p: Candidate) => chosen.length ? Math.min(4,...chosen.map((q) => Math.hypot(p.x-q.x,p.z-q.z))) : 0;
    const score = (p: Candidate) => Math.min(2.65,p.gap) + spread(p)*.24 - (p.exterior ? 1.03 : 0);
    const pocket = c.filter((p) => spread(p) >= 2.50 || !chosen.length).sort((a,b) => score(b)-score(a))[0];
    if (pocket) chosen.push(pocket);
  }
  // Present the scenes in order across the overview rather than in gap-score order.
  chosen.sort((a,b) => (a.x-a.z*.64) - (b.x-b.z*.64));
  return chosen.map(({x,z,gap},i) => ({
    id: trials[i].id, point: [x,-.48,z], scale: Math.max(.49,Math.min(.99,(gap-.39)/1.47)),
  }));
}
