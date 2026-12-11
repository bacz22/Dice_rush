import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadEnvFile } from 'node:process';
import { PrismaClient } from '@prisma/client';
import { backfillAchievements } from '../apps/server/src/progression/achievement-backfill';

async function main() {
  const envPath = resolve(process.cwd(), '.env');
  if (!process.env.DATABASE_URL && existsSync(envPath)) loadEnvFile(envPath);
  const db = new PrismaClient();
  try {
    const { players, events, unlocked } = await backfillAchievements(db);
    console.log(`Achievements backfill checked ${players} players, recorded ${events} events and unlocked ${unlocked} achievements.`);
  } finally {
    await db.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
