import { expect, test } from '@playwright/test';
import { signIn } from './signed-race';

test('collection and shop display the real styled cube and rotate it', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto('/adventure?view=collection');
  await page.getByRole('button', { name: 'Xúc xắc', exact: true }).click();
  const preview = page.getByTestId('dice-skin-preview');
  await expect(preview).toBeVisible();
  await expect(preview.locator('.dice-drop-face')).toHaveCount(6);
  await expect(preview.locator('.face-back .lit')).toHaveCount(6);
  await page.getByRole('button', { name: /Xúc xắc Đêm/ }).click();
  await expect(preview).toHaveAccessibleName('Mẫu 3D: Xúc xắc Đêm');
  await expect(preview.locator('.cosmetic-dice-stand')).toHaveCSS('--dice-skin', '#4e3a80');
  await page.getByRole('button', { name: /Xoay xúc xắc/ }).click();
  await expect(preview).toHaveAttribute('data-angle', '122');
  await page.getByRole('link', { name: /Xem trong Cửa hàng/ }).click();
  await expect(page.getByTestId('shop-group-dice')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('shop-item-dice-midnight')).toHaveAttribute('aria-pressed', 'true');
  await expect(preview).toHaveAccessibleName('Mẫu 3D: Xúc xắc Đêm');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
  await page.screenshot({ path: info.outputPath('dice-skin-preview.jpg'), type: 'jpeg', fullPage: true });
});
