export const ENERGY_CAP = 10;
export const ENERGY_INTERVAL = 20 * 60_000;

export function recoverEnergy(energy: number, anchor: Date, now: Date) {
  const recovered = recoverSupply(energy, anchor, now, ENERGY_CAP, ENERGY_INTERVAL);
  return { energy: recovered.balance, anchor: recovered.anchor, nextEnergyAt: recovered.nextAt };
}

export function recoverSupply(balance: number, anchor: Date, now: Date, cap: number, interval: number) {
  if (balance >= cap) return { balance, anchor, nextAt: null };
  const ticks = Math.max(0, Math.floor((now.getTime() - anchor.getTime()) / interval));
  const recovered = Math.min(cap, balance + ticks);
  if (recovered === cap) return { balance: recovered, anchor: now, nextAt: null };
  const remainingAnchor = new Date(anchor.getTime() + ticks * interval);
  return { balance: recovered, anchor: remainingAnchor, nextAt: remainingAnchor.getTime() + interval };
}
