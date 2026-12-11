// TESTER: admin console browser flow (AC-ADM-06, AC-ADM-07). Needs ADMIN_EMAIL, ADMIN_PASSWORD_HASH on the server
// and DICE_RUSH_TEST_ADMIN_PASSWORD (the plain test password) in this process.
import { expect, test, type Page } from '@playwright/test';

const email = process.env.ADMIN_EMAIL ?? '';
const password = process.env.DICE_RUSH_TEST_ADMIN_PASSWORD ?? '';

test.skip(!email || !password, 'admin credentials not configured for this run');

function track(page: Page) {
  const urls: string[] = [];
  page.on('request', (request) => urls.push(request.url()));
  return urls;
}

async function signIn(page: Page) {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Mật khẩu').fill(password);
  await page.getByRole('button', { name: /Đăng nhập/ }).click();
  await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
}

test('AC-ADM-07: player routes never fetch admin code; /admin does', async ({ page }) => {
  const urls = track(page);
  for (const path of ['/', '/pve', '/pvp']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
  }
  expect(urls.filter((url) => /\/src\/admin\/|\/api\/admin\//.test(new URL(url).pathname))).toEqual([]);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: /Dice\s*Rush.*Quản trị/ })).toBeVisible();
  expect(urls.some((url) => /\/src\/admin\/AdminApp/.test(url))).toBe(true);
});

test('AC-ADM-06: login, reload keeps session, logout and expiry show the login screen without old data', async ({ page }) => {
  await page.goto('/admin');
  await signIn(page);
  await page.getByRole('button', { name: 'Audit log' }).click();
  await expect(page.getByRole('cell', { name: 'ADMIN_LOGIN' }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();

  await page.getByRole('button', { name: 'Đăng xuất' }).click();
  await expect(page.getByLabel('Mật khẩu')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'ADMIN_LOGIN' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel('Mật khẩu')).toBeVisible();

  // Locally expired session (over 8 hours).
  await signIn(page);
  await page.evaluate(() => {
    const key = 'dice_rush_admin_session';
    const session = JSON.parse(sessionStorage.getItem(key)!);
    sessionStorage.setItem(key, JSON.stringify({ ...session, expiresAt: new Date(Date.now() - 1000).toISOString() }));
  });
  await page.reload();
  await expect(page.getByLabel('Mật khẩu')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Đăng xuất' })).toHaveCount(0);

  // Server-side rejected token (revoked/unknown) with a future local expiry.
  await signIn(page);
  await page.evaluate(() => {
    const key = 'dice_rush_admin_session';
    const session = JSON.parse(sessionStorage.getItem(key)!);
    sessionStorage.setItem(key, JSON.stringify({ ...session, token: 'A'.repeat(43) }));
  });
  await page.reload();
  await expect(page.getByLabel('Mật khẩu')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Đăng xuất' })).toHaveCount(0);
});
