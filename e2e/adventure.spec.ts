import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { expect, test, type Page } from '@playwright/test';
import type { GameEventBatch, GameSnapshot } from '../packages/shared-types/src/index';
import { signIn } from './signed-race';

async function useFlatBoard(page: Page) {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, options?: unknown) {
      if (type.startsWith('webgl') || type === 'experimental-webgl') return null;
      return Reflect.apply(getContext, this, [type, options]);
    } as typeof getContext;
  });
}

async function openJourneyAt(page: Page, nodeId: string) {
  await signIn(page);
  const endpoint = '/api/v1/adventure/journeys';
  const auth = await page.request.post('/api/v1/auth/refresh');
  expect(auth.ok()).toBe(true);
  const { accessToken } = await auth.json();
  const headers = { authorization: `Bearer ${accessToken}` };
  const opened = await page.request.post(endpoint, { headers });
  expect(opened.ok()).toBe(true);
  let { snapshot } = await opened.json() as { snapshot: GameSnapshot };
  const journey = `${endpoint}/${snapshot.matchId}`;

  for (let action = 0; action < 15 && snapshot.state.players[0].nodeId !== nodeId; action++) {
    const { matchId, roomId, protocolVersion, version, state } = snapshot;
    const ack = await page.request.post(`${journey}/commands`, { headers, data: { type: 'ROLL_DICE', diceType: 'NORMAL',
      requestId: randomUUID(), matchId, roomId, protocolVersion, expectedVersion: version, turnNumber: state.turnNumber } });
    expect(await ack.json()).toMatchObject({ ok: true });
    const next = await page.request.get(journey, { headers });
    expect(next.ok()).toBe(true);
    snapshot = await next.json() as GameSnapshot;
  }
  expect(snapshot.state.players[0].nodeId).toBe(nodeId);
  return { journey, snapshot };
}

test('rolls on the same journey board shown in the lobby and restores its position', async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const separateStarts: string[] = [];
  const journeyRolls: string[] = [];
  const journeys = '/api/v1/adventure/journeys';
  page.on('request', (request) => {
    if (request.method() !== 'POST') return;
    const path = new URL(request.url()).pathname;
    if (path === '/api/demo/matches' || path.includes('/adventure/stages/')) separateStarts.push(path);
    if (path.startsWith(journeys + '/') && path.endsWith('/commands') &&
      request.postDataJSON().type === 'ROLL_DICE') journeyRolls.push(path);
  });

  const opened = page.waitForResponse((response) => response.url().endsWith(journeys) && response.ok());
  await page.goto('/');
  const { snapshot } = await (await opened).json();
  expect(snapshot.state.players).toEqual([expect.objectContaining({ isBot: false, nodeId: 'map1:n0' })]);

  const course = page.locator('[data-board-id="' + snapshot.board.id + '"]');
  const canvas = await course.locator('canvas').elementHandle();
  await expect(course).toHaveAttribute('data-journey-map', '1');
  await expect(course).toHaveAttribute('data-board-size', '28');
  await expect(course).toHaveAttribute('data-journey-node', 'map1:n0');
  await expect(course.locator('.board-render')).toHaveAttribute('data-can-pan', 'false');
  await page.getByRole('button', { name: 'Chơi', exact: true }).click();
  await expect(course).toHaveAttribute('data-journey-node', 'map1:n0');
  await expect(course.locator('.board-render')).toHaveAttribute('data-can-pan', 'false');
  expect(journeyRolls).toEqual([]);

  const readyRoll = page.getByTestId('lobby-adventure');
  await expect(readyRoll).toHaveAccessibleName('Tiếp tục hành trình');
  await expect(readyRoll).toBeEnabled();
  await expect(page.getByTestId('roll-normal')).toHaveCount(0);
  const rollBefore = await readyRoll.boundingBox();
  const backBefore = await page.getByTestId('lobby-mode-back').boundingBox();
  const rollElement = await readyRoll.elementHandle();
  const backElement = await page.getByTestId('lobby-mode-back').elementHandle();
  const goldElement = await page.getByTestId('wallet-gold').elementHandle();
  const diceElement = await page.getByTestId('wallet-dice').elementHandle();

  await expect(page.getByTestId('wallet-dice')).toHaveAttribute('data-value', '25');
  await readyRoll.click();
  await expect(page).toHaveURL(/\/adventure$/);
  const roll = page.getByTestId('roll-normal');
  await expect(roll).toHaveAccessibleName('Tung xúc xắc');
  await expect(roll).toBeEnabled();
  await expect(course).toHaveAttribute('data-journey-node', 'map1:n0');
  await expect(page.getByTestId('current-turn')).toHaveAttribute('data-turn-number', '1');
  await expect(page.getByTestId('wallet-dice')).toHaveAttribute('data-value', '25');
  expect(journeyRolls).toEqual([]);

  const commandPath = journeys + '/' + snapshot.matchId + '/commands';
  const rolled = page.waitForResponse((response) => new URL(response.url()).pathname === commandPath &&
    response.request().method() === 'POST');
  await roll.click();
  expect(await (await rolled).json()).toMatchObject({ ok: true });
  await expect(page.getByRole('heading', { name: 'Thung lũng Xanh' })).toBeVisible();
  await expect(page.getByTestId('current-turn')).toHaveAttribute('data-turn-number', '2');
  await expect(page.getByTestId('tile-feedback')).toContainText('+1 xúc xắc');
  await expect(page.getByTestId('wallet-dice')).toHaveAttribute('data-value', '25');
  await expect(course).toHaveAttribute('data-journey-node', 'map1:n3');
  await expect(course.locator('canvas')).toHaveCount(1);
  expect(await canvas!.evaluate((element) => element.isConnected)).toBe(true);
  expect(journeyRolls).toEqual([commandPath]);

  await expect(roll).toBeEnabled();
  const rollAfter = await roll.boundingBox();
  expect(rollAfter).toEqual(rollBefore);
  const back = page.getByTestId('adventure-home');
  await expect(back).toHaveAccessibleName(/Về sảnh/);
  const backAfter = await back.boundingBox();
  expect(backAfter!.x).toBe(backBefore!.x);
  expect(backAfter!.y).toBe(backBefore!.y);
  expect(backAfter!.width).toBeGreaterThan(backBefore!.width);
  expect(await rollElement!.evaluate((element) => element.getAttribute('data-testid'))).toBe('roll-normal');
  expect(await backElement!.evaluate((element) => element.getAttribute('data-testid'))).toBe('adventure-home');
  expect(await goldElement!.evaluate((element) => element.isConnected)).toBe(true);
  expect(await diceElement!.evaluate((element) => element.isConnected)).toBe(true);
  await expect(page.getByRole('heading', { name: 'Dice Rush' })).toHaveCount(0);
  await expect(page.getByText(/Map [12]\/2|· Lượt \d+/)).toBeHidden();
  const legend = page.getByTestId('journey-legend');
  await expect(legend).toBeVisible();
  const legendBox = (await legend.boundingBox())!;
  expect(legendBox.x).toBeLessThan(rollAfter!.x);
  expect(legendBox.y).toBeGreaterThan(page.viewportSize()!.height * .7);
  await back.click();
  await expect(page).toHaveURL(/\/\?view=modes$/);
  await expect(page.getByTestId('lobby-mode-screen')).toBeVisible();
  await expect(page.getByTestId('lobby-mode-open')).toHaveCount(0);
  await expect(page.getByTestId('lobby-preview-board')).toBeVisible();
  await expect(course).toHaveAttribute('data-journey-node', 'map1:n3');
  await expect(course.locator('canvas')).toHaveCount(1);
  expect(await canvas!.evaluate((element) => element.isConnected)).toBe(true);

  const reopened = page.waitForResponse((response) => response.url().endsWith(journeys) && response.ok());
  await page.reload();
  const { snapshot: saved } = await (await reopened).json();
  expect(saved.matchId).toBe(snapshot.matchId);
  await expect(course).toHaveAttribute('data-journey-node', 'map1:n3');
  expect(journeyRolls).toEqual([commandPath]);

  await page.getByTestId('lobby-adventure').click();
  const next = page.locator('[data-testid="roll-normal"]:enabled, [data-testid="journey-result"]').first();
  for (let action = 0; action < 50; action++) {
    await expect(next).toBeVisible();
    if (await next.getAttribute('data-testid') === 'journey-result') break;
    await next.click();
  }
  await expect(page.getByRole('heading', { name: 'Vương quốc Băng' })).toBeVisible();
  await expect(course).toHaveAttribute('data-journey-map', '2');
  await expect(course).toHaveAttribute('data-board-size', '28');
  await expect(course.locator('canvas')).toHaveCount(1);
  await expect(page.getByTestId('journey-result')).toContainText('Hoàn thành hai map');
  await expect(page.getByTestId('wallet-gold')).toHaveAttribute('data-value', '120');
  expect(separateStarts).toEqual([]);
  await page.reload();
  const journeyResult = page.getByTestId('journey-result');
  await expect(journeyResult).toBeVisible();
  await expect(roll).toBeHidden();
  await journeyResult.getByRole('link', { name: 'Về sảnh' }).click();
  await expect(page).toHaveURL(/\/\?view=modes$/);
  await expect(page.getByTestId('lobby-mode-screen')).toBeVisible();
});

test('turns at a corner before hopping along the next Adventure tile', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openJourneyAt(page, 'map1:n6');
  await page.goto('/adventure');
  const course = page.locator('[data-journey-node]');
  const canvas = course.locator('canvas');
  await expect(course).toHaveAttribute('data-journey-node', 'map1:n6');
  await expect(course.locator('.board-render')).toHaveAttribute('data-camera-framing', 'balanced');
  await expect(canvas).toBeVisible();

  const observed = await canvas.evaluateHandle(async (element) => {
    // The canvas has no DOM pawn. Observe the actual 3D scene after each rendered frame in the Vite fixture.
    const fiberUrl = performance.getEntriesByType('resource').map(({ name }) => name)
      .find((name) => name.includes('/@react-three_fiber.js'));
    if (!fiberUrl) throw new Error('Three Fiber dev module was not loaded');
    const { _roots, addAfterEffect } = await import(fiberUrl);
    const pawn = () => _roots.get(element)?.store.getState().scene.getObjectByName('pawn-player');
    const deadline = performance.now() + 5000;
    while (!pawn() && performance.now() < deadline) await new Promise((resolve) => requestAnimationFrame(resolve));
    if (!pawn()) throw new Error('Adventure pawn is not mounted');
    const frames: Array<{ x: number; z: number; heading: number; hop: number }> = [];
    const sample = () => {
      const model = pawn();
      const facing = model?.getObjectByName('pawn-facing');
      const body = model?.getObjectByName('pawn-body');
      if (model && facing && body) frames.push({ x: model.position.x, z: model.position.z,
        heading: facing.rotation.y, hop: body.position.y });
    };
    sample();
    return { frames, stop: addAfterEffect(sample) };
  });

  const roll = page.getByTestId('roll-normal');
  await roll.click();
  await expect(course).toHaveAttribute('data-journey-node', 'map1:n9');
  await expect.poll(() => observed.evaluate(({ frames }) => {
    const first = frames[0], latest = frames.at(-1);
    return Boolean(first && latest && latest.x - first.x > 1.3 && latest.z - first.z > 2.7 && latest.hop < .02);
  })).toBe(true);
  await expect(roll).toBeEnabled();
  const frames = await observed.evaluate(({ stop, frames }) => { stop(); return frames; });
  expect(frames.length).toBeGreaterThan(5);
  const first = frames[0];
  const last = frames.at(-1)!;
  expect(last.x - first.x).toBeGreaterThan(1);
  expect(last.z - first.z).toBeGreaterThan(2);
  expect(frames.some(({ x, hop }) => x > first.x + .06 && x < last.x - .06 && hop > .05)).toBe(true);
  expect(frames.some(({ z, hop }) => z > first.z + .06 && z < last.z - .06 && hop > .05)).toBe(true);

  const corner = frames.filter(({ x, z }) => Math.abs(x - last.x) < .035 && Math.abs(z - first.z) < .035);
  expect(corner.length).toBeGreaterThan(1);
  const turn = corner.at(-1)!.heading - corner[0].heading;
  expect(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)))).toBeGreaterThan(1);
});

test('Adventure 2D turns without spinning between consecutive steps', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await useFlatBoard(page);
  await openJourneyAt(page, 'map1:n9');
  await page.goto('/adventure');
  const course = page.locator('[data-journey-node]');
  const pawn = course.locator('[data-flat-pawn="player"]');
  const roll = page.getByTestId('roll-normal');
  await expect(pawn).toBeVisible();
  await roll.click();

  let headings: number[] = [];
  await expect.poll(async () => {
    headings = await pawn.evaluate((element) => {
      const effect = element.getAnimations()[0]?.effect;
      if (!(effect instanceof KeyframeEffect)) return [];
      return effect.getKeyframes().flatMap(({ transform }) => {
        const rotation = typeof transform === 'string' && /rotate\((-?[\d.]+)(rad|deg)\)/.exec(transform);
        return rotation ? [Number(rotation[1]) * (rotation[2] === 'deg' ? Math.PI / 180 : 1)] : [];
      });
    });
    return headings.length;
  }).toBeGreaterThan(20);
  expect(Math.abs(headings.at(-1)! - headings[0])).toBeCloseTo(Math.PI / 2, 1);
  for (let index = 1; index < headings.length; index++) {
    expect(Math.abs(headings[index] - headings[index - 1])).toBeLessThan(.55);
  }
  await expect(course).toHaveAttribute('data-journey-node', 'map1:n12');
  await expect(roll).toBeEnabled();
});

test('crosses the hidden pass with two steps left, then resumes in the ice region', async ({ page }, info) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const nearPass = 'map1:n20';
  const arrival = 'map2:n2';
  const { journey, snapshot } = await openJourneyAt(page, 'map1:n18');
  // The fixture's three-step rolls skip the last valley tile. Start just before the gate to exercise leftover steps.
  const databaseUrl = process.env.DICE_RUSH_TEST_DATABASE_URL ?? 'postgresql://dice_rush:dice_rush_dev@127.0.0.1:5432/dice_rush_test?schema=public';
  if (!/^dice_rush(?:_\w+)*_test$/.test(new URL(databaseUrl).pathname.slice(1))) throw new Error('Run only against a Dice Rush test database.');
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  try {
    const row = await db.adventureJourney.findUniqueOrThrow({ where: { id: snapshot.matchId } });
    const game = row.game as unknown as { match: { progress: { state: GameSnapshot['state']; nodeHistory: string[][] } } };
    game.match.progress.state.players[0].nodeId = nearPass;
    game.match.progress.nodeHistory[0].push('map1:n19', nearPass);
    await db.adventureJourney.update({ where: { id: row.id }, data: { game: JSON.parse(JSON.stringify(game)) } });
  } finally {
    await db.$disconnect();
  }

  const valleyBackground = page.waitForResponse((response) =>
    response.ok() && new URL(response.url()).pathname.endsWith('/valley-morning-bg.webp'));
  await page.goto('/adventure');
  const course = page.locator(`[data-board-id="${snapshot.board.id}"]`);
  const board = course.locator('.board-render');
  const passage = page.getByTestId('journey-passage');
  const roll = page.getByTestId('roll-normal');
  const dice = page.getByTestId('wallet-dice');
  await expect(course).toHaveAttribute('data-journey-map', '1');
  await expect(course).toHaveAttribute('data-journey-node', nearPass);
  await expect(course.locator('canvas')).toHaveCount(1);
  await expect(board).toHaveCSS('background-image', /valley-morning-bg\.webp/);
  await valleyBackground;
  await expect(board).toHaveAttribute('data-valley-detail', 'high');
  await expect(course.getByTestId('journey-passage-landmark')).toHaveAttribute('data-node-id', 'map2:n0');
  await expect(course.getByTestId('journey-finish-label')).toHaveCount(0);
  await expect(page.getByTestId('journey-result')).toBeHidden();
  await expect(passage).toBeHidden();
  await expect(dice).toHaveAttribute('data-value', /^\d+$/);
  const diceBefore = Number(await dice.getAttribute('data-value'));
  await page.screenshot({ path: info.outputPath('snowy-valley-pass.jpg'), type: 'jpeg' });

  await course.evaluate((board) => {
    const stage = board.closest('main')!;
    const transitions: string[] = [];
    const observer = new MutationObserver(() => {
      const phase = stage.querySelector('[data-testid="journey-passage"]')?.getAttribute('data-phase');
      if (!phase) return;
      const location = `${phase}:${board.getAttribute('data-journey-map')}:${board.getAttribute('data-journey-node')}`;
      if (transitions.at(-1) === location) return;
      transitions.push(location);
      board.setAttribute('data-passage-observed', transitions.join(' '));
    });
    observer.observe(stage, { childList: true, subtree: true, attributes: true,
      attributeFilter: ['data-phase', 'data-journey-map', 'data-journey-node'] });
  });
  const command = page.waitForResponse((response) => response.ok() && response.request().method() === 'POST'
    && new URL(response.url()).pathname === `${journey}/commands`);
  await roll.click();
  const { batches } = await (await command).json() as { batches: GameEventBatch[] };
  expect(batches[0].events).toEqual(expect.arrayContaining([
    expect.objectContaining({ type: 'PLAYER_MOVED', path: [nearPass, 'map2:n0', 'map2:n1', arrival] }),
    expect.objectContaining({ type: 'JOURNEY_MAP_COMPLETED', map: 1 }),
  ]));
  await expect(course).toHaveAttribute('data-journey-map', '2');
  await expect(course).toHaveAttribute('data-journey-node', arrival);
  await expect(board).not.toHaveCSS('background-image', /valley-morning-bg\.webp/);
  await expect(board).not.toHaveAttribute('data-valley-detail', 'high');
  await expect(course).toHaveAttribute('data-passage-observed', /cover:1:map2:n0.*reveal:2:map2:n0/);
  await expect(passage).toBeHidden();
  await expect(roll).toBeEnabled();
  await expect(course.locator('canvas')).toHaveCount(1);
  await expect(page.getByTestId('wallet-gold')).toHaveAttribute('data-value', '30');
  await expect(dice).toHaveAttribute('data-value', String(diceBefore - 1));

  await useFlatBoard(page);
  await page.reload();
  await expect(course).toHaveAttribute('data-journey-map', '2');
  await expect(course).toHaveAttribute('data-journey-node', arrival);
  await expect(board).not.toHaveCSS('background-image', /valley-morning-bg\.webp/);
  await expect(course.locator('[data-board-node="map2:n17"]')).toBeVisible();
  await expect(course.locator('[data-board-node^="map1:"]')).toHaveCount(0);
  await expect(passage).toBeHidden();
  await expect(page.getByTestId('wallet-gold')).toHaveAttribute('data-value', '30');
});

test('finishes the last paid move, waits at zero and resumes after dice refill', async ({ page }) => {
  const databaseUrl = process.env.DICE_RUSH_TEST_DATABASE_URL ?? 'postgresql://dice_rush:dice_rush_dev@127.0.0.1:5432/dice_rush_test?schema=public';
  if (!/^dice_rush(?:_\w+)*_test$/.test(new URL(databaseUrl).pathname.slice(1))) throw new Error('Run only against a Dice Rush test database.');
  const db = new PrismaClient({ datasourceUrl: databaseUrl });
  const player = await signIn(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await useFlatBoard(page);

  try {
    const initialSupply = { dice: 1, diceUpdatedAt: new Date() };
    await db.wallet.upsert({
      where: { playerId: player.id },
      create: { playerId: player.id, ...initialSupply },
      update: initialSupply,
    });
    await page.goto('/adventure');
    const roll = page.getByTestId('roll-normal');
    const dice = page.getByTestId('wallet-dice');
    const turn = page.getByTestId('current-turn');
    const paused = page.getByTestId('journey-paused');

    const valleyTile = page.locator('[data-board-node="map1:n17"]');
    await expect(valleyTile).toBeVisible();
    expect(await valleyTile.evaluate((tile: HTMLElement) => tile.style.gridRowStart)).toMatch(/^\d+$/);
    await expect(page.locator('[data-board-node="map2:n17"]')).toHaveCount(0);
    await expect(dice).toHaveAttribute('data-value', '1');
    await roll.click();
    await expect(turn).toHaveAttribute('data-turn-number', '2');
    await expect(page.getByTestId('tile-feedback')).toContainText('+1 xúc xắc');
    await expect(dice).toHaveAttribute('data-value', '1');
    await roll.click();
    await expect(dice).toHaveAttribute('data-value', '0');
    await expect(page.locator('[data-journey-node]')).toHaveAttribute('data-journey-node', 'map1:n6');
    await expect(paused).toBeVisible();
    await page.reload();
    await expect(page.locator('[data-journey-node]')).toHaveAttribute('data-journey-node', 'map1:n6');
    await expect(paused).toBeVisible();
    await expect(roll).toBeDisabled();
    const journey = await db.adventureJourney.findUniqueOrThrow({ where: { playerId: player.id } });
    await db.wallet.update({ where: { playerId: player.id }, data: { diceUpdatedAt: new Date(Date.now() - 600_000) } });
    await page.reload();
    await expect(dice).toHaveAttribute('data-value', '1');
    await expect(roll).toBeEnabled();
    expect((await db.adventureJourney.findUniqueOrThrow({ where: { playerId: player.id } })).game).toEqual(journey.game);
  } finally {
    try { await db.user.delete({ where: { id: player.id } }); }
    finally { await db.$disconnect(); }
  }
});

test('legacy campaign stages can still resume and keep prior progression rules', async ({ page }) => {
  test.setTimeout(120_000);
  const email = `${randomUUID()}@adventure.test`;
  const password = 'Dice-Rush-test-2026!';
  await page.goto('/');
  await page.getByRole('button', { name: 'Đăng ký / Đăng nhập' }).click();
  await page.getByTestId('auth-register-tab').click();
  await page.getByTestId('auth-name').fill('Tay đua thử nghiệm');
  await page.getByTestId('auth-email').fill(email);
  await page.getByTestId('auth-password').fill(password);
  const registered = page.waitForResponse((response) => response.url().endsWith('/api/v1/auth/register'));
  await page.getByTestId('auth-submit').click();
  expect((await registered).ok()).toBe(true);
  await expect(page.getByTestId('auth-login-tab')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('auth-email').fill(email);
  await page.getByTestId('auth-password').fill(password);
  await page.getByTestId('auth-submit').click();

  await expect(page.getByTestId('nav-profile')).toBeVisible();
  await page.goto('/pve/adventure');
  await page.getByTestId('adventure-stage-green-1').click();
  await page.getByTestId('adventure-start').click();
  await expect(page.getByTestId('roll-normal')).toBeEnabled();

  await page.getByTestId('race-menu-toggle').click();
  await page.getByTestId('adventure-home').click();
  await expect(page).toHaveURL(/\/\?view=modes$/);
  await expect(page.getByTestId('nav-profile')).toBeVisible();
  await page.goto('/pve/adventure');
  await page.getByTestId('adventure-resume').click();
  await expect(page.getByTestId('roll-double')).toBeEnabled();
  await page.getByTestId('roll-double').click();

  const result = page.getByTestId('adventure-result');
  const next = page.locator('[data-testid^="path-choice-"]:enabled, [data-testid="roll-normal"]:enabled, [data-testid="adventure-result"]').first();
  for (let action = 0; action < 40; action++) {
    await expect(next).toBeVisible();
    if (await next.getAttribute('data-testid') === 'adventure-result') break;
    await next.click();
  }
  await expect(result).toHaveAttribute('data-stars', /^[1-3]$/);
  await expect(result).toHaveAttribute('data-gold', '30');
  await expect(result).toHaveAttribute('data-xp', '20');
  const achievementNotice = result.getByTestId('achievement-unlock-notice');
  await expect(achievementNotice).toContainText('Về đích lần đầu');
  await expect(achievementNotice).toContainText('+50 vàng');
  const earnedStars = await result.getAttribute('data-stars');
  await page.getByTestId('adventure-back').click();
  await page.goto('/pve/adventure');
  await expect(page.getByTestId('adventure-stage-green-1')).toHaveAttribute('data-stars', earnedStars!);
  await expect(page.getByTestId('adventure-stage-green-2')).toHaveAttribute('data-unlocked', 'true');

  await page.getByTestId('pve-tab-inventory').click();
  await expect(page.getByTestId('cosmetic-equip-pawn-ember')).toBeDisabled();
  await page.goto('/pve/adventure');
  await page.getByTestId('adventure-stage-green-2').click();
  await page.getByTestId('adventure-start').click();
  await expect(page.getByTestId('pawn-player')).toHaveAttribute('data-pawn-skin', 'pawn-classic');
  await page.getByTestId('adventure-leave').click();
  await page.getByTestId('adventure-abandon').click();
  await page.getByTestId('adventure-abandon-confirm').click();
  await expect(page.getByTestId('adventure-stage-list')).toBeVisible();
  await expect(page.locator('.hub-nav')).toHaveCount(0);
  await expect(page.getByTestId('wallet-energy')).toHaveAttribute('data-value', '8');
});
