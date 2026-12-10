import { expect, test, type Locator } from '@playwright/test';
import { signIn } from './signed-race';

function inspectCanyon(canvas: Locator) {
  return canvas.evaluate(async (element) => {
    const fiberUrl = performance.getEntriesByType('resource').map(({ name }) => name)
      .find((name) => name.includes('/@react-three_fiber.js'));
    if (!fiberUrl) return null;
    const { _roots } = await import(fiberUrl);
    const scene = _roots.get(element)?.store.getState().scene;
    const names = ['canyon-island', 'board-trail', 'canyon-water', 'canyon-waterfalls', 'canyon-sandstone-scenery'];
    const meshes = names.map((name) => scene?.getObjectByName(name));
    if (meshes.some((mesh) => !mesh?.geometry?.attributes.position.count)) return null;
    const [island, path, , waterfalls] = meshes;
    island.geometry.computeBoundingBox();
    path.geometry.computeBoundingBox();
    const land = island.geometry.boundingBox;
    const trail = path.geometry.boundingBox;
    const coordinates = waterfalls.geometry.getAttribute('flowCoordinate');
    const curtains = new Set<number>();
    for (let i = 0; i < (coordinates?.count ?? 0); i++) {
      curtains.add(coordinates.getZ(i));
    }
    return {
      surroundsTrack: land.min.x < trail.min.x && land.max.x > trail.max.x
        && land.min.z < trail.min.z && land.max.z > trail.max.z,
      models: meshes.map((mesh) => mesh.geometry.uuid),
      curtains: curtains.size,
      flowTime: waterfalls.material.uniforms?.uFlowTime?.value as number | undefined,
    };
  });
}

test('skin samples show different animated effects, anchored to the volcano where applicable', async ({ page }, info) => {
  await signIn(page);
  await page.goto('/adventure?view=shop');
  for (const [id, kind, animation, accent] of [
    ['board-sandstone', 'clouds', 'atmo-cloud', 'flock'],
    ['board-frost', 'snow', 'atmo-snow', 'aurora'],
    ['board-ember', 'embers', 'atmo-rise', 'lava-fountain'],
  ]) {
    await page.getByTestId('shop-item-' + id).click();
    const sample = page.getByTestId('map-skin-preview');
    await expect(sample.locator('canvas')).toBeVisible();
    const layer = sample.locator('[data-atmosphere="' + kind + '"]');
    await expect(layer.locator('i').first()).toHaveCSS('animation-name', animation);
    await expect(layer).toHaveCSS('pointer-events', 'none');
    await expect(layer.locator(`[data-atmo-accent="${accent}"]`)).toBeAttached();
    if (kind === 'clouds') {
      await expect(layer.locator('.atmo-cloud-body')).toHaveCount(4);
      await expect(layer.locator('.atmo-bird')).toHaveCount(4);
      const canyonScene = () => inspectCanyon(sample.locator('canvas'));
      await expect.poll(canyonScene).toMatchObject({ surroundsTrack: true });
      const overview = await canyonScene();
      await expect.poll(async () => (await canyonScene())?.flowTime ?? 0).toBeGreaterThan(overview?.flowTime ?? 0);
      expect(overview?.curtains).toBe(2);
      const close = page.getByRole('button', { name: 'Xem gần' });
      await close.click();
      await expect(close).toHaveAttribute('aria-pressed', 'true');
      await expect(sample.locator('.board-render')).toHaveAttribute('data-camera-zoom', '145');
      const closeup = await canyonScene();
      expect(closeup?.models).toEqual(overview?.models);
      await expect.poll(async () => (await canyonScene())?.flowTime ?? 0).toBeGreaterThan(closeup?.flowTime ?? 0);
      await sample.screenshot({ path: info.outputPath('canyon-close.png') });
      await page.getByRole('button', { name: 'Toàn cảnh' }).click();
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(layer).toBeHidden();
      const resting = await canyonScene();
      await page.waitForTimeout(250);
      expect((await canyonScene())?.flowTime).toBe(resting?.flowTime);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
    }
    if (kind === 'snow') {
      const frostScene = () => sample.locator('canvas').evaluate(async (element) => {
        const fiberUrl = performance.getEntriesByType('resource').map(({ name }) => name)
          .find((name) => name.includes('/@react-three_fiber.js'));
        if (!fiberUrl) return null;
        const { _roots } = await import(fiberUrl);
        const renderer = _roots.get(element)?.store.getState();
        const scene = renderer?.scene;
        const lake = scene?.getObjectByName('frost-lake');
        const citadel = scene?.getObjectByName('frost-citadel');
        const landscape = scene?.getObjectByName('frost-snowfield');
        const veins = scene?.getObjectByName('frost-glacial-veins');
        const masonry = citadel?.getObjectByName('frost-ruin-masonry');
        const crystals = citadel?.getObjectByName('frost-ruin-crystals');
        const yeti = scene?.getObjectByName('frost-yeti');
        const leftLeg = yeti?.getObjectByName('frost-yeti-left-leg');
        const rightLeg = yeti?.getObjectByName('frost-yeti-right-leg');
        const trail = scene?.getObjectByName('board-trail');
        const rewards = scene?.getObjectByName('floating-tile-items-3d');
        const coin = rewards?.getObjectByName('floating-item-n9');
        const gift = rewards?.getObjectByName('floating-item-n3');
        const duplicateReward = Boolean(scene?.getObjectByName('tile-scenery-n9') || scene?.getObjectByName('tile-scenery-n3'));
        if (!lake?.geometry?.attributes.position.count || !citadel?.children.length || !landscape?.geometry
          || !yeti?.children.length || !leftLeg || !rightLeg || !trail?.geometry) return null;
        landscape.geometry.computeBoundingBox();
        trail.geometry.computeBoundingBox();
        const snow = landscape.geometry.boundingBox;
        const path = trail.geometry.boundingBox;
        const surroundsTrack = snow.min.x < path.min.x && snow.max.x > path.max.x
          && snow.min.z < path.min.z && snow.max.z > path.max.z;
        const ray = new renderer.raycaster.constructor();
        const direction = renderer.camera.position.clone().set(0, -1, 0);
        const origin = renderer.camera.position.clone();
        const surfaceAt = (mesh: typeof lake, x: number, z: number) => {
          ray.set(origin.set(x * 1.38, 10, z * 1.38), direction);
          return ray.intersectObject(mesh, false)[0]?.point.y as number | undefined;
        };
        const pockets = [[1.5, 1.5], [4.1, 1.7], [5.25, 4.1], [2.5, 5.5]];
        const coveredPockets = pockets.map(([x, z]) => surfaceAt(lake, x, z)).filter((height) => height !== undefined && height > -.5).length;
        const clearLanes = [[3.5, 0], [3.5, 3], [4.5, 5], [7, 2.5]].every(([x, z]) => {
          const roadY = surfaceAt(trail, x, z);
          const fillY = surfaceAt(lake, x, z);
          return roadY !== undefined && (fillY === undefined || roadY > fillY);
        });
        return {
          models: { lake: lake.geometry.uuid, citadel: citadel.uuid, snowfield: landscape.geometry.uuid, yeti: yeti.uuid, trail: trail.geometry.uuid },
          surroundsTrack,
          coveredPockets,
          clearLanes,
          ruins: Boolean(masonry?.geometry?.attributes.position.count && crystals?.geometry?.attributes.position.count
            && veins?.geometry?.attributes.position.count),
          position: [yeti.position.x, yeti.position.z],
          stride: leftLeg.rotation.x - rightLeg.rotation.x,
          rewards: { coin: coin?.userData.kind, gift: gift?.userData.kind, duplicateReward },
          coinSpin: coin?.children[1]?.children[0]?.rotation.y as number | undefined,
        };
      });
      await expect.poll(frostScene).toMatchObject({ surroundsTrack: true, coveredPockets: 4, clearLanes: true, ruins: true,
        rewards: { coin: 'COIN', gift: 'MYSTERY', duplicateReward: false } });
      const overview = await frostScene();
      if (!overview || overview.coinSpin === undefined) throw new Error('Frost overview has not rendered the floating coin');
      const coinSpin = overview.coinSpin;
      await expect.poll(async () => Math.abs(((await frostScene())?.coinSpin ?? coinSpin) - coinSpin)).toBeGreaterThan(.02);
      await expect.poll(async () => {
        const current = await frostScene();
        if (!current) return 0;
        return Math.hypot(current.position[0] - overview.position[0], current.position[1] - overview.position[1]);
      }).toBeGreaterThan(.04);
      await expect.poll(async () => Math.abs((await frostScene())?.stride ?? 0)).toBeGreaterThan(.10);
      await page.getByRole('button', { name: 'Xem gần' }).click();
      await expect(sample.locator('.board-render')).toHaveAttribute('data-camera-zoom', '145');
      expect((await frostScene())?.models).toEqual(overview.models);
      await sample.screenshot({ path: info.outputPath('frost-close.png') });
      await page.getByRole('button', { name: 'Toàn cảnh' }).click();
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(layer).toBeHidden();
      // Allow the media-query change and its final demand-rendered frame to settle.
      await page.waitForTimeout(200);
      const resting = await frostScene();
      expect(resting?.coinSpin).toBeDefined();
      await page.waitForTimeout(350);
      expect(await frostScene()).toMatchObject({ position: resting?.position, coinSpin: resting?.coinSpin });
      await page.emulateMedia({ reducedMotion: 'no-preference' });
    }
    if (kind === 'embers') {
      const plume = page.getByTestId('volcano-plume');
      await expect(plume).toHaveCSS('visibility', 'visible');
      const before = await plume.evaluate((node) => getComputedStyle(node).translate);
      await page.getByRole('button', { name: 'Xem gần' }).click();
      await expect.poll(() => plume.evaluate((node) => getComputedStyle(node).translate)).not.toEqual(before);
      await page.getByRole('button', { name: 'Toàn cảnh' }).click();
      await plume.evaluate((node) => {
        for (const anim of node.getAnimations({ subtree: true })) {
          anim.pause();
          anim.currentTime = 860;
        }
      });
    }
    await sample.screenshot({ path: info.outputPath(kind + '.jpg'), type: 'jpeg' });
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('[data-atmosphere] i').first()).toHaveCSS('animation-name', 'none');
  await expect(page.locator('[data-atmosphere]')).toBeHidden();
});

test('equipped Canyon terrain surrounds an unchanged playable route', async ({ page }) => {
  await signIn(page, { gold: 250 });
  const standard = await page.request.post('/api/demo/matches', { data: { course: 'standard' } });
  expect(standard.ok()).toBeTruthy();
  const before = (await standard.json()).snapshot.board;
  await page.goto('/adventure?view=shop&item=board-sandstone');
  await page.getByTestId('shop-buy-board-sandstone').click();
  await page.getByTestId('shop-confirm').click();
  await expect(page.getByTestId('shop-result')).toHaveAttribute('data-item', 'board-sandstone');
  await page.goto('/adventure?view=collection');
  await page.getByRole('button', { name: 'Skin bản đồ', exact: true }).click();
  const equipment = page.waitForResponse((response) => response.url().endsWith('/api/v1/inventory/equip') && response.request().method() === 'PATCH');
  await page.getByTestId('cosmetic-equip-board-sandstone').click();
  const equipped = await equipment;
  expect(equipped.ok()).toBeTruthy();
  expect(await equipped.json()).toMatchObject({ equipped: { board: 'board-sandstone' } });

  const match = page.waitForResponse((response) => response.url().endsWith('/api/demo/matches') && response.request().method() === 'POST');
  await page.goto('/play?course=standard');
  const { snapshot } = await (await match).json();
  expect(snapshot.board.nodes).toEqual(before.nodes);
  expect(snapshot.board.edges).toEqual(before.edges);
  const board = page.locator('[data-map-theme="canyon"] .board-render');
  const canvas = board.locator('canvas');
  await expect.poll(() => inspectCanyon(canvas)).toMatchObject({ surroundsTrack: true, curtains: 2 });
  const flowStart = (await inspectCanyon(canvas))?.flowTime ?? 0;
  await expect.poll(async () => (await inspectCanyon(canvas))?.flowTime ?? 0).toBeGreaterThan(flowStart);
  await page.getByTestId('effect-settings-open').click();
  const panel = page.getByRole('dialog', { name: 'Cài đặt hiệu ứng' });
  await panel.getByRole('slider', { name: 'Đồ họa', exact: true }).press('Home');
  await panel.getByRole('button', { name: 'Đóng cài đặt' }).click();
  await expect(board).toHaveAttribute('data-effect-quality', 'low');
  const still = await inspectCanyon(canvas);
  const command = page.waitForResponse((response) => /\/api\/demo\/matches\/[^/]+\/commands$/.test(response.url()));
  await page.getByTestId('roll-normal').click();
  expect((await command).ok()).toBeTruthy();
  expect(await inspectCanyon(canvas)).toMatchObject({ curtains: 2, flowTime: still?.flowTime });
});

test('race effect quality controls decorative density without blocking rolls', async ({ page }) => {
  await signIn(page);
  await page.goto('/play?course=standard');
  const layer = page.locator('[data-atmosphere="fireflies"]');
  await expect(layer.locator('i').first()).toHaveCSS('animation-name', 'atmo-rise');
  await expect(layer.locator('[data-atmo-accent="sunbeams"] span').first()).toHaveCSS('animation-name', 'atmo-sunbeam');
  const particles = layer.locator('.atmo-particle');
  const highCount = await particles.count();
  const settings = page.getByTestId('effect-settings-open');
  const panel = page.getByRole('dialog', { name: 'Cài đặt hiệu ứng' });
  const quality = panel.getByRole('slider', { name: 'Đồ họa', exact: true });
  await settings.click();
  await expect(quality).toHaveAttribute('aria-valuetext', 'Cao');
  await quality.press('ArrowLeft');
  await expect(quality).toHaveAttribute('aria-valuetext', 'Trung');
  await expect.poll(() => particles.count()).toBeLessThan(highCount);
  expect(await particles.count()).toBeGreaterThan(0);
  await quality.press('Home');
  await expect(layer).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('roll-normal')).toBeEnabled();
  await expect(layer).toHaveCount(0);
  await settings.click();
  await expect(quality).toHaveAttribute('aria-valuetext', 'Thấp');
  await quality.press('End');
  await panel.getByRole('button', { name: 'Đóng cài đặt' }).click();
  await expect(layer).toBeVisible();
  const command = page.waitForResponse((response) => response.request().method() === 'POST' &&
    /\/api\/demo\/matches\/[^/]+\/commands$/.test(new URL(response.url()).pathname));
  await page.getByTestId('roll-normal').click();
  expect(await (await command).json()).toMatchObject({ ok: true });
});
