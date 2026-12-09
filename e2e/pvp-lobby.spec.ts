import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { signIn } from './signed-race';

test('fire covers the lobby and the crossed flags appear before the transition reveals PvP', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await signIn(page);
  let releaseDuoArtwork: () => void = () => {};
  const artworkReady = new Promise<void>((resolve) => { releaseDuoArtwork = resolve; });
  await page.route('**/pvp-duo.webp', async (route) => {
    await artworkReady;
    await route.continue();
  });

  await page.goto('/?view=modes');
  const pausePhase = (phase: string) => {
    const scope = `.pvp-fire-transition[data-phase="${phase}"]`;
    return `${scope} *, ${scope} *::before, ${scope} *::after { animation-play-state: paused !important; }`;
  };
  const pause = await page.addStyleTag({ content: ['cover', 'flags', 'reveal'].map(pausePhase).join('\n') });
  await expect(page.getByTestId('wallet-gold')).toBeVisible();
  await page.getByTestId('lobby-multiplayer').click();
  const lobby = page.getByTestId('pvp-lobby');
  const overlay = page.getByTestId('pvp-fire-transition');
  const fire = overlay.locator('.pvp-fire-sheet');
  const flags = page.getByTestId('pvp-crossed-flags');
  const poles = flags.locator('.pvp-flag');
  const seekFire = (name: string, fraction: number) => overlay.evaluate(async (element, frame) => {
    const animations = element.getAnimations({ subtree: true });
    const phase = animations.find((item) => item instanceof CSSAnimation && item.animationName === frame.name);
    const duration = phase?.effect?.getComputedTiming().activeDuration;
    if (typeof duration !== 'number') throw new Error(`Missing timed animation ${frame.name}`);
    await Promise.all(animations.map((animation) => animation.ready));
    const elapsed = duration * frame.fraction;
    for (const animation of animations) animation.currentTime = elapsed;
  }, { name, fraction });
  await expect(overlay).toHaveAttribute('data-phase', 'cover');
  await expect(flags).toHaveCount(0);
  expect(await fire.evaluate((sheet) => sheet.getBoundingClientRect().top >= innerHeight - 1)).toBe(true);
  const trajectories = await overlay.locator('.pvp-spark').evaluateAll((sparks) => sparks.map((spark) => {
    const style = getComputedStyle(spark);
    return ['--spark-drift', '--spark-rise', '--spark-delay'].map((property) => style.getPropertyValue(property)).join(',');
  }));
  expect(new Set(trajectories).size).toBeGreaterThan(10);
  await seekFire('pvp-fire-rise', 0.41);
  const wavering = await overlay.locator('.pvp-fire-lick').evaluateAll((tongues) => tongues.map((tongue) => {
    const style = getComputedStyle(tongue);
    return `${style.animationDuration} ${style.animationDelay}`;
  }));
  expect(new Set(wavering).size).toBeGreaterThan(3);
  await page.screenshot({ path: info.outputPath('pvp-fire-rise.jpg'), type: 'jpeg' });
  await pause.evaluate((style, css) => { style.textContent = css; }, ['flags', 'reveal'].map(pausePhase).join('\n'));
  await expect(overlay).toHaveAttribute('data-phase', 'flags');
  await expect(flags).toBeVisible();
  await expect(poles).toHaveCount(2);
  await expect(page).toHaveURL(/\/\?view=modes$/);
  await expect(lobby).toHaveCount(0);
  const coversViewport = await fire.evaluate((sheet) => {
    const { left, right, top, bottom } = sheet.getBoundingClientRect();
    return left <= 1 && right >= innerWidth - 1 && top <= 1 && bottom >= innerHeight - 1;
  });
  expect(coversViewport).toBe(true);
  const centers = (elements: Element[]) => elements.map((pole) => {
    const bounds = pole.getBoundingClientRect();
    return bounds.left + bounds.width / 2;
  });
  const incoming = await poles.evaluateAll(centers);
  await seekFire('pvp-flags-cross', 0.43);
  const impactGlow = await flags.evaluate((element) => Number(getComputedStyle(element, '::after').opacity));
  expect(impactGlow).toBeGreaterThan(0.8);
  await seekFire('pvp-flags-cross', 0.85);
  await expect(flags).toHaveCSS('opacity', '1');
  await expect.poll(() => poles.evaluateAll((elements) => elements.map((pole) =>
    Math.sign(new DOMMatrix(getComputedStyle(pole).transform).b)))).toEqual([-1, 1]);
  const crossed = await poles.evaluateAll(centers);
  expect(incoming[0]).toBeLessThan(crossed[0] - 100);
  expect(incoming[1]).toBeGreaterThan(crossed[1] + 100);
  await page.screenshot({ path: info.outputPath('pvp-crossed-flags.jpg'), type: 'jpeg' });
  await pause.evaluate((style, css) => { style.textContent = css; }, pausePhase('reveal'));
  await expect(page).toHaveURL(/\/pvp$/);
  await expect(overlay).toHaveAttribute('data-phase', 'reveal');
  await expect(lobby).toBeVisible();
  const duoImage = lobby.getByTestId('pvp-mode-duo').locator('img');
  await expect(duoImage).toHaveJSProperty('complete', false);
  releaseDuoArtwork();
  await expect.poll(() => duoImage.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  expect(await lobby.evaluate((element) => Boolean(element.closest('[inert]')))).toBe(true);
  const flagExit = await flags.evaluate((element) => {
    const exit = element.getAnimations().find((animation) =>
      animation instanceof CSSAnimation && animation.animationName === 'pvp-flags-exit');
    if (!(exit?.effect instanceof KeyframeEffect)) throw new Error('Missing flags exit animation');
    const end = exit.effect.getKeyframes().at(-1);
    return {
      duration: exit.effect.getComputedTiming().activeDuration,
      opacity: Number(end?.opacity),
      scale: Number(String(end?.transform).match(/scale\(([^)]+)\)/)?.[1]),
    };
  });
  expect(flagExit.duration).toBeLessThanOrEqual(350);
  expect(flagExit.opacity).toBe(0);
  expect(flagExit.scale).toBeGreaterThan(1.3);
  await seekFire('pvp-fire-reveal', 0.58);
  const tongueDrift = await fire.locator('.pvp-fire-tongue').evaluateAll((tongues) => tongues.map((tongue) => {
    const transform = new DOMMatrix(getComputedStyle(tongue).transform);
    return Math.sign(transform.m41);
  }));
  expect(tongueDrift).toEqual(expect.arrayContaining([-1, 1]));
  await page.screenshot({ path: info.outputPath('pvp-fire-reveal.jpg'), type: 'jpeg' });
  await pause.evaluate((style) => style.parentNode?.removeChild(style));
  await expect(page.getByTestId('pvp-back')).toBeFocused();
  await expect(page.getByTestId('pvp-fire-transition')).toHaveCount(0);
  await expect(page.getByTestId('pve-cloud-transition')).toHaveCount(0);
});

test('direct, reloaded and legacy PvP open the multiplayer lobby without loading another mode', async ({ page }) => {
  await signIn(page);
  const unrelated: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (/\/(?:LobbyPreview|LobbyPreviewBoard|BoardView|Adventure(?:Hub|Journey)|PveLobby)\.tsx$/.test(path)
      || /^\/api\/(?:v1\/adventure|demo\/matches)(?:\/|$)/.test(path)) unrelated.push(path);
  });
  const lobby = page.getByTestId('pvp-lobby');
  const rooms = lobby.getByTestId('pvp-tab-rooms');
  await page.goto('/pvp');
  await expect(rooms).toBeEnabled();
  await expect(lobby.getByTestId('mp-quick-join')).toBeEnabled();
  await page.reload();
  await rooms.click();
  await expect(lobby.getByTestId('mp-join-code')).toBeEnabled();
  await page.goto('/multiplayer?source=bookmark#rooms');
  await expect(page).toHaveURL(/\/pvp\?source=bookmark#rooms$/);
  await expect(rooms).toBeEnabled();
  await expect(page.getByTestId('pvp-fire-transition')).toHaveCount(0);
  await expect(page.locator('canvas')).toHaveCount(0);
  expect(unrelated).toEqual([]);
});

test('PvP shows both illustrated modes and opens inventory and private rooms from its tabs', async ({ page }, info) => {
  await signIn(page);
  await page.goto('/pvp');
  const solo = page.getByTestId('pvp-mode-solo');
  const duo = page.getByTestId('pvp-mode-duo');
  const inventory = page.getByTestId('pvp-tab-inventory');
  const rooms = page.getByTestId('pvp-tab-rooms');
  const back = page.getByTestId('pvp-back');

  await expect(solo).toContainText('Solo');
  await expect(duo).toContainText('2v2');
  await expect(duo).toContainText('Sắp mở');
  for (const mode of [solo, duo]) {
    await expect.poll(() => mode.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  }
  await expect(back).toHaveAttribute('href', '/?view=modes');
  await expect(back).toContainText('←');
  await expect(page.getByTestId('mp-quick-join')).toBeEnabled();
  await page.screenshot({ path: info.outputPath('pvp-hub-desktop.jpg'), type: 'jpeg' });

  await inventory.click();
  const bag = page.getByRole('dialog', { name: 'Túi đồ' });
  await expect(bag.getByTestId('cosmetic-equip-pawn-classic')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(bag).toHaveCount(0);
  await expect(inventory).toBeFocused();

  await rooms.click();
  const privateRoom = page.getByRole('dialog');
  await expect(privateRoom.getByTestId('mp-create-room')).toBeEnabled();
  await expect(privateRoom.getByTestId('mp-join-code')).toBeEnabled();
  await privateRoom.getByTestId('mp-join-code').fill('!');
  await privateRoom.getByTestId('mp-join-room').click();
  await expect(privateRoom.getByRole('alert')).toContainText('Mã phòng không hợp lệ');
  await page.keyboard.press('Escape');
  await expect(privateRoom).toHaveCount(0);
  await expect(rooms).toBeFocused();

  const compact = { width: 667, height: 375 };
  await page.setViewportSize(compact);
  for (const control of [back, inventory, rooms, solo, duo]) {
    await expect(control).toBeInViewport({ ratio: 0.95 });
  }
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(compact.width);
  await page.screenshot({ path: info.outputPath('pvp-hub-landscape.jpg'), type: 'jpeg' });
});

test('PvP supports opening from the lobby with reduced motion and returning to its card', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page);
  await page.goto('/?view=modes');
  const card = page.getByTestId('lobby-multiplayer');
  await expect(card).toHaveAttribute('href', '/pvp');
  await expect(page.getByTestId('wallet-gold')).toBeVisible();
  await card.press('Enter');
  await expect(page).toHaveURL(/\/pvp$/);
  const back = page.getByTestId('pvp-back');
  await expect(back).toBeFocused();
  await expect(page.getByTestId('pvp-fire-transition')).toHaveCount(0);
  await back.click();
  await expect(page).toHaveURL(/\/\?view=modes$/);
  await expect(card).toBeFocused();
  await card.click();
  await expect(page).toHaveURL(/\/pvp$/);
  await expect(back).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/\?view=modes$/);
  await expect(card).toBeFocused();
});

test('signing in on the dedicated PvP route keeps the player on PvP', async ({ page }) => {
  const credentials = { email: `${randomUUID()}@pvp.test`, password: 'Dice-Rush-PvP-2026!', displayName: 'Tay đua PvP' };
  expect((await page.request.post('/api/v1/auth/register', { data: credentials })).ok()).toBeTruthy();
  await page.goto('/pvp');
  await page.getByTestId('auth-email').fill(credentials.email);
  await page.getByTestId('auth-password').fill(credentials.password);
  await page.getByTestId('auth-submit').click();
  await expect(page.getByTestId('pvp-tab-rooms')).toBeEnabled();
  await expect(page).toHaveURL(/\/pvp$/);
  await expect(page.getByTestId('pvp-fire-transition')).toHaveCount(0);
});
