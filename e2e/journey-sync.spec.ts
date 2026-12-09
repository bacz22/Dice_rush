import { expect, test, type Page, type Response } from '@playwright/test';
import type { GameCommand, GameEventBatch } from '../packages/shared-types/src/index';
import { signIn } from './signed-race';

const commandPattern = /\/api\/v1\/adventure\/journeys\/[^/]+\/commands$/;
const readPattern = /\/api\/v1\/adventure\/journeys\/[^/]+(?:\/updates)?$/;
const isCommand = (response: Response) => response.request().method() === 'POST' && commandPattern.test(new URL(response.url()).pathname);
const isUpdate = (response: Response) => response.request().method() === 'GET' && new URL(response.url()).pathname.endsWith('/updates')
  && readPattern.test(new URL(response.url()).pathname);
type RollAck = { ok: boolean; requestId: string; version: number; batches: GameEventBatch[] };

async function openJourney(page: Page) {
  await signIn(page);
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, options?: unknown) {
      if (type.startsWith('webgl') || type === 'experimental-webgl') return null;
      return Reflect.apply(getContext, this, [type, options]);
    } as typeof getContext;
  });
  await page.goto('/adventure');
  await expect(page.getByTestId('roll-normal')).toBeEnabled();
}

async function setVisibility(page: Page, state: 'hidden' | 'visible') {
  await page.evaluate((visibilityState) => {
    Object.defineProperties(document, {
      visibilityState: { configurable: true, value: visibilityState },
      hidden: { configurable: true, value: visibilityState === 'hidden' },
    });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
}

test('Journey uses the roll response, polls when idle, and refreshes on return without dropping playback', async ({ page }) => {
  const reads: URL[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (request.method() === 'GET' && readPattern.test(url.pathname) && !commandPattern.test(url.pathname)) reads.push(url);
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const now = Date.now();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now + 60_000);
  await openJourney(page);

  const roll = page.getByTestId('roll-normal');
  const drop = page.getByTestId('dice-drop');
  const course = page.locator('[data-journey-node]');
  await expect(course).toHaveAttribute('data-journey-node', 'map1:n0');
  expect(reads).toEqual([]);

  const firstResponse = page.waitForResponse(isCommand);
  await roll.click();
  const first = await (await firstResponse).json() as RollAck;
  expect(first).toMatchObject({ ok: true, batches: [expect.objectContaining({ events: expect.arrayContaining([
    expect.objectContaining({ type: 'DICE_ROLLED', result: 3 }),
  ]) })] });
  await expect(drop).toHaveAttribute('data-phase', 'drop');
  await page.clock.runFor(800);
  await expect(page.getByTestId('dice-drop-result')).toHaveText('3');
  await page.clock.runFor(4_000);
  await expect(course).toHaveAttribute('data-journey-node', 'map1:n3');
  await expect(roll).toBeEnabled();
  expect(reads).toEqual([]);

  const idleRead = page.waitForResponse(isUpdate);
  await page.clock.runFor(400);
  expect(await (await idleRead).json()).toEqual({ batches: [] });
  expect(reads.map((url) => url.searchParams.get('afterVersion'))).toEqual([String(first.version)]);

  await setVisibility(page, 'hidden');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.clock.runFor(30_000);
  expect(reads).toHaveLength(1);

  const visibleRead = page.waitForResponse(isUpdate);
  await setVisibility(page, 'visible');
  expect(await (await visibleRead).json()).toEqual({ batches: [] });
  expect(reads.map((url) => url.searchParams.get('afterVersion'))).toEqual([String(first.version), String(first.version)]);

  const secondResponse = page.waitForResponse(isCommand);
  await roll.click();
  const second = await (await secondResponse).json() as RollAck;
  expect(second).toMatchObject({ ok: true, version: first.version + 1 });
  await expect(drop).toHaveAttribute('data-phase', 'drop');
  expect(reads).toHaveLength(2);
  const focusRead = page.waitForResponse(isUpdate);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  expect(await (await focusRead).json()).toEqual({ batches: [] });
  expect(reads.map((url) => url.searchParams.get('afterVersion'))).toEqual([String(first.version), String(first.version), String(second.version)]);
  await expect(drop).toHaveAttribute('data-phase', 'drop');
  await expect(roll).toBeDisabled();

  await page.clock.runFor(7_000);
  await expect(course).toHaveAttribute('data-journey-node', second.batches.at(-1)!.state.players[0].nodeId);
  await expect(page.getByTestId('wallet-dice')).toHaveAttribute('data-value', '24');
  await expect(roll).toBeEnabled();
});

test('a lost Journey acknowledgement reconciles promptly and retries the committed roll once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openJourney(page);
  const roll = page.getByTestId('roll-normal');
  const course = page.locator('[data-journey-node]');
  const firstResponse = page.waitForResponse(isCommand);
  await roll.click();
  const first = await (await firstResponse).json() as RollAck;
  await expect(course).toHaveAttribute('data-journey-node', 'map1:n3');
  await expect(roll).toBeEnabled();

  const attempts: GameCommand[] = [];
  let committed: RollAck | undefined;
  await page.route(commandPattern, async (route) => {
    attempts.push(route.request().postDataJSON() as GameCommand);
    if (attempts.length !== 1) return route.continue();
    const response = await route.fetch();
    committed = await response.json() as RollAck;
    await route.abort();
  });
  const reconciled = page.waitForResponse(async (response) => {
    if (!isUpdate(response) || new URL(response.url()).searchParams.get('afterVersion') !== String(first.version)) return false;
    const { batches } = await response.json() as { batches: GameEventBatch[] };
    return batches.some(({ version }) => version === first.version + 1);
  });
  await roll.click();
  await reconciled;
  expect(committed).toMatchObject({ ok: true, requestId: attempts[0].requestId, version: first.version + 1 });
  const end = committed!.batches.at(-1)!.state;
  await expect(course).toHaveAttribute('data-journey-node', end.players[0].nodeId);
  const dice = page.getByTestId('wallet-dice');
  await expect(dice).toHaveAttribute('data-value', '24');

  const retryResponse = page.waitForResponse(isCommand);
  await page.getByRole('button', { name: 'Gửi lại thao tác', exact: true }).click();
  expect(await (await retryResponse).json()).toEqual(committed);
  expect(attempts).toEqual([attempts[0], attempts[0]]);
  await expect(course).toHaveAttribute('data-journey-node', end.players[0].nodeId);
  await expect(page.getByTestId('current-turn')).toHaveAttribute('data-turn-number', '3');
  await expect(dice).toHaveAttribute('data-value', '24');
  await expect(roll).toBeEnabled();
});
