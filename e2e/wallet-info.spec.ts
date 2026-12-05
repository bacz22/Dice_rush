import { expect, test } from '@playwright/test';
import { signIn } from './signed-race';

test('wallet buttons explain each resource and dismiss without leaving the lobby', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto('/');
  const gold = page.getByTestId('wallet-gold');
  const energy = page.getByTestId('wallet-energy');
  const pane = page.getByTestId('wallet-info');
  await gold.click();
  await expect(pane.getByRole('heading', { name: 'Vàng' })).toBeVisible();
  await expect(pane).toContainText('mua skin');
  await expect(gold).toHaveAttribute('aria-expanded', 'true');
  await energy.click();
  await expect(pane.getByRole('heading', { name: 'Năng lượng' })).toBeVisible();
  await expect(pane).toContainText('Năng lượng đã đầy');
  await expect(pane).toContainText('20 phút');
  await expect(pane.getByRole('timer')).toHaveCount(0);
  const width = (await pane.boundingBox())!;
  expect(width.x).toBeGreaterThanOrEqual(0);
  expect(width.x + width.width).toBeLessThanOrEqual(390);
  await page.screenshot({ path: info.outputPath('wallet-mobile.jpg'), type: 'jpeg' });
  await page.keyboard.press('Escape');
  await expect(pane).toHaveCount(0);
  await expect(energy).toBeFocused();
  await energy.click();
  await page.mouse.click(10, 420);
  await expect(pane).toHaveCount(0);
  await page.getByTestId('nav-shop').click();
  await expect(page.getByRole('heading', { name: 'Cửa hàng', exact: true })).toBeVisible();
});

test('energy timer counts down to the wallet refresh and shows the restored energy', async ({ page }, info) => {
  await signIn(page);
  await page.clock.install();
  let next: number | undefined;
  await page.route('**/api/v1/wallet', async (route) => {
    const now = await page.evaluate(() => Date.now());
    next ??= now + 12000;
    const pending = now < next;
    await route.fulfill({ json: { gold: 120, energy: pending ? 9 : 10, energyCap: 10, nextEnergyAt: pending ? next : null } });
  });
  await page.goto('/adventure?view=shop');
  const energy = page.getByTestId('wallet-energy');
  await expect(energy).toHaveAttribute('data-value', '9');
  await energy.click();
  const counter = page.getByTestId('energy-countdown');
  await expect(counter).toHaveText(/^00:(?:0[7-9]|1[0-2])$/);
  const before = await counter.innerText();
  await page.clock.fastForward(2000);
  await expect(counter).not.toHaveText(before);
  await page.screenshot({ path: info.outputPath('wallet-countdown.jpg'), type: 'jpeg' });
  await page.clock.fastForward(12000);
  await expect(energy).toHaveAttribute('data-value', '10');
  await expect(page.getByTestId('wallet-info')).toContainText('Năng lượng đã đầy');
});
