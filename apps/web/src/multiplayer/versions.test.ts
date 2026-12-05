import { describe, expect, it } from 'vitest';
import { batchDisposition, shouldReplaceSnapshot, shouldReplaceRoom } from './versions';

describe('multiplayer state versions', () => {
  const active = { roomId: 'room', matchId: 'match', version: 7 };

  it('applies only the next version of the current match', () => {
    expect(batchDisposition(active, { ...active, version: 8 })).toBe('apply');
    expect(batchDisposition(active, { ...active, version: 7 })).toBe('ignore');
    expect(batchDisposition(active, { ...active, version: 4 })).toBe('ignore');
    expect(batchDisposition(active, { ...active, version: 9 })).toBe('gap');
    expect(batchDisposition(active, { ...active, matchId: 'other', version: 8 })).toBe('ignore');
  });

  it('never replaces the current state with a stale or foreign snapshot', () => {
    expect(shouldReplaceSnapshot(active, { ...active, version: 6 })).toBe(false);
    expect(shouldReplaceSnapshot(active, { ...active, version: 7 })).toBe(true);
    expect(shouldReplaceSnapshot(active, { ...active, version: 10 })).toBe(true);
    expect(shouldReplaceSnapshot(active, { ...active, roomId: 'other' })).toBe(false);
  });

  it('restores a state received before any event and protects room projections', () => {
    expect(shouldReplaceSnapshot(null, active)).toBe(true);
    expect(batchDisposition(null, active)).toBe('gap');
    expect(shouldReplaceRoom({ id: 'room', revision: 3 }, { id: 'room', revision: 2 })).toBe(false);
    expect(shouldReplaceRoom({ id: 'room', revision: 3 }, { id: 'room', revision: 3 })).toBe(true);
    expect(shouldReplaceRoom({ id: 'room', revision: 3 }, { id: 'other', revision: 4 })).toBe(false);
  });
});
