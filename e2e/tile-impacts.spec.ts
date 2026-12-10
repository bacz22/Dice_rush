import { expect, test } from '@playwright/test';
import { signIn, signedRace } from './signed-race';
import { impactStyle } from '../apps/web/src/board-media/tile-impacts';
import type { GameEvent, GameSnapshot } from '../packages/shared-types/src/index';

test('crossing a trap leaves it idle', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 600 });
  await signedRace(page, 'standard');
  const board = page.locator('.board-render');
  await expect(board.locator('canvas')).toBeVisible();
  // A doubled four crosses s1 on the detour and ends at n7.
  const observedTrap = await board.evaluateHandle((root) => {
    const state = { seen: false };
    new MutationObserver((records) => {
      for (const record of records) for (const node of record.addedNodes) {
        if (node instanceof HTMLElement && (node.dataset.tileImpact === 'TRAP' || node.querySelector('[data-tile-impact="TRAP"]'))) {
          state.seen = true;
        }
      }
    }).observe(root, { childList: true, subtree: true });
    return state;
  });
  await page.getByTestId('roll-double').click();
  await page.getByTestId('path-choice-n3-s0').click({ timeout: 8000 });
  await expect(page.getByTestId('pawn-player')).toHaveAttribute('data-node-id', 'n7');
  await expect(page.getByTestId('roll-normal')).toBeEnabled();
  expect(await observedTrap.evaluate(({ seen }) => seen)).toBe(false);
  await observedTrap.dispose();
});

test('a trap starts when the pawn lands on it', async ({ page }, info) => {
  await page.setViewportSize({ width: 960, height: 600 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signedRace(page, 'standard');
  const roll = page.getByTestId('roll-normal');
  const board = page.locator('.board-render');
  const trap = board.locator('[data-tile-impact="TRAP"][data-impact-node="s1"]');
  // Reach s0 before enabling the full landing animation for the next roll.
  await roll.click();
  await page.getByTestId('path-choice-n3-s0').click({ timeout: 8000 });
  await expect(page.getByTestId('pawn-player')).toHaveAttribute('data-node-id', 's0');
  await expect(roll).toBeEnabled();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await roll.click();
  await expect(trap).toHaveCount(0);
  await expect(trap).toBeAttached();
  await expect(trap).toHaveText('Dính bẫy');
  await board.screenshot({ path: info.outputPath('vortex-landing.jpg'), type: 'jpeg' });
  await expect(trap).toHaveCount(0);
});

for (const flat of [false, true]) {
  test(`the ${flat ? '2D' : '3D'} board shows coin impact at the real landing tile`, async ({ page }, info) => {
    // Hold the on-screen coin for the screenshot without changing when it triggers.
    await page.addInitScript((holdAt) => {
      const schedule = window.setTimeout.bind(window);
      window.setTimeout = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) =>
        schedule(handler, timeout === holdAt ? 3000 : timeout, ...args)) as typeof window.setTimeout;
    }, impactStyle.COIN.lifetime + 25);
    if (flat) await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type: string, ...parameters: unknown[]) {
        return type.includes('webgl') ? null : Reflect.apply(original, this, [type, ...parameters]);
      } as typeof original;
    });
    await signedRace(page, 'standard');
    const board = page.locator('.board-render');
    await expect(board.locator(flat ? '.flat-board' : 'canvas')).toBeVisible();
    await page.getByTestId('roll-double').click();
    await page.getByTestId('path-choice-e3').click();
    const impact = board.locator('[data-tile-impact="COIN"][data-impact-node="n8"]');
    // Game state may be ahead of the animation: the on-board popup waits for the actual steps.
    await expect(page.getByTestId('pawn-player')).toHaveAttribute('data-node-id', 'n8');
    await expect(impact).toHaveCount(0);
    await impact.evaluate((element) => {
      for (const animation of element.getAnimations({ subtree: true })) {
        animation.pause();
        animation.currentTime = 580;
      }
    }, undefined, { timeout: 6500 });
    await expect(impact.locator('[data-pawn-impact="classic"]')).toHaveAttribute('data-pawn-impact-kind', 'COIN');
    const title = impact.locator('.tile-impact-title');
    await expect(title).toHaveText('+1 xu');
    await expect(impact.locator('.tile-impact-motes i')).toHaveCount(12);
    await expect(impact.locator('.tile-impact-emblem svg')).toBeVisible();
    await expect(title).toHaveCSS('visibility', 'visible');
    await expect(title).toHaveCSS('opacity', '1');
    const bounds = (await board.boundingBox())!, label = (await title.boundingBox())!;
    expect(label.x).toBeGreaterThan(bounds.x);
    expect(label.y).toBeGreaterThan(bounds.y);
    expect(label.x + label.width).toBeLessThan(bounds.x + bounds.width);
    expect(label.y + label.height).toBeLessThan(bounds.y + bounds.height);
    await board.screenshot({ path: info.outputPath(`coin-${flat ? 'flat' : 'diorama'}.jpg`), type: 'jpeg' });
    await expect(impact).toHaveCount(0);
  });
}

test('reduced-motion players still get the correct boost, trap, mystery and shield labels', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page);
  const created = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/api/demo/matches'));
  await page.goto('/play?course=expedition');
  const { snapshot } = (await (await created).json()) as { snapshot: GameSnapshot };
  await expect(page.locator('.board-render canvas')).toBeVisible();

  let pending: GameEvent[] | undefined, version = snapshot.version;
  await page.route('**/api/demo/matches/*/updates?*', (route) => {
    if (!pending) return route.fulfill({ json: { batches: [] } });
    const events = pending;
    pending = undefined;
    version++;
    return route.fulfill({ json: { batches: [{ protocolVersion: 1, roomId: snapshot.roomId, matchId: snapshot.matchId,
      version, state: { ...snapshot.state, version }, events }] } });
  });

  const nodeId = snapshot.board.startNodeId;
  for (const example of [
    { kind: 'BOOST', text: 'Tăng tốc', events: [{ type: 'TILE_TRIGGERED', tile: 'BOOST', playerId: 'player', nodeId }] },
    { kind: 'TRAP', text: 'Dính bẫy', events: [{ type: 'TILE_TRIGGERED', tile: 'TRAP', playerId: 'player', nodeId }] },
    { kind: 'MYSTERY', text: 'Tiến 1 bước', events: [{ type: 'TILE_TRIGGERED', tile: 'MYSTERY', outcome: 'BOOST_1', playerId: 'player', nodeId }] },
    { kind: 'SHIELD', text: 'Khiên đỡ bẫy', events: [{ type: 'TILE_TRIGGERED', tile: 'TRAP', playerId: 'player', nodeId }, { type: 'PLAYER_PROTECTED', playerId: 'player' }] },
  ] satisfies { kind: string; text: string; events: GameEvent[] }[]) {
    pending = example.events;
    const mark = page.locator(`[data-tile-impact="${example.kind}"]`);
    await expect(mark).toBeAttached();
    await expect(mark.getByText(example.text, { exact: true })).toBeVisible();
    await expect(mark.locator('.tile-impact-motes')).toBeHidden();
    await expect(mark.locator('[data-pawn-impact]')).toBeHidden();
    await expect(mark).toHaveCount(0);
  }
});
