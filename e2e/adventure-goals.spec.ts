import { expect, test } from '@playwright/test';
import { signIn } from './signed-race';

test('shows the current Adventure stage requirements and live progress above the track', async ({ page }, info) => {
  await signIn(page);
  await page.goto('/adventure?view=map');
  await page.getByTestId('adventure-stage-green-1').click();
  const started = page.waitForResponse((response) => response.url().endsWith('/stages/green-1/start') && response.ok());
  await page.getByTestId('adventure-start').click();
  const { stage } = await (await started).json();
  const goals = page.getByTestId('adventure-goals');
  const toggle = page.getByTestId('adventure-goals-toggle');
  await expect(goals).toBeVisible();
  await expect(page.locator('.race-stage canvas')).toBeVisible();
  await expect(goals.getByRole('listitem')).toHaveCount(3);
  await expect(goals).toContainText('Về đúng ô đích trong ' + stage.maxTurns + ' lượt.');
  await expect(goals).toContainText('tối đa ' + stage.twoStarTurnLimit + ' lượt.');
  await expect(goals).toContainText('ít nhất ' + stage.threeStarMinRunCoins + ' xu.');
  await expect(page.getByTestId('adventure-goal-turn')).toHaveText('Lượt 1/' + stage.maxTurns);
  await expect(page.getByTestId('adventure-goal-coins')).toHaveText('Xu 0/' + stage.threeStarMinRunCoins);

  await page.setViewportSize({ width: 390, height: 844 });
  const before = (await goals.boundingBox())!;
  const roll = page.getByTestId('roll-normal');
  expect(before.y + before.height).toBeLessThan((await roll.boundingBox())!.y);
  await page.screenshot({ path: info.outputPath('adventure-goals.jpg'), type: 'jpeg' });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(goals.getByRole('list')).toHaveCount(0);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await roll.click();
  await expect(page.getByTestId('adventure-goal-turn')).toHaveText('Lượt 2/' + stage.maxTurns);
  await page.getByTestId('adventure-leave').click();
  await page.getByTestId('adventure-resume').click();
  await expect(page.getByTestId('adventure-goal-turn')).toHaveText('Lượt 2/' + stage.maxTurns);
});
