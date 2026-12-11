import { PrismaClient } from '@prisma/client';
import { expect, test } from '@playwright/test';
import { signIn } from './signed-race';

test('lobby achievements scrolls through every milestone and loads updated progress', async ({ page }, info) => {
  const databaseUrl = process.env.DICE_RUSH_TEST_DATABASE_URL
    ?? 'postgresql://dice_rush:dice_rush_dev@127.0.0.1:5432/dice_rush_test?schema=public';
  if (!/^dice_rush(?:_\w+)*_test$/.test(new URL(databaseUrl).pathname.slice(1))) throw new Error('Achievement fixture requires an isolated test database.');
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  const player = await signIn(page);
  const stage = { playerId: player.id, stageId: 'green-1' };
  try {
    const at = new Date();
    await db.adventureProgress.create({ data: { ...stage, wins: 1, bestStars: 2 } });
    await db.playerAchievement.create({ data: { playerId: player.id, achievementId: 'first-finish', unlockedAt: at, rewardedAt: at } });
    await db.wallet.upsert({ where: { playerId: player.id }, create: { playerId: player.id, gold: 50 }, update: { gold: 50 } });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/?view=modes');
    const lobbyUrl = page.url();
    const button = page.getByTestId('nav-achievements');
    await button.click();
    const dialog = page.getByRole('dialog', { name: 'Thành tựu', exact: true });
    const cards = dialog.getByRole('article');
    const first = dialog.getByTestId('achievement-card-first-finish');
    const stars = dialog.getByTestId('achievement-card-explorer-stars');
    const last = dialog.getByTestId('achievement-card-journey-completed');
    const close = dialog.getByRole('button', { name: 'Đóng Thành tựu' });
    await expect(cards).toHaveCount(10);
    await expect(dialog.getByRole('progressbar')).toHaveCount(10);
    await expect(first).toContainText('Đã cộng vào ví');
    await expect(stars.getByRole('progressbar')).toHaveAttribute('value', '2');
    await expect(stars.getByRole('progressbar')).toHaveAttribute('max', '12');
    await expect(page).toHaveURL(lobbyUrl);
    const desktopFirst = (await first.boundingBox())!;
    const desktopThird = (await cards.nth(2).boundingBox())!;
    const desktopFourth = (await cards.nth(3).boundingBox())!;
    expect(desktopThird.y).toBe(desktopFirst.y);
    expect(desktopThird.x).toBeGreaterThan(desktopFirst.x);
    expect(desktopFourth.y).toBeGreaterThan(desktopFirst.y);
    await page.screenshot({ path: info.outputPath('thanh-tuu-desktop.jpg'), type: 'jpeg', animations: 'disabled' });

    await page.setViewportSize({ width: 667, height: 375 });
    await first.hover();
    await page.mouse.wheel(0, 1800);
    await expect(last).toBeInViewport();
    await expect(close).toBeInViewport();
    await expect.poll(() => dialog.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    await expect.poll(() => dialog.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: info.outputPath('thanh-tuu-cuon.jpg'), type: 'jpeg', animations: 'disabled' });
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(button).toBeFocused();

    await db.adventureProgress.update({ where: { playerId_stageId: stage }, data: { bestStars: 3 } });
    await button.click();
    await expect(stars.getByRole('progressbar')).toHaveAttribute('value', '3');
    await expect.poll(() => dialog.evaluate((element) => element.scrollTop)).toBe(0);

    await page.setViewportSize({ width: 390, height: 844 });
    const mobileFirst = (await first.boundingBox())!;
    const mobileSecond = (await cards.nth(1).boundingBox())!;
    expect(mobileSecond.x).toBe(mobileFirst.x);
    expect(mobileSecond.y).toBeGreaterThan(mobileFirst.y);
    await expect.poll(() => dialog.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
  } finally {
    try { await db.user.deleteMany({ where: { id: player.id } }); }
    finally { await db.$disconnect(); }
  }
});
