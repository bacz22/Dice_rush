import { expect, test } from '@playwright/test';
import { signedRace } from './signed-race';
import { openRaceMenu, raceCamera } from './race-menu';

for (const viewport of [{ width: 1898, height: 958 }, { width: 390, height: 844 }, { width: 844, height: 390 }]) {
  test('the glass HUD floats above a fullscreen board at ' + viewport.width, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    await signedRace(page);
    const board = page.getByRole('img', { name: 'Bàn đua Dice Rush' });
    await expect(board.locator('canvas')).toBeVisible();
    expect(await board.boundingBox()).toEqual({ x: 0, y: 0, ...viewport });
    const roll = page.getByTestId('roll-normal');
    await expect(roll).toBeEnabled();
    expect((await roll.boundingBox())!.y).toBeGreaterThan(viewport.height - 160);
    const utility = page.locator('.race-utility');
    await expect(utility.getByRole('link', { name: /Sảnh/ })).toBeVisible();
    await expect(page.getByTestId('effect-settings-open')).toBeInViewport({ ratio: 1 });
    expect((await utility.boundingBox())!.x).toBeLessThan(30);
    expect((await utility.boundingBox())!.y).toBeLessThan(30);
    await expect(page.getByRole('button', { name: /Phóng to bản đồ|Thu nhỏ bản đồ/ })).toHaveCount(0);
    await expect(page.locator('.race-dock.glass-panel')).toBeVisible();
    await expect.poll(() => page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]))
      .toEqual([viewport.width, viewport.height]);
    await page.screenshot({ path: info.outputPath('glass-race.jpg'), type: 'jpeg' });
    await raceCamera(page, 'follow');
    await expect(board).toHaveAttribute('data-camera-view', 'follow');
    await openRaceMenu(page);
    await expect(page.getByTestId('restart-match')).toBeVisible();
    await expect(page.getByText('Chú thích ô cờ', { exact: true })).toBeVisible();
    if (viewport.width > 1000 && await page.getByTestId('board-fullscreen').count()) {
      await page.getByTestId('board-fullscreen').click();
      await expect(page.getByTestId('board-fullscreen')).toHaveAttribute('aria-pressed', 'true');
      await expect(roll).toBeVisible();
      await openRaceMenu(page);
      await page.getByTestId('board-fullscreen').click();
      await expect(page.getByTestId('board-fullscreen')).toHaveAttribute('aria-pressed', 'false');
    }
    await roll.click();
    await expect(page.getByTestId('dice-drop-result')).toBeVisible();
    await expect(page.getByTestId('restart-match')).not.toBeVisible();
  });
}
