import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadEnvFile } from 'node:process';
import { Database } from '../database';
import { readTelemetrySummary } from './telemetry-report';

async function report() {
  const envFile = resolve('.env');
  if (existsSync(envFile)) loadEnvFile(envFile);
  const db = new Database();
  try {
    console.log(JSON.stringify(await readTelemetrySummary(db), null, 2));
  } finally {
    await db.$disconnect();
  }
}

void report().catch((error: unknown) => {
  console.error(`Cannot read Dice Rush telemetry (${error instanceof Error ? error.name : 'unknown'}).`);
  process.exitCode = 1;
});
