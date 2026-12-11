import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('map skins have distinct previews in the Gold shop; the forest starter is not for sale', async ({ page }, info) => {
  const credentials = { email: `${randomUUID()}@maps.test`, password: 'Theme-Racer-2026!', displayName: 'Tay đua mới' };
  expect((await page.request.post('/api/v1/auth/register', { data: credentials })).ok()).toBeTruthy();
  expect((await page.request.post('/api/v1/auth/login', { data: credentials })).ok()).toBeTruthy();
  await page.goto('/?view=modes&panel=shop');
  const images: Buffer[] = [];
  for (const [id, theme] of [['board-sandstone','canyon'],['board-frost','frost'],['board-ember','ember']]) {
    await page.getByTestId(`shop-item-${id}`).click();
    const card = page.getByTestId('map-skin-preview');
    await expect(card).toHaveAttribute('data-skin-theme', theme);
    await expect(card.locator('canvas')).toBeVisible();
    const screenshot = await card.screenshot({ path: info.outputPath(`skin-${theme}.png`) });
    expect(images.some((previous) => previous.equals(screenshot))).toBe(false);
    images.push(screenshot);
  }
  await expect(page.getByTestId('shop-item-board-classic')).toHaveCount(0);
  await page.getByRole('dialog', { name: 'Cửa hàng' }).getByRole('button', { name: 'Túi đồ', exact: true }).click();
  const inventory = page.getByRole('dialog', { name: 'Túi đồ' });
  await inventory.getByRole('button', { name: 'Skin bản đồ', exact: true }).click();
  await expect(inventory.getByTestId('cosmetic-equip-board-classic')).toHaveText('Đã trang bị');
  await expect(inventory.getByTestId('cosmetic-equip-board-frost')).toBeDisabled();
  await inventory.getByRole('button', { name: /Vương Quốc Băng/ }).click();
  await expect(inventory.getByTestId('map-skin-preview')).toHaveAttribute('data-skin-theme', 'frost');
  await inventory.getByRole('button', { name: 'Xem gần' }).click();
  await expect(inventory.locator('.cosmetic-map-stage .board-render')).toHaveAttribute('data-camera-zoom', '145');
  await inventory.getByRole('link', { name: /Xem trong Cửa hàng/ }).click();
  await expect(page.getByTestId('shop-item-board-frost')).toHaveAttribute('aria-pressed', 'true');
});
