import type { Board, BoardNode, JourneyMap } from '@dice-rush/shared-types';
import { validateBoard } from './index';

const pickupTiles = new Set(['n3', 'n11', 'n17']);

export function createJourneyBoard(first: Board, second: Board): Board {
  validateBoard(first);
  validateBoard(second);
  const checkpoint = first.nodes.find(({ id }) => id === first.finishNodeId)!;
  const secondStart = second.nodes.find(({ id }) => id === second.startNodeId)!;
  const nodeId = (map: JourneyMap, id: string) => map === 1 && id === first.finishNodeId
    ? `map2:${second.startNodeId}` : `map${map}:${id}`;

  function decorate(node: BoardNode, map: JourneyMap): BoardNode {
    const dicePickup = pickupTiles.has(node.id);
    return { ...node, id: nodeId(map, node.id), journeyMap: map, ...(dicePickup ? { tile: 'NORMAL', dicePickup } : {}) };
  }

  const firstNodes = first.nodes.map((node) => node === checkpoint
    ? { ...node, id: nodeId(1, node.id), journeyMap: 2 as const } : decorate(node, 1));
  // This positions the rotated ice course beyond the shared checkpoint without overlapping the first course.
  const secondNodes = second.nodes.filter((node) => node !== secondStart).map((node) => {
    const x = node.x - secondStart.x;
    return { ...decorate(node, 2), x: checkpoint.x + x, y: checkpoint.y + node.y - secondStart.y - x / 2 };
  });
  const edges = ([first, second] as const).flatMap((board, i) => {
    const map = i === 0 ? 1 : 2;
    return board.edges.map((edge) => ({ ...edge, id: `map${map}:${edge.id}`, from: nodeId(map, edge.from), to: nodeId(map, edge.to) }));
  });
  const board: Board = { id: 'adventure-journey', version: 1, seed: first.seed, nodes: [...firstNodes, ...secondNodes], edges,
    startNodeId: nodeId(1, first.startNodeId), finishNodeId: nodeId(2, second.finishNodeId), tileConfig: first.tileConfig };
  validateBoard(board);
  return board;
}
