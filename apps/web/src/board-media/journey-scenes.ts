import type { Board } from '@dice-rush/shared-types';
import type { VisualEvent } from '../match';

export type PresentationEvent = VisualEvent & { passage?: 'approach' | 'arrival' };

export function journeyScenes(board: Board) {
  const boundary = board.edges.find(({ id, to }) =>
    id.startsWith('map1:') && board.nodes.some((node) => node.id === to && node.journeyMap === 2));
  const gate = board.nodes.find(({ id }) => id === boundary?.to);
  if (!gate) return undefined;

  const valleyNodes = board.nodes.filter(({ id, journeyMap }) => journeyMap === 1 || id === gate.id)
    .map((node) => node.id === gate.id ? { ...node, journeyMap: 1 as const } : node);
  const iceNodes = board.nodes.filter(({ journeyMap }) => journeyMap === 2).map((node) => {
    const x = node.x - gate.x;
    // The server shears the ice route to join the two boards in a single graph.
    return { ...node, x, y: node.y - gate.y + x / 2 };
  });
  const map = (nodes: Board['nodes']): Board => {
    const ids = new Set(nodes.map(({ id }) => id));
    return { ...board, nodes, edges: board.edges.filter(({ from, to }) => ids.has(from) && ids.has(to)) };
  };

  return { gateId: gate.id, boards: { 1: map(valleyNodes), 2: map(iceNodes) } };
}

// The visual clips share the checkpoint, so every server step appears exactly once.
export function journeyClips(events: VisualEvent[], gateId: string): PresentationEvent[] {
  return events.flatMap<PresentationEvent>((entry) => {
    if (entry.event.type !== 'PLAYER_MOVED') return [entry];
    const gate = entry.event.path.indexOf(gateId);
    if (gate <= 0 || !entry.event.path[gate - 1].startsWith('map1:')) return [entry];

    return [
      { key: `${entry.key}:approach`, passage: 'approach', event: { ...entry.event, path: entry.event.path.slice(0, gate + 1) } },
      { ...entry, passage: 'arrival', event: { ...entry.event, path: entry.event.path.slice(gate) } },
    ];
  });
}
