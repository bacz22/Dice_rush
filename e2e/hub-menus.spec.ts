import { expect, test } from '@playwright/test';
import { signIn } from './signed-race';

const dialogs = [
  ['quests', 'Nhiệm vụ'],
  ['achievements', 'Thành tựu'],
  ['shop', 'Cửa hàng'],
] as const;

const overflow = (page: import('@playwright/test').Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

for (const viewport of [{ width: 1904, height: 927 }, { width: 390, height: 844 }]) {
  test(`Adventure stages, lobby menus and inventory overlay fit at ${viewport.width}px`, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await signIn(page);

    await page.goto('/pve/adventure');
    const stages = page.getByTestId('pve-adventure');
    await expect(stages.getByRole('heading', { name: 'Adventure', exact: true })).toBeVisible();
    await expect(page.locator('.stage-button').first()).toBeVisible();
    await expect(page.locator('.hub-nav')).toHaveCount(0);
    await expect.poll(() => overflow(page)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: info.outputPath('adventure.jpg'), type: 'jpeg' });

    await page.goto('/?view=modes');
    for (const [id, title] of dialogs) {
      const button = page.getByTestId('nav-' + id);
      await expect(button.locator('svg')).toBeVisible();
      await button.click();
      const dialog = page.getByRole('dialog', { name: title, exact: true });
      await expect(dialog).toBeVisible();
      await expect.poll(() => overflow(page)).toBeLessThanOrEqual(1);
      if (id === 'quests' || id === 'achievements') await expect(dialog.locator('.goal-card progress').first()).toBeVisible();
      if (id === 'quests') await page.screenshot({ path: info.outputPath('quests.jpg'), type: 'jpeg' });
      if (id === 'shop') await expect(dialog.getByTestId('shop-group-board')).toBeVisible();
      if (id !== 'shop') {
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
        await expect(button).toBeFocused();
      }
    }
    const bag = page.getByRole('dialog', { name: 'Cửa hàng' }).getByRole('button', { name: 'Túi đồ', exact: true });
    await bag.click();
    const dialog = page.getByRole('dialog', { name: 'Túi đồ' });
    await expect(dialog.getByTestId('cosmetic-equip-pawn-classic')).toBeVisible();
    await expect(dialog.getByTestId('pawn-preview-stage').locator('canvas')).toBeVisible();
    await expect.poll(() => dialog.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId('nav-collection')).toBeFocused();
  });
}
