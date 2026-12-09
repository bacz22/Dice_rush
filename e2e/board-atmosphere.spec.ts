import { expect, test } from '@playwright/test';
import { signIn } from './signed-race';

test('skin samples show different animated effects, anchored to the volcano where applicable', async ({ page }, info) => {
  await signIn(page);
  await page.goto('/adventure?view=shop');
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

test('race effect quality controls decorative density without blocking rolls', async ({ page }) => {
  await signIn(page);
  await page.goto('/play?course=standard');
  const layer = page.locator('[data-atmosphere="fireflies"]');
  await expect(layer.locator('i').first()).toHaveCSS('animation-name', 'atmo-rise');
  await expect(layer.locator('[data-atmo-accent="sunbeams"] span').first()).toHaveCSS('animation-name', 'atmo-sunbeam');
  const particles = layer.locator('.atmo-particle');
  const highCount = await particles.count();
  const settings = page.getByTestId('effect-settings-open');
  const panel = page.getByRole('dialog', { name: 'Cài đặt hiệu ứng' });
  const quality = panel.getByRole('slider', { name: 'Đồ họa', exact: true });
  await settings.click();
  await expect(quality).toHaveAttribute('aria-valuetext', 'Cao');
  await quality.press('ArrowLeft');
  await expect(quality).toHaveAttribute('aria-valuetext', 'Trung');
  await expect.poll(() => particles.count()).toBeLessThan(highCount);
  expect(await particles.count()).toBeGreaterThan(0);
  await quality.press('Home');
  await expect(layer).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('roll-normal')).toBeEnabled();
  await expect(layer).toHaveCount(0);
  await settings.click();
  await expect(quality).toHaveAttribute('aria-valuetext', 'Thấp');
  await quality.press('End');
  await panel.getByRole('button', { name: 'Đóng cài đặt' }).click();
  await expect(layer).toBeVisible();
  const command = page.waitForResponse((response) => response.request().method() === 'POST' &&
    /\/api\/demo\/matches\/[^/]+\/commands$/.test(new URL(response.url()).pathname));
  await page.getByTestId('roll-normal').click();
  expect(await (await command).json()).toMatchObject({ ok: true });
});
