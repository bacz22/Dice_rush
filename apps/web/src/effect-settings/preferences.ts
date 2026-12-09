import { useSyncExternalStore } from 'react';

export type EffectQuality = 'low' | 'medium' | 'high';
type EffectSettings = { quality: EffectQuality; musicVolume: number; effectsVolume: number };

const qualityKey = 'dice-rush:effect-quality';
const legacyAtmosphereKey = 'dice-rush:atmosphere';
const legacySoundKey = 'dice-rush.sound-enabled';
const volumeKeys = { musicVolume: 'dice-rush:music-volume', effectsVolume: 'dice-rush:effects-volume' } as const;
const defaults: EffectSettings = { quality: 'high', musicVolume: 0, effectsVolume: 0 };

function savedVolume(value: string | null) {
  if (value === null || !/^\d{1,3}$/.test(value)) return undefined;
  const volume = Number(value);
  return volume <= 100 ? volume : undefined;
}

export function readEffectSettings(storage: Pick<Storage, 'getItem'>): EffectSettings {
  const saved = storage.getItem(qualityKey);
  const quality = saved === 'low' || saved === 'medium' || saved === 'high'
    ? saved : storage.getItem(legacyAtmosphereKey) === 'off' ? 'low' : defaults.quality;
  return {
    quality,
    musicVolume: savedVolume(storage.getItem(volumeKeys.musicVolume)) ?? defaults.musicVolume,
    effectsVolume: savedVolume(storage.getItem(volumeKeys.effectsVolume)) ?? (storage.getItem(legacySoundKey) === '1' ? 100 : 0),
  };
}

function browserSettings() {
  try { return readEffectSettings(window.localStorage); } catch { return defaults; }
}

let current = typeof window === 'undefined' ? defaults : browserSettings();
const listeners = new Set<() => void>();
export const getEffectSettings = () => current;
const getServerSnapshot = () => defaults;

export function subscribeEffectSettings(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function update(next: EffectSettings) {
  if (current.quality === next.quality && current.musicVolume === next.musicVolume && current.effectsVolume === next.effectsVolume) return;
  current = next;
  listeners.forEach((listener) => listener());
}

function persist(key: string, value: string) {
  try { window.localStorage.setItem(key, value); } catch { /* Settings still work for this document. */ }
}

function setQuality(quality: EffectQuality) {
  persist(qualityKey, quality);
  update({ ...current, quality });
}

function setVolume(channel: keyof typeof volumeKeys, value: number) {
  if (!Number.isFinite(value)) return;
  const volume = Math.min(100, Math.max(0, Math.round(value)));
  persist(volumeKeys[channel], String(volume));
  update({ ...current, [channel]: volume });
}

const setMusicVolume = (value: number) => setVolume('musicVolume', value);
const setEffectsVolume = (value: number) => setVolume('effectsVolume', value);

function syncStorage(event: StorageEvent) {
  const { key } = event;
  if (key !== null && key !== qualityKey && key !== legacyAtmosphereKey && key !== legacySoundKey &&
    key !== volumeKeys.musicVolume && key !== volumeKeys.effectsVolume) return;
  try {
    const storage = window.localStorage;
    if (event.storageArea !== storage) return;
    const next = readEffectSettings(storage);
    if (key === null) update(next);
    else if (key === volumeKeys.musicVolume) update({ ...current, musicVolume: next.musicVolume });
    else if (key === volumeKeys.effectsVolume || key === legacySoundKey) update({ ...current, effectsVolume: next.effectsVolume });
    else update({ ...current, quality: next.quality });
  } catch { /* Keep the current settings if storage is unavailable. */ }
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', syncStorage);
  import.meta.hot?.dispose(() => window.removeEventListener('storage', syncStorage));
}

export function useEffectSettings() {
  const settings = useSyncExternalStore(subscribeEffectSettings, getEffectSettings, getServerSnapshot);
  return { ...settings, setQuality, setMusicVolume, setEffectsVolume };
}
