import { expect, test, type Route } from '@playwright/test';
import { signIn } from './signed-race';

test('account dialog keeps the lobby screen and saves appearance and a charged rename', async ({ page }, info) => {
  await signIn(page, { gold: 150, xp: 145 });
  await page.goto('/?view=modes');
  const modes = page.getByTestId('lobby-mode-screen');
  const avatar = page.getByTestId('nav-profile');
  await expect(modes).toBeVisible();
  await expect(page.locator('.hub-nav')).toHaveCount(0);
  await expect(page.getByTestId('wallet-gold')).toBeVisible();
  const url = page.url();
  await avatar.click();
  const profile = page.getByRole('dialog', { name: 'Tài khoản', exact: true });
  const accountTab = profile.getByRole('tab', { name: 'Tài khoản', exact: true });
  const avatarTab = profile.getByRole('tab', { name: 'Avatar', exact: true });
  const frameTab = profile.getByRole('tab', { name: 'Khung viền', exact: true });
  const gold = page.getByTestId('wallet-gold');
  const portrait = avatar.locator('.profile-portrait');
  await expect(profile).toBeVisible();
  await expect(avatar).toHaveAttribute('aria-expanded', 'true');
  await expect(page).toHaveURL(url);
  await expect(modes).toBeVisible();
  await expect(profile.getByRole('tab')).toHaveText(['Avatar', 'Khung viền', 'Tài khoản']);
  await expect(accountTab).toHaveAttribute('aria-selected', 'true');
  const progress = profile.getByRole('progressbar', { name: 'Tiến trình EXP cấp 2' });
  await expect(progress).toHaveAttribute('value', '45');
  await expect(progress).toHaveAttribute('max', '100');
  await expect(gold).toHaveAttribute('data-value', '150');
  await page.screenshot({ path: info.outputPath('profile-desktop.jpg'), type: 'jpeg' });

  await accountTab.press('Home');
  await expect(avatarTab).toBeFocused();
  await expect(avatarTab).toHaveAttribute('aria-selected', 'true');
  const scout = profile.getByRole('button', { name: 'Kiểm lâm ngọc bích' });
  const profilePath = '**/api/v1/players/me';
  let releaseAvatar!: () => void;
  const holdAvatar = new Promise<void>((resolve) => { releaseAvatar = resolve; });
  const delayAvatar = async (route: Route) => {
    if (route.request().method() !== 'PATCH' || route.request().postDataJSON().avatarId !== 'scout') return route.continue();
    const response = await route.fetch();
    await holdAvatar;
    await route.fulfill({ response });
  };
  await page.route(profilePath, delayAvatar);
  try {
    await scout.click();
    await expect(profile.getByRole('status')).toHaveText('Đang lưu hồ sơ…');
    await page.keyboard.press('Escape');
    await avatar.click();
    await avatarTab.click();
    await expect(profile.getByRole('button', { name: 'Pháp sư sao chổi' })).toBeDisabled();
    releaseAvatar();
    await expect(scout).toBeEnabled();
    await expect(scout).toHaveAttribute('aria-pressed', 'true');
  } finally {
    releaseAvatar();
    await page.unroute(profilePath, delayAvatar);
  }
  await expect(portrait).toHaveAttribute('data-avatar-id', 'scout');
  await avatarTab.press('ArrowRight');
  await expect(frameTab).toBeFocused();
  const ice = profile.getByRole('button', { name: 'Băng tuyết' });
  await ice.click();
  await expect(ice).toHaveAttribute('aria-pressed', 'true');
  await expect(portrait).toHaveAttribute('data-frame-id', 'ice');
  await expect(gold).toHaveAttribute('data-value', '150');
  const champion = profile.getByRole('button', { name: 'Nhà vô địch, đang khóa. Đạt "Nhà vô địch"' });
  await expect(champion).toBeDisabled();
  await expect(champion).toContainText('Đạt "Nhà vô địch"');
  await expect(profile.getByRole('button', { name: /^Ánh sao, đang khóa/ })).toBeDisabled();

  await accountTab.click();
  const name = profile.getByTestId('profile-name');
  const save = profile.getByTestId('profile-save');
  await expect(save).toHaveAccessibleName('Đổi tên với 100 vàng');
  await name.fill('  Tay đua thử nghiệm  ');
  await expect(save).toBeDisabled();
  const attempts: string[] = [];
  await page.route(profilePath, async (route) => {
    if (route.request().method() !== 'PATCH') return route.continue();
    attempts.push(route.request().postDataJSON().requestId);
    if (attempts.length !== 1) return route.continue();
    const saved = await route.fetch();
    expect(saved.ok()).toBe(true);
    await route.abort();
  });
  await name.fill('Tay đua Mới');
  await save.click();
  await expect(profile.getByRole('status')).toHaveText('Đã lưu tên hiển thị.');
  expect(attempts).toHaveLength(2);
  expect(attempts[1]).toBe(attempts[0]);
  await expect(gold).toHaveAttribute('data-value', '50');
  await name.fill('Tên đắt quá');
  await save.click();
  await expect(profile.getByRole('alert')).toHaveText('Bạn cần 100 vàng để đổi tên hiển thị.');
  await expect(gold).toHaveAttribute('data-value', '50');
  await page.keyboard.press('Escape');
  await expect(profile).toHaveCount(0);
  await expect(avatar).toBeFocused();
  await expect(avatar).toContainText('Tay đua Mới');
  await expect(modes).toBeVisible();
  await page.reload();
  await expect(avatar).toContainText('Tay đua Mới');
  await expect(portrait).toHaveAttribute('data-avatar-id', 'scout');
  await expect(portrait).toHaveAttribute('data-frame-id', 'ice');
  await expect(gold).toHaveAttribute('data-value', '50');

  await page.setViewportSize({ width: 390, height: 844 });
  await avatar.click();
  await expect(profile.getByTestId('profile-name')).toBeInViewport();
  await expect(profile.getByRole('progressbar')).toHaveAttribute('value', '45');
  await page.screenshot({ path: info.outputPath('profile-mobile.jpg'), type: 'jpeg' });
  await profile.getByRole('tab', { name: 'Khung viền' }).click();
  await expect(profile.getByRole('button', { name: 'Băng tuyết' })).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: info.outputPath('profile-frames-mobile.jpg'), type: 'jpeg' });
  await page.mouse.click(2, 2);
  await expect(profile).toHaveCount(0);
  await expect(page).toHaveURL(/\/\?view=modes$/);
  await expect(page.getByTestId('lobby-mode-screen')).toBeVisible();
  // This checks navigation, not the PvP fire transition; under software WebGL that animation
  // can outlast the expect timeout, so skip it the same way the other mode tests do.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByTestId('lobby-multiplayer').click();
  await expect(page).toHaveURL(/\/pvp$/);
  await page.getByRole('link', { name: 'Về sảnh', exact: true }).click();
  await expect(page).toHaveURL(/\/\?view=modes$/);
  await expect(page.getByTestId('lobby-mode-screen')).toBeVisible();
});
