import { expect, test } from '@playwright/test';
import { signIn } from './signed-race';

test('settings follow the player from the main hub to Adventure, outside the entry screen', async ({ page }, info) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await page.addInitScript(() => {
    const debug = window as Window & { synthesizedNotes: number };
    debug.synthesizedNotes = 0;
    if (!window.AudioContext) return;
    const create = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function () {
      const oscillator = create.call(this);
      const start = oscillator.start.bind(oscillator);
      oscillator.start = (when) => { debug.synthesizedNotes++; start(when); };
      return oscillator;
    };
  });
  const notes = () => page.evaluate(() => (window as Window & { synthesizedNotes: number }).synthesizedNotes);
  await signIn(page);
  await page.goto('/');

  const play = page.getByTestId('lobby-mode-open');
  const trigger = page.getByTestId('effect-settings-open');
  const panel = page.getByRole('dialog', { name: 'Cài đặt hiệu ứng' });
  const medium = panel.getByRole('radio', { name: 'Trung', exact: true });
  const low = panel.getByRole('radio', { name: 'Thấp', exact: true });
  const sound = panel.getByRole('switch', { name: 'Âm thanh trong trận' });
  const board = page.locator('.board-render');

  await expect(play).toBeVisible();
  await expect(trigger).toHaveCount(0);
  await play.click();
  await expect(page.getByTestId('lobby-mode-screen')).toBeVisible();
  await expect(trigger).toHaveCount(1);
  await expect(trigger).toBeInViewport({ ratio: 1 });
  await trigger.click();
  await expect(panel).toBeInViewport({ ratio: 1 });
  await expect(panel.getByRole('radio', { name: 'Cao', exact: true })).toBeChecked();
  await expect(sound).toHaveAttribute('aria-checked', 'false');
  expect(await notes()).toBe(0);

  await panel.getByRole('button', { name: 'Nghe thử' }).click();
  await expect(panel.getByRole('status')).toHaveText('Đã phát âm thanh mẫu.');
  await expect.poll(notes).toBeGreaterThan(0);
  await expect(sound).toHaveAttribute('aria-checked', 'false');
  await medium.check();
  await expect(board).toHaveAttribute('data-effect-quality', 'medium');
  await sound.click();
  await expect(sound).toHaveAttribute('aria-checked', 'true');
  await page.screenshot({ path: info.outputPath('effect-settings-hub.jpg'), type: 'jpeg', animations: 'disabled' });
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(trigger).toBeFocused();

  await page.getByTestId('lobby-adventure').click();
  await expect(page).toHaveURL(/\/adventure$/);
  await expect(trigger).toHaveCount(1);
  await expect(trigger).toBeInViewport({ ratio: 1 });
  await trigger.click();
  await expect(medium).toBeChecked();
  await expect(sound).toHaveAttribute('aria-checked', 'true');
  await low.check();
  await expect(board).toHaveAttribute('data-effect-quality', 'low');
  await expect(board.locator('.board-atmosphere')).toHaveCount(0);

  await page.reload();
  await expect(trigger).toBeVisible();
  await trigger.click();
  await expect(low).toBeChecked();
  await expect(sound).toHaveAttribute('aria-checked', 'true');
  await panel.getByRole('button', { name: 'Đóng cài đặt' }).click();
  await page.getByTestId('adventure-home').click();
  await expect(page.getByTestId('lobby-mode-screen')).toBeVisible();
  await expect(trigger).toHaveCount(1);
  await page.getByTestId('lobby-mode-back').click();
  await expect(play).toBeVisible();
  await expect(trigger).toHaveCount(0);
});
