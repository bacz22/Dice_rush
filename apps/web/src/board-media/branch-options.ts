import type { Board } from '@dice-rush/shared-types';

const branchColors = ['#6df6da', '#ffc176', '#d8b3ff', '#aeddff'];

export type BranchOption = { id: string; from: string; to: string; number: number; color: string };

export function branchOptions(board: Board, allowedPathIds: readonly string[]): BranchOption[] {
  const edges = new Map(board.edges.map((edge) => [edge.id, edge]));
  return allowedPathIds.flatMap((id, index) => {
    const edge = edges.get(id);
    // Preserve the authoritative option order, not the global order of the edges.
    return edge ? [{ id, from: edge.from, to: edge.to, number: index + 1,
      color: branchColors[index % branchColors.length]! }] : [];
  });
}
