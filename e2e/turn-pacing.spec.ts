import { expect, test } from '@playwright/test';
import { signedRace } from './signed-race';

test('the bot throw waits for the human pawn, and the next roll waits for the bot pawn', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type: string, ...rest: unknown[]) {
      return type.includes('webgl') ? null : Reflect.apply(original, this, [type, ...rest]);
    } as typeof original;
    Object.assign(window, { rollStarts: [] });
    const seen = new Set<Element>();
    new MutationObserver(() => {
      const die = document.querySelector('[data-testid="dice-drop"][data-phase="drop"]');
      if (!die || seen.has(die)) return;
      seen.add(die);
      const id = die.getAttribute('data-roll-player');
      const pawn = document.querySelector('[data-flat-pawn="player"]');
      (window as Window & { rollStarts?: { id: string | null; playerMoving: boolean }[] }).rollStarts!.push({
        id, playerMoving: Boolean(pawn?.getAnimations().some((animation) => animation.playState === 'running')),
      });
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-phase'] });
  });
  await signedRace(page, 'standard');
  const pawn = page.locator('[data-flat-pawn="player"]');
  const bot = page.locator('[data-flat-pawn="bot"]');
  const die = page.getByTestId('dice-drop');
  const roll = page.getByTestId('roll-normal');
  await expect(pawn).toBeVisible();
  await page.getByTestId('roll-double').click();
  const branch = page.getByTestId('path-choice-e3');
  await expect(branch).toBeDisabled();
  await expect(branch).toBeEnabled();
  await branch.click();
  await expect.poll(() => pawn.evaluate((token) =>
    token.getAnimations()[0]?.effect?.getTiming().duration ?? 0)).toBe(2400);
  await expect(die).toHaveAttribute('data-roll-player', 'bot');
  const observed = await page.evaluate(() => (window as Window & { rollStarts?: unknown }).rollStarts);
  expect(observed).toEqual([{ id: 'player', playerMoving: false }, { id: 'bot', playerMoving: false }]);
  await expect(die).toHaveAttribute('data-phase', 'result');
  expect(await bot.evaluate((token) => token.getAnimations().some((a) => a.playState === 'running'))).toBe(true);
  await expect(roll).toBeDisabled();
  await expect(page.getByTestId('current-turn')).toHaveAttribute('data-turn-pace', 'settling');
  await expect(roll).toBeEnabled();
  expect(await bot.evaluate((token) => token.getAnimations().some((a) => a.playState === 'running'))).toBe(false);
});
