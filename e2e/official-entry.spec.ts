import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('new visitors sign in from the entry screen and return to the main lobby from PvE', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let starts = 0;
  page.on('request', (request) => { if (request.method() === 'POST' && request.url().endsWith('/api/demo/matches')) starts++; });
  const lobby = page.getByTestId('lobby-preview-board');
  const login = page.getByRole('button', { name: 'Đăng ký / Đăng nhập' });
  for (const route of ['/play?course=standard', '/multiplayer', '/adventure?view=shop']) {
    await page.goto(route);
    await expect(page.getByTestId('auth-submit')).toHaveAccessibleName('Đăng nhập');
    await expect(lobby).toHaveCount(0);
    await expect(page.getByTestId('roll-normal')).toHaveCount(0);
    await expect(page.getByText(/quay lại chơi thử/i)).toHaveCount(0);
  }
  await page.goto('/');
  await expect(lobby).toBeVisible();
  await expect(page.getByTestId('lobby-adventure')).toHaveCount(0);
  await expect(page.getByTestId('wallet-gold')).toHaveCount(0);
  expect(starts).toBe(0);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
  await login.click();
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
  await expect(page.getByRole('heading', { name: 'Dice Rush' })).toBeVisible();
  await expect(page.getByTestId('nav-profile')).toContainText('Tay đua mới');
  await expect(page.getByTestId('wallet-gold')).toBeHidden();
  await expect(page.getByTestId('wallet-dice')).toBeHidden();
  await page.getByTestId('lobby-mode-open').click();
  await expect(page.getByTestId('lobby-adventure')).toBeVisible();
  await expect(page.getByTestId('lobby-multiplayer')).toBeVisible();
  await expect(page.getByTestId('wallet-gold')).toHaveAttribute('data-value', '0');
  await expect(page.getByTestId('wallet-dice')).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: info.outputPath('dice-lobby-desktop.jpg'), type: 'jpeg', fullPage: true });
  await page.getByTestId('lobby-bot').click();
  await page.getByTestId('lobby-play-short').click();
  await expect(page.getByTestId('roll-normal')).toBeEnabled();
  expect(starts).toBe(1);
  const rolled = page.waitForResponse((response) => response.request().method() === 'POST' &&
    /\/api\/demo\/matches\/[^/]+\/commands$/.test(response.url()));
  await page.getByTestId('roll-normal').click();
  const rollResponse = await rolled;
  expect(rollResponse.ok()).toBe(true);
  expect(await rollResponse.json()).toMatchObject({ ok: true });
  await expect(page.getByTestId('current-turn')).toHaveAttribute('data-turn-number', '3');
  await expect(page.getByTestId('roll-normal')).toBeEnabled();
  await page.getByRole('link', { name: /sảnh/i }).click();
  await expect(page).toHaveURL(/\/\?view=modes$/);
  await expect(page.getByTestId('lobby-mode-screen')).toBeVisible();
  await page.getByTestId('nav-profile').click();
  await page.getByTestId('auth-logout').click();
  await expect(login).toBeEnabled();
  await page.reload();
  await expect(lobby).toBeVisible();
  await expect(page.getByTestId('wallet-gold')).toHaveCount(0);
});
