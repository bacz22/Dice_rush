import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { expect, test } from '@playwright/test';
import { signIn } from './signed-race';

test('four new maps preview their original 3D scenes and unique ambient animations', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 940 });
  await signIn(page);
  await page.goto('/adventure?view=shop&item=board-dragon');
  const sample = page.getByTestId('map-skin-preview');
  const frames: Buffer[] = [];
  for (const [id, vibe, animated, motion] of [
    ['dragon', 'dragon-sparks', '.expansion-mote', 'dragon-sparks'],
    ['future', 'neon-signals', '.expansion-mote', 'neon-signals'],
    ['journey', 'golden-clouds', '.expansion-cloud', 'golden-clouds'],
    ['tet', 'spring-lanterns', '.expansion-lantern', 'spring-lanterns'],
  ]) {
    await page.getByTestId('shop-item-board-' + id).click();
    await expect(sample).toHaveAttribute('data-skin-theme', id);
    await expect(sample.locator('canvas')).toBeVisible();
    const scenery = sample.locator(`[data-atmosphere="${vibe}"]`);
    await expect(scenery.locator(animated).first()).toHaveCSS('animation-name', motion);
    await expect(scenery).toHaveCSS('pointer-events', 'none');
    const actor = sample.locator(`[data-scenic-actor="${id}"]`);
    await expect(actor.locator('svg.scenic-actor-art')).toBeVisible();
    await expect(actor).toHaveCSS('animation-name', id === 'tet' ? 'scenic-lion-parade' : 'scenic-flight');
    const before = await actor.evaluate((node) => getComputedStyle(node).transform);
    await expect.poll(() => actor.evaluate((node) => getComputedStyle(node).transform)).not.toBe(before);
    if (id === 'journey') {
      const legend = page.getByRole('list', { name: 'Các cảnh Tây Du Ký' });
      for (const name of ['Ngũ Hành Sơn', 'Hỏa Diệm Sơn', 'Bàn Tơ Động', 'Linh Sơn']) await expect(legend).toContainText(name);
      const destination = sample.getByTestId('journey-finish-label');
      await expect(destination).toHaveText(/Linh Sơn/);
      await expect(destination).toBeVisible();
      await expect(sample.locator('.board-render')).toHaveAttribute('data-finish-landmark', 'linh-son');
    }
    if (id === 'tet') {
      await expect.poll(() => actor.evaluate((node) => (node as HTMLElement).style.getPropertyValue('--lion-x'))).toMatch(/px$/);
      const left = await actor.evaluate((node) => (node as HTMLElement).style.getPropertyValue('--lion-x'));
      await page.getByRole('button', { name: 'Xem gần' }).click();
      await expect.poll(() => actor.evaluate((node) => (node as HTMLElement).style.getPropertyValue('--lion-x'))).not.toBe(left);
      await page.getByRole('button', { name: 'Toàn cảnh' }).click();
    }
    const oldActor = await actor.elementHandle();
    await page.getByRole('button', { name: 'Phát lại cảnh' }).click();
    await expect.poll(() => oldActor!.evaluate((node) => node.isConnected)).toBe(false);
    await actor.evaluate((node) => {
      for (const anim of node.getAnimations({ subtree: true })) {
        anim.pause();
        if ((anim.effect as KeyframeEffect).target === node) anim.currentTime = 1300;
      }
    });
    const frame = await sample.screenshot({ path: info.outputPath('expansion-' + id + '.jpg'), type: 'jpeg' });
    expect(frames.some((other) => other.equals(frame))).toBe(false);
    frames.push(frame);
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(sample.locator('.expansion-atmo')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Phát lại cảnh' })).toHaveCount(0);
});

test('purchased Future and Journey skins equip without changing the race graph', async ({ page }) => {
  const databaseUrl = process.env.DICE_RUSH_TEST_DATABASE_URL!;
  if (!/^dice_rush(?:_\w+)*_test$/.test(new URL(databaseUrl).pathname.slice(1))) throw new Error('Isolated test database required');
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  const credentials = { email: `${randomUUID()}@new-maps.test`, password: 'Race-NewMaps-2026!', displayName: 'Tay đua tương lai' };
  try {
    expect((await page.request.post('/api/v1/auth/register', { data: credentials })).ok()).toBeTruthy();
    const player = await db.user.findUniqueOrThrow({ where: { email: credentials.email } });
    await db.wallet.upsert({ where: { playerId: player.id }, create: { playerId: player.id, gold: 400 }, update: { gold: 400 } });
    const login = await page.request.post('/api/v1/auth/login', { data: credentials });
    expect(login.ok()).toBeTruthy();
    const { accessToken } = await login.json();
    const headers = { authorization: `Bearer ${accessToken}` };
    const before = await page.request.post('/api/demo/matches', { data: { course: 'standard' }, headers });
    expect(before.ok()).toBeTruthy();
    const beforeBoard = (await before.json()).snapshot.board;
    await page.goto('/adventure?view=shop&item=board-future');
    await page.getByTestId('shop-buy-board-future').click();
    await expect(page.getByTestId('shop-confirm')).toHaveAttribute('data-price', '400');
    await page.getByTestId('shop-confirm').click();
    await expect(page.getByTestId('shop-result')).toHaveAttribute('data-item', 'board-future');
    await page.getByTestId('nav-collection').click();
    await page.getByRole('button', { name: 'Skin bản đồ', exact: true }).click();
    await page.getByTestId('cosmetic-equip-board-future').click();
    await expect(page.getByTestId('cosmetic-equip-board-future')).toHaveText('Đã trang bị');
    const match = page.waitForResponse((res) => res.url().endsWith('/api/demo/matches') && res.request().method() === 'POST');
    await page.goto('/play?course=standard');
    const afterBoard = (await (await match).json()).snapshot.board;
    expect(afterBoard.nodes).toEqual(beforeBoard.nodes);
    expect(afterBoard.edges).toEqual(beforeBoard.edges);
    await expect(page.locator('[data-map-theme="future"] .board-render canvas')).toBeVisible();
    await expect(page.locator('[data-map-theme="future"] [data-atmosphere="neon-signals"]')).toBeVisible();
    await expect(page.locator('[data-map-theme="future"] [data-scenic-actor="future"] svg')).toBeVisible();
    await expect(page.locator('[data-map-theme="future"] [data-scenic-actor="future"]')).toHaveCSS('pointer-events', 'none');

    // Buy Journey in the same isolated test account and check the themed destination in a real race.
    await db.wallet.update({ where: { playerId: player.id }, data: { gold: 400 } });
    const renewed = await page.request.post('/api/v1/auth/login', { data: credentials });
    expect(renewed.ok()).toBeTruthy();
    const journeyToken = (await renewed.json()).accessToken;
    const journeyPurchase = await page.request.post('/api/v1/shop/purchase', {
      headers: { authorization: `Bearer ${journeyToken}` },
      data: { itemId: 'board-journey', expectedPrice: 400, requestId: randomUUID() },
    });
    expect(journeyPurchase.ok()).toBeTruthy();
    expect(await journeyPurchase.json()).toMatchObject({ itemId: 'board-journey', price: 400 });
    await page.goto('/adventure?view=collection');
    await page.getByRole('button', { name: 'Skin bản đồ', exact: true }).click();
    await page.getByTestId('cosmetic-equip-board-journey').click();
    await expect(page.getByTestId('cosmetic-equip-board-journey')).toHaveText('Đã trang bị');
    const journeyMatch = page.waitForResponse((res) => res.url().endsWith('/api/demo/matches') && res.request().method() === 'POST');
    await page.goto('/play?course=standard');
    const { snapshot } = await (await journeyMatch).json();
    expect(snapshot.board.finishNodeId).toBe(beforeBoard.finishNodeId);
    expect(snapshot.board.edges).toEqual(beforeBoard.edges);
    await expect(page.getByTestId('journey-finish-label')).toBeVisible();
  } finally {
    try { await db.user.deleteMany({ where: { email: credentials.email } }); }
    finally { await db.$disconnect(); }
  }
});
