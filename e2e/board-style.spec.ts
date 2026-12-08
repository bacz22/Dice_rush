import { raceCamera } from './race-menu';
import { expect, test } from '@playwright/test';
import { signIn } from './signed-race';

test('a new account has the starter loadout and browser preferences cannot unlock skins', async ({ page }, info) => {
  await page.addInitScript(() => localStorage.setItem('dice-rush:demo-style:v1',
    JSON.stringify({ theme: 'frost', pawn: 'pawn-comet', course: 'expedition' })));
  await signIn(page);
  await page.goto('/');
  await expect(page.getByTestId('race-loadout')).toHaveAttribute('data-board', 'board-classic');
  await expect(page.getByTestId('race-loadout')).toHaveAttribute('data-pawn', 'pawn-classic');
  await page.getByTestId('lobby-mode-open').click();
  await expect(page.getByTestId('nav-shop')).toBeVisible();
  await expect(page.getByTestId(/^map-theme-|^pawn-style-/)).toHaveCount(0);
  await page.getByTestId('lobby-bot').click();
  await page.getByTestId('lobby-play-long').click();
  const race = page.locator('[data-board-id]');
  await expect(race).toHaveAttribute('data-map-theme', 'forest');
  await expect(page.getByTestId('pawn-player')).toHaveAttribute('data-pawn-skin', 'pawn-classic');
  const board = page.locator('.board-render');
  await expect(board.locator('canvas')).toBeVisible();
  await expect.poll(async () => (await board.boundingBox())!.width).toBeGreaterThan(page.viewportSize()!.width * .96);
  await raceCamera(page, 'follow');
  await expect(board).toHaveAttribute('data-camera-view', 'follow');
  await raceCamera(page, 'overview');
  await expect(board).toHaveAttribute('data-camera-view', 'overview');
  await expect(page.getByTestId('roll-normal')).toBeEnabled();
  await race.screenshot({ path: info.outputPath('starter-forest.png') });
});
