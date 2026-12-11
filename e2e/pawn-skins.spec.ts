import { signIn } from './signed-race';
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

async function collection(page: Page) {
  const credentials = { email: `${randomUUID()}@preview.test`, password: 'Preview-Racer-2026!', displayName: 'Tay đua mới' };
  expect((await page.request.post('/api/v1/auth/register', { data: credentials })).ok()).toBeTruthy();
  expect((await page.request.post('/api/v1/auth/login', { data: credentials })).ok()).toBeTruthy();
  await page.goto('/?view=modes&panel=inventory');
}

test('players can inspect all four 3D miniatures without equipping locked pawns', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await collection(page);
  const preview = page.getByTestId('pawn-preview');
  const stage = page.getByTestId('pawn-preview-stage');
  const frames: Buffer[] = [];
  for (const [id, shape, name] of [['classic','classic','Kỵ Sĩ Vàng'],['ember','flame','Thợ Mỏ Tàn Lửa'],
    ['jade','crystal','Kiểm Lâm Ngọc Bích'],['comet','comet','Pháp Sư Sao Chổi']]) {
    await page.getByRole('button', { name: new RegExp(name) }).click();
    await expect(preview).toHaveAttribute('data-preview-shape', shape);
    await expect(stage.locator('canvas')).toBeVisible();
    await expect(page.getByTestId(`cosmetic-equip-pawn-${id}`)).toBeDisabled();
    const screenshot = await stage.screenshot({ path: info.outputPath(`miniature-${id}.png`) });
    expect(frames.some((previous) => previous.equals(screenshot))).toBe(false);
    frames.push(screenshot);
  }
  await page.getByRole('button', { name: 'Xoay mẫu' }).click();
  await expect(stage).toHaveAttribute('data-preview-angle', 'side');
  expect((await stage.screenshot()).equals(frames[3])).toBe(false);
  expect(errors).toEqual([]);
});

test('locked shop skins replay four tile effects without spending Gold', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto('/?view=modes&panel=shop');
  const stage = page.getByTestId('pawn-preview-stage');
  const gold = page.getByTestId('wallet-gold');
  await expect(gold).toHaveAttribute('data-value', '0');
  const symbols = new Set<string | null>();
  const motions = { BOOST: 'pawn-updraft', TRAP: 'pawn-deflect', COIN: 'pawn-scatter', MYSTERY: 'pawn-spiral' } as const;
  for (const [id, shape] of [['ember', 'flame'], ['jade', 'crystal'], ['comet', 'comet']]) {
    await page.getByTestId('shop-item-pawn-' + id).click();
    await expect(stage.locator('canvas')).toBeVisible();
    const fx = stage.locator('[data-pawn-impact="' + shape + '"]');
    for (const kind of ['BOOST', 'TRAP', 'COIN', 'MYSTERY'] as const) {
      const button = page.getByTestId('pawn-demo-' + kind.toLowerCase());
      await button.click();
      await expect(fx).toHaveAttribute('data-pawn-impact-kind', kind);
      await expect(fx.locator('.pawn-impact-particle').first()).toHaveCSS('animation-name', motions[kind]);
    }
    const button = page.getByTestId('pawn-demo-mystery');
    const old = await fx.elementHandle();
    await button.click();
    await expect.poll(() => old!.evaluate((node) => node.isConnected)).toBe(false);
    symbols.add(await fx.locator('.pawn-impact-crest path').getAttribute('d'));
    await fx.evaluate((node) => {
      for (const anim of node.getAnimations({ subtree: true })) {
        anim.pause();
        anim.currentTime = 860;
      }
    });
    await stage.screenshot({ path: info.outputPath('signature-' + id + '.png') });
  }
  expect(symbols.size).toBe(3);
  await expect(gold).toHaveAttribute('data-value', '0');
  await expect(page.getByTestId('shop-confirm')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByTestId('pawn-demo-boost').click();
  await expect(stage.locator('.pawn-impact-seal')).toHaveCSS('animation-name', 'none');
  await expect(stage.locator('.pawn-impact-seal')).toBeVisible();
});

test('the launcher loadout and controls fit a phone-width viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto('/');
  await expect(page.getByTestId('race-loadout')).toHaveAttribute('data-pawn', 'pawn-classic');
  await expect(page.getByTestId('lobby-mode-open')).toBeInViewport();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});
