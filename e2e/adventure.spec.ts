import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('registers, resumes Adventure, finishes a stage and keeps paid cosmetics locked', async ({ page }) => {
  test.setTimeout(120_000);
  const email = `${randomUUID()}@adventure.test`;
  const password = 'Dice-Rush-test-2026!';
  await page.goto('/');
  await page.getByTestId('auth-register-tab').click();
  await page.getByTestId('auth-name').fill('Tay đua thử nghiệm');
  await page.getByTestId('auth-email').fill(email);
  await page.getByTestId('auth-password').fill(password);
  const registered = page.waitForResponse((response) => response.url().endsWith('/api/v1/auth/register'));
  await page.getByTestId('auth-submit').click();
  expect((await registered).ok()).toBe(true);
  await expect(page.getByTestId('auth-login-tab')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('auth-email').fill(email);
  await page.getByTestId('auth-password').fill(password);
  await page.getByTestId('auth-submit').click();

  await page.getByTestId('nav-adventure').click();
  await page.getByTestId('adventure-stage-green-1').click();
  await page.getByTestId('adventure-start').click();
  await expect(page.getByTestId('roll-normal')).toBeEnabled();

  await page.reload();
  await page.getByTestId('nav-adventure').click();
  await page.getByTestId('adventure-resume').click();
  await expect(page.getByTestId('roll-double')).toBeEnabled();
  await page.getByTestId('roll-double').click();

  const result = page.getByTestId('adventure-result');
  const next = page.locator('[data-testid^="path-choice-"]:enabled, [data-testid="roll-normal"]:enabled, [data-testid="adventure-result"]').first();
  for (let action = 0; action < 40; action++) {
    await expect(next).toBeVisible();
    if (await next.getAttribute('data-testid') === 'adventure-result') break;
    await next.click();
  }
  await expect(result).toHaveAttribute('data-stars', /^[1-3]$/);
  await expect(result).toHaveAttribute('data-gold', '30');
  await expect(result).toHaveAttribute('data-xp', '20');
  const earnedStars = await result.getAttribute('data-stars');
  await page.getByTestId('adventure-back').click();
  await page.reload();
  await page.getByTestId('nav-adventure').click();
  await expect(page.getByTestId('adventure-stage-green-1')).toHaveAttribute('data-stars', earnedStars!);
  await expect(page.getByTestId('adventure-stage-green-2')).toHaveAttribute('data-unlocked', 'true');

  await page.getByTestId('nav-collection').click();
  await expect(page.getByTestId('cosmetic-equip-pawn-ember')).toBeDisabled();
  await page.getByTestId('nav-adventure').click();
  await page.getByTestId('adventure-stage-green-2').click();
  await page.getByTestId('adventure-start').click();
  await expect(page.getByTestId('pawn-player')).toHaveAttribute('data-pawn-skin', 'pawn-classic');
  await page.getByTestId('adventure-leave').click();
  await page.getByTestId('adventure-abandon').click();
  await page.getByTestId('adventure-abandon-confirm').click();
  await expect(page.getByTestId('nav-adventure')).toBeVisible();
  await expect(page.getByTestId('wallet-energy')).toHaveAttribute('data-value', '8');
});
