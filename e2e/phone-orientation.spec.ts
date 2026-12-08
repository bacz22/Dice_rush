import { expect, test } from '@playwright/test';
import { signIn } from './signed-race';

const portrait = { width: 390, height: 844 };
const landscape = { width: 844, height: 390 };

test.use({ hasTouch: true });

test('portrait waits to start a bot race and keeps the same race after rotation', async ({ page }) => {
  await page.setViewportSize(portrait);
  await signIn(page);

  let starts = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/demo/matches') starts++;
  });
  await page.goto('/play?course=standard');
  const prompt = page.getByTestId('rotate-device');
  const roll = page.getByTestId('roll-normal');
  await expect(prompt).toBeVisible();
  await expect(roll).toHaveCount(0);
  expect(starts).toBe(0);

  await page.setViewportSize(landscape);
  await expect(prompt).toBeHidden();
  await expect(roll).toBeEnabled();
  expect(starts).toBe(1);
  await roll.focus();
  await expect(roll).toBeFocused();

  await page.setViewportSize(portrait);
  await expect(prompt).toBeVisible();
  await expect(page.locator('.orientation-game')).toHaveAttribute('inert', '');
  await expect(prompt.getByRole('heading', { name: 'Xoay ngang điện thoại' })).toBeFocused();
  expect(await roll.evaluate((button: HTMLButtonElement) => {
    button.focus();
    return button === document.activeElement;
  })).toBe(false);

  await page.setViewportSize(landscape);
  await expect(prompt).toBeHidden();
  await expect(roll).toBeEnabled();
  await expect(roll).toBeFocused();
  expect(starts).toBe(1);
});

test('phone menu and mode options remain usable on compact landscape screens', async ({ page }, info) => {
  await page.setViewportSize(portrait);
  await page.goto('/');
  await page.getByRole('button', { name: 'Đăng ký / Đăng nhập' }).click();
  await expect(page.getByTestId('auth-submit')).toBeInViewport();
  await expect(page.getByTestId('rotate-device')).toBeHidden();
  await signIn(page);
  await page.goto('/');
  const prompt = page.getByTestId('rotate-device');
  await expect(prompt).toBeVisible();
  await expect(page.locator('.orientation-game')).toHaveAttribute('inert', '');
  await page.keyboard.press('Escape');
  await expect(prompt).toBeVisible();
  await page.screenshot({ path: info.outputPath('rotate-device.jpg'), type: 'jpeg' });

  const compact = { width: 667, height: 375 };
  await page.setViewportSize(compact);
  const play = page.getByTestId('lobby-mode-open');
  await expect(play).toBeInViewport();
  await play.click();
  await expect(page.getByTestId('lobby-adventure')).toBeInViewport({ ratio: 1 });
  const back = page.getByRole('button', { name: 'Quay lại', exact: true });
  await expect(back).toBeInViewport({ ratio: 1 });
  await expect.poll(async () => {
    const arrow = await back.boundingBox();
    const brand = await page.getByRole('heading', { name: 'Dice Rush' }).boundingBox();
    return Boolean(arrow && brand && arrow.x + arrow.width <= brand.x && Math.abs(arrow.y - brand.y) < 12);
  }).toBe(true);
  await expect.poll(async () => {
    const [bot, multiplayer] = await Promise.all([
      page.getByTestId('lobby-bot').boundingBox(),
      page.getByTestId('lobby-multiplayer').boundingBox(),
    ]);
    return Boolean(bot && multiplayer &&
      Math.abs(bot.y - multiplayer.y) < 2 && multiplayer.x - (bot.x + bot.width) >= 11);
  }).toBe(true);
  await expect(page.getByTestId('lobby-multiplayer')).toBeInViewport();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(compact.width + 1);

  await page.getByTestId('lobby-bot').click();
  await expect(page.getByTestId('lobby-play-short')).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('lobby-play-long')).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: info.outputPath('phone-landscape.jpg'), type: 'jpeg' });
});
