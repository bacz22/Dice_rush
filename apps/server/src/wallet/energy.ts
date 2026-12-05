export const ENERGY_CAP = 10;
export const ENERGY_INTERVAL = 20 * 60_000;

export function recoverEnergy(energy: number, anchor: Date, now: Date) {
  if (energy >= ENERGY_CAP) return { energy, anchor, nextEnergyAt: null };
  const ticks = Math.max(0, Math.floor((now.getTime() - anchor.getTime()) / ENERGY_INTERVAL));
  const recovered = Math.min(ENERGY_CAP, energy + ticks);
  if (recovered === ENERGY_CAP) return { energy: recovered, anchor: now, nextEnergyAt: null };
  const remainingAnchor = new Date(anchor.getTime() + ticks * ENERGY_INTERVAL);
  return { energy: recovered, anchor: remainingAnchor, nextEnergyAt: remainingAnchor.getTime() + ENERGY_INTERVAL };
}
