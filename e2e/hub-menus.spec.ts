import { expect, test } from '@playwright/test';
import { signIn } from './signed-race';

const menus = [
  ['adventure', 'Bản đồ Adventure'],
  ['quests', 'Nhiệm vụ hằng ngày'],
  ['achievements', 'Thành tựu'],
  ['shop', 'Cửa hàng'],
] as const;

for (const viewport of [{ width: 1904, height: 927 }, { width: 390, height: 844 }]) {
  test(`hub menus and inventory overlay fit at ${viewport.width}px`, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    await signIn(page);
    await page.goto('/adventure?view=map');
    for (const [id, title] of menus) {
      const button = page.getByTestId('nav-' + id);
      await expect(button.locator('svg')).toBeVisible();
      await button.click();
      await expect(button).toHaveAttribute('aria-current', 'page');
      const masthead = page.locator(`.hub-menu-title[data-menu-tone="${id}"]`);
      await expect(masthead.getByRole('heading', { name: title, exact: true })).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
      if (id === 'adventure') await expect(page.locator('.stage-button').first()).toBeVisible();
      if (id === 'quests' || id === 'achievements') await expect(page.locator('.goal-card progress').first()).toBeVisible();
      if (id === 'shop') await expect(page.getByTestId('shop-group-board')).toBeVisible();
      if (id === 'adventure' || id === 'quests') await page.screenshot({ path: info.outputPath(id + '.jpg'), type: 'jpeg' });
    }
    const bag = page.getByRole('button', { name: 'Túi đồ', exact: true }).and(page.locator('.shop-collection'));
    await bag.click();
    const dialog = page.getByRole('dialog', { name: 'Túi đồ' });
    await expect(dialog.getByTestId('cosmetic-equip-pawn-classic')).toBeVisible();
    await expect(dialog.getByTestId('pawn-preview-stage').locator('canvas')).toBeVisible();
    await expect(page).toHaveURL(/view=shop/);
    await expect.poll(() => dialog.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(bag).toBeFocused();
  });
}
