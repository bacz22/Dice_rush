import { expect, test } from '@playwright/test';
import { signIn, signedRace } from './signed-race';

test('plays a complete authoritative race against the bot', async ({ page }, testInfo) => {
  // This test checks authoritative rules through a full race, independently of hop timing.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const browserErrors: string[] = [];
  page.on('pageerror', (error) => browserErrors.push(error.message));
  await signedRace(page, 'standard');

  const player = page.getByTestId('pawn-player');
  const bot = page.getByTestId('pawn-bot');
  const double = page.getByTestId('roll-double');
  const choices = page.getByTestId(/^path-choice-/);
  const result = page.getByTestId('match-result');

  await expect(player).toHaveAttribute('data-node-id', 'n0');
  await expect(bot).toHaveAttribute('data-node-id', 'n0');
  await expect(double).toBeEnabled();
  await expect(page.locator('canvas')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('race.png') });
  await double.click();
  await expect(choices.first()).toBeEnabled();
  expect(await choices.count()).toBeGreaterThanOrEqual(2);
  await page.getByTestId('path-choice-e3').click();
  await expect(player).toHaveAttribute('data-node-id', 'n8');
  await expect(page.getByTestId('tile-feedback')).toHaveAttribute('data-tile', 'COIN');

  // Wait for one actionable control or the terminal screen in a single DOM
  // query so a missing fork button cannot delay an available roll.
  const next = page.locator([
    '[data-testid^="path-choice-"]:enabled',
    '[data-testid="roll-normal"]:enabled',
    '[data-testid="match-result"]',
  ].join(',')).first();
  for (let action = 0; action < 40; action += 1) {
    await expect(next).toBeVisible();
    if (await next.getAttribute('data-testid') === 'match-result') break;
    await next.click();
  }

  await expect(result).toBeVisible();
  await expect(result.getByText('Tại đích')).toBeVisible();
  await result.getByRole('button', { name: 'Chơi lại' }).click();
  await expect(player).toHaveAttribute('data-node-id', 'n0');
  await expect(double).toBeEnabled();
  expect(browserErrors).toEqual([]);
});

test('keeps gameplay usable in a narrow mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signedRace(page, 'standard');
  await expect(page.locator('canvas')).toBeVisible();
  const normal = page.getByTestId('roll-normal');
  await expect(normal).toBeEnabled();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await normal.click();
  await expect(page.getByTestId('pawn-player')).not.toHaveAttribute('data-node-id', 'n0');
});

test('offers a new race when the server expires a demo session', async ({ page }) => {
  await signedRace(page, 'standard');
  await expect(page.getByTestId('roll-normal')).toBeEnabled();

  await page.route('**/api/demo/matches/*/updates?*', (route) => route.fulfill({
    status: 404,
    json: { statusCode: 404, message: 'Demo match expired' },
  }));
  const result = page.getByTestId('match-result');
  await expect(result.getByRole('heading', { name: 'Phiên đã hết' })).toBeVisible();
  await page.unroute('**/api/demo/matches/*/updates?*');
  await result.getByRole('button', { name: 'Chơi lại' }).click();
  await expect(page.getByTestId('roll-normal')).toBeEnabled();
});

test('suspends rolls until a missing version is reconciled', async ({ page }) => {
  let matchId = '';
  let resumeSnapshot!: () => void;
  const snapshotGate = new Promise<void>((resolve) => { resumeSnapshot = resolve; });
  await page.route('**/api/demo/matches/*', async (route) => {
    if (route.request().url().endsWith(`/${matchId}`)) await snapshotGate;
    await route.continue();
  });
  await signIn(page);
  const created = page.waitForResponse((response) => response.url().endsWith('/api/demo/matches') && response.request().method() === 'POST');
  await page.goto('/play?course=standard');
  const { snapshot } = await (await created).json();
  matchId = snapshot.matchId;
  const roll = page.getByTestId('roll-normal');
  await expect(roll).toBeEnabled();

  const snapshotRequested = page.waitForRequest((request) => request.url().endsWith(`/api/demo/matches/${matchId}`));
  await page.route('**/api/demo/matches/*/updates?*', (route) => route.fulfill({
    json: { batches: [{ matchId, version: snapshot.version + 2 }] },
  }), { times: 1 });
  try {
    await snapshotRequested;
    await expect(roll).toBeDisabled({ timeout: 1200 });
  } finally {
    resumeSnapshot();
  }
  await expect(roll).toBeEnabled();
});
