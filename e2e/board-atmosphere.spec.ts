import { expect, test } from '@playwright/test';
import { openRaceMenu } from './race-menu';
import { signIn } from './signed-race';

test('skin samples show different animated effects, anchored to the volcano where applicable', async ({ page }, info) => {
  await signIn(page);
  await page.goto('/adventure?view=shop');
  await page.getByTestId('shop-group-board').click();
  for (const [id, kind, animation, accent] of [
    ['board-sandstone', 'clouds', 'atmo-cloud', 'flock'],
    ['board-frost', 'snow', 'atmo-snow', 'aurora'],
    ['board-ember', 'embers', 'atmo-rise', 'lava-fountain'],
  ]) {
    await page.getByTestId('shop-item-' + id).click();
    const sample = page.getByTestId('map-skin-preview');
    await expect(sample.locator('canvas')).toBeVisible();
    const layer = sample.locator('[data-atmosphere="' + kind + '"]');
    await expect(layer.locator('i').first()).toHaveCSS('animation-name', animation);
    await expect(layer).toHaveCSS('pointer-events', 'none');
    await expect(layer.locator(`[data-atmo-accent="${accent}"]`)).toBeAttached();
    if (kind === 'clouds') {
      await expect(layer.locator('.atmo-cloud-body')).toHaveCount(4);
      await expect(layer.locator('.atmo-bird')).toHaveCount(4);
      const close = page.getByRole('button', { name: 'Xem gần' });
      await close.click();
      await expect(close).toHaveAttribute('aria-pressed', 'true');
    }
    if (kind === 'embers') {
      const plume = page.getByTestId('volcano-plume');
      await expect(plume).toHaveCSS('visibility', 'visible');
      const before = await plume.evaluate((node) => getComputedStyle(node).translate);
      await page.getByRole('button', { name: 'Xem gần' }).click();
      await expect.poll(() => plume.evaluate((node) => getComputedStyle(node).translate)).not.toEqual(before);
      await page.getByRole('button', { name: 'Toàn cảnh' }).click();
      await plume.evaluate((node) => {
        for (const anim of node.getAnimations({ subtree: true })) {
          anim.pause();
          anim.currentTime = 860;
        }
      });
    }
    await sample.screenshot({ path: info.outputPath(kind + '.jpg'), type: 'jpeg' });
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('[data-atmosphere] i').first()).toHaveCSS('animation-name', 'none');
  await expect(page.locator('[data-atmosphere]')).toBeHidden();
});

test('theme effects are cosmetic, do not block rolls, and may be switched off', async ({ page }) => {
  await signIn(page);
  await page.goto('/play?course=standard');
  const layer = page.locator('[data-atmosphere="fireflies"]');
  await expect(layer.locator('i').first()).toHaveCSS('animation-name', 'atmo-rise');
  await expect(layer.locator('[data-atmo-accent="sunbeams"] span').first()).toHaveCSS('animation-name', 'atmo-sunbeam');
  await openRaceMenu(page);
  const toggle = page.getByTestId('board-atmosphere-toggle');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(layer).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('roll-normal')).toBeEnabled();
  await expect(layer).toHaveCount(0);
  await openRaceMenu(page);
  await toggle.click();
  await expect(layer).toBeVisible();
  await page.getByTestId('roll-normal').click();
  await expect(page.getByTestId('dice-drop-result')).toHaveText('4');
});
