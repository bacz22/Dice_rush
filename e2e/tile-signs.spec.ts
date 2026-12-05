import { expect, test } from '@playwright/test';
import { raceCamera } from './race-menu';
import { signedRace } from './signed-race';

test('special cells use a shared legend in the starter diorama at both camera distances', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await signedRace(page);
  const course = page.locator('[data-map-theme="forest"][data-board-size]');
  const legend = page.locator('.race-console .course-legend');
  await expect(legend.locator('[data-tile-sign]')).toHaveCount(7);
  for (const kind of ['NORMAL', 'BOOST', 'TRAP', 'COIN', 'MYSTERY', 'START', 'FINISH']) {
    await expect(legend.locator(`[data-tile-sign="${kind}"] path`)).toHaveAttribute('d', /^M/);
  }
  await expect(course.locator('canvas')).toBeVisible();
  await course.screenshot({ path: info.outputPath('starter-icons-overview.jpg'), type: 'jpeg' });
  await raceCamera(page, 'follow');
  await course.screenshot({ path: info.outputPath('starter-icons-close.jpg'), type: 'jpeg' });
  expect(errors).toEqual([]);
});

test('the 2D fallback and legend use identical glyphs', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type: string, ...parameters: unknown[]) {
      return type.includes('webgl') ? null : Reflect.apply(original, this, [type, ...parameters]);
    } as typeof original;
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await signedRace(page);
  const board = page.locator('.flat-board');
  await expect(board).toBeVisible();
  await expect(board.locator('[data-tile-sign]')).toHaveCount(Number(await page.locator('[data-board-size]').getAttribute('data-board-size')));
  for (const kind of ['BOOST', 'TRAP', 'COIN', 'MYSTERY', 'START', 'FINISH']) {
    const icon = `[data-tile-sign="${kind}"] path`;
    await expect(board.locator(icon).first()).toHaveAttribute('d', (await page.locator(`.course-legend ${icon}`).getAttribute('d'))!);
  }
  await page.locator('.board-render').press('Equal');
  await expect(page.getByTestId('board-zoom-level')).toHaveText('115%');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});
