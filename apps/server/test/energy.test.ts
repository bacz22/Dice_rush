import { describe, expect, it } from 'vitest';
import { ENERGY_INTERVAL, recoverEnergy } from '../src/wallet/energy';

describe('Adventure energy regeneration', () => {
  const start = new Date('2026-12-04T00:00:00Z');
  const at = (milliseconds: number) => new Date(start.getTime() + milliseconds);

  it('recovers at the exact boundary and preserves time below the cap', () => {
    expect(recoverEnergy(6, start, at(ENERGY_INTERVAL - 1))).toEqual({ energy: 6, anchor: start, nextEnergyAt: at(ENERGY_INTERVAL).getTime() });
    expect(recoverEnergy(6, start, at(ENERGY_INTERVAL + 5_000))).toEqual({ energy: 7, anchor: at(ENERGY_INTERVAL), nextEnergyAt: at(2 * ENERGY_INTERVAL).getTime() });
  });

  it('discards excess elapsed time at the cap', () => {
    expect(recoverEnergy(9, start, at(5 * ENERGY_INTERVAL))).toEqual({ energy: 10, anchor: at(5 * ENERGY_INTERVAL), nextEnergyAt: null });
    expect(recoverEnergy(10, start, at(ENERGY_INTERVAL))).toEqual({ energy: 10, anchor: start, nextEnergyAt: null });
  });

  it('keeps a server clock correction from moving the recovery anchor backwards', () => {
    expect(recoverEnergy(8, start, at(-1000))).toEqual({ energy: 8, anchor: start, nextEnergyAt: at(ENERGY_INTERVAL).getTime() });
  });
});
