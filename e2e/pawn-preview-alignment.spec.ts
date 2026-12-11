import { expect, test, type Locator } from '@playwright/test';
import { signIn } from './signed-race';

async function pawnPixels(stage: Locator, path?: string) {
  const png = await stage.screenshot({ path, scale: 'css' });
  return stage.evaluate(async (node, encoded) => {
    const screenshot = new Image();
    screenshot.src = 'data:image/png;base64,' + encoded;
    await screenshot.decode();
    const { width, height } = screenshot;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(screenshot, 0, 0);
    const pixels = ctx.getImageData(0, 0, width, height).data;
    let hits = 0, sumX = 0, bottom = 0;
    // The comet pawn is bright lavender; exclude the dark background and low tile badge.
    for (let y = Math.ceil(height * .17); y < height * .74; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = (y * width + x) * 4;
        const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
        if (r >= 105 && b >= 150 && b - g > 20 && r - g > 5) {
          hits++;
          sumX += x;
          bottom = y;
        }
      }
    }
    const bounds = node.getBoundingClientRect();
    const tile = node.querySelector('.pawn-demo-platform')!.getBoundingClientRect();
    return {
      hits,
      xOffset: sumX / hits - (tile.left + tile.width / 2 - bounds.left),
      yOffset: bottom - (tile.top + tile.height / 2 - bounds.top),
    };
  }, png.toString('base64'));
}

test('Comet pawn stays centered on the preview tile when turned, replayed or resized', async ({ page }, info) => {
  await page.setViewportSize({ width: 1904, height: 927 });
  await signIn(page);
  await page.goto('/?view=modes&panel=shop&item=pawn-comet');
  const stage = page.getByTestId('pawn-preview-stage');
  await expect(stage.locator('canvas')).toBeVisible();
  const check = async (label: string) => {
    // The shop opens in a dialog, so let its entry motion and canvas resize settle first.
    await expect.poll(async () => {
      const bounds = (await stage.boundingBox())!;
      const canvas = (await stage.locator('canvas').boundingBox())!;
      return Math.abs(canvas.width - bounds.width);
    }).toBeLessThan(2);
    const actual = await pawnPixels(stage, info.outputPath(label + '.png'));
    expect(actual.hits).toBeGreaterThan(100);
    expect(Math.abs(actual.xOffset)).toBeLessThan(20);
    expect(Math.abs(actual.yOffset)).toBeLessThan(16);
  };
  await check('center-front');
  await page.getByRole('button', { name: 'Xoay mẫu' }).click();
  await check('center-turned');
  await page.getByTestId('pawn-demo-mystery').click();
  await expect(stage.locator('[data-pawn-impact="comet"]')).toBeAttached();
  await expect.poll(() => stage.locator('.pawn-demo-model').evaluate((node) => node.getAnimations().length)).toBe(0);
  await stage.locator('.pawn-demo-anchor').evaluate((node) => {
    for (const anim of node.getAnimations({ subtree: true })) anim.finish();
  });
  await check('center-after-landing');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => {
    const result = await pawnPixels(stage);
    return result.hits > 100 && Math.abs(result.xOffset) < 20 && Math.abs(result.yOffset) < 16;
  }).toBe(true);
  await check('center-mobile');
});
