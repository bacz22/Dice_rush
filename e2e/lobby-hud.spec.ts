import { expect, test } from '@playwright/test';
import { signIn } from './signed-race';

test('the lobby island floats gently without moving the HUD', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const lobby = page.getByTestId('game-lobby');
  const island = lobby.locator('.lobby-island-canvas');
  const takeSamples = () => island.evaluate(async (canvas) => {
    const animation = canvas.getAnimations().find((item) =>
      item instanceof CSSAnimation && item.animationName === 'lobby-island-float');
    const duration = animation?.effect?.getComputedTiming().duration;
    const hud = canvas.closest('.lobby-preview')?.querySelector('[data-testid="preview-account"]');
    if (!animation || typeof duration !== 'number' || !hud) throw new Error('Missing the island animation or lobby HUD');
    animation.pause();
    await animation.ready;
    try {
      const samples = [0, 0.25, 0.5, 0.75].map((fraction) => {
        animation.currentTime = duration * fraction;
        const { x, y } = canvas.getBoundingClientRect();
        const hudBounds = hud.getBoundingClientRect();
        return { x, y, hud: `${hudBounds.x},${hudBounds.y}` };
      });
      const heights = samples.map(({ y }) => y);
      return { duration, lift: Math.max(...heights) - Math.min(...heights),
        horizontalPositions: new Set(samples.map(({ x }) => x)).size,
        hudPositions: new Set(samples.map(({ hud }) => hud)).size };
    } finally {
      animation.play();
    }
  });

  await page.goto('/');
  await expect(island.locator('canvas')).toBeVisible();
  await expect(island).toHaveCSS('animation-name', 'lobby-island-float');
  const desktop = await takeSamples();
  expect(desktop.duration).toBeGreaterThanOrEqual(6000);
  expect(desktop.lift).toBeGreaterThan(3);
  expect(desktop.lift).toBeLessThanOrEqual(12);
  expect(desktop.horizontalPositions).toBe(1);
  expect(desktop.hudPositions).toBe(1);

  await signIn(page);
  await page.goto('/?view=modes');
  await expect(lobby.getByTestId('wallet-gold')).toBeVisible();
  await page.setViewportSize({ width: 667, height: 375 });
  await expect(island).toHaveCSS('animation-name', 'lobby-island-float');
  const compact = await takeSamples();
  expect(compact.lift).toBeGreaterThan(2);
  expect(compact.lift).toBeLessThan(desktop.lift);
  expect(compact.hudPositions).toBe(1);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(island).toHaveCSS('animation-name', 'none');
  await expect(island).toHaveCSS('transform', 'none');
});

test('keeps the wallet and account in the main lobby header', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await signIn(page, { gold: 130 });
  const loadedWallet = page.waitForResponse((response) => response.url().endsWith('/api/v1/wallet') && response.ok());
  await page.goto('/');
  const balance = await (await loadedWallet).json();
  const account = page.getByTestId('preview-account');
  const gold = account.getByTestId('wallet-gold');
  const dice = account.getByTestId('wallet-dice');
  const avatar = account.getByTestId('nav-profile');
  const login = account.getByRole('button', { name: 'Đăng ký / Đăng nhập' });
  const play = page.getByRole('button', { name: 'Chơi', exact: true });
  const logo = page.getByRole('heading', { name: 'Dice Rush' });
  await expect(play).toBeVisible();
  await expect(gold).toBeHidden();
  await expect(dice).toBeHidden();
  await expect(avatar).toBeInViewport({ ratio: 1 });
  const slides = page.getByTestId('game-lobby').locator('.preview-slide');
  await expect(slides).toHaveCount(4);
  await slides.evaluateAll((elements) => {
    const edge = (frame?: ComputedKeyframe) => {
      const transform = frame?.transform;
      if (typeof transform !== 'string' || transform === 'none') return 'rest';
      if (transform.startsWith('translateX(-')) return 'left';
      const matrix = new DOMMatrix(transform);
      if (matrix.m41 < 0) return 'left';
      if (matrix.m42 < 0) return 'top';
      if (matrix.m42 > 0) return 'bottom';
      return 'rest';
    };
    const recordMovement = (element: Element, animation?: Animation) => {
      if (!(animation?.effect instanceof KeyframeEffect)) return;
      const frames = animation.effect.getKeyframes();
      element.setAttribute('data-slide-movement', `${edge(frames[0])}:${edge(frames.at(-1))}`);
    };
    for (const element of elements) element.addEventListener('transitionrun', (event) => {
      if (!(event instanceof TransitionEvent) || event.target !== element || event.propertyName !== 'transform') return;
      recordMovement(element, element.getAnimations().find((animation) =>
        animation instanceof CSSTransition && animation.transitionProperty === 'transform'));
    });
    const rail = elements.find((element) => element.classList.contains('preview-rail'));
    rail?.addEventListener('animationstart', (event) => {
      const firstTab = rail.firstElementChild;
      if (!(event instanceof AnimationEvent) || !firstTab || event.target !== firstTab || event.animationName !== 'preview-rail-in') return;
      recordMovement(rail, firstTab.getAnimations().find((animation) =>
        animation instanceof CSSAnimation && animation.animationName === 'preview-rail-in'));
    });
  });
  const slideMovements = () => slides.evaluateAll((elements) => elements.map((element) => element.getAttribute('data-slide-movement')));
  await play.click();
  await expect.poll(slideMovements).toEqual(['top:rest', 'left:rest', 'bottom:rest', 'bottom:rest']);
  await expect(gold).toHaveAttribute('data-value', String(balance.gold));
  await expect(dice).toHaveAttribute('data-value', String(balance.dice));
  await expect(gold).not.toContainText('vàng');
  await expect(dice).not.toContainText('xúc xắc');
  await expect(gold).toHaveAccessibleName(`${balance.gold} vàng`);
  await expect(dice).toHaveAccessibleName(`${balance.dice}/${balance.diceCap} xúc xắc`);
  const desktopHeader = (await account.boundingBox())!;
  expect(desktopHeader.x).toBeGreaterThan(720);
  expect(desktopHeader.y).toBeLessThan(70);
  await page.screenshot({ path: info.outputPath('preview-account-desktop.jpg'), type: 'jpeg' });

  await dice.click();
  await expect(page.getByTestId('wallet-info')).toBeVisible();
  await avatar.focus();
  await expect(page.getByTestId('wallet-info')).toHaveCount(0);
  await page.keyboard.press('Enter');
  const profile = page.getByRole('dialog', { name: 'Tài khoản', exact: true });
  await profile.getByTestId('profile-name').fill('Tay đua Sảnh');
  await profile.getByTestId('profile-save').click();
  await expect(profile.getByRole('status')).toHaveText('Đã lưu tên hiển thị.');
  await page.keyboard.press('Escape');
  await expect(profile).toHaveCount(0);
  await expect(avatar).toBeFocused();
  await expect(avatar).toContainText('Tay đua Sảnh');
  await expect(gold).toHaveAttribute('data-value', '30');

  const wallet = account.locator('.preview-wallet');
  const avatarBefore = await avatar.boundingBox();
  await slides.evaluateAll((elements) => Promise.all(elements.flatMap((element) =>
    element.getAnimations({ subtree: true }).map((animation) => animation.finished.catch(() => undefined)))));
  await page.getByTestId('lobby-mode-back').click();
  await expect(play).toBeFocused();
  await expect.poll(slideMovements).toEqual(['rest:top', 'rest:left', 'rest:bottom', 'rest:bottom']);
  await expect(wallet).toHaveJSProperty('inert', true);
  await expect(gold).toBeHidden();
  await expect(dice).toBeHidden();
  await expect(page.getByTestId('nav-collection')).toBeHidden();
  await expect(page.getByTestId('lobby-adventure')).toBeHidden();
  await expect(page.getByTestId('lobby-bot')).toBeHidden();
  expect(await avatar.boundingBox()).toEqual(avatarBefore);
  await play.click();

  await page.setViewportSize({ width: 667, height: 375 });
  await expect(gold).toBeInViewport({ ratio: 1 });
  await expect(dice).toBeInViewport({ ratio: 1 });
  await expect(avatar).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('lobby-adventure')).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('link', { name: /PvE/ })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('link', { name: /PvP/ })).toBeInViewport({ ratio: 1 });
  const phoneHeader = (await account.boundingBox())!;
  expect(phoneHeader.x).toBeGreaterThan(667 / 2);
  expect(phoneHeader.y).toBeLessThan(40);
  const logoBox = (await logo.boundingBox())!;
  expect(phoneHeader.x).toBeGreaterThan(logoBox.x + logoBox.width);
  await page.screenshot({ path: info.outputPath('preview-account-landscape.jpg'), type: 'jpeg', animations: 'disabled' });

  await avatar.click();
  await profile.getByTestId('auth-logout').click();
  await expect(login).toBeFocused();
  await expect(gold).toHaveCount(0);
  await expect(dice).toHaveCount(0);

  await page.goto('/');
  await expect(login).toBeEnabled();
  await play.click();
  await expect(login).toBeFocused();
  await expect(page.getByRole('button', { name: 'Đăng ký / Đăng nhập' })).toHaveCount(1);
  await login.click();
  await expect(page.getByRole('dialog', { name: 'Đăng ký / Đăng nhập' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(login).toBeFocused();
});

test('the main lobby scales buttons and places mail beside the compact inventory button', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page);
  await page.goto('/');

  const menu = page.getByTestId('game-lobby');
  const mail = menu.getByTestId('nav-mail');
  const bag = menu.getByTestId('nav-collection');
  const shop = menu.getByTestId('nav-shop');
  const adventure = menu.getByTestId('lobby-adventure');
  await expect(mail).toBeHidden();
  await menu.getByTestId('lobby-mode-open').click();
  await expect(mail).toHaveAccessibleName('Hộp thư');
  await expect(bag).toHaveAccessibleName('Túi đồ');
  await expect(adventure).toHaveText('Tiếp tục hành trình');

  const viewports = [
    ['desktop', { width: 1440, height: 900 }],
    ['landscape', { width: 667, height: 375 }],
    ['compact-landscape', { width: 568, height: 320 }],
  ] as const;
  let previousWidth = { rail: Infinity, action: Infinity };
  for (const [size, viewport] of viewports) {
    await page.setViewportSize(viewport);
    await expect(mail).toBeInViewport({ ratio: 1 });
    await expect(bag).toBeInViewport({ ratio: 1 });
    await expect(adventure).toBeInViewport({ ratio: 1 });
    await expect(mail.getByText('Thư', { exact: true })).toBeVisible();
    await expect(bag.getByText('Túi đồ', { exact: true })).toBeVisible();
    const mailBox = (await mail.boundingBox())!;
    const bagBox = (await bag.boundingBox())!;
    const shopBox = (await shop.boundingBox())!;
    const actionBox = (await adventure.boundingBox())!;
    expect(mailBox.y).toBeCloseTo(bagBox.y);
    expect(mailBox.x).toBeGreaterThanOrEqual(bagBox.x + bagBox.width);
    expect(mailBox.width).toBeCloseTo(bagBox.width, 0);
    expect(bagBox.width).toBeLessThan(shopBox.width / 2);
    expect(shopBox.width).toBeLessThan(previousWidth.rail);
    expect(actionBox.width).toBeLessThan(previousWidth.action);
    previousWidth = { rail: shopBox.width, action: actionBox.width };
    if (size !== 'desktop') {
      const profileBox = (await menu.getByTestId('nav-profile').boundingBox())!;
      const settingsBox = (await menu.getByTestId('effect-settings-open').boundingBox())!;
      expect(settingsBox.y).toBeGreaterThanOrEqual(profileBox.y + profileBox.height + 4);
      const lines = await adventure.locator('span').evaluate((label) => {
        const range = document.createRange();
        range.selectNodeContents(label);
        return range.getClientRects().length;
      });
      expect(lines).toBe(1);
    }
    await page.screenshot({ path: info.outputPath(`lobby-mail-${size}.jpg`), type: 'jpeg' });
  }

  await mail.click();
  const inbox = page.getByRole('dialog', { name: 'Hộp thư' });
  await expect(inbox.getByText('Chưa có thư.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(inbox).toHaveCount(0);
  await expect(mail).toBeFocused();

  await bag.click();
  await expect(page.getByRole('dialog', { name: 'Túi đồ' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(bag).toBeFocused();
  await menu.getByTestId('lobby-mode-back').click();
  await expect(mail).toBeHidden();
});

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`main menu and mode selection work at ${viewport.width}px`, async ({ page }, info) => {
    await page.setViewportSize(viewport);
    await signIn(page);
    await page.goto('/');

    const menu = page.getByTestId('game-lobby');
    const play = menu.getByTestId('lobby-mode-open');
    await expect(menu.getByRole('heading', { name: 'Dice Rush' })).toBeVisible();
    await expect(menu.locator('canvas')).toBeVisible();
    await expect(play).toBeInViewport();
    await expect(menu.getByTestId('wallet-gold')).toBeHidden();
    await expect(menu.getByTestId('wallet-dice')).toBeHidden();
    await expect(menu.getByTestId('nav-profile')).toBeInViewport();
    const menuBox = (await menu.boundingBox())!;
    expect(Math.abs(menuBox.x)).toBeLessThan(2);
    expect(Math.abs(menuBox.y)).toBeLessThan(2);
    expect(menuBox.width).toBeGreaterThanOrEqual(viewport.width - 2);
    expect(menuBox.height).toBeGreaterThanOrEqual(viewport.height - 2);
    await expect(menu.getByTestId('lobby-resume')).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Điều hướng Adventure' })).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width + 1);
    await page.screenshot({ path: info.outputPath('main-menu.jpg'), type: 'jpeg' });

    const modes = page.getByTestId('lobby-mode-screen');
    await play.click();
    await expect(modes.getByTestId('lobby-adventure')).toBeVisible();
    await expect(menu.getByTestId('wallet-gold')).toBeInViewport();
    await expect(menu.getByTestId('wallet-dice')).toBeInViewport();
    await expect(menu.getByTestId('nav-profile')).toBeInViewport();
    await expect(menu.getByTestId('nav-shop')).toBeVisible();
    const bag = menu.getByRole('button', { name: 'Túi đồ', exact: true });
    const board = await menu.getByTestId('race-loadout').elementHandle();
    const lobbyUrl = page.url();
    await bag.click();
    const inventory = page.getByRole('dialog', { name: 'Túi đồ' });
    await expect(inventory.getByTestId('cosmetic-equip-pawn-classic')).toBeVisible();
    await expect(page).toHaveURL(lobbyUrl);
    expect(await board?.evaluate((element) => element.isConnected)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(inventory).toHaveCount(0);
    await expect(bag).toBeFocused();
    await expect(menu.getByTestId('nav-quests')).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Chọn chế độ' })).toHaveCount(0);
    await expect(page.getByTestId('pve-lobby')).toBeHidden();
    await expect(modes.getByTestId('lobby-multiplayer')).toHaveAttribute('href', '/pvp');
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width + 1);
    await page.screenshot({ path: info.outputPath('mode-selection.jpg'), type: 'jpeg' });

    await expect(page).toHaveURL(/\?view=modes$/);
    await page.reload();
    await expect(modes.getByTestId('lobby-adventure')).toBeVisible();
    const back = page.getByTestId('lobby-mode-back');
    await expect(back).toHaveAccessibleName('Quay lại');
    await expect(back).toHaveText('←');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(() => menu.locator('.preview-slide').evaluateAll((elements) =>
      elements.map((element) => getComputedStyle(element).transitionDuration))).toEqual(Array(4).fill('0s'));
    await back.click();
    await expect(play).toBeFocused();
    await expect(menu.getByTestId('wallet-gold')).toBeHidden();
    await expect(menu.getByTestId('wallet-dice')).toBeHidden();

    await play.click();
    await page.goBack();
    await expect(play).toBeFocused();

    await play.click();
    await modes.getByTestId('lobby-adventure').click();
    await expect(page.getByRole('heading', { name: 'Thung lũng Xanh' })).toBeVisible();
    await expect(modes).toBeHidden();
  });
}

test('the entry die travels into the back button and returns to the title', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await signIn(page);
  await page.goto('/');

  const control = page.locator('.preview-mode-back');
  const play = page.getByTestId('lobby-mode-open');
  const back = page.getByTestId('lobby-mode-back');
  await expect(play).toBeVisible();
  await expect(control).toBeDisabled();
  const entryTop = (await control.boundingBox())!.y;

  const holdFlight = () => control.evaluate((element) => {
    const hold = (event: Event) => {
      if (!(event instanceof TransitionEvent) || event.target !== element || event.propertyName !== 'transform') return;
      element.removeEventListener('transitionrun', hold);
      element.getAnimations().find((motion) => motion instanceof CSSTransition && motion.transitionProperty === 'transform')?.pause();
    };
    element.addEventListener('transitionrun', hold);
  });
  const seek = (fraction: number) => control.evaluate(async (element, progress) => {
    const transitions = element.getAnimations().filter((entry) => entry instanceof CSSTransition);
    const flight = transitions.find((entry) => entry.transitionProperty === 'transform');
    const duration = flight?.effect?.getComputedTiming().activeDuration;
    if (!flight || typeof duration !== 'number') throw new Error('Missing the die transform animation');
    if (transitions.some((entry) => !['transform', 'opacity'].includes(entry.transitionProperty))) {
      throw new Error('The die travel should animate only transform and opacity');
    }
    await flight.ready;
    if (progress === 1) flight.finish();
    else flight.currentTime = duration * progress;
    const transform = new DOMMatrix(getComputedStyle(element).transform);
    return { top: element.getBoundingClientRect().y, angle: Math.atan2(transform.b, transform.a) * 180 / Math.PI };
  }, fraction);

  await holdFlight();
  await play.click();
  await expect(back).toBeEnabled();
  const inFlight = await seek(.3);
  const arrived = await seek(1);
  expect(inFlight.top).toBeLessThan(entryTop - 1);
  expect(inFlight.top).toBeGreaterThan(arrived.top + 1);
  expect(Math.abs(inFlight.angle)).toBeGreaterThan(20);
  expect(arrived.angle).toBeCloseTo(0, 0);

  await holdFlight();
  await back.click();
  await expect(play).toBeFocused();
  await expect(control).toBeDisabled();
  const returning = await seek(.5);
  expect(returning.top).toBeGreaterThan(arrived.top + 1);
  expect(returning.top).toBeLessThan(entryTop - 1);
  const returned = await seek(1);
  expect(returned.top).toBeCloseTo(entryTop, 0);
  expect(returned.angle).toBeCloseTo(-10, 0);
});

test('old lobby links open the new lobby or their Adventure section', async ({ page }) => {
  await signIn(page);
  await page.goto('/preview/sanh');
  await expect(page).toHaveURL(new URL('/', page.url()).href);
  await expect(page.getByTestId('lobby-preview-board')).toBeVisible();
  await expect(page.getByTestId('nav-profile')).toBeVisible();
  await page.goto('/?view=collection');
  await expect(page).toHaveURL(/\/\?view=modes&panel=inventory$/);
  await expect(page.getByRole('dialog', { name: 'Túi đồ' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/\?view=modes$/);
  await expect(page.getByTestId('lobby-mode-screen')).toBeVisible();
  await expect(page.getByTestId('nav-collection')).toBeFocused();
});

test('Adventure keeps the HUD while the lobby controls animate out', async ({ page }, info) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await signIn(page);
  await page.goto('/');
  await page.getByTestId('lobby-mode-open').click();
  const readyRoll = page.getByTestId('lobby-adventure');
  await expect(readyRoll).toBeEnabled();
  const arena = page.locator('main.lobby-preview');
  await page.getByTestId('lobby-mode-screen').evaluate(async (element) => {
    await Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished.catch(() => undefined)));
  });
  const startRoll = await readyRoll.boundingBox();
  const startWallet = await page.getByTestId('wallet-dice').boundingBox();

  await arena.evaluate((element) => {
    const exits: { name: string; delay: number }[] = [];
    element.addEventListener('animationstart', (event) => {
      if (!(event.target instanceof HTMLElement) ||
        !['preview-rail-out', 'preview-modes-out', 'preview-brand-out'].includes(event.animationName)) return;
      const animation = event.target.getAnimations().find((item) =>
        item instanceof CSSAnimation && item.animationName === event.animationName);
      const delay = animation?.effect?.getTiming().delay ?? 0;
      exits.push({ name: event.animationName, delay });
      element.dataset.testExitAnimations = JSON.stringify(exits);
    });
  });
  await readyRoll.click();
  await expect(arena).toHaveAttribute('data-stage', 'race');
  await expect.poll(async () => {
    const data = await arena.getAttribute('data-test-exit-animations');
    return data ? JSON.parse(data) : [];
  }).toEqual(expect.arrayContaining([
    ...[0, 40, 80, 120].map((delay) => ({ name: 'preview-rail-out', delay })),
    expect.objectContaining({ name: 'preview-modes-out' }),
    expect.objectContaining({ name: 'preview-brand-out' }),
  ]));

  await expect(page.getByTestId('nav-collection')).toBeHidden();
  await expect(page.getByTestId('lobby-bot')).toBeHidden();
  await expect(page.getByTestId('lobby-multiplayer')).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Dice Rush' })).toHaveCount(0);
  const roll = page.getByTestId('roll-normal');
  await expect(roll).toBeInViewport({ ratio: 1 });
  expect(await roll.boundingBox()).toEqual(startRoll);
  expect(await page.getByTestId('wallet-dice').boundingBox()).toEqual(startWallet);
  const back = page.getByTestId('adventure-home');
  await expect(back).toHaveAccessibleName(/Về sảnh/);
  await expect(page.getByRole('heading', { name: 'Thung lũng Xanh' })).toBeInViewport({ ratio: 1 });

  const legend = page.getByTestId('journey-legend');
  await expect(legend).toBeInViewport({ ratio: 1 });
  const legendBounds = (await legend.boundingBox())!;
  expect(legendBounds.x + legendBounds.width).toBeLessThan(startRoll!.x);
  await legend.getByText('Chú thích ô cờ', { exact: true }).click();
  await expect(legend).toHaveAttribute('open', '');
  await page.screenshot({ path: info.outputPath('journey-hud-landscape.jpg'), type: 'jpeg' });
});
