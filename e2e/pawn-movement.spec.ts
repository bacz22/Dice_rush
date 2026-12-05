import { raceCamera } from './race-menu';
import { expect, test } from '@playwright/test';
import { signedRace } from './signed-race';

test('a visible board can follow the pawn while the server completes its roll', async ({ page }, info) => {
  await signedRace(page);
  const canvas = page.locator('.board-render canvas');
  await expect(canvas).toBeVisible();
  await raceCamera(page, 'follow');
  const before = await canvas.screenshot();
  await page.getByTestId('roll-normal').click();
  await expect(page.getByTestId('pawn-player')).not.toHaveAttribute('data-node-id', 'n0');
  // The server state moves first, but the board waits until we see the confirmed face.
  await expect(page.getByTestId('dice-drop-result')).toBeAttached();
  await expect.poll(async () => !(await canvas.screenshot({ path: info.outputPath('pawn-during-hop.png') })).equals(before)).toBe(true);
  await expect(page.getByTestId('roll-normal')).toBeEnabled();
});

for (const reduced of [false, true]) {
  test(`2D pawn ${reduced ? 'skips animation for reduced motion' : 'animates each tile after a roll'}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type: string, ...parameters: unknown[]) {
        return type.includes('webgl') ? null : Reflect.apply(original, this, [type, ...parameters]);
      } as typeof original;
    });
    await signedRace(page, 'standard');
    const token = page.locator('[data-flat-pawn="player"]');
    await expect(token).toBeVisible();
    await page.getByTestId('roll-normal').click();
    await expect(page.getByTestId('pawn-player')).not.toHaveAttribute('data-node-id', 'n0');
    if (reduced) {
      expect(await token.evaluate((element) => element.getAnimations().length)).toBe(0);
    } else {
      await expect.poll(() => token.evaluate((element) => element.getAnimations()[0]?.effect?.getTiming().duration ?? 0)).toBeGreaterThanOrEqual(1440);
    }
  });
}
