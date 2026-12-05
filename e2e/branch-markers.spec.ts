import { expect, test } from '@playwright/test';
import { raceCamera } from './race-menu';
import { signedRace } from './signed-race';

for (const flat of [false, true]) {
  test(`branch buttons match the ${flat ? 'narrow 2D' : '3D'} map routes`, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    if (flat) {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.addInitScript(() => {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type: string, ...parameters: unknown[]) {
          return type.includes('webgl') ? null : Reflect.apply(original, this, [type, ...parameters]);
        } as typeof original;
      });
    }
    await signedRace(page, 'standard');
    const board = page.locator('.board-render');
    await expect(board.locator(flat ? '.flat-board' : 'canvas')).toBeVisible();
    const markers = board.locator('[data-branch-marker]');
    await expect(markers).toHaveCount(0);
    await page.getByTestId('roll-double').click();
    await expect(page.getByTestId('path-choice-e3')).toBeEnabled();
    await expect(markers).toHaveCount(2);
    const mapRoutes = await markers.evaluateAll((nodes) => nodes.map((node) => ({
      id: node.getAttribute('data-branch-marker')!,
      number: node.querySelector('text')!.textContent,
      node: node.getAttribute('data-branch-node')!,
      color: getComputedStyle(node.querySelector('.branch-pin')!).fill,
    })));
    expect(new Set(mapRoutes.map(({ node }) => node)).size).toBe(2);
    expect(new Set(mapRoutes.map(({ color }) => color)).size).toBe(2);
    for (const route of mapRoutes) {
      const marker = board.locator(`[data-branch-marker="${route.id}"]`);
      await expect(marker).toHaveCSS('visibility', 'visible');
      const button = page.getByTestId(`path-choice-${route.id}`);
      await expect(button).toHaveAccessibleName(`Nhánh ${route.number}, tới ô ${route.node.replace(/^n-?/i, '')}`);
      await expect(button.locator('.path-number')).toHaveCSS('background-color', route.color);
      if (flat) {
        const pin = await marker.locator('.branch-pin').boundingBox();
        const tile = await board.locator(`[data-board-node="${route.node}"]`).boundingBox();
        expect(pin && tile && Math.abs(pin.x + pin.width / 2 - tile.x - tile.width / 2)).toBeLessThan(2);
        expect(pin && tile && Math.abs(pin.y + pin.height / 2 - tile.y - tile.height / 2)).toBeLessThan(2);
      }
    }
    const firstPin = markers.first().locator('.branch-pin');
    const original = await firstPin.getAttribute('transform');
    await board.press('Equal');
    await expect(firstPin).not.toHaveAttribute('transform', original!);
    await raceCamera(page, 'overview');
    await expect(page.locator('.dice-drop')).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: info.outputPath('branch-map.jpg'), type: 'jpeg' });
    await page.getByTestId('path-choice-e3').click();
    await expect(page.getByTestId('pawn-player')).toHaveAttribute('data-node-id', 'n8');
    await expect(markers).toHaveCount(0);
  });
}
