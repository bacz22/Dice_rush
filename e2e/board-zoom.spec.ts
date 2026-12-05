import { expect, test } from '@playwright/test';
import { raceCamera } from './race-menu';
import { signedRace } from './signed-race';

test('expedition zoom changes the rendered camera, can pan, and returns to full board', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await signedRace(page);
  const board = page.getByRole('img', { name: 'Bàn đua Dice Rush' });
  const canvas = board.locator('canvas');
  const zoom = page.getByTestId('board-zoom-level');
  await expect(page.locator('[data-board-size]')).toHaveAttribute('data-board-size', '83');
  await expect(canvas).toBeVisible();
  await expect(zoom).toHaveText('100%');
  const full = await canvas.screenshot({ path: info.outputPath('canyon-detail-overview.jpg'), type: 'jpeg' });
  await board.press('Equal');
  await expect(zoom).toHaveText('115%');
  const near = await canvas.screenshot({ type: 'jpeg' });
  expect(near.equals(full)).toBe(false);

  await board.hover();
  const pageY = await page.evaluate(() => window.scrollY);
  await page.mouse.wheel(0, -120);
  await expect(zoom).toHaveText('132%');
  await page.mouse.wheel(0, 120);
  await expect(zoom).toHaveText('115%');
  expect(await page.evaluate(() => window.scrollY)).toBe(pageY);

  const box = (await board.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 66, box.y + box.height / 2 - 40, { steps: 4 });
  await page.mouse.up();
  await expect(board).not.toHaveAttribute('data-camera-pan', '0,0');
  await raceCamera(page, 'overview');
  await expect(board).toHaveAttribute('data-camera-pan', '0,0');
  await expect(zoom).toHaveText('100%');
  for (let i = 0; i < 4; i++) await board.press('-');
  await expect(zoom).toHaveText('70%');
  await expect(page.getByRole('button', { name: /Phóng to bản đồ|Thu nhỏ bản đồ/ })).toHaveCount(0);

  await raceCamera(page, 'follow');
  await expect(zoom).toHaveText('175%');
  await expect(board).toHaveAttribute('data-camera-view', 'follow');
  await canvas.screenshot({ path: info.outputPath('canyon-detail-follow.jpg'), type: 'jpeg' });
  await expect(page.getByTestId('roll-normal')).toBeEnabled();
  expect(errors).toEqual([]);
});

test('phone-width touch controls and two-finger pinch zoom the board, not the page', async ({ browser, browserName, baseURL }) => {
  const page = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  try {
    await signedRace(page);
    await expect(page.getByRole('button', { name: /Phóng to bản đồ|Thu nhỏ bản đồ/ })).toHaveCount(0);
    await expect(page.getByTestId('board-zoom-level')).toHaveText('100%');
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    if (browserName !== 'chromium') return; // The multitouch driver uses Chrome DevTools.
    const board = page.getByRole('img', { name: 'Bàn đua Dice Rush' });
    const zoom = page.getByTestId('board-zoom-level');
    await board.scrollIntoViewIfNeeded();
    const center = (await board.boundingBox())!;
    const x = Math.round(center.x + center.width / 2), y = Math.round(center.y + center.height / 2);
    const viewport = () => page.evaluate(() => ({ scale: window.visualViewport?.scale, y: window.scrollY }));
    const before = await viewport();
    const client = await page.context().newCDPSession(page);
    const pinch = async (type: 'touchStart' | 'touchMove' | 'touchEnd', half = 0) => {
      await client.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] :
        [{ id: 1, x: x - half, y }, { id: 2, x: x + half, y }] });
    };
    await pinch('touchStart', 50);
    await pinch('touchMove', 65);
    await pinch('touchMove', 75);
    await expect(zoom).toHaveText('150%');
    await pinch('touchMove', 40);
    await expect(zoom).toHaveText('80%');
    await pinch('touchEnd');
    expect(await viewport()).toEqual(before);

    await pinch('touchStart', 40);
    await pinch('touchMove', 75);
    await pinch('touchEnd');
    await expect(zoom).toHaveText('150%');
    await raceCamera(page, 'overview');
    await expect(zoom).toHaveText('100%');
  } finally {
    await page.close();
  }
});
