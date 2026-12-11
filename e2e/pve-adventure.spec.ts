import { expect, test } from '@playwright/test';
import { signIn } from './signed-race';

test('the win-2 quest link opens the stage list in the new PvE Adventure screen', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page);
  await page.goto('/?view=modes');
  await page.getByTestId('nav-quests').click();
  const quests = page.getByRole('dialog', { name: 'Nhiệm vụ', exact: true });
  const link = quests.getByRole('link', { name: 'Chơi theo chặng', exact: true });
  await expect(link).toHaveAttribute('href', '/pve/adventure');
  await link.click();
  await expect(page).toHaveURL(/\/pve\/adventure$/);
  await expect(page.getByTestId('pve-adventure')).toBeVisible();
  await expect(page.getByTestId('adventure-stage-list')).toBeVisible();
  await expect(page.getByTestId('adventure-stage-green-1')).toHaveAttribute('data-unlocked', 'true');
  await expect(page.locator('.hub-nav')).toHaveCount(0);
});

test('the PvE lobby opens Adventure stages; back, Escape and browser Back return to PvE', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page);
  await page.goto('/pve');
  const card = page.getByTestId('pve-mode-adventure');
  await expect(card).toHaveAttribute('href', '/pve/adventure');
  await expect(page.getByTestId('pve-mode-solo')).toBeVisible();
  await expect(page.getByTestId('pve-mode-chaos')).toBeVisible();
  await card.click();
  await expect(page).toHaveURL(/\/pve\/adventure$/);
  const screen = page.getByTestId('pve-adventure');
  await expect(screen.getByTestId('wallet-energy')).toHaveAttribute('data-value', '10');
  await expect(page.getByTestId('adventure-start')).toHaveText('Bắt đầu · 1 năng lượng');

  await page.goBack();
  await expect(page).toHaveURL(/\/pve$/);
  await expect(page.getByTestId('pve-lobby')).toBeVisible();
  await page.goForward();
  await expect(screen).toBeVisible();

  await screen.getByTestId('pve-adventure-back').click();
  await expect(page).toHaveURL(/\/pve$/);
  await card.click();
  await expect(screen).toBeVisible();
  await expect(screen.getByTestId('pve-adventure-back')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/pve$/);
  await expect(page.getByTestId('pve-lobby')).toBeVisible();
});

test('a started stage returns to the stage list with Back and can be resumed', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page);
  await page.goto('/pve/adventure');
  await page.getByTestId('adventure-stage-green-1').click();
  await page.getByTestId('adventure-start').click();
  await expect(page.getByTestId('roll-normal')).toBeEnabled();
  await page.goBack();
  await expect(page).toHaveURL(/\/pve\/adventure$/);
  await expect(page.getByTestId('adventure-resume')).toBeVisible();
  await expect(page.getByTestId('wallet-energy')).toHaveAttribute('data-value', '9');
  await page.getByTestId('adventure-resume').click();
  await expect(page.getByTestId('roll-normal')).toBeEnabled();
  await page.getByTestId('adventure-leave').click();
  // Resuming reopens the same stage without spending energy again (D08).
  await expect(page.getByTestId('wallet-energy')).toHaveAttribute('data-value', '9');
  await page.getByTestId('adventure-abandon').click();
  await expect(page.getByText('Năng lượng đã dùng cho chặng này sẽ không được hoàn lại.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('adventure-abandon-confirm')).toHaveCount(0);
  await expect(page).toHaveURL(/\/pve\/adventure$/);

  await page.goto('/adventure?view=map&resume=1');
  await expect(page).toHaveURL(/\/pve\/adventure$/);
  await expect(page.getByTestId('roll-normal')).toBeEnabled();
  await page.getByTestId('adventure-leave').click();
  await expect(page.getByTestId('wallet-energy')).toHaveAttribute('data-value', '9');
});

test('retired dashboard URLs open the matching new screens', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page);
  for (const [from, to, dialog] of [
    ['/adventure?view=quests', /\/\?view=modes&panel=quests$/, 'Nhiệm vụ'],
    ['/adventure?view=achievements', /\/\?view=modes&panel=achievements$/, 'Thành tựu'],
    ['/adventure?view=shop&item=board-ember', /\/\?view=modes&panel=shop&item=board-ember$/, 'Cửa hàng'],
  ] as const) {
    await page.goto(from);
    await expect(page).toHaveURL(to);
    await expect(page.getByRole('dialog', { name: dialog, exact: true })).toBeVisible();
    await expect(page.locator('.hub-nav')).toHaveCount(0);
  }
  await expect(page.getByTestId('shop-item-board-ember')).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/adventure?view=profile');
  await expect(page).toHaveURL(/\/\?view=modes$/);
  await expect(page.getByTestId('lobby-mode-screen')).toBeVisible();
  await page.goto('/somewhere-old');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId('game-lobby')).toBeVisible();
});
