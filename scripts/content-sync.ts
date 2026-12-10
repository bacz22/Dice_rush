// Writes Adventure content into the database after `pnpm db:migrate` (ADV-LB-07). Safe to run repeatedly.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadEnvFile } from 'node:process';
import { PrismaClient } from '@prisma/client';
import { ContentValidationError, syncAdventureContent } from '../apps/server/src/adventure/content-sync';

async function main() {
  const envPath = resolve(process.cwd(), '.env');
  if (!process.env.DATABASE_URL && existsSync(envPath)) loadEnvFile(envPath);
  const db = new PrismaClient();
  try {
    const report = await syncAdventureContent(db);
    const changes = Object.entries(report).filter(([, ids]) => ids.length);
    if (!changes.length) console.log('Adventure content is already in sync.');
    for (const [kind, ids] of changes) console.log(`${kind}: ${ids.join(', ')}`);
  } catch (error) {
    if (!(error instanceof ContentValidationError)) throw error;
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
