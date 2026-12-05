import { expect, test } from '@playwright/test';
import { signedRace } from './signed-race';

test('a slow reply does not show a made-up face, and the pawn waits for the reveal', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type: string, ...rest: unknown[]) {
      return type.includes('webgl') ? null : Reflect.apply(original, this, [type, ...rest]);
    } as typeof original;
  });
  await signedRace(page, 'standard');
  const pawn = page.locator('.flat-board [data-flat-pawn="player"]');
  await expect(pawn).toBeVisible();
  const seat = () => pawn.evaluate((element) => element.parentElement!.style.gridColumn + ':' + element.parentElement!.style.gridRow);
  const start = await seat();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/demo/matches/*/commands', async (route) => {
    await gate;
    await route.continue();
  });
  try {
    await page.getByTestId('roll-normal').click();
    const drop = page.getByTestId('dice-drop');
    await expect(drop).toHaveAttribute('data-phase', 'pending');
    await expect(page.getByTestId('dice-drop-result')).toHaveCount(0);
    release();
    await expect(drop).toHaveAttribute('data-phase', 'drop');
    expect(await seat()).toBe(start);
    await expect(page.getByTestId('dice-drop-result')).toHaveAttribute('data-roll-face', '4');
    await expect.poll(seat).not.toBe(start);
  } finally { release(); }
});

test('the cube settles on the authoritative face and doubles only the step count', async ({ page }, info) => {
  await signedRace(page, 'standard');
  await expect(page.locator('.board-render canvas')).toBeVisible();
  await page.getByTestId('roll-double').click();
  const view = page.getByTestId('dice-drop');
  await expect(view).toHaveAttribute('data-phase', 'drop');
  await expect(view.locator('.dice-drop-face')).toHaveCount(6);
  const result = page.getByTestId('dice-drop-result');
  await expect(result).toHaveText('4 × 2 = 8');
  await expect(result).toHaveAttribute('data-roll-total', '8');
  await expect(view.locator('.face-left .lit')).toHaveCount(4);
  await expect.poll(() => view.locator('.dice-drop-cube').evaluate((cube) => {
    const face = cube.querySelector('.face-left')!;
    return new DOMMatrix(getComputedStyle(cube).transform).multiply(new DOMMatrix(getComputedStyle(face).transform)).m33;
  })).toBeGreaterThan(.9);
  await page.locator('.race-stage').screenshot({ path: info.outputPath('dice-double-result.jpg'), type: 'jpeg' });
  await expect(page.getByTestId('path-choice-e3')).toBeEnabled();
});

test('reduced motion presents the result without a falling animation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signedRace(page);
  await expect(page.locator('.board-render canvas')).toBeVisible();
  await page.getByTestId('roll-normal').click();
  await expect(page.getByTestId('dice-drop-result')).toHaveText('4');
  await expect(page.getByTestId('dice-drop').locator('.dice-drop-motion')).toHaveCSS('animation-name', 'none');
});
