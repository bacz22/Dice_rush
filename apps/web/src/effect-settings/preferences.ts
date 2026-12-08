import { useSyncExternalStore } from 'react';

export type EffectQuality = 'low' | 'medium' | 'high';
type EffectSettings = { quality: EffectQuality; soundEnabled: boolean };

const qualityKey = 'dice-rush:effect-quality';
const legacyAtmosphereKey = 'dice-rush:atmosphere';
const soundKey = 'dice-rush.sound-enabled';
const defaults: EffectSettings = { quality: 'high', soundEnabled: false };

export function readEffectSettings(storage: Pick<Storage, 'getItem'>): EffectSettings {
  const saved = storage.getItem(qualityKey);
  const quality = saved === 'low' || saved === 'medium' || saved === 'high'
    ? saved : storage.getItem(legacyAtmosphereKey) === 'off' ? 'low' : defaults.quality;
  return { quality, soundEnabled: storage.getItem(soundKey) === '1' };
}

function browserSettings() {
  try { return readEffectSettings(window.localStorage); } catch { return defaults; }
}

let current = typeof window === 'undefined' ? defaults : browserSettings();
const listeners = new Set<() => void>();
const getSnapshot = () => current;
const getServerSnapshot = () => defaults;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function update(next: EffectSettings) {
  if (current.quality === next.quality && current.soundEnabled === next.soundEnabled) return;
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

function setSoundEnabled(soundEnabled: boolean) {
  persist(soundKey, soundEnabled ? '1' : '0');
  update({ ...current, soundEnabled });
}

function syncStorage(event: StorageEvent) {
  if (event.key !== null && event.key !== qualityKey && event.key !== legacyAtmosphereKey && event.key !== soundKey) return;
  try {
    const storage = window.localStorage;
    if (event.storageArea !== storage) return;
    const next = readEffectSettings(storage);
    update(event.key === null ? next : event.key === soundKey ? { ...current, soundEnabled: next.soundEnabled }
      : { ...current, quality: next.quality });
  } catch { /* Keep the current settings if storage is unavailable. */ }
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', syncStorage);
  import.meta.hot?.dispose(() => window.removeEventListener('storage', syncStorage));
}

export function useEffectSettings() {
  const settings = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return { ...settings, setQuality, setSoundEnabled };
}
