import { expect, it } from 'vitest';
import { readEffectSettings } from './preferences';

function read(values: Record<string, string> = {}) {
  return readEffectSettings({ getItem: (key) => values[key] ?? null });
}

it('preserves the default appearance and opt-in gameplay sound', () => {
  expect(read()).toEqual({ quality: 'high', soundEnabled: false });
});

it('loads both legacy settings when a quality level has never been set', () => {
  expect(read({ 'dice-rush:atmosphere': 'off', 'dice-rush.sound-enabled': '1' }))
    .toEqual({ quality: 'low', soundEnabled: true });
});

it('prefers a valid quality level and falls back for malformed values', () => {
  const previous = { 'dice-rush:atmosphere': 'off', 'dice-rush.sound-enabled': '0' };
  expect(read({ ...previous, 'dice-rush:effect-quality': 'medium' })).toEqual({ quality: 'medium', soundEnabled: false });
  expect(read({ ...previous, 'dice-rush:effect-quality': 'invalid' })).toEqual({ quality: 'low', soundEnabled: false });
});
