import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('new visitors start at login, then enter the official lobby and race', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let starts = 0;
  page.on('request', (request) => { if (request.method() === 'POST' && request.url().endsWith('/api/demo/matches')) starts++; });
  for (const route of ['/play?course=standard', '/multiplayer', '/adventure?view=shop', '/']) {
    await page.goto(route);
    await expect(page.getByTestId('auth-submit')).toHaveAccessibleName('Đăng nhập');
    await expect(page.getByTestId('game-lobby')).toHaveCount(0);
    await expect(page.getByTestId('roll-normal')).toHaveCount(0);
    await expect(page.getByText(/quay lại chơi thử/i)).toHaveCount(0);
  }
  expect(starts).toBe(0);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
  await page.screenshot({ path: info.outputPath('dice-login-mobile.jpg'), type: 'jpeg', fullPage: true });

  const email = `${randomUUID()}@official.test`;
  const password = 'DiceRush-Official-2026!';
  await page.getByTestId('auth-register-tab').click();
  await page.getByTestId('auth-name').fill('Tay đua mới');
  await page.getByTestId('auth-email').fill(email);
  await page.getByTestId('auth-password').fill(password);
  await page.getByTestId('auth-submit').click();
  await expect(page.getByText('Đã tạo tài khoản.', { exact: false })).toBeVisible();
  await page.getByTestId('auth-password').fill(password);
  await page.getByTestId('auth-submit').click();
  const lobby = page.getByTestId('game-lobby');
  await expect(lobby.getByRole('heading', { name: 'Chào, Tay đua mới' })).toBeVisible();
  await expect(page.getByTestId('wallet-gold')).toHaveAttribute('data-value', '0');
  await expect(page.getByTestId('race-loadout')).toHaveAttribute('data-pawn', 'pawn-classic');
  await page.getByTestId('lobby-mode-open').click();
  await expect(page.getByTestId('lobby-adventure')).toBeVisible();
  await expect(page.getByTestId('lobby-multiplayer')).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: info.outputPath('dice-lobby-desktop.jpg'), type: 'jpeg', fullPage: true });
  await page.getByTestId('lobby-play-short').click();
  await expect(page).toHaveURL(/\/play\?course=standard$/);
  await expect(page.getByTestId('roll-normal')).toBeEnabled();
  expect(starts).toBe(1);
  await page.getByTestId('roll-normal').click();
  await expect(page.getByTestId('dice-drop-result')).toBeVisible();
  await page.getByRole('link', { name: /← Sảnh/ }).click();
  await expect(lobby).toBeVisible();
  await page.getByTestId('nav-profile').click();
  await page.getByTestId('auth-logout').click();
  await expect(page.getByTestId('auth-submit')).toHaveAccessibleName('Đăng nhập');
  await page.reload();
  await expect(lobby).toHaveCount(0);
});
