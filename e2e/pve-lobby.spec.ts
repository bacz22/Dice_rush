import { randomUUID } from 'node:crypto';
import type { GameSnapshot } from '@dice-rush/shared-types';
import { expect, test, type Request } from '@playwright/test';
import { openRaceMenu } from './race-menu';
import { signIn } from './signed-race';

test('PvE covers the handoff with clouds moving right to left and opens full screen', async ({ page }, info) => {
  const viewport = { width: 1440, height: 900 };
  await page.setViewportSize(viewport);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await signIn(page);

  const prematurePveLoads: string[] = [];
  const observePveLoads = (request: Request) => {
    const path = new URL(request.url()).pathname;
    if (/\/(?:PveLobby\.tsx|pve-(?:solo|chaos)\.webp)$/.test(path)) prematurePveLoads.push(path);
  };
  page.on('request', observePveLoads);
  await page.goto('/?view=modes');
  const pve = page.getByTestId('pve-lobby');
  const island = pve.getByTestId('pve-loadout');
  const islandBoard = island.getByTestId('lobby-preview-board');
  const canvas = island.locator('canvas');
  const readCameraAzimuth = () => canvas.evaluate(async (element: HTMLCanvasElement) => {
    const fiberUrl = performance.getEntriesByType('resource').find(({ name }) =>
      new URL(name).pathname.endsWith('/@react-three_fiber.js'))?.name;
    if (!fiberUrl) return null;
    const { _roots } = await import(fiberUrl);
    const camera = _roots.get(element)?.store.getState().camera;
    if (!camera) return null;
    const axes = camera.matrixWorld.elements;
    return Math.atan2(axes[8], axes[10]);
  });
  const mask = page.getByTestId('pve-cloud-transition');
  const bank = mask.locator('.pve-cloud-bank');
  const pausePhase = (phase: string) => {
    const bank = `.pve-cloud-transition[data-phase="${phase}"] .pve-cloud-bank`;
    return `${bank}, ${bank} *, ${bank}::before { animation-play-state: paused !important; }`;
  };
  const pauseReveal = pausePhase('reveal');
  const pause = await page.addStyleTag({ content: `${pauseReveal}\n${pausePhase('cover')}` });
  const seekCloud = (name: string, fraction: number) => bank.evaluate(async (bank, frame) => {
    const animations = bank.getAnimations({ subtree: true });
    if (!animations.some((item) => item instanceof CSSAnimation && item.animationName === frame.name)) {
      throw new Error(`Missing animation ${frame.name}`);
    }
    await Promise.all(animations.map((animation) => animation.ready));
    for (const animation of animations) {
      const duration = animation.effect?.getComputedTiming().activeDuration;
      if (typeof duration === 'number') animation.currentTime = duration * frame.fraction;
    }
  }, { name, fraction });
  await expect(page.getByTestId('wallet-gold')).toBeVisible();
  expect(prematurePveLoads).toEqual([]);
  page.off('request', observePveLoads);
  await page.getByTestId('lobby-bot').click();
  await expect(mask).toHaveAttribute('data-phase', 'cover');
  await expect(page).toHaveURL(/\/\?view=modes$/);
  await expect(pve).toHaveCount(0);
  expect(await bank.evaluate((element) => element.getBoundingClientRect().left)).toBeGreaterThanOrEqual(viewport.width - 1);
  await seekCloud('pve-cloud-cover', 0.32);
  await page.screenshot({ path: info.outputPath('pve-cloud-cover.jpg'), type: 'jpeg' });
  await seekCloud('pve-cloud-cover', 0.99);
  const coversViewport = await bank.evaluate((element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    return left <= 1 && right >= innerWidth - 1 && top <= 1 && bottom >= innerHeight - 1;
  });
  expect(coversViewport).toBe(true);
  await pause.evaluate((style, css) => { style.textContent = css; }, pauseReveal);
  await expect(page).toHaveURL(/\/pve$/);
  await expect(mask).toHaveAttribute('data-phase', 'reveal');
  await expect(page.getByTestId('game-lobby')).toHaveCount(0);
  await expect(page.locator('canvas:not(.pve-island canvas)')).toHaveCount(0);
  await expect(pve).toHaveJSProperty('inert', true);
  await expect(islandBoard).toHaveCSS('transform', 'none');
  await expect(canvas).toBeVisible();
  await expect.poll(() => canvas.evaluate((element: HTMLCanvasElement) => {
    const board = element.closest<HTMLElement>('.lobby-preview-board')!;
    return Math.max(Math.abs(element.offsetWidth - board.offsetWidth), Math.abs(element.offsetHeight - board.offsetHeight));
  })).toBeLessThanOrEqual(1);
  let openingAzimuth = 0;
  await expect.poll(async () => {
    openingAzimuth = await readCameraAzimuth() ?? 0;
    return openingAzimuth;
  }).toBeCloseTo(Math.atan2(-11.6, -14.8) + .87, 1);
  const horizontalShift = () => bank.evaluate((element) => new DOMMatrix(getComputedStyle(element).transform).m41);
  expect(await horizontalShift()).toBe(0);
  await seekCloud('pve-cloud-reveal', 0.64);
  expect(await horizontalShift()).toBeLessThan(0);
  const tailLanes = await bank.evaluate((bank) =>
    ['right-cap', 'right-front', 'right-base'].map((name) => {
      const puff = bank.querySelector(`[data-puff="${name}"]`);
      if (!puff) throw new Error(`Missing tail cloud ${name}`);
      const transform = new DOMMatrix(getComputedStyle(puff).transform);
      return { y: transform.f, scale: Math.hypot(transform.a, transform.b) };
    }));
  expect(tailLanes[0].y).toBeLessThan(tailLanes[1].y - 8);
  expect(tailLanes[2].y).toBeGreaterThan(tailLanes[1].y + 8);
  expect(tailLanes.every(({ scale }) => scale < 0.98)).toBe(true);
  await page.screenshot({ path: info.outputPath('pve-cloud-reveal.jpg'), type: 'jpeg' });
  await pause.evaluate((style) => style.parentNode?.removeChild(style));
  await expect(pve.getByTestId('pve-back')).toBeFocused();
  await expect(mask).toHaveCount(0);
  const box = (await pve.boundingBox())!;
  expect(box.x).toBeCloseTo(0);
  expect(box.y).toBeCloseTo(0);
  expect(box.width).toBeGreaterThanOrEqual(viewport.width - 1);
  expect(box.height).toBeGreaterThanOrEqual(viewport.height - 1);

  const solo = pve.getByRole('link', { name: 'Solo', exact: true });
  const chaos = pve.getByRole('link', { name: 'Loạn đấu', exact: true });
  await expect(solo).toBeInViewport({ ratio: 1 });
  await expect(chaos).toBeInViewport({ ratio: 1 });
  await expect(solo).toHaveAttribute('href', '/play?mode=solo&from=lobby');
  await expect(chaos).toHaveAttribute('href', '/play?mode=chaos&from=lobby');
  await expect(canvas).toBeVisible();
  await expect(islandBoard).toHaveCSS('transform', 'none');
  await expect.poll(async () => {
    const currentAzimuth = await readCameraAzimuth();
    return currentAzimuth === null ? 0 : openingAzimuth - currentAzimuth;
  }).toBeCloseTo(.87, 1);
  await expect(island.locator('.lobby-island-canvas')).toHaveCSS('animation-name', 'lobby-island-float');
  const [islandBounds, chaosBounds] = await Promise.all([island.boundingBox(), chaos.boundingBox()]);
  expect(islandBounds!.x).toBeGreaterThan(chaosBounds!.x + chaosBounds!.width);
  await page.screenshot({ path: info.outputPath('pve-desktop.jpg'), type: 'jpeg' });
  await page.goBack();
  await expect(page).toHaveURL(/\/\?view=modes$/);
  await expect(page.getByTestId('lobby-bot')).toBeFocused();
  await expect(mask).toHaveCount(0);
});

test('reduced motion opens PvE without clouds; Escape and back return focus', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page);
  await page.addInitScript(() => {
    document.addEventListener('animationstart', (event) => {
      if (event.animationName.startsWith('pve-cloud-')) sessionStorage.setItem('test-pve-motion', 'true');
    });
  });

  await page.goto('/?view=modes');
  const bot = page.getByTestId('lobby-bot');
  const pve = page.getByTestId('pve-lobby');
  await expect(bot).toHaveAttribute('href', '/pve');
  await expect(page.getByTestId('wallet-gold')).toBeVisible();
  await bot.press('Enter');
  await expect(page).toHaveURL(/\/pve$/);
  await expect(pve).toBeVisible();
  await expect(pve.getByTestId('lobby-preview-board')).toHaveCSS('animation-name', 'none');
  await expect(pve.locator('.lobby-island-canvas')).toHaveCSS('animation-name', 'none');
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/\?view=modes$/);
  await expect(bot).toBeFocused();

  await bot.click();
  await pve.getByTestId('pve-back').click();
  await expect(page).toHaveURL(/\/\?view=modes$/);
  await expect(bot).toBeFocused();

  await bot.click();
  await expect(page).toHaveURL(/\/pve$/);
  await expect(pve).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/\?view=modes$/);
  await expect(bot).toBeVisible();
  await expect(page.getByTestId('pve-cloud-transition')).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem('test-pve-motion'))).toBeNull();
});

test('direct PvE preloads the island while waiting for inventory and does not start a race', async ({ page }) => {
  await signIn(page);
  const unexpected: string[] = [];
  let islandRequested = false;
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/LobbyPreviewBoard.tsx')) islandRequested = true;
    if (/\/(?:LobbyPreview|BotGame|GameView|Adventure(?:Hub|Journey))\.tsx$/.test(path)
      || /^\/api\/(?:v1\/adventure|demo\/matches)(?:\/|$)/.test(path)) unexpected.push(path);
  });
  let releaseInventory!: () => void;
  const inventoryReady = new Promise<void>((resolve) => { releaseInventory = resolve; });
  await page.route('**/api/v1/inventory', async (route) => {
    await inventoryReady;
    await route.continue();
  });
  const pve = page.getByTestId('pve-lobby');
  const island = pve.getByTestId('pve-loadout');
  try {
    await page.goto('/pve');
    await expect(pve.getByRole('heading', { name: 'Đấu với máy' })).toBeVisible();
    await expect.poll(() => islandRequested).toBe(true);
    await expect(island.locator('canvas')).toHaveCount(0);
  } finally {
    releaseInventory();
  }
  await expect.poll(() => pve.locator('.pve-mode-card img').evaluateAll((images: HTMLImageElement[]) =>
    images.map((img) => img.naturalWidth > 0))).toEqual([true, true]);
  await expect(island).toHaveAttribute('data-board', 'board-classic');
  await expect(island).toHaveAttribute('data-pawn', 'pawn-classic');
  await expect(island.locator('.board-render')).toHaveAttribute('data-valley-detail', /^(low|medium|high)$/);
  await expect(island.locator('[data-atmo-accent="sunbeams"]')).toBeHidden();
  await expect(page.getByTestId('pve-cloud-transition')).toHaveCount(0);
  await page.reload();
  await expect(pve.getByTestId('pve-mode-chaos')).toBeVisible();
  await expect(page.getByTestId('pve-cloud-transition')).toHaveCount(0);
  await expect(page.getByTestId('game-lobby')).toHaveCount(0);
  await expect(island.locator('canvas')).toBeVisible();
  await expect(page.locator('canvas')).toHaveCount(1);
  expect(unexpected).toEqual([]);
  await pve.getByTestId('pve-back').click();
  await expect(page).toHaveURL(/\/\?view=modes$/);
  await expect(page.getByTestId('lobby-bot')).toBeFocused();
});

test('a guest can sign in on the direct PvE page and keep the same URL', async ({ page }) => {
  const credentials = { email: `${randomUUID()}@pve.test`, password: 'Dice-Rush-PvE-2026!', displayName: 'Tay đua thử PvE' };
  expect((await page.request.post('/api/v1/auth/register', { data: credentials })).ok()).toBeTruthy();
  await page.goto('/pve');
  await expect(page.getByTestId('pve-lobby')).toHaveCount(0);
  await page.getByTestId('auth-email').fill(credentials.email);
  await page.getByTestId('auth-password').fill(credentials.password);
  await page.getByTestId('auth-submit').click();
  await expect(page.getByTestId('pve-lobby').getByRole('heading', { name: 'Đấu với máy' })).toBeVisible();
  await expect(page).toHaveURL(/\/pve$/);
  await expect(page.getByTestId('pve-cloud-transition')).toHaveCount(0);
});

test('PvE updates the equipped island and starts a four-player Chaos race', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page, { gold: 400 });
  const refresh = await page.request.post('/api/v1/auth/refresh');
  expect(refresh.ok()).toBeTruthy();
  const { accessToken } = await refresh.json();
  for (const [itemId, expectedPrice] of [['board-frost', 300], ['pawn-jade', 100]] as const) {
    const purchase = await page.request.post('/api/v1/shop/purchase', {
      headers: { authorization: `Bearer ${accessToken}` },
      data: { requestId: randomUUID(), itemId, expectedPrice },
    });
    expect(purchase.ok()).toBeTruthy();
  }

  const isMatchStart = (request: Request) => request.method() === 'POST' && new URL(request.url()).pathname === '/api/demo/matches';
  let starts = 0;
  page.on('request', (request) => {
    if (isMatchStart(request)) starts++;
  });
  await page.goto('/pve');
  const pve = page.getByTestId('pve-lobby');
  const bagButton = pve.getByRole('button', { name: 'Túi đồ', exact: true });
  const island = pve.getByTestId('pve-loadout');
  await expect(island).toHaveAttribute('data-board', 'board-classic');
  await bagButton.click();
  const bag = page.getByRole('dialog', { name: 'Túi đồ' });
  const pawnEquip = bag.getByTestId('cosmetic-equip-pawn-jade');
  await pawnEquip.click();
  await expect(pawnEquip).toHaveText('Đã trang bị');
  await bag.getByRole('button', { name: 'Skin bản đồ', exact: true }).click();
  const equip = bag.getByTestId('cosmetic-equip-board-frost');
  const chaos = pve.getByTestId('pve-mode-chaos');
  let completeEquip!: () => void;
  const equipMayProceed = new Promise<void>((resolve) => { completeEquip = resolve; });
  await page.route('**/api/v1/inventory/equip', async (route) => {
    await equipMayProceed;
    await route.continue();
  });
  try {
    const equipRequest = page.waitForRequest('**/api/v1/inventory/equip');
    await equip.click();
    expect((await equipRequest).method()).toBe('PATCH');
    await page.keyboard.press('Escape');
    await expect(bag).toHaveCount(0);
    await expect(bagButton).toBeFocused();
    await expect(chaos).toHaveAttribute('aria-disabled', 'true');
    await expect(chaos).not.toHaveAttribute('href', /.+/);
  } finally {
    completeEquip();
  }
  await expect(island).toHaveAttribute('data-board', 'board-frost');
  await expect(island).toHaveAttribute('data-pawn', 'pawn-jade');
  await expect(island.locator('.board-render')).toHaveAttribute('data-camera-framing', 'balanced');
  await expect(island.locator('[data-atmosphere="snow"]')).toBeAttached();
  await expect(island.locator('canvas')).toBeVisible();
  await page.screenshot({ path: info.outputPath('pve-frost-jade.jpg'), type: 'jpeg' });
  expect(starts).toBe(0);

  const created = page.waitForResponse((response) => isMatchStart(response.request()));
  await chaos.click();
  const response = await created;
  expect(response.ok()).toBeTruthy();
  expect(response.request().postDataJSON()).toEqual({ course: 'expedition', mode: 'chaos' });
  const { snapshot } = await response.json() as { snapshot: GameSnapshot };
  expect(snapshot.state.players.map(({ isBot }) => isBot)).toEqual([false, true, true, true]);
  expect(snapshot.cosmeticsByPlayer?.player.board).toBe('board-frost');
  await expect(page.locator('[data-map-theme]')).toHaveAttribute('data-map-theme', 'frost');
  await expect(page.getByTestId('pawn-player')).toHaveAttribute('data-pawn-skin', 'pawn-jade');
  await expect(page.getByTestId('roll-normal')).toBeEnabled();
  await page.getByTestId('roll-normal').click();
  await expect(page.getByTestId('current-turn')).toHaveAttribute('data-turn-number', '5');
  await expect(page.getByTestId('roll-normal')).toBeEnabled();
  expect(starts).toBe(1);

  await openRaceMenu(page);
  const replayed = page.waitForResponse((entry) => isMatchStart(entry.request()));
  await page.getByTestId('restart-match').click();
  const replay = await replayed;
  expect(replay.ok()).toBeTruthy();
  expect(replay.request().postDataJSON()).toEqual({ course: 'expedition', mode: 'chaos' });
  const replaySnapshot = (await replay.json() as { snapshot: GameSnapshot }).snapshot;
  expect(replaySnapshot.matchId).not.toBe(snapshot.matchId);
  expect(replaySnapshot.state.players).toHaveLength(4);
});
