import { expect, test } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import { signIn } from './signed-race';

test('lobby quests shows two daily bars and opens live daily and weekly progress', async ({ page }, info) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await signIn(page);
  await page.goto('/?view=modes');
  const lobbyUrl = page.url();
  const button = page.getByTestId('nav-quests');
  const dailyBars = page.getByTestId('lobby-daily-quests');
  const rolls = dailyBars.getByRole('progressbar', { name: 'Tung xúc xắc 20 lần' });
  await expect(button).toHaveAccessibleName('Nhiệm vụ');
  await expect(dailyBars.getByRole('progressbar')).toHaveCount(2);
  await expect(rolls).toHaveAttribute('value', '0');
  await expect(dailyBars).toBeInViewport({ ratio: 1 });
  const buttonBounds = (await button.boundingBox())!;
  const barBounds = (await dailyBars.boundingBox())!;
  expect(barBounds.y).toBeGreaterThanOrEqual(buttonBounds.y + buttonBounds.height);

  await button.click();
  const book = page.getByRole('dialog', { name: 'Nhiệm vụ', exact: true });
  const daily = book.getByTestId('quest-book-daily');
  const weekly = book.getByTestId('quest-book-weekly');
  await expect(daily.getByRole('heading', { name: 'Nhiệm vụ hằng ngày' })).toBeVisible();
  await expect(weekly.getByRole('heading', { name: 'Nhiệm vụ hằng tuần' })).toBeVisible();
  await expect(weekly.getByRole('progressbar')).toHaveAttribute('max', '60');
  await expect(page).toHaveURL(lobbyUrl);
  await page.keyboard.press('Escape');
  await expect(book).toHaveCount(0);
  await expect(button).toBeFocused();

  let releaseRoll!: () => void;
  const heldRoll = new Promise<void>((resolve) => { releaseRoll = resolve; });
  const commands = '**/api/v1/adventure/journeys/*/commands';
  await page.route(commands, async (route) => {
    await heldRoll;
    await route.continue();
  });
  const request = page.waitForRequest((entry) => entry.url().endsWith('/commands') && entry.method() === 'POST');
  const rolled = page.waitForResponse((response) => response.url().endsWith('/commands') && response.request().method() === 'POST');
  try {
    await page.getByTestId('lobby-adventure').click();
    await request;
    const refreshed = page.waitForResponse((response) => response.url().endsWith('/api/v1/quests') && response.ok());
    await page.getByTestId('adventure-home').click();
    await expect(page).toHaveURL(lobbyUrl);
    expect((await (await refreshed).json()).quests[0].progress).toBe(0);
  } finally {
    releaseRoll();
  }
  expect(await (await rolled).json()).toMatchObject({ ok: true });
  await expect(rolls).toHaveAttribute('value', '1');
  await page.screenshot({ path: info.outputPath('nhiem-vu-sanh.jpg'), type: 'jpeg', animations: 'disabled' });

  await page.setViewportSize({ width: 1440, height: 900 });
  await button.click();
  await expect(daily.getByRole('progressbar', { name: 'Tung xúc xắc 20 lần' })).toHaveAttribute('value', '1');
  await expect(weekly.getByRole('progressbar')).toHaveAttribute('value', '1');
  await page.screenshot({ path: info.outputPath('nhiem-vu-ngay-tuan.jpg'), type: 'jpeg', animations: 'disabled' });
});

test('lobby quests retries a lost claim response and updates the Gold counter once', async ({ page }) => {
  const databaseUrl = process.env.DICE_RUSH_TEST_DATABASE_URL
    ?? 'postgresql://dice_rush:dice_rush_dev@127.0.0.1:5432/dice_rush_test?schema=public';
  if (!/^dice_rush(?:_\w+)*_test$/.test(new URL(databaseUrl).pathname.slice(1))) throw new Error('Quest fixture requires an isolated test database.');
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  const player = await signIn(page);
  const periodId = new Date().toISOString().slice(0, 10);
  try {
    await db.questProgress.create({ data: { playerId: player.id, questId: 'roll-20', periodId, count: 20 } });
    const attempts: string[] = [];
    await page.route('**/api/v1/quests/roll-20/claim', async (route) => {
      attempts.push(route.request().postDataJSON().periodId);
      if (attempts.length === 1) {
        await route.fetch();
        await route.abort();
      } else await route.continue();
    });
    await page.goto('/?view=modes');
    await page.getByTestId('nav-quests').click();
    const claim = page.getByTestId('quest-claim-roll-20');
    await claim.click();
    await expect(claim).toHaveText('Đã nhận thưởng');
    await expect(page.getByTestId('quest-book-daily').getByRole('status')).toHaveText('Đã nhận 25 vàng.');
    await expect(page.getByTestId('wallet-gold')).toHaveAttribute('data-value', '25');
    expect(attempts).toEqual([periodId, periodId]);
  } finally {
    try { await db.user.deleteMany({ where: { id: player.id } }); }
    finally { await db.$disconnect(); }
  }
});
