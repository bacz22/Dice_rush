import { ConflictException } from '@nestjs/common';
import type { Prisma, Wallet } from '@prisma/client';
import { lockPlayer } from '../database';
import { ENERGY_CAP, ENERGY_INTERVAL, recoverEnergy, recoverSupply } from './energy';

type Tx = Prisma.TransactionClient;
type Currency = 'GOLD' | 'ENERGY' | 'DICE';
export const DICE_CAP = 25;
export const DICE_INTERVAL = 10 * 60_000;

export function ensureWallet(tx: Tx, playerId: string, now: Date = new Date()) {
  return tx.wallet.upsert({ where: { playerId }, create: { playerId, energyUpdatedAt: now, diceUpdatedAt: now }, update: {} });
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
  const energy = await refreshEnergy(tx, wallet, now);
  const dice = await refreshDice(tx, wallet, now);
  return { gold: wallet.gold, vip: wallet.vip, energy: energy.energy, energyCap: ENERGY_CAP, nextEnergyAt: energy.nextEnergyAt,
    dice: dice.balance, diceCap: DICE_CAP, nextDiceAt: dice.nextAt };
}

async function refreshEnergy(tx: Tx, wallet: Wallet, now: Date) {
  const { playerId } = wallet;
  const recovery = recoverEnergy(wallet.energy, wallet.energyUpdatedAt, now);
  if (recovery.energy !== wallet.energy) {
    await tx.wallet.update({ where: { playerId }, data: { energy: recovery.energy, energyUpdatedAt: recovery.anchor } });
    await recordEntry(tx, playerId, 'ENERGY', 'ENERGY_REGEN', wallet.energyUpdatedAt.toISOString(), recovery.energy - wallet.energy, recovery.energy, now);
  }
  return recovery;
}

async function refreshDice(tx: Tx, wallet: Wallet, now: Date) {
  const { playerId } = wallet;
  const recovery = recoverSupply(wallet.dice, wallet.diceUpdatedAt, now, DICE_CAP, DICE_INTERVAL);
  if (recovery.balance !== wallet.dice) {
    await tx.wallet.update({ where: { playerId }, data: { dice: recovery.balance, diceUpdatedAt: recovery.anchor } });
    await recordEntry(tx, playerId, 'DICE', 'DICE_REGEN', wallet.diceUpdatedAt.toISOString(), recovery.balance - wallet.dice, recovery.balance, now);
  }
  return recovery;
}

// Journey commands call these inside the player lock and persist state with the same transaction.
export async function spendJourneyDice(tx: Tx, playerId: string, requestId: string, now: Date): Promise<boolean> {
  const dice = await refreshDice(tx, await ensureWallet(tx, playerId, now), now);
  if (dice.balance === 0) return false;
  const remaining = dice.balance - 1;
  await tx.wallet.update({ where: { playerId }, data: { dice: remaining, diceUpdatedAt: dice.nextAt === null ? now : dice.anchor } });
  await recordEntry(tx, playerId, 'DICE', 'JOURNEY_ROLL', requestId, -1, remaining, now);
  return true;
}

export async function awardJourneyDice(tx: Tx, playerId: string, referenceId: string, now: Date): Promise<0 | 1> {
  return await creditDice(tx, playerId, 1, 'JOURNEY_PICKUP', referenceId, now) === 0 ? 0 : 1;
}

export async function creditDice(tx: Tx, playerId: string, amount: number, reason: string, referenceId: string, now: Date): Promise<number> {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('Dice credit must be a positive integer');
  const dice = await refreshDice(tx, await ensureWallet(tx, playerId, now), now);
  const credit = Math.min(amount, DICE_CAP - dice.balance);
  if (credit <= 0) return 0;
  const balance = dice.balance + credit;
  await tx.wallet.update({ where: { playerId }, data: { dice: balance, diceUpdatedAt: balance === DICE_CAP ? now : dice.anchor } });
  await recordEntry(tx, playerId, 'DICE', reason, referenceId, credit, balance, now);
  return credit;
}

export async function spendEnergy(tx: Tx, playerId: string, referenceId: string, now: Date = new Date()): Promise<void> {
  await lockPlayer(tx, playerId);
  const reason = 'ADVENTURE_START';
  if (await findEntry(tx, playerId, 'ENERGY', reason, referenceId)) return;
  const wallet = await refreshEnergy(tx, await ensureWallet(tx, playerId, now), now);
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
