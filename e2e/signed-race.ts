import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { expect, type Page } from '@playwright/test';

export async function signIn(page: Page, seed?: { gold: number; xp?: number }) {
  const credentials = { email: `${randomUUID()}@race-fixture.test`, password: 'Dice-Rush-Racer-2026!', displayName: 'Tay đua thử nghiệm' };
  const registration = await page.request.post('/api/v1/auth/register', { data: credentials });
  expect(registration.ok()).toBeTruthy();
  const profile = (await registration.json()).profile as { id: string };
  if (seed) {
    const databaseUrl = process.env.DICE_RUSH_TEST_DATABASE_URL
      ?? 'postgresql://dice_rush:dice_rush_dev@127.0.0.1:5432/dice_rush_test?schema=public';
    if (!/^dice_rush(?:_\w+)*_test$/.test(new URL(databaseUrl).pathname.slice(1))) {
      throw new Error('Account fixture requires an isolated Dice Rush test database.');
    }
    const db = new PrismaClient({ datasourceUrl: databaseUrl });
    try {
      await db.wallet.upsert({ where: { playerId: profile.id }, create: { playerId: profile.id, gold: seed.gold }, update: { gold: seed.gold } });
      if (seed.xp !== undefined) await db.playerProfile.update({ where: { playerId: profile.id }, data: { xp: seed.xp } });
    } finally { await db.$disconnect(); }
  }
  expect((await page.request.post('/api/v1/auth/login', { data: credentials })).ok()).toBeTruthy();
  return profile;
}

export async function signedRace(page: Page, length: 'standard' | 'expedition' = 'expedition') {
  await signIn(page);
  await page.goto(`/play?course=${length}`);
}
