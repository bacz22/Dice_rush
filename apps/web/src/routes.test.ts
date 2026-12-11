import { describe, expect, it } from 'vitest';
import { canonicalUrl } from './routes';

const origin = 'http://127.0.0.1:5173';
const canonical = (path: string) => canonicalUrl(origin + path).slice(origin.length);

describe('canonicalUrl', () => {
  it('keeps current screens unchanged', () => {
    for (const path of ['/', '/?view=modes', '/adventure', '/play?mode=solo&from=lobby', '/pve', '/pvp', '/pve/adventure',
      '/pve/adventure?resume=1', '/?view=modes&panel=shop&item=board-dragon', '/admin', '/admin/players/abc']) {
      expect(canonical(path)).toBe(path);
    }
  });

  it('sends the retired Adventure map to the PvE Adventure screen', () => {
    expect(canonical('/adventure?view=map')).toBe('/pve/adventure');
    expect(canonical('/adventure?view=map&resume=1')).toBe('/pve/adventure?resume=1');
    expect(canonical('/?view=map')).toBe('/pve/adventure');
  });

  it('keeps view=adventure on the Journey', () => {
    expect(canonical('/adventure?view=adventure')).toBe('/adventure');
    expect(canonical('/?view=adventure')).toBe('/adventure');
  });

  it('opens the matching lobby panel for the retired dashboard tabs', () => {
    expect(canonical('/adventure?view=quests')).toBe('/?view=modes&panel=quests');
    expect(canonical('/adventure?view=achievements')).toBe('/?view=modes&panel=achievements');
    expect(canonical('/adventure?view=shop')).toBe('/?view=modes&panel=shop');
    expect(canonical('/adventure?view=shop&item=board-dragon')).toBe('/?view=modes&panel=shop&item=board-dragon');
    expect(canonical('/adventure?view=collection')).toBe('/?view=modes&panel=inventory');
    expect(canonical('/?view=collection')).toBe('/?view=modes&panel=inventory');
    expect(canonical('/?view=quests')).toBe('/?view=modes&panel=quests');
    expect(canonical('/adventure?view=profile')).toBe('/?view=modes');
  });

  it('maps aliases and unknown paths', () => {
    expect(canonical('/adventure?view=lobby')).toBe('/');
    expect(canonical('/adventure?view=modes')).toBe('/?view=modes');
    expect(canonical('/multiplayer')).toBe('/pvp');
    expect(canonical('/preview/sanh')).toBe('/');
    expect(canonical('/nowhere?view=map')).toBe('/');
    expect(canonical('/adventure?view=toString')).toBe('/adventure');
    expect(canonical('/adventure?view=dashboard&resume=1')).toBe('/adventure?resume=1');
  });
});
