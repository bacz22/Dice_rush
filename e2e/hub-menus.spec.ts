import { expect, test } from '@playwright/test';
import { signIn } from './signed-race';

const menus = [
  ['adventure', 'Bản đồ Adventure'],
  ['quests', 'Nhiệm vụ hằng ngày'],
  ['achievements', 'Thành tựu'],
  ['collection', 'Bộ sưu tập'],
  ['shop', 'Cửa hàng'],
] as const;

for (const viewport of [{ width: 1904, height: 927 }, { width: 390, height: 844 }]) {
  test(`all five lobby menus have a themed screen at ${viewport.width}px`, async ({ page }, info) => {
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
      if (id === 'collection') await expect(page.getByTestId('cosmetic-equip-pawn-classic')).toBeVisible();
      if (id === 'shop') await expect(page.getByTestId('shop-group-board')).toBeVisible();
      if (id === 'adventure' || id === 'collection' || id === 'quests') await page.screenshot({ path: info.outputPath(id + '.jpg'), type: 'jpeg' });
    }
  });
}
