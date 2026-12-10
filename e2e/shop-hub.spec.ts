import { PrismaClient } from '@prisma/client';
import { expect, test, type Page } from '@playwright/test';
import type { ShopActionReceipt } from '../packages/shared-types/src/shop';
import { signIn } from './signed-race';

async function confirmAction(page: Page) {
  const response = page.waitForResponse((entry) => entry.url().endsWith('/api/v1/shop/actions') && entry.request().method() === 'POST');
  await page.getByTestId('shop-action-confirm').click();
  const completed = await response;
  expect(completed.ok()).toBeTruthy();
  return await completed.json() as ShopActionReceipt;
}

test('gacha stays over the lobby and adds both banners’ rewards to the real inventory', async ({ page }, info) => {
  await signIn(page);
  await page.goto('/?view=modes');
  const url = page.url();
  const trigger = page.getByTestId('nav-shop');
  await trigger.click();
  const shop = page.getByRole('dialog', { name: 'Cửa hàng', exact: true });
  await expect(shop.getByTestId('shop-draw-pawn-10')).toHaveAccessibleName(/1\.200 vàng/);
  await expect(shop.getByTestId('shop-draw-dice-1')).toHaveAccessibleName(/150 vàng/);
  await expect(page).toHaveURL(url);
  let previousSection = -Infinity;
  for (const name of ['gacha', 'resources', 'pass', 'skins']) {
    const section = shop.getByTestId(`shop-hub-section-${name}`);
    await expect(section).toBeVisible();
    const top = (await section.boundingBox())!.y;
    expect(top).toBeGreaterThan(previousSection);
    previousSection = top;
  }
  await page.screenshot({ path: info.outputPath('cua-hang-gacha.jpg'), type: 'jpeg', animations: 'disabled' });

  await shop.getByTestId('shop-offer-gold-demo').click();
  expect((await confirmAction(page)).gold).toBe(1200);
  await expect(page.getByTestId('wallet-gold')).toHaveAttribute('data-value', '1200');
  await expect(shop.getByTestId('shop-offer-gold-demo')).toBeDisabled();

  await shop.getByTestId('shop-draw-pawn-10').click();
  const ten = await confirmAction(page);
  expect(ten.action).toEqual({ kind: 'draw', bannerId: 'pawn', count: 10, expectedPrice: 1200 });
  expect(ten.rewards).toHaveLength(10);
  const duplicates = ten.rewards.filter((reward) => reward.kind === 'cosmetic' && reward.duplicate);
  expect(ten.gold).toBe(duplicates.length * 50);
  await expect(shop.getByTestId('shop-action-result')).toContainText('Kết quả ×10');

  await shop.getByTestId('shop-draw-dice-1').click();
  const one = await confirmAction(page);
  const reward = one.rewards[0];
  expect(one.action).toEqual({ kind: 'draw', bannerId: 'dice', count: 1, expectedPrice: 150 });
  expect(one.gold).toBe(ten.gold - 150);
  if (reward?.kind !== 'cosmetic') throw new Error('The dice banner did not award a cosmetic.');
  await expect(shop.getByTestId('shop-action-result')).toContainText(reward.item.name);
  await shop.getByRole('button', { name: 'Túi đồ', exact: true }).click();
  const inventory = page.getByRole('dialog', { name: 'Túi đồ', exact: true });
  await inventory.getByRole('button', { name: 'Xúc xắc', exact: true }).click();
  const equip = inventory.getByTestId(`cosmetic-equip-${reward.item.id}`);
  await equip.click();
  await expect(equip).toHaveText('Đã trang bị');
  await inventory.getByRole('button', { name: 'Đóng Túi đồ' }).click();
  await expect(page).toHaveURL(url);
});

test('mock rewards persist, and purchased VIP is available in Adventure', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const databaseUrl = process.env.DICE_RUSH_TEST_DATABASE_URL
    ?? 'postgresql://dice_rush:dice_rush_dev@127.0.0.1:5432/dice_rush_test?schema=public';
  if (!/^dice_rush(?:_\w+)*_test$/.test(new URL(databaseUrl).pathname.slice(1))) throw new Error('Shop fixture requires an isolated test database.');
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  const player = await signIn(page);
  try {
    const initialDice = { dice: 22, diceUpdatedAt: new Date() };
    await db.wallet.upsert({ where: { playerId: player.id }, create: { playerId: player.id, ...initialDice }, update: initialDice });
    await page.goto('/?view=modes');
    const trigger = page.getByTestId('nav-shop');
    await trigger.click();
    const shop = page.getByRole('dialog', { name: 'Cửa hàng', exact: true });
    await shop.getByTestId('shop-offer-ad-dice').click();
    await expect(page.getByTestId('shop-action-confirm')).toHaveText('Nhận xúc xắc');
    expect((await confirmAction(page)).rewards).toEqual([{ kind: 'dice', amount: 3 }]);
    await expect(page.getByTestId('wallet-dice')).toHaveAttribute('data-value', '25');
    await expect(shop.getByTestId('shop-offer-ad-dice')).toBeDisabled();

    await shop.getByTestId('shop-offer-vip-demo').click();
    expect((await confirmAction(page)).rewards).toEqual([{ kind: 'entitlement', productId: 'vip-demo' }]);
    await shop.getByTestId('shop-offer-adventure-pass').click();
    expect((await confirmAction(page)).rewards).toEqual([{ kind: 'entitlement', productId: 'adventure-pass' }]);
    await expect(shop.getByTestId('shop-offer-adventure-pass')).toHaveText('Đã sở hữu');
    await expect.poll(() => shop.evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: info.outputPath('cua-hang-pass-mobile.jpg'), type: 'jpeg', animations: 'disabled' });

    await page.reload();
    await trigger.click();
    await expect(shop.getByTestId('shop-offer-adventure-pass')).toHaveText('Đã sở hữu');
    await shop.getByRole('button', { name: 'Đóng Cửa hàng' }).click();
    await expect(trigger).toBeFocused();
    await page.getByTestId('lobby-adventure').click();
    const automatic = page.getByTestId('journey-auto-roll');
    const speed = page.getByTestId('journey-speed');
    await expect(automatic).toHaveAttribute('aria-pressed', 'false');
    await expect(speed).toHaveAttribute('aria-pressed', 'false');
    await expect(speed).toBeEnabled();
    await speed.click();
    const rolled = page.waitForResponse((entry) => entry.url().includes('/api/v1/adventure/journeys/') &&
      entry.url().endsWith('/commands') && entry.request().method() === 'POST' && entry.request().postDataJSON().type === 'ROLL_DICE');
    await automatic.click();
    await expect(page.getByTestId('dice-drop')).toHaveCSS('--drop-ms', '380ms');
    expect((await rolled).ok()).toBeTruthy();
    await automatic.click();
  } finally {
    try { await db.user.deleteMany({ where: { id: player.id } }); }
    finally { await db.$disconnect(); }
  }
});
