import { expect, test } from '@playwright/test';
import { signIn } from './signed-race';

type AudioDebug = { notes: number; musicStarts: number; musicStops: number; loops: number; maxLoops: number; gains: AudioParam[] };
type TestWindow = Window & { effectAudio: AudioDebug };

test('settings follow the player from the main hub to Adventure, outside the entry screen', async ({ page }, info) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await page.addInitScript(() => {
    const debug = (window as TestWindow).effectAudio = { notes: 0, musicStarts: 0, musicStops: 0, loops: 0, maxLoops: 0, gains: [] };
    if (!window.AudioContext) return;
    const makeOscillator = AudioContext.prototype.createOscillator;
    const makeGain = AudioContext.prototype.createGain;
    const makeSource = AudioContext.prototype.createBufferSource;
    AudioContext.prototype.createOscillator = function () {
      const oscillator = makeOscillator.call(this);
      const start = oscillator.start.bind(oscillator);
      oscillator.start = (when) => { debug.notes++; start(when); };
      return oscillator;
    };
    AudioContext.prototype.createGain = function () {
      const gain = makeGain.call(this);
      if (debug.gains.length < 2) debug.gains.push(gain.gain);
      return gain;
    };
    AudioContext.prototype.createBufferSource = function () {
      const source = makeSource.call(this);
      const start = source.start.bind(source), stop = source.stop.bind(source);
      let playingLoop = false;
      source.start = (...args) => {
        start(...args);
        if (!source.loop) return;
        playingLoop = true;
        debug.musicStarts++;
        debug.loops++;
        debug.maxLoops = Math.max(debug.maxLoops, debug.loops);
      };
      source.stop = (...args) => {
        stop(...args);
        if (!playingLoop) return;
        playingLoop = false;
        debug.musicStops++;
        debug.loops--;
      };
      return source;
    };
  });
  const audio = () => page.evaluate(() => {
    const { gains, ...stats } = (window as TestWindow).effectAudio;
    return { ...stats, gains: gains.map((gain) => gain.value) };
  });
  await signIn(page);
  await page.goto('/');

  const play = page.getByTestId('lobby-mode-open');
  const trigger = page.getByTestId('effect-settings-open');
  const panel = page.getByRole('dialog', { name: 'Cài đặt hiệu ứng' });
  const quality = panel.getByRole('slider', { name: 'Đồ họa', exact: true });
  const music = panel.getByRole('slider', { name: 'Nhạc nền', exact: true });
  const effects = panel.getByRole('slider', { name: 'Hiệu ứng', exact: true });
  const preview = panel.getByRole('button', { name: 'Nghe thử' });
  const board = page.locator('.board-render');

  await expect(play).toBeVisible();
  await expect(trigger).toHaveCount(0);
  await play.click();
  await expect(page.getByTestId('lobby-mode-screen')).toBeVisible();
  await expect(trigger).toHaveCount(1);
  await expect(trigger).toBeInViewport({ ratio: 1 });
  await trigger.click();
  await expect(panel).toBeInViewport({ ratio: 1 });
  await expect(quality).toHaveAttribute('aria-valuetext', 'Cao');
  await expect(music).toHaveValue('0');
  await expect(effects).toHaveValue('0');
  await expect(preview).toBeDisabled();
  expect(await audio()).toMatchObject({ notes: 0, musicStarts: 0, gains: [] });

  await effects.fill('42');
  await expect.poll(async () => (await audio()).gains[0]).toBeCloseTo(.1344);
  await preview.click();
  await expect(panel.getByRole('status')).toHaveText('Đã phát âm thanh mẫu.');
  const firstNotes = (await audio()).notes;
  expect(firstNotes).toBeGreaterThan(0);
  await quality.press('ArrowLeft');
  await expect(quality).toHaveAttribute('aria-valuetext', 'Trung');
  await expect(board).toHaveAttribute('data-effect-quality', 'medium');
  await music.fill('35');
  await expect.poll(audio).toMatchObject({ musicStarts: 1, loops: 1 });
  await expect.poll(async () => (await audio()).gains[1]).toBeCloseTo(.126);
  await music.fill('70');
  await expect.poll(async () => (await audio()).gains[1]).toBeCloseTo(.252);
  await effects.fill('100');
  await expect.poll(async () => (await audio()).gains[0]).toBeCloseTo(.32);
  expect(await audio()).toMatchObject({ musicStarts: 1, loops: 1, notes: firstNotes });
  await effects.fill('0');
  await expect(preview).toBeDisabled();
  await expect.poll(async () => (await audio()).gains[0]).toBe(0);
  expect(await audio()).toMatchObject({ musicStarts: 1, loops: 1 });
  await music.fill('0');
  await expect.poll(audio).toMatchObject({ musicStops: 1, loops: 0 });
  await music.fill('70');
  await effects.fill('42');
  await expect.poll(audio).toMatchObject({ musicStarts: 2, loops: 1, maxLoops: 1 });
  await page.screenshot({ path: info.outputPath('effect-settings-hub.jpg'), type: 'jpeg', animations: 'disabled' });
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(trigger).toBeFocused();

  await page.getByTestId('lobby-adventure').click();
  await expect(page).toHaveURL(/\/adventure$/);
  await expect(trigger).toHaveCount(1);
  await expect(trigger).toBeInViewport({ ratio: 1 });
  await trigger.click();
  await expect(quality).toHaveAttribute('aria-valuetext', 'Trung');
  await expect(music).toHaveValue('70');
  await expect(effects).toHaveValue('42');
  await quality.press('Home');
  await expect(quality).toHaveAttribute('aria-valuetext', 'Thấp');
  await expect(board).toHaveAttribute('data-effect-quality', 'low');
  await expect(board.locator('.board-atmosphere')).toHaveCount(0);

  const peer = await page.context().newPage();
  try {
    await peer.route('**/effect-settings-sync-test', (route) => route.fulfill({ body: '' }));
    await peer.goto(new URL('/effect-settings-sync-test', page.url()).href);
    await peer.evaluate(() => {
      localStorage.setItem('dice-rush:music-volume', '45');
      localStorage.setItem('dice-rush:effects-volume', '63');
    });
    await expect(music).toHaveValue('45');
    await expect(effects).toHaveValue('63');
  } finally {
    await peer.close();
  }

  await page.reload();
  await expect(trigger).toBeVisible();
  await trigger.click();
  await expect(quality).toHaveAttribute('aria-valuetext', 'Thấp');
  await expect(music).toHaveValue('45');
  await expect(effects).toHaveValue('63');
  await panel.getByRole('button', { name: 'Đóng cài đặt' }).click();
  await page.getByTestId('adventure-home').click();
  await expect(page.getByTestId('lobby-mode-screen')).toBeVisible();
  await expect(trigger).toHaveCount(1);
  await page.getByTestId('lobby-mode-back').click();
  await expect(play).toBeVisible();
  await expect(trigger).toHaveCount(0);
});
