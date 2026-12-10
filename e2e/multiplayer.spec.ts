import { randomUUID } from 'node:crypto';
import { expect, test, type Browser, type BrowserContextOptions, type Page } from '@playwright/test';

async function enter(browser: Browser, baseURL: string, name: string, options: BrowserContextOptions = {}) {
  const context = await browser.newContext({ ...options, baseURL });
  const credentials = { email: `${randomUUID()}@multiplayer.test`, password: 'Test-Racers-2026!', displayName: name };
  const register = await context.request.post('/api/v1/auth/register', { data: credentials });
  expect(register.ok()).toBeTruthy();
  const login = await context.request.post('/api/v1/auth/login', { data: credentials });
  expect(login.ok()).toBeTruthy();
  const page = await context.newPage();
  await page.goto('/pvp');
  await expect(page.getByTestId('pvp-tab-rooms')).toBeEnabled();
  return { context, page };
}

async function createRoom(page: Page) {
  await page.getByTestId('pvp-tab-rooms').click();
  await page.getByTestId('mp-create-room').click();
}

async function enterRoomCode(page: Page, code: string) {
  await page.getByTestId('pvp-tab-rooms').click();
  await page.getByTestId('mp-join-code').fill(code);
}

async function finishRace(pages: Page[]) {
  const next = (page: Page) => page.locator('[data-testid="match-result"], [data-testid^="path-choice-"]:enabled, [data-testid="roll-normal"]:enabled').first();
  for (let i = 0; i < 100; i++) {
    let page: Page | undefined;
    await expect.poll(async () => {
      const options = await Promise.all(pages.map((candidate) => next(candidate).count()));
      page = pages[options.findIndex(Boolean)];
      return Boolean(page);
    }, { timeout: 15_000 }).toBe(true);
    const action = next(page!);
    if (await action.getAttribute('data-testid') === 'match-result') break;
    await action.click();
  }
  for (const page of pages) await expect(page.getByTestId('match-result')).toBeVisible();
  const results = await Promise.all(pages.map((page) => page.getByTestId('match-result').locator('h2').innerText()));
  expect(results.every((value) => /về đích|hết lượt|thắng|kết thúc/i.test(value))).toBe(true);
}

test('two players see the first pawn finish before the next button opens', async ({ browser, baseURL }) => {
  const [host, guest] = await Promise.all([enter(browser, baseURL!, 'Pace Host'), enter(browser, baseURL!, 'Pace Guest')]);
  try {
    await createRoom(host.page);
    const code = host.page.getByTestId('mp-room-code');
    await expect(code).toHaveValue(/\S+/);
    await enterRoomCode(guest.page, await code.inputValue());
    await guest.page.getByTestId('mp-join-room').click();
    await expect(guest.page.getByTestId('mp-room-code')).toBeVisible();
    await Promise.all([host, guest].map(({ page }) => page.getByTestId('mp-ready').click()));
    await host.page.getByTestId('mp-start').click();
    await host.page.getByTestId('roll-normal').click();
    const turn = guest.page.getByTestId('current-turn');
    const roll = guest.page.getByTestId('roll-normal');
    await expect(turn).toHaveAttribute('data-turn-number', '2');
    await expect(turn).toHaveAttribute('data-turn-pace', 'settling');
    await expect(roll).toBeDisabled();
    await expect(guest.page.getByTestId('dice-drop-result')).toHaveText('3');
    await expect(roll).toBeEnabled();
    await expect(turn).not.toHaveAttribute('data-turn-pace', 'settling');
    await roll.click();
    await expect(host.page.getByTestId('current-turn')).toHaveAttribute('data-turn-number', '3');
    await guest.page.locator('.race-utility').getByTestId('mp-game-back').click();
    const confirm = guest.page.getByRole('dialog', { name: 'Rời trận đang chơi?' });
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: 'Ở lại' }).click();
    await expect(confirm).toHaveCount(0);
  } finally {
    await Promise.all([host, guest].map(({ context }) => context.close()));
  }
});

test('centers the leave-race confirmation on desktop and mobile', async ({ browser, baseURL }) => {
  const [host, guest] = await Promise.all([enter(browser, baseURL!, 'Popup Host'), enter(browser, baseURL!, 'Popup Guest')]);
  try {
    await createRoom(host.page);
    const code = host.page.getByTestId('mp-room-code');
    await expect(code).toHaveValue(/\S+/);
    await enterRoomCode(guest.page, await code.inputValue());
    await guest.page.getByTestId('mp-join-room').click();
    await expect(guest.page.getByTestId('mp-room-code')).toBeVisible();
    await expect(guest.page.getByTestId('effect-settings-open')).toHaveCount(0);
    await Promise.all([host, guest].map(({ page }) => page.getByTestId('mp-ready').click()));
    await host.page.getByTestId('mp-start').click();
    await expect(guest.page.getByTestId('effect-settings-open')).toBeVisible();
    await guest.page.getByTestId('mp-game-back').click();
    const confirm = guest.page.getByRole('dialog', { name: 'Rời trận đang chơi?' });
    await expect(confirm).toBeVisible();
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      await guest.page.setViewportSize(viewport);
      await expect.poll(async () => {
        const box = await confirm.boundingBox();
        return box ? Math.max(Math.abs(box.x + box.width / 2 - viewport.width / 2),
          Math.abs(box.y + box.height / 2 - viewport.height / 2)) : Infinity;
      }).toBeLessThan(2);
    }
    await confirm.getByRole('button', { name: 'Ở lại' }).click();
    await expect(confirm).toHaveCount(0);
    await expect(guest.page.getByTestId('mp-game-back')).toBeVisible();
    await guest.page.getByTestId('mp-game-back').click();
    await confirm.getByTestId('mp-abandon-confirm').click();
    await expect(guest.page).toHaveURL(new URL('/?view=modes', baseURL!).href);
    await expect(guest.page.getByTestId('lobby-mode-screen')).toBeVisible();
    await expect(host.page.getByTestId('current-turn')).toBeVisible();
  } finally {
    await Promise.all([host, guest].map(({ context }) => context.close()));
  }
});

for (const count of [2, 4]) {
  test(`Private Room finishes with ${count} people`, async ({ browser, baseURL }) => {
    test.setTimeout(170_000);
    const clients = await Promise.all(Array.from({ length: count }, (_, index) => enter(browser, baseURL!, `Tay đua ${index + 1}`)));
    const pages = clients.map(({ page }) => page);
    const [host, ...guests] = pages;
    try {
      await createRoom(host);
      const codeInput = host.getByTestId('mp-room-code');
      await expect(codeInput).toBeVisible();
      const code = await codeInput.inputValue();
      await Promise.all(guests.map(async (guest) => {
        await enterRoomCode(guest, code);
        await guest.getByTestId('mp-join-room').click();
        await expect(guest.getByTestId('mp-room-code')).toHaveValue(code);
      }));
      for (const page of pages) {
        const occupied = page.locator('[data-testid^="mp-member-"][data-connected="true"]');
        await expect(occupied).toHaveCount(count);
      }
      await Promise.all(pages.map((page) => page.getByTestId('mp-ready').click()));
      await expect(host.getByTestId('mp-start')).toBeEnabled();
      await host.getByTestId('mp-start').click();
      await Promise.all(pages.map((page) => expect(page.getByTestId('current-turn')).toBeVisible()));

      if (count === 2) {
        await expect(host.getByTestId('current-turn')).toHaveAttribute('data-turn-number', '2', { timeout: 14_000 });
        await guests[0].reload();
        await expect(guests[0].getByTestId('roll-shield')).toBeEnabled();
        await guests[0].getByTestId('roll-shield').click();
        await expect(host.getByTestId('current-turn')).toHaveAttribute('data-turn-number', '3');
      }
      await finishRace(pages);
      await host.getByTestId('mp-result-back').click();
      await expect(host).toHaveURL(new URL('/?view=modes', baseURL!).href);
      await expect(host.getByTestId('lobby-mode-screen')).toBeVisible();
    } finally {
      await Promise.all(clients.map(({ context }) => context.close()));
    }
  });
}

test('Quick Match matches two waiting browsers and shows a shared result', async ({ browser, baseURL }) => {
  test.setTimeout(140_000);
  const clients = await Promise.all([enter(browser, baseURL!, 'Quick Alpha'), enter(browser, baseURL!, 'Quick Beta')]);
  const pages = clients.map(({ page }) => page);
  try {
    await pages[0].getByTestId('mp-quick-join').click();
    await expect(pages[0].getByTestId('mp-quick-cancel')).toBeVisible();
    await pages[0].getByTestId('mp-quick-cancel').click();
    await expect(pages[0].getByTestId('mp-quick-join')).toBeVisible();
    await Promise.all(pages.map((page) => page.getByTestId('mp-quick-join').click()));
    await Promise.all(pages.map((page) => expect(page.getByTestId('current-turn')).toBeVisible({ timeout: 25_000 })));
    await finishRace(pages);
  } finally {
    await Promise.all(clients.map(({ context }) => context.close()));
  }
});

test('Private Room preserves the mobile lobby and race after rotation and reload', async ({ browser, baseURL }) => {
  const host = await enter(browser, baseURL!, 'Mobile Host', { reducedMotion: 'reduce' });
  try {
    const guest = await enter(browser, baseURL!, 'Mobile Guest', { viewport: { width: 844, height: 390 }, hasTouch: true, reducedMotion: 'reduce' });
    try {
      await createRoom(host.page);
      const roomCode = host.page.getByTestId('mp-room-code');
      await expect(roomCode).toHaveValue(/\S+/);
      const code = await roomCode.inputValue();
      await enterRoomCode(guest.page, code);
      await guest.page.getByTestId('mp-join-room').tap();
      await expect(guest.page.getByTestId('mp-room-code')).toHaveValue(code);

      const rotate = guest.page.getByTestId('rotate-device');
      await guest.page.setViewportSize({ width: 390, height: 844 });
      await expect(rotate).toBeVisible();
      await expect(guest.page.locator('.orientation-game')).toHaveAttribute('inert', '');
      await expect(rotate.getByRole('heading', { name: 'Xoay ngang điện thoại' })).toBeFocused();
      await guest.page.setViewportSize({ width: 844, height: 390 });
      await expect(rotate).toBeHidden();
      await expect(guest.page.getByTestId('mp-ready')).toBeEnabled();
      await expect(guest.page.getByTestId('mp-room-code')).toHaveValue(code);
      await expect.poll(() => guest.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);

      await guest.page.reload();
      await expect(guest.page.getByTestId('mp-room-code')).toHaveValue(code);
      await expect(guest.page.getByTestId('mp-ready')).toBeEnabled();
      await guest.page.getByTestId('mp-ready').tap();
      const guestSlot = host.page.locator('[data-testid^="mp-member-"]').filter({ hasText: 'Mobile Guest' });
      await expect(guestSlot).toHaveAttribute('data-connected', 'true');
      await expect(guestSlot).toHaveAttribute('data-ready', 'true');

      await host.page.getByTestId('mp-ready').click();
      await expect(host.page.getByTestId('mp-start')).toBeEnabled();
      await host.page.getByTestId('mp-start').click();
      const turn = guest.page.getByTestId('current-turn');
      await expect(turn).toHaveAttribute('data-turn-number', '1');
      await guest.page.setViewportSize({ width: 390, height: 844 });
      await expect(rotate).toBeVisible();
      await guest.page.reload();
      await expect(rotate).toBeVisible();
      await guest.page.setViewportSize({ width: 844, height: 390 });
      await expect(rotate).toBeHidden();
      await expect(turn).toBeVisible();
      await expect.poll(() => guest.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
      await expect(guest.page.getByTestId('roll-normal')).toBeEnabled({ timeout: 18_000 });
      const turnBeforeRoll = Number(await turn.getAttribute('data-turn-number'));
      await guest.page.getByTestId('roll-normal').tap();
      await expect(host.page.getByTestId('roll-feedback')).toContainText('Mobile Guest tung');
      await expect.poll(async () => Number(await host.page.getByTestId('current-turn').getAttribute('data-turn-number'))).toBeGreaterThan(turnBeforeRoll);
    } finally {
      await guest.context.close();
    }
  } finally {
    await host.context.close();
  }
});
