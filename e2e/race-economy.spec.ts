import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { expect, test } from '@playwright/test';

test('a completed signed-in race earns Gold, then paid map and pawn equip for the next race', async ({ page }) => {
  test.setTimeout(115_000);
  const databaseUrl = process.env.DICE_RUSH_TEST_DATABASE_URL
    ?? 'postgresql://dice_rush:dice_rush_dev@127.0.0.1:5432/dice_rush_test?schema=public';
  if (!/^dice_rush(?:_\w+)*_test$/.test(new URL(databaseUrl).pathname.slice(1))) throw new Error('Run only against an isolated Dice Rush test database.');
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  const credentials = { email: `${randomUUID()}@race-gold.test`, password: 'Gold-Racer-2026!', displayName: 'Tay đua vàng' };
  try {
    expect((await page.request.post('/api/v1/auth/register', { data: credentials })).ok()).toBeTruthy();
    const racer = await db.user.findUniqueOrThrow({ where: { email: credentials.email } });
    const login = await page.request.post('/api/v1/auth/login', { data: credentials });
    expect(login.ok()).toBeTruthy();
    const { accessToken } = await login.json();
    const headers = { authorization: `Bearer ${accessToken}` };
    const wallet = async () => (await db.wallet.findUnique({ where: { playerId: racer.id } }))?.gold ?? 0;
    expect(await wallet()).toBe(0);
    expect((await page.request.patch('/api/v1/inventory/equip', { data: { itemId: 'board-frost' }, headers })).status()).toBe(403);
    expect((await page.request.patch('/api/v1/inventory/equip', { data: { itemId: 'pawn-jade' }, headers })).status()).toBe(403);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    // This scenario tests economy, not the dice hold (covered by turn-pacing.spec.ts).
    await page.addInitScript(() => {
      const schedule = window.setTimeout.bind(window);
      window.setTimeout = ((fn: TimerHandler, ms?: number, ...args: unknown[]) =>
        schedule(fn, ms === 920 ? 120 : ms, ...args)) as typeof window.setTimeout;
    });
    await page.goto('/');
    await page.getByTestId('lobby-mode-open').click();
    await expect(page.getByTestId('wallet-gold')).toHaveAttribute('data-value', '0');
    await page.getByTestId('lobby-bot').click();
    await page.getByTestId('lobby-play-short').click();
    await expect(page.locator('[data-map-theme]')).toHaveAttribute('data-map-theme', 'forest');
    const matchResult = page.getByTestId('match-result');
    const next = page.locator('[data-testid^="path-choice-"]:enabled,[data-testid="roll-normal"]:enabled,[data-testid="match-result"]').first();
    for (let action = 0; action < 50; action++) {
      await expect(next).toBeVisible();
      if (await next.getAttribute('data-testid') === 'match-result') break;
      await next.click();
    }
    await expect(matchResult).toBeVisible();
    const earned = page.getByTestId('race-gold-reward');
    await expect(earned).toHaveAttribute('data-gold', /^[1-9]\d*$/);
    const gold = Number(await earned.getAttribute('data-gold'));
    expect(await wallet()).toBe(gold);
    expect(await db.walletTransaction.count({ where: { playerId: racer.id, reason: 'DEMO_MATCH_COMPLETED' } })).toBe(1);

    // Seed earlier play, not this race's credit, so those earned coins are necessary for the purchase.
    await db.wallet.update({ where: { playerId: racer.id }, data: { gold: { increment: 399 } } });
    await matchResult.getByRole('link', { name: /Cửa hàng/ }).click();
    for (const [item, price] of [['board-frost', 300], ['pawn-jade', 100]] as const) {
      await page.getByTestId(`shop-item-${item}`).click();
      await page.getByTestId(`shop-buy-${item}`).click();
      await expect(page.getByTestId('shop-confirm')).toHaveAttribute('data-price', String(price));
      await page.getByTestId('shop-confirm').click();
      await expect(page.getByTestId('shop-result')).toHaveAttribute('data-item', item);
    }
    expect(await wallet()).toBe(gold - 1);
    await page.getByRole('link', { name: 'Dice Rush, về sảnh' }).click();
    await page.getByTestId('nav-collection').click();
    const bag = page.getByRole('dialog', { name: 'Túi đồ' });
    await expect(bag).toBeVisible();
    await page.getByTestId('cosmetic-equip-pawn-jade').click();
    await expect(page.getByTestId('cosmetic-equip-pawn-jade')).toHaveText('Đã trang bị');
    await page.getByRole('button', { name: 'Skin bản đồ', exact: true }).click();
    await page.getByTestId('cosmetic-equip-board-frost').click();
    await expect(page.getByTestId('cosmetic-equip-board-frost')).toHaveText('Đã trang bị');
    await bag.getByRole('button', { name: 'Đóng Túi đồ' }).click();
    await expect(page).toHaveURL(/\/\?view=modes$/);
    await expect(page.getByTestId('race-loadout')).toHaveAttribute('data-board', 'board-frost');
    await expect(page.getByTestId('race-loadout')).toHaveAttribute('data-pawn', 'pawn-jade');
    await page.getByTestId('lobby-bot').click();
    await page.getByTestId('lobby-play-short').click();
    const course = page.locator('[data-map-theme]');
    await expect(course).toHaveAttribute('data-map-theme', 'frost');
    await expect(course.locator('[data-atmosphere="snow"] .atmo-particle').first()).toHaveCSS('animation-name', 'none');
    await expect(course).toHaveAttribute('data-pawn-skin', 'pawn-jade');
    await expect(course.locator('canvas')).toBeVisible();
  } finally {
    try { await db.user.deleteMany({ where: { email: credentials.email } }); }
    finally { await db.$disconnect(); }
  }
});
