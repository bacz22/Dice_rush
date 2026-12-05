import { ConflictException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { lockPlayer } from '../database';
import { ENERGY_CAP, ENERGY_INTERVAL, recoverEnergy } from './energy';

type Tx = Prisma.TransactionClient;
type Currency = 'GOLD' | 'ENERGY';

export function ensureWallet(tx: Tx, playerId: string, now: Date = new Date()) {
  return tx.wallet.upsert({ where: { playerId }, create: { playerId, energyUpdatedAt: now }, update: {} });
}

function findEntry(tx: Tx, playerId: string, currency: Currency, reason: string, referenceId: string) {
  return tx.walletTransaction.findUnique({ where: { playerId_currency_reason_referenceId: { playerId, currency, reason, referenceId } } });
}

function recordEntry(tx: Tx, playerId: string, currency: Currency, reason: string, referenceId: string, amount: number, balance: number, now: Date) {
  return tx.walletTransaction.create({ data: { playerId, currency, reason, referenceId, amount, balance, createdAt: now } });
}

// Caller holds the player lock for the Adventure operation or a wallet read.
export async function readWallet(tx: Tx, playerId: string, now: Date = new Date()) {
  const wallet = await ensureWallet(tx, playerId, now);
  const recovery = recoverEnergy(wallet.energy, wallet.energyUpdatedAt, now);
  if (recovery.energy !== wallet.energy) {
    await tx.wallet.update({ where: { playerId }, data: { energy: recovery.energy, energyUpdatedAt: recovery.anchor } });
    await recordEntry(tx, playerId, 'ENERGY', 'ENERGY_REGEN', wallet.energyUpdatedAt.toISOString(), recovery.energy - wallet.energy, recovery.energy, now);
  }
  return { gold: wallet.gold, energy: recovery.energy, energyCap: ENERGY_CAP, nextEnergyAt: recovery.nextEnergyAt };
}

export async function spendEnergy(tx: Tx, playerId: string, referenceId: string, now: Date = new Date()): Promise<void> {
  await lockPlayer(tx, playerId);
  const reason = 'ADVENTURE_START';
  if (await findEntry(tx, playerId, 'ENERGY', reason, referenceId)) return;
  const wallet = await readWallet(tx, playerId, now);
  if (wallet.energy <= 0) throw new ConflictException({ code: 'INSUFFICIENT_ENERGY', message: 'Not enough Energy' });
  const anchor = wallet.nextEnergyAt === null ? now : new Date(wallet.nextEnergyAt - ENERGY_INTERVAL);
  const remaining = wallet.energy - 1;
  await tx.wallet.update({ where: { playerId }, data: { energy: remaining, energyUpdatedAt: anchor } });
  await recordEntry(tx, playerId, 'ENERGY', reason, referenceId, -1, remaining, now);
}

export async function changeGold(tx: Tx, playerId: string, amount: number, reason: string, referenceId: string, now: Date = new Date()): Promise<number> {
  if (!Number.isSafeInteger(amount)) throw new Error('Gold delta must be an integer');
  await lockPlayer(tx, playerId);
  const prior = await findEntry(tx, playerId, 'GOLD', reason, referenceId);
  if (prior) {
    if (prior.amount !== amount) throw new ConflictException({ code: 'LEDGER_REFERENCE_CONFLICT', message: 'Gold reference reused' });
    return prior.balance;
  }
  const wallet = await ensureWallet(tx, playerId, now);
  const balance = wallet.gold + amount;
  if (balance < 0) throw new ConflictException({ code: 'INSUFFICIENT_GOLD', message: 'Not enough Gold' });
  if (!amount) return balance;
  await tx.wallet.update({ where: { playerId }, data: { gold: balance } });
  await recordEntry(tx, playerId, 'GOLD', reason, referenceId, amount, balance, now);
  return balance;
}
