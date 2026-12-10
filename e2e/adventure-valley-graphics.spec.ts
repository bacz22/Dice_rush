import { expect, test } from '@playwright/test';
import { signIn } from './signed-race';

test('the first Adventure map keeps the same track across graphics presets', async ({ page }, info) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page);
  await page.goto('/adventure');

  const course = page.locator('.course[data-journey-map="1"]');
  const board = course.locator('.board-render');
  const canvas = board.locator('canvas');
  await expect(canvas).toBeVisible();
  await expect(course).toHaveAttribute('data-map-theme', 'forest');
  await expect(course).toHaveAttribute('data-board-size', '28');
  await expect(course).toHaveAttribute('data-journey-node', 'map1:n0');
  await page.getByTestId('race-menu-toggle').click();
  await page.getByTestId('board-view-overview').click();
  await expect(board).toHaveAttribute('data-camera-view', 'overview');
  await expect(board).toHaveAttribute('data-effect-quality', 'high');
  await expect(board).toHaveAttribute('data-valley-detail', 'high');
  await page.screenshot({ path: info.outputPath('valley-high.jpg'), type: 'jpeg' });

  const terrainGeometry = () => canvas.evaluate(async (element) => {
    const fiberUrl = performance.getEntriesByType('resource').map(({ name }) => name)
      .find((name) => name.includes('/@react-three_fiber.js'));
    if (!fiberUrl) throw new Error('Three Fiber dev module was not loaded');
    const { _roots } = await import(fiberUrl);
    const trail = _roots.get(element)?.store.getState().scene.getObjectByName('board-trail');
    return trail?.geometry.uuid as string | undefined;
  });
  await expect.poll(terrainGeometry).toBeTruthy();
  const originalTerrain = await terrainGeometry();
  await board.press('Equal');
  await expect.poll(async () => Number(await board.getAttribute('data-camera-zoom'))).toBeCloseTo(126.5);
  await board.press('-');
  await expect(board).toHaveAttribute('data-camera-zoom', '110');
  expect(await terrainGeometry()).toBe(originalTerrain);

  await page.getByTestId('effect-settings-open').click();
  const quality = page.getByRole('slider', { name: 'Đồ họa', exact: true });
  await quality.press('ArrowLeft');
  await expect(board).toHaveAttribute('data-effect-quality', 'medium');
  await expect(board).not.toHaveAttribute('data-valley-detail', 'high');
  await expect(canvas).toBeVisible();
  await expect(course).toHaveAttribute('data-journey-node', 'map1:n0');
  await page.keyboard.press('Escape');
  await page.screenshot({ path: info.outputPath('valley-medium.jpg'), type: 'jpeg' });

  await page.getByTestId('effect-settings-open').click();
  await quality.press('ArrowLeft');
  await expect(board).toHaveAttribute('data-effect-quality', 'low');
  await expect(board).not.toHaveAttribute('data-valley-detail', 'high');
  await expect(canvas).toBeVisible();
  await expect(course).toHaveAttribute('data-journey-node', 'map1:n0');
  await page.keyboard.press('Escape');
  await page.screenshot({ path: info.outputPath('valley-low.jpg'), type: 'jpeg' });

  await page.getByTestId('effect-settings-open').click();
  await quality.press('End');
  await expect(board).toHaveAttribute('data-effect-quality', 'high');
  await expect(board).toHaveAttribute('data-valley-detail', 'high');
  await expect(canvas).toBeVisible();
  await page.keyboard.press('Escape');

  await expect(course).toHaveAttribute('data-board-size', '28');
  await expect(course).toHaveAttribute('data-journey-node', 'map1:n0');
  await page.getByTestId('roll-normal').click();
  await expect(course).toHaveAttribute('data-journey-node', 'map1:n3');
  await expect(page.getByTestId('roll-normal')).toBeEnabled();

  await page.setViewportSize({ width: 667, height: 375 });
  await expect(board).toHaveAttribute('data-valley-detail', 'high');
  await expect(canvas).toBeVisible();
  await expect(course).toHaveAttribute('data-journey-node', 'map1:n3');
  await expect(page.getByTestId('roll-normal')).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: info.outputPath('valley-high-landscape.jpg'), type: 'jpeg' });
});

test('the settled lobby animates pawn, trees and water before and after Adventure', async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await signIn(page);
  await page.goto('/?view=modes');

  const board = page.locator('.course[data-journey-map="1"] .board-render');
  const canvas = board.locator('canvas');
  const adventure = page.getByTestId('lobby-adventure');
  await expect(adventure).toBeVisible();
  await expect(board).toHaveAttribute('data-effect-quality', 'high');
  await expect(canvas).toBeVisible();
  await expect(board).not.toHaveCSS('background-image', /valley-morning-bg\.webp/);
  const originalCanvas = await canvas.elementHandle();
  const readScene = await canvas.evaluateHandle(async (element) => {
    const fiberUrl = performance.getEntriesByType('resource').map(({ name }) => name)
      .find((name) => name.includes('/@react-three_fiber.js'));
    if (!fiberUrl) throw new Error('Three Fiber dev module was not loaded');
    const { _roots } = await import(fiberUrl);

    return () => {
      const state = _roots.get(element)?.store.getState();
      const facing = state?.scene.getObjectByName('pawn-player')?.getObjectByName('pawn-facing');
      const stand = state?.scene.getObjectByName('valley-forest-trees')?.children
        .find((child: { isInstancedMesh?: boolean; count?: number }) => child.isInstancedMesh && child.count);
      const ripple = state?.scene.getObjectByName('forest-water-ripples');
      if (!facing || !stand || !ripple?.count) return null;

      const { camera } = state;
      return {
        camera: [...camera.position.toArray(), ...camera.quaternion.toArray(), camera.zoom]
          .map((value) => value.toFixed(5)).join(','),
        heading: facing.rotation.y as number,
        tree: stand.instanceMatrix.array.slice(0, 16).join(',') as string,
        water: ripple.instanceMatrix.array.slice(0, 16).join(',') as string,
      };
    };
  });

  async function checkSettledAmbientMotion() {
    const sample = () => readScene.evaluate((snapshot) => snapshot());
    let lastCamera = '';
    let settledAt = 0;
    await expect.poll(async () => {
      const current = await sample();
      if (!current) return false;
      if (lastCamera !== current.camera) {
        lastCamera = current.camera;
        settledAt = Date.now();
      }
      return Date.now() - settledAt >= 1_000;
    }, { timeout: 20_000 }).toBe(true);

    const initial = await sample();
    if (!initial) throw new Error('Lobby motion objects are missing from the canvas');
    await expect.poll(async () => {
      const current = await sample();
      return {
        cameraSettled: current?.camera === initial.camera,
        pawnTurning: current !== null && Math.abs(current.heading - initial.heading) > .001,
        treesSwaying: current !== null && current.tree !== initial.tree,
        waterMoving: current !== null && current.water !== initial.water,
      };
    }, { timeout: 15_000 }).toEqual({
      cameraSettled: true, pawnTurning: true, treesSwaying: true, waterMoving: true,
    });
  }

  await checkSettledAmbientMotion();
  await adventure.click();
  await expect(page).toHaveURL(/\/adventure$/);
  await expect(page.getByTestId('roll-normal')).toBeEnabled();
  await expect(board).toHaveCSS('background-image', /valley-morning-bg\.webp/);
  expect(await canvas.evaluate((current, original) => current === original, originalCanvas)).toBe(true);

  await page.getByTestId('adventure-home').click();
  await expect(page).toHaveURL(/\/\?view=modes$/);
  await expect(adventure).toBeVisible();
  await expect(board).not.toHaveCSS('background-image', /valley-morning-bg\.webp/);
  expect(await canvas.evaluate((current, original) => current === original, originalCanvas)).toBe(true);
  await checkSettledAmbientMotion();
});
