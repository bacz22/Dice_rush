import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { expect, test } from '@playwright/test';
import { impactStyle } from '../apps/web/src/board-media/tile-impacts';

test('Gold shop confirms the price, debits once and keeps ownership after reload', async ({ page }) => {
  const databaseUrl = process.env.DICE_RUSH_TEST_DATABASE_URL
    ?? 'postgresql://dice_rush:dice_rush_dev@127.0.0.1:5432/dice_rush_test?schema=public';
  if (!/^dice_rush(?:_\w+)*_test$/.test(new URL(databaseUrl).pathname.slice(1))) {
    throw new Error('Shop Playwright fixture requires an isolated Dice Rush test database.');
  }
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  const credentials = { email: `${randomUUID()}@shop.test`, password: 'Shop-Racer-2026!', displayName: 'Shop Racer' };
  try {
    const registration = await page.request.post('/api/v1/auth/register', { data: credentials });
    expect(registration.ok()).toBeTruthy();
    const player = await db.user.findUniqueOrThrow({ where: { email: credentials.email } });
    await db.wallet.upsert({ where: { playerId: player.id }, create: { playerId: player.id, gold: 300 }, update: { gold: 300 } });
    const login = await page.request.post('/api/v1/auth/login', { data: credentials });
    expect(login.ok()).toBeTruthy();

    await page.goto('/?view=modes&panel=shop');
    await page.getByTestId('shop-item-pawn-jade').click();
    const buy = page.getByTestId('shop-buy-pawn-jade');
    const gold = page.getByTestId('wallet-gold');
    const receipt = page.getByTestId('shop-result');
    await expect(gold).toHaveAttribute('data-value', '300');
    await buy.click();
    await expect(page.getByTestId('shop-confirm')).toHaveAttribute('data-price', '100');
    const dialog = page.getByRole('dialog', { name: 'Mua Kiểm Lâm Ngọc Bích?' });
    await expect(dialog).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(buy).toBeFocused();
    await expect(gold).toHaveAttribute('data-value', '300');

    await buy.click();
    await page.getByTestId('shop-confirm').click();
    await expect(receipt).toHaveAttribute('data-item', 'pawn-jade');
    await expect(receipt).toHaveAttribute('data-price', '100');
    await expect(gold).toHaveAttribute('data-value', '200');
    await expect(buy).toBeDisabled();

    await page.reload();
    await expect(page.getByRole('dialog', { name: 'Cửa hàng' })).toBeVisible();
    await page.getByTestId('shop-item-pawn-jade').click();
    await expect(gold).toHaveAttribute('data-value', '200');
    await expect(buy).toBeDisabled();
    expect(await db.walletTransaction.count({ where: { playerId: player.id } })).toBe(1);

    await page.getByRole('dialog', { name: 'Cửa hàng' }).getByRole('button', { name: 'Túi đồ', exact: true }).click();
    const equipped = page.getByTestId('cosmetic-equip-pawn-jade');
    await equipped.click();
    await expect(equipped).toHaveText('Đã trang bị');
    await page.addInitScript((holdAt) => {
      const schedule = window.setTimeout.bind(window);
      window.setTimeout = ((fn: TimerHandler, ms?: number, ...args: unknown[]) =>
        schedule(fn, ms === holdAt ? 3500 : ms, ...args)) as typeof window.setTimeout;
    }, impactStyle.COIN.lifetime + 25);
    await page.goto('/play?course=standard');
    await expect(page.locator('[data-map-theme]')).toHaveAttribute('data-pawn-skin', 'pawn-jade');
    await expect(page.locator('.board-render canvas')).toBeVisible();
    await page.getByTestId('roll-double').click();
    await page.getByTestId('path-choice-e3').click();
    const impact = page.locator('[data-tile-impact="COIN"][data-impact-node="n8"]');
    await expect(impact).toBeAttached({ timeout: 18000 });
    const signature = impact.locator('[data-pawn-impact="crystal"]');
    await expect(signature).toHaveAttribute('data-pawn-impact-demo', 'false');
    await expect(signature.locator('.pawn-impact-crest')).toHaveCSS('animation-name', 'pawn-leaf');
    await expect(impact.locator('.tile-impact-title')).toHaveText('+1 xu');
  } finally {
    try {
      await db.user.deleteMany({ where: { email: credentials.email } });
    } finally {
      await db.$disconnect();
    }
  }
});
