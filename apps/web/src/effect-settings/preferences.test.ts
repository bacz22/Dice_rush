import { expect, it } from 'vitest';
import { readEffectSettings } from './preferences';

function read(values: Record<string, string> = {}) {
  return readEffectSettings({ getItem: (key) => values[key] ?? null });
}

it('preserves the default appearance and opt-in gameplay sound', () => {
  expect(read()).toEqual({ quality: 'high', musicVolume: 0, effectsVolume: 0 });
});

it('loads both legacy settings when a quality level has never been set', () => {
  expect(read({ 'dice-rush:atmosphere': 'off', 'dice-rush.sound-enabled': '1' }))
    .toEqual({ quality: 'low', musicVolume: 0, effectsVolume: 100 });
});

it('prefers a valid quality level and falls back for malformed values', () => {
  const previous = { 'dice-rush:atmosphere': 'off', 'dice-rush.sound-enabled': '0' };
  expect(read({ ...previous, 'dice-rush:effect-quality': 'medium' })).toEqual({ quality: 'medium', musicVolume: 0, effectsVolume: 0 });
  expect(read({ ...previous, 'dice-rush:effect-quality': 'invalid' })).toEqual({ quality: 'low', musicVolume: 0, effectsVolume: 0 });
});

it('stores independent percentages and accepts explicit mute over older enabled sound', () => {
  expect(read({ 'dice-rush.sound-enabled': '1', 'dice-rush:music-volume': '46', 'dice-rush:effects-volume': '0' }))
    .toEqual({ quality: 'high', musicVolume: 46, effectsVolume: 0 });
  expect(read({ 'dice-rush.sound-enabled': '1', 'dice-rush:music-volume': '140', 'dice-rush:effects-volume': '3.5' }))
    .toEqual({ quality: 'high', musicVolume: 0, effectsVolume: 100 });
});
