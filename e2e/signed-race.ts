import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';

export async function signIn(page: Page) {
  const credentials = { email: `${randomUUID()}@race-fixture.test`, password: 'Dice-Rush-Racer-2026!', displayName: 'Tay đua thử nghiệm' };
  expect((await page.request.post('/api/v1/auth/register', { data: credentials })).ok()).toBeTruthy();
  expect((await page.request.post('/api/v1/auth/login', { data: credentials })).ok()).toBeTruthy();
}

export async function signedRace(page: Page, length: 'standard' | 'expedition' = 'expedition') {
  await signIn(page);
  await page.goto(`/play?course=${length}`);
}
