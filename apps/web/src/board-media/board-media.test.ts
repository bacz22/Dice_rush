import { readFile } from 'node:fs/promises';
import { Box3, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { gameSound } from './game-audio';
import { fetchBoardModel } from './models';

async function load(name: string) {
  const bytes = await readFile(new URL(`../../public/models/${name}.glb`, import.meta.url));
  return fetchBoardModel(name, { fetcher: async () => new Response(new Uint8Array(bytes)) });
}

describe('isometric gameplay assets', () => {
  it('loads the tile at the board plane without overlapping neighboring tiles', async () => {
    const tile = await load('dice-rush-tile');
    expect(tile?.getObjectByName('TileBase')).toBeDefined();
    expect(tile?.getObjectByName('TileFace')).toBeDefined();
    const bounds = new Box3().setFromObject(tile!);
    expect(bounds.min.y).toBeCloseTo(-0.48);
    expect(bounds.max.y).toBeLessThan(0.15);
    expect(bounds.getSize(new Vector3()).x).toBeLessThan(1.38);
  });

  it('loads a compact standing pawn and all four effect props', async () => {
    const pawn = await load('dice-rush-pawn');
    expect(pawn?.getObjectByName('PawnShell')).toBeDefined();
    expect(pawn?.getObjectByName('PawnBelt')).toBeDefined();
    const bounds = new Box3().setFromObject(pawn!);
    expect(bounds.min.y).toBeCloseTo(0);
    expect(bounds.max.y).toBeCloseTo(0.51);
    expect(bounds.getSize(new Vector3()).x).toBeLessThan(0.46);

    const props = await load('dice-rush-props');
    for (const label of ['BOOST', 'TRAP', 'COIN', 'MYSTERY']) {
      const prop = props?.getObjectByName(label);
      expect(new Box3().setFromObject(prop!).isEmpty()).toBe(false);
    }
  });

  it('returns the fallback for invalid data or a request that exceeds its deadline', async () => {
    const malformed = await fetchBoardModel('invalid', { fetcher: async () => new Response('Not a GLB') });
    expect(malformed).toBeNull();
    const offline = await fetchBoardModel('offline', { timeoutMs: 5, fetcher: async (_url, options) => {
      await new Promise((_, reject) => options?.signal?.addEventListener('abort', () => reject(new Error('Offline')), { once: true }));
      return new Response(null);
    } });
    expect(offline).toBeNull();
  });
});

describe('gameplay sound', () => {
  it('derives the sound from accepted engine events and keeps state refreshes silent', () => {
    expect(gameSound({ type: 'DICE_ROLLED', playerId: 'p1', diceType: 'NORMAL', base: 3, result: 3 })).toBe('roll');
    expect(gameSound({ type: 'TILE_TRIGGERED', playerId: 'p1', nodeId: 'n6', tile: 'COIN' })).toBe('coin');
    expect(gameSound({ type: 'PLAYER_PROTECTED', playerId: 'p1' })).toBe('shield');
    expect(gameSound({ type: 'TURN_CHANGED', playerId: 'p1', turnNumber: 3 })).toBeNull();
    expect(gameSound({ type: 'TILE_TRIGGERED', playerId: 'p1', nodeId: 'n6', tile: 'NORMAL' })).toBeNull();
  });
});
