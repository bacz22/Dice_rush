import { expect, test } from '@playwright/test';
import { signIn } from './signed-race';

test('keeps the wallet and account in the main lobby header', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await signIn(page);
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
  const profile = page.getByRole('dialog', { name: 'Hồ sơ' });
  await profile.getByTestId('profile-name').fill('Tay đua Sảnh');
  await profile.getByTestId('profile-save').click();
  await expect(profile.getByRole('status')).toHaveText('Đã lưu tên hiển thị.');
  await page.keyboard.press('Escape');
  await expect(profile).toHaveCount(0);
  await expect(avatar).toBeFocused();
  await expect(avatar).toContainText('Tay đua Sảnh');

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
  await expect(page.getByRole('button', { name: /PvE/ })).toBeInViewport({ ratio: 1 });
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
    await expect(modes.getByTestId('lobby-play-short')).toBeHidden();
    await expect(modes.getByTestId('lobby-multiplayer')).toHaveAttribute('href', '/multiplayer');
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width + 1);
    await page.screenshot({ path: info.outputPath('mode-selection.jpg'), type: 'jpeg' });

    await modes.getByTestId('lobby-bot').click();
    await expect(modes.getByTestId('lobby-play-short')).toHaveAttribute('href', '/play?course=standard&from=lobby');
    await expect(modes.getByTestId('lobby-play-long')).toHaveAttribute('href', '/play?course=expedition&from=lobby');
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
