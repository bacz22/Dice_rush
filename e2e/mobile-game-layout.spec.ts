import { expect, test, type Locator } from '@playwright/test';
import { signIn } from './signed-race';

const compact = { width: 568, height: 320 };
test.use({ viewport: compact, hasTouch: true, reducedMotion: 'reduce' });

async function expectDialogFits(dialog: Locator) {
  await expect(dialog).toBeInViewport({ ratio: 1 });
  const box = (await dialog.boundingBox())!;
  expect(box.width).toBeLessThan(compact.width - 28);
  expect(box.height).toBeLessThan(compact.height - 20);
  await expect.poll(() => dialog.evaluate((panel) => panel.scrollWidth - panel.clientWidth)).toBeLessThanOrEqual(1);
}

test('compact lobby dialogs keep their actions and previews reachable', async ({ page }, info) => {
  await signIn(page, { gold: 1500 });
  await page.goto('/?view=modes');

  const inventoryButton = page.getByTestId('nav-collection');
  await inventoryButton.tap();
  const bag = page.getByRole('dialog', { name: 'Túi đồ', exact: true });
  await expectDialogFits(bag);
  await bag.getByRole('button', { name: 'Skin bản đồ', exact: true }).tap();
  const board = bag.getByTestId('map-skin-preview');
  await expect(board).toBeInViewport({ ratio: 1 });
  const list = bag.getByRole('list', { name: 'Skin bản đồ' });
  expect((await list.boundingBox())!.x).toBeLessThan((await board.boundingBox())!.x);
  await page.screenshot({ path: info.outputPath('inventory-landscape.jpg'), type: 'jpeg' });
  await bag.getByRole('button', { name: 'Đóng Túi đồ' }).tap();
  await expect(inventoryButton).toBeFocused();

  const shopButton = page.getByTestId('nav-shop');
  await shopButton.tap();
  const shop = page.getByRole('dialog', { name: 'Cửa hàng', exact: true });
  await expectDialogFits(shop);
  const pawn = shop.getByTestId('shop-draw-pawn-1');
  const dice = shop.getByTestId('shop-draw-dice-1');
  await expect(pawn).toBeInViewport({ ratio: 1 });
  await expect(dice).toBeInViewport({ ratio: 1 });
  expect((await pawn.boundingBox())!.y).toBeCloseTo((await dice.boundingBox())!.y, 0);
  await page.screenshot({ path: info.outputPath('shop-landscape.jpg'), type: 'jpeg' });
  await pawn.tap();
  const confirm = page.getByRole('dialog', { name: /Quay ×1/ });
  await expectDialogFits(confirm);
  await confirm.getByRole('button', { name: 'Quay lại' }).tap();
  await expect(pawn).toBeFocused();
  const pass = shop.getByRole('heading', { name: 'Pass', exact: true });
  await pass.scrollIntoViewIfNeeded();
  await expect(pass).toBeInViewport();
  await expect(shop.getByRole('button', { name: 'Đóng Cửa hàng' })).toBeInViewport({ ratio: 1 });
  await shop.getByRole('button', { name: 'Đóng Cửa hàng' }).tap();
  await expect(shopButton).toBeFocused();

  for (const [opener, title, content] of [
    ['nav-quests', 'Nhiệm vụ', 'quest-book-daily'],
    ['nav-achievements', 'Thành tựu', null],
    ['nav-profile', 'Tài khoản', 'profile-name'],
  ] as const) {
    const trigger = page.getByTestId(opener);
    await trigger.tap();
    const dialog = page.getByRole('dialog', { name: title, exact: true });
    await expectDialogFits(dialog);
    if (content) await expect(dialog.getByTestId(content)).toBeVisible();
    await dialog.getByRole('button', { name: `Đóng ${title}` }).tap();
    await expect(trigger).toBeFocused();
  }
});

test('compact Adventure and PvE races leave the roll and settings controls reachable', async ({ page }, info) => {
  await signIn(page);
  await page.goto('/adventure');
  const roll = page.getByTestId('roll-normal');
  const settings = page.getByTestId('effect-settings-open');
  await expect(roll).toBeEnabled();
  await expect(roll).toBeInViewport({ ratio: 1 });
  for (const key of ['journey-speed', 'journey-auto-roll', 'race-menu-toggle']) {
    await expect(page.getByTestId(key)).toBeInViewport({ ratio: 1 });
  }
  await page.screenshot({ path: info.outputPath('adventure-landscape.jpg'), type: 'jpeg' });
  await settings.tap();
  const effects = page.getByRole('dialog', { name: 'Cài đặt hiệu ứng', exact: true });
  await expectDialogFits(effects);
  for (const name of ['Đồ họa', 'Nhạc nền', 'Hiệu ứng']) {
    await expect(effects.getByRole('slider', { name, exact: true })).toBeInViewport({ ratio: 1 });
  }
  await effects.getByRole('button', { name: 'Đóng cài đặt' }).tap();
  await expect(settings).toBeFocused();
  await roll.tap();
  await expect(page.locator('[data-journey-node]')).toHaveAttribute('data-journey-node', 'map1:n3');
  await roll.tap();
  await expect(page.locator('[data-journey-node]')).not.toHaveAttribute('data-journey-node', 'map1:n3');

  await page.goto('/pve');
  const solo = page.getByTestId('pve-mode-solo');
  await expect(solo).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('pve-mode-chaos')).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: info.outputPath('pve-landscape.jpg'), type: 'jpeg' });
  await solo.tap();
  await expect(roll).toBeEnabled();
  await expect(roll).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('roll-double')).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: info.outputPath('pve-race-landscape.jpg'), type: 'jpeg' });
  await page.getByTestId('roll-double').tap();
  const route = page.getByTestId('path-choice-e3');
  await expect(route).toBeInViewport({ ratio: 1 });
  await route.tap();
  await expect(page.getByTestId('pawn-player')).toHaveAttribute('data-node-id', 'n8');
});

test('compact PvP keeps matchmaking, rooms and race actions reachable', async ({ page }, info) => {
  await signIn(page);
  await page.goto('/pvp');
  const join = page.getByTestId('mp-quick-join');
  const rooms = page.getByTestId('pvp-tab-rooms');
  await expect(join).toBeInViewport({ ratio: 1 });
  await expect(rooms).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: info.outputPath('pvp-landscape.jpg'), type: 'jpeg' });
  await join.tap();
  const cancel = page.getByTestId('mp-quick-cancel');
  await expect(cancel).toBeInViewport({ ratio: 1 });
  await cancel.tap();
  await rooms.tap();
  const roomDialog = page.getByRole('dialog', { name: 'Tạo phòng', exact: true });
  await expectDialogFits(roomDialog);
  await roomDialog.getByTestId('mp-create-room').tap();
  await expect(page.getByTestId('mp-room-code')).toBeInViewport({ ratio: 1 });
  await page.getByTestId('mp-add-bot').tap();
  await page.getByTestId('mp-ready').tap();
  const start = page.getByTestId('mp-start');
  await expect(start).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: info.outputPath('pvp-room-landscape.jpg'), type: 'jpeg' });
  await start.tap();
  for (const key of ['roll-normal', 'roll-double', 'roll-shield', 'mp-game-back']) {
    await expect(page.getByTestId(key)).toBeInViewport({ ratio: 1 });
  }
  await page.screenshot({ path: info.outputPath('pvp-race-landscape.jpg'), type: 'jpeg' });
  await page.getByTestId('roll-normal').tap();
  await expect(page.getByTestId('roll-feedback')).toBeVisible();
});

test('the lobby and Adventure share the same compact account controls', async ({ page }, info) => {
  const wide = { width: 844, height: 390 };
  await page.setViewportSize(wide);
  await signIn(page);
  await page.goto('/?view=modes');
  const account = page.getByTestId('preview-account');
  const button = account.getByTestId('nav-profile');
  const avatar = button.locator('.lobby-avatar');
  const profile = page.getByRole('dialog', { name: 'Tài khoản', exact: true });

  await button.tap();
  const name = await profile.getByTestId('profile-name').inputValue();
  await profile.getByRole('tab', { name: 'Avatar' }).tap();
  await profile.getByRole('button', { name: 'Kỵ sĩ vàng' }).tap();
  await expect(avatar).toHaveAttribute('data-avatar-id', 'knight');
  await profile.getByRole('tab', { name: 'Khung viền' }).tap();
  await profile.getByRole('button', { name: 'Ngọc bích' }).tap();
  await expect(avatar).toHaveAttribute('data-frame-id', 'jade');
  await profile.getByRole('button', { name: 'Đóng Tài khoản' }).tap();

  const appearance = () => account.evaluate((header) =>
    [header, ...header.querySelectorAll('.wallet-token, .lobby-profile, .lobby-avatar, .lobby-profile-name strong')].map((control) => {
      const { x, y, width, height } = control.getBoundingClientRect();
      const style = getComputedStyle(control);
      return { x, y, width, height, gap: style.gap, borderRadius: style.borderRadius, fontSize: style.fontSize };
    }),
  );
  await expect(account.getByTestId('wallet-dice')).toBeVisible();
  const wideLobby = await appearance();
  await page.setViewportSize(compact);
  const compactLobby = await appearance();
  await page.getByTestId('lobby-adventure').tap();
  await expect(page.getByTestId('roll-normal')).toBeEnabled();
  await expect.poll(appearance).toEqual(compactLobby);
  await page.setViewportSize(wide);
  await expect.poll(appearance).toEqual(wideLobby);
  const back = page.getByTestId('adventure-home');
  await expect.poll(() => back.evaluate((button) => {
    const label = button.querySelector('.preview-back-label')!;
    return Math.ceil(label.getBoundingClientRect().right - button.getBoundingClientRect().right);
  })).toBeLessThanOrEqual(0);
  await expect(avatar).toHaveAttribute('data-avatar-id', 'knight');
  await expect(avatar).toHaveAttribute('data-frame-id', 'jade');
  await page.screenshot({ path: info.outputPath('adventure-account-landscape.jpg'), type: 'jpeg' });
  await button.tap();
  await expect(profile.getByTestId('profile-name')).toHaveValue(name);
  await profile.getByRole('button', { name: 'Đóng Tài khoản' }).tap();
  await expect(button).toBeFocused();
});
