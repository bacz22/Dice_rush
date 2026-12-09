import { expect, test, type Page } from '@playwright/test';
import type { GameEventBatch } from '../packages/shared-types/src/index';
import { signIn } from './signed-race';

const isJourneyCommand = (url: string) => /^\/api\/v1\/adventure\/journeys\/[^/]+\/commands$/.test(new URL(url).pathname);
const isShopAction = (url: string) => new URL(url).pathname === '/api/v1/shop/actions';

async function openJourney(page: Page) {
  await signIn(page);
  await page.goto('/?view=modes');
  await expect(page.getByTestId('wallet-gold')).toBeVisible();
  const settings = page.getByTestId('effect-settings-open');
  await expect(settings).toBeVisible();
  const lobbySettings = (await settings.boundingBox())!;
  await page.getByTestId('lobby-adventure').click();
  await expect(page).toHaveURL(/\/adventure$/);
  await expect(page.getByTestId('roll-normal')).toBeEnabled();
  return lobbySettings;
}

test('Adventure shows the server-selected branch in a four-sector wheel and spends one die', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  // Exercise the same HUD without depending on WebGL frame pacing for brief animations.
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, options?: unknown) {
      if (type.startsWith('webgl') || type === 'experimental-webgl') return null;
      return Reflect.apply(getContext, this, [type, options]);
    } as typeof getContext;
  });
  const commands: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && isJourneyCommand(request.url())) commands.push(request.postDataJSON().type);
  });
  await openJourney(page);

  const roll = page.getByTestId('roll-normal');
  const dice = page.getByTestId('wallet-dice');
  const course = page.locator('[data-journey-node]');
  const lane = page.getByTestId('journey-roll-visuals');
  const wheel = lane.getByTestId('journey-branch-wheel');
  const laneBox = (await lane.boundingBox())!;
  expect(laneBox.x + laneBox.width).toBeLessThan(1440 / 3);
  expect(laneBox.y + laneBox.height / 2).toBeCloseTo(900 / 2, 0);
  await expect(dice).toHaveAttribute('data-value', '25');
  await expect(course).toHaveAttribute('data-journey-node', 'map1:n0');

  await roll.click();
  await expect(lane.getByTestId('dice-drop-result')).toHaveText('3');
  await expect(course).toHaveAttribute('data-journey-node', 'map1:n3');
  await expect(dice).toHaveAttribute('data-value', '25');
  await expect(roll).toBeEnabled();

  const result = page.waitForResponse((response) => response.ok() && response.request().method() === 'POST' && isJourneyCommand(response.url()));
  await roll.click();
  const { batches } = await (await result).json() as { batches: GameEventBatch[] };
  const events = batches.flatMap(({ events }) => events);
  const fork = events.find((event) => event.type === 'JOURNEY_PATH_RANDOMIZED');
  expect(fork).toMatchObject({ nodeId: 'map1:n3', pathId: 'map1:e3', allowedPathIds: ['map1:e3', 'map1:n3-s0'] });
  await expect(wheel).toHaveAttribute('data-phase', 'spin');
  await expect(wheel).toHaveAttribute('data-sector-count', '4');
  await expect(wheel.locator('.journey-wheel-number')).toHaveText(['1', '2', '1', '2']);
  await expect(wheel).toHaveAttribute('data-path-id', 'map1:e3');
  await expect(roll).toBeDisabled();
  await expect(page.getByTestId(/^path-choice-/)).toHaveCount(0);
  await expect(wheel).toHaveAttribute('data-phase', 'result');
  await expect(wheel.getByRole('status')).toHaveText('Nhánh 1');
  await page.screenshot({ path: info.outputPath('journey-branch-wheel.jpg'), type: 'jpeg' });

  const finalState = batches.at(-1)!.state;
  expect(finalState).toMatchObject({ phase: 'WAITING_ROLL', turnNumber: 3 });
  expect(finalState.players[0].nodeId).not.toBe('map1:n3');
  await expect(course).toHaveAttribute('data-journey-node', finalState.players[0].nodeId);
  await expect(dice).toHaveAttribute('data-value', '24');
  await expect(wheel).toHaveCount(0);
  await expect(roll).toBeEnabled();
  expect(commands).toEqual(['ROLL_DICE', 'ROLL_DICE']);
});

test('compact Adventure controls open settings and ask before granting simulated VIP', async ({ page }, info) => {
  const viewport = { width: 667, height: 375 };
  await page.setViewportSize(viewport);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const shopActions: unknown[] = [];
  const journeyCommands: unknown[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'POST') return;
    if (isShopAction(request.url())) shopActions.push(request.postDataJSON());
    if (isJourneyCommand(request.url())) journeyCommands.push(request.postDataJSON());
  });
  const lobbySettings = await openJourney(page);

  const automatic = page.getByTestId('journey-auto-roll');
  const speed = page.getByTestId('journey-speed');
  const menu = page.getByTestId('race-menu-toggle');
  const course = page.locator('[data-journey-node]');
  const node = await course.getAttribute('data-journey-node');
  const dice = page.getByTestId('wallet-dice');
  await expect(dice).toHaveAttribute('data-value', '25');
  for (const control of [automatic, speed, menu]) await expect(control).toBeInViewport({ ratio: 1 });
  const [autoBox, speedBox, menuBox] = await Promise.all([automatic, speed, menu].map((control) => control.boundingBox()));
  expect(autoBox!.x).toBeGreaterThan(viewport.width / 2);
  expect(menuBox!.x).toBeGreaterThan(speedBox!.x + speedBox!.width);
  expect(speedBox!.x).toBeGreaterThan(autoBox!.x + autoBox!.width);
  expect(menuBox!.y).toBeGreaterThan(viewport.height * 0.75);
  expect([autoBox!.y, speedBox!.y]).toEqual([menuBox!.y, menuBox!.y]);

  const settings = page.getByTestId('effect-settings-open');
  await expect(settings).toBeInViewport({ ratio: 1 });
  const journeySettings = (await settings.boundingBox())!;
  expect(journeySettings.x).toBeCloseTo(lobbySettings.x, 0);
  expect(journeySettings.y).toBeCloseTo(lobbySettings.y, 0);
  await settings.click();
  const effects = page.getByRole('dialog', { name: 'Cài đặt hiệu ứng', exact: true });
  for (const name of ['Đồ họa', 'Nhạc nền', 'Hiệu ứng']) await expect(effects.getByRole('slider', { name, exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('journey-settings-compact.jpg'), type: 'jpeg' });
  await effects.getByRole('button', { name: 'Đóng cài đặt' }).click();
  await expect(settings).toBeFocused();

  const vip = page.getByRole('dialog', { name: 'Nạp VIP', exact: true });
  for (const button of [automatic, speed]) {
    await expect(button).toBeEnabled();
    await expect(button).toHaveAttribute('data-locked', 'true');
    await expect(button).toHaveAttribute('aria-haspopup', 'dialog');
  }
  await page.screenshot({ path: info.outputPath('journey-controls-compact.jpg'), type: 'jpeg' });
  await automatic.click();
  await expect(vip).toBeVisible();
  await expect(vip.getByTestId('shop-offer-vip-demo')).toBeEnabled();
  await vip.getByRole('button', { name: 'Đóng Nạp VIP' }).click();
  await expect(automatic).toBeFocused();
  expect(shopActions).toEqual([]);

  await speed.click();
  await expect(vip).toBeVisible();
  await vip.getByTestId('shop-offer-vip-demo').click();
  const confirm = page.getByTestId('shop-action-confirm');
  await expect(confirm).toBeEnabled();
  expect(shopActions).toEqual([]);
  const redeemed = page.waitForResponse((response) => response.request().method() === 'POST' && isShopAction(response.url()));
  await confirm.click();
  const receipt = await redeemed;
  expect(receipt.ok()).toBe(true);
  expect(await receipt.json()).toMatchObject({ rewards: [{ kind: 'entitlement', productId: 'vip-demo' }] });
  await expect(vip.getByTestId('shop-offer-vip-demo')).toHaveText('Đã sở hữu');
  await vip.getByRole('button', { name: 'Đóng Nạp VIP' }).click();
  await expect(speed).toBeFocused();
  await expect(automatic).toHaveAttribute('aria-pressed', 'false');
  await expect(speed).toHaveAttribute('aria-pressed', 'false');
  await expect(course).toHaveAttribute('data-journey-node', node!);
  await expect(dice).toHaveAttribute('data-value', '25');
  await expect(page).toHaveURL(/\/adventure$/);
  expect(shopActions).toHaveLength(1);
  expect(journeyCommands).toEqual([]);
});
