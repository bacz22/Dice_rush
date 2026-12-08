import type { Board, GameSnapshot } from '@dice-rush/shared-types';
import { expect, it } from 'vitest';
import { journeyClips, journeyScenes } from './journey-scenes';
import { holdPawnPositions, routeMoveTiming } from './roll-presentation';
import { pawnPathSeconds, planPreviewMove } from '../movement';

const board: Board = {
  id: 'adventure-journey', version: 1, seed: 0, startNodeId: 'map1:n0', finishNodeId: 'map2:n2',
  nodes: [
    { id: 'map1:n0', x: 0, y: 0, tile: 'NORMAL', journeyMap: 1 },
    { id: 'map1:n1', x: 3, y: 4, tile: 'COIN', journeyMap: 1 },
    { id: 'map2:n0', x: 4, y: 4, tile: 'NORMAL', journeyMap: 2 },
    { id: 'map2:n1', x: 5, y: 4.5, tile: 'BOOST', journeyMap: 2 },
    { id: 'map2:n2', x: 6, y: 4, tile: 'NORMAL', journeyMap: 2 },
  ],
  edges: [
    { id: 'map1:e0', from: 'map1:n0', to: 'map1:n1', priority: 0 },
    { id: 'map1:e1', from: 'map1:n1', to: 'map2:n0', priority: 0 },
    { id: 'map2:e0', from: 'map2:n0', to: 'map2:n1', priority: 0 },
    { id: 'map2:e1', from: 'map2:n1', to: 'map2:n2', priority: 0 },
  ],
};

it('projects each region with a local passage and preserves the finish only in the ice region', () => {
  const scenes = journeyScenes(board)!;
  const { 1: valley, 2: ice } = scenes.boards;
  expect(scenes.gateId).toBe('map2:n0');
  expect(valley.nodes.map(({ id }) => id)).toEqual(['map1:n0', 'map1:n1', scenes.gateId]);
  expect(valley.nodes.at(-1)).toMatchObject({ x: 4, y: 4, journeyMap: 1 });
  expect(valley.edges.map(({ id }) => id)).toEqual(['map1:e0', 'map1:e1']);
  expect(ice.nodes).toEqual([
    { id: scenes.gateId, x: 0, y: 0, tile: 'NORMAL', journeyMap: 2 },
    { id: 'map2:n1', x: 1, y: 1, tile: 'BOOST', journeyMap: 2 },
    { id: 'map2:n2', x: 2, y: 1, tile: 'NORMAL', journeyMap: 2 },
  ]);
  expect(ice.edges.map(({ id }) => id)).toEqual(['map2:e0', 'map2:e1']);
  expect(ice.finishNodeId).toBe('map2:n2');
  expect(board.nodes[2]).toMatchObject({ x: 4, y: 4, journeyMap: 2 });
});

it.each([
  { arrival: ['map2:n0'] },
  { arrival: ['map2:n0', 'map2:n1', 'map2:n2'] },
])('splits the visual path at the passage with $arrival remaining', ({ arrival }) => {
  const original = { key: '4-1', event: { type: 'PLAYER_MOVED' as const, playerId: 'runner', path: ['map1:n1', ...arrival] } };
  const clips = journeyClips([original], 'map2:n0');
  expect(clips).toMatchObject([
    { passage: 'approach', event: { path: ['map1:n1', 'map2:n0'] } },
    { passage: 'arrival', event: { path: arrival } },
  ]);
  const snapshot = { state: { players: [{ id: 'runner', nodeId: arrival.at(-1) }] } } as GameSnapshot;
  expect(holdPawnPositions(snapshot, clips, clips.slice(0, 1)).state.players[0].nodeId).toBe('map2:n0');
  expect(holdPawnPositions(snapshot, clips, clips)).toBe(snapshot);
  expect(original.event.path).toEqual(['map1:n1', ...arrival]);
});

it('keeps an ice trap returning to the checkpoint in the same region', () => {
  const trap = { key: '9-4', event: { type: 'PLAYER_MOVED' as const, playerId: 'runner', path: ['map2:n1', 'map2:n0'] } };
  expect(journeyClips([trap], 'map2:n0')).toEqual([trap]);
});

it('paces movement to the headings seen in each rendered region', () => {
  const regions = journeyScenes(board)!.boards;
  const direction = {};
  const timing = routeMoveTiming({ board, regions, playerId: 'runner' }, direction);
  const valley = planPreviewMove([[3, 4], [4, 4]]);
  const ice = planPreviewMove([[0, 0], [1, 1], [2, 1]]);
  expect(timing('runner', ['map1:n1', 'map2:n0'])).toBeCloseTo(valley.seconds);
  expect(timing('runner', ['map2:n0', 'map2:n1', 'map2:n2'])).toBeCloseTo(ice.seconds);
  expect(direction).toMatchObject({ map: 2, heading: ice.heading });
});

it('resets facing at the passage while preserving it across turns within a region', () => {
  const straightIce: Board = { ...board, nodes: board.nodes.map((node) =>
    node.id === 'map2:n1' ? { ...node, y: 3.5 } : node.id === 'map2:n2' ? { ...node, y: 3 } : node) };
  const regions = journeyScenes(straightIce)!.boards;
  const direction = { map: 1 as const, heading: Math.PI / 2 };
  const timing = routeMoveTiming({ board: straightIce, regions, playerId: 'runner' }, direction);
  expect(timing('runner', ['map2:n0', 'map2:n1'])).toBeGreaterThan(pawnPathSeconds(1));
  expect(timing('runner', ['map2:n1', 'map2:n2'])).toBeCloseTo(pawnPathSeconds(1));
});
