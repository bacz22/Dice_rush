import { expect, test } from '@playwright/test';
import { signIn } from './signed-race';

const portrait = { width: 390, height: 844 };
const landscape = { width: 844, height: 390 };

test.use({ hasTouch: true });

test('the rotate prompt keeps focus while the PvE bag loads', async ({ page }) => {
  await page.setViewportSize(landscape);
  await signIn(page);
  let finishLoading!: () => void;
  const bagMayLoad = new Promise<void>((resolve) => { finishLoading = resolve; });
  await page.route(/\/adventure\/Screens\.tsx(?:\?|$)/, async (route) => {
    await bagMayLoad;
    await route.continue();
  });
  const pve = page.getByTestId('pve-lobby');
  const bag = page.getByRole('dialog', { name: 'Túi đồ', includeHidden: true });
  const close = bag.getByRole('button', { name: 'Đóng Túi đồ', includeHidden: true });
  const prompt = page.getByTestId('rotate-device');
  try {
    await page.goto('/pve');
    await expect(pve.getByTestId('pve-loadout')).toHaveAttribute('data-board', 'board-classic');
    await pve.getByRole('button', { name: 'Túi đồ' }).click();
    await expect(close).toBeFocused();
    await expect(bag.getByRole('status')).toHaveText('Đang tải túi đồ…');
    await page.setViewportSize(portrait);
    await expect(prompt.getByRole('heading')).toBeFocused();
  } finally {
    finishLoading();
  }

  await expect(bag.getByTestId('cosmetic-equip-pawn-classic')).toBeAttached();
  await expect(prompt.getByRole('heading')).toBeFocused();
  await page.setViewportSize(landscape);
  await expect(prompt).toBeHidden();
  await expect(close).toBeFocused();
  await close.click();
  await expect(pve.getByRole('button', { name: 'Túi đồ' })).toBeFocused();
});

test('portrait waits to start a bot race and keeps the same race after rotation', async ({ page }) => {
  await page.setViewportSize(portrait);
  await signIn(page);

  let starts = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/demo/matches') starts++;
  });
  await page.goto('/play?course=standard');
  const prompt = page.getByTestId('rotate-device');
  const roll = page.getByTestId('roll-normal');
  await expect(prompt).toBeVisible();
  await expect(roll).toHaveCount(0);
  expect(starts).toBe(0);

  await page.setViewportSize(landscape);
  await expect(prompt).toBeHidden();
  await expect(roll).toBeEnabled();
  expect(starts).toBe(1);
  await roll.focus();
  await expect(roll).toBeFocused();

  await page.setViewportSize(portrait);
  await expect(prompt).toBeVisible();
  await expect(page.locator('.orientation-game')).toHaveAttribute('inert', '');
  await expect(prompt.getByRole('heading', { name: 'Xoay ngang điện thoại' })).toBeFocused();
  expect(await roll.evaluate((button: HTMLButtonElement) => {
    button.focus();
    return button === document.activeElement;
  })).toBe(false);

  await page.setViewportSize(landscape);
  await expect(prompt).toBeHidden();
  await expect(roll).toBeEnabled();
  await expect(roll).toBeFocused();
  expect(starts).toBe(1);
});

test('phone menu and mode options remain usable on compact landscape screens', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize(portrait);
  await page.goto('/');
  await page.getByRole('button', { name: 'Đăng ký / Đăng nhập' }).click();
  await expect(page.getByTestId('auth-submit')).toBeInViewport();
  await expect(page.getByTestId('rotate-device')).toBeHidden();
  await signIn(page);
  await page.goto('/');
  const prompt = page.getByTestId('rotate-device');
  await expect(prompt).toBeVisible();
  await expect(page.locator('.orientation-game')).toHaveAttribute('inert', '');
  await page.keyboard.press('Escape');
  await expect(prompt).toBeVisible();
  await page.screenshot({ path: info.outputPath('rotate-device.jpg'), type: 'jpeg' });

  const compact = { width: 667, height: 375 };
  await page.setViewportSize(compact);
  const play = page.getByTestId('lobby-mode-open');
  await expect(play).toBeInViewport();
  await play.click();
  await expect(page.getByTestId('lobby-adventure')).toBeInViewport({ ratio: 1 });
  const back = page.getByRole('button', { name: 'Quay lại', exact: true });
  await expect(back).toBeInViewport({ ratio: 1 });
  await expect.poll(async () => {
    const arrow = await back.boundingBox();
    const brand = await page.getByRole('heading', { name: 'Dice Rush' }).boundingBox();
    return Boolean(arrow && brand && arrow.x + arrow.width <= brand.x && Math.abs(arrow.y - brand.y) < 12);
  }).toBe(true);
  await expect.poll(async () => {
    const [bot, multiplayer] = await Promise.all([
      page.getByTestId('lobby-bot').boundingBox(),
      page.getByTestId('lobby-multiplayer').boundingBox(),
    ]);
    return Boolean(bot && multiplayer &&
      Math.abs(bot.y - multiplayer.y) < 2 && multiplayer.x - (bot.x + bot.width) >= 11);
  }).toBe(true);
  await expect(page.getByTestId('lobby-multiplayer')).toBeInViewport();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(compact.width + 1);

  await page.getByTestId('lobby-bot').click();
  await expect(page).toHaveURL(/\/pve$/);
  const pve = page.getByTestId('pve-lobby');
  const solo = pve.getByTestId('pve-mode-solo');
  const chaos = pve.getByTestId('pve-mode-chaos');
  const pveBack = pve.getByTestId('pve-back');
  await expect(solo).toBeInViewport({ ratio: 1 });
  await expect(chaos).toBeInViewport({ ratio: 1 });
  await expect(pveBack).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('pve-cloud-transition')).toBeHidden();
  await expect(pve.getByTestId('pve-loadout').locator('canvas')).toBeVisible();
  await page.screenshot({ path: info.outputPath('pve-landscape.jpg'), type: 'jpeg' });

  await page.setViewportSize(portrait);
  await expect(prompt).toBeVisible();
  const rotateTitle = prompt.getByRole('heading', { name: 'Xoay ngang điện thoại' });
  await expect(rotateTitle).toBeFocused();
  expect(await solo.evaluate((link) => {
    link.focus();
    return link === document.activeElement;
  })).toBe(false);
  await expect(rotateTitle).toBeFocused();

  await page.setViewportSize(compact);
  await expect(prompt).toBeHidden();
  await expect(solo).toBeInViewport({ ratio: 1 });
  await expect(chaos).toBeInViewport({ ratio: 1 });
  await pveBack.click();
  const bot = page.getByTestId('lobby-bot');
  await expect(bot).toBeFocused();

  const beforeTransition = Date.now();
  await page.clock.install({ time: beforeTransition });
  await page.clock.pauseAt(beforeTransition + 60_000);
  const pauseCloud = await page.addStyleTag({ content: '.pve-cloud-bank { animation-play-state: paused !important; }' });
  const cloud = page.getByTestId('pve-cloud-transition');
  await bot.click();
  await expect(cloud).toHaveAttribute('data-phase', 'cover');
  await page.setViewportSize(portrait);
  await expect(rotateTitle).toBeFocused();
  await expect(cloud).toHaveAttribute('data-phase', 'cover');
  await pauseCloud.evaluate((style) => style.remove());
  await expect(page).toHaveURL(/\/pve$/);
  await expect(prompt).toBeVisible();
  await expect(rotateTitle).toBeFocused();

  await page.clock.resume();
  await page.setViewportSize(compact);
  await expect(prompt).toBeHidden();
  await expect(cloud).toHaveCount(0);
  await expect(pveBack).toBeFocused();
});
