import { useCallback, useEffect, useRef } from 'react';
import type { GameEvent } from '@dice-rush/shared-types';
import { getEffectSettings, subscribeEffectSettings } from '../effect-settings/preferences';
import { makeBackgroundLoop } from './music-loop';
import type { TileImpact } from './tile-impacts';

type Sound = 'roll' | 'boost' | 'trap' | 'coin' | 'mystery' | 'shield' | 'finish';
type PlaybackEvent = { key: string; event: GameEvent };
type Tone = readonly [frequency: number, duration: number, offset: number];
type AudioBus = { context: AudioContext; effects: GainNode; music: GainNode; loop?: AudioBuffer; source?: AudioBufferSourceNode };
const gainLevel = 0.32;
const musicGain = 0.36;
let activeBus: AudioBus | null = null;
let pageHidden = false;
const tones: Record<Sound, { wave: OscillatorType; notes: readonly Tone[] }> = {
  roll: { wave: 'triangle', notes: [[147, 0.055, 0], [196, 0.055, 0.05], [261.63, 0.09, 0.1]] },
  boost: { wave: 'triangle', notes: [[293.66, 0.12, 0], [440, 0.16, 0.08]] },
  trap: { wave: 'triangle', notes: [[185, 0.10, 0], [138.59, 0.17, 0.09]] },
  coin: { wave: 'sine', notes: [[523.25, 0.11, 0], [783.99, 0.21, 0.08]] },
  mystery: { wave: 'sine', notes: [[329.63, 0.15, 0], [415.30, 0.17, 0.07], [587.33, 0.18, 0.15]] },
  shield: { wave: 'sine', notes: [[261.63, 0.16, 0], [523.25, 0.22, 0.11]] },
  finish: { wave: 'sine', notes: [[392, 0.16, 0], [523.25, 0.16, 0.1], [659.25, 0.25, 0.21]] },
};

export function gameSound(event: GameEvent): Sound | null {
  if (event.type === 'DICE_ROLLED') return 'roll';
  if (event.type === 'PLAYER_PROTECTED') return 'shield';
  if (event.type === 'MATCH_FINISHED') return 'finish';
  if (event.type === 'TILE_TRIGGERED') {
    switch (event.tile) {
      case 'BOOST': return 'boost';
      case 'TRAP': return 'trap';
      case 'COIN': return 'coin';
      case 'MYSTERY': return 'mystery';
    }
  }
  return null;
}

function audioContext() {
  return typeof window === 'undefined' ? undefined : window.AudioContext;
}

function createBus(): AudioBus | null {
  const AudioContext = audioContext();
  if (!AudioContext) return null;
  const context = new AudioContext();
  try {
    const effects = context.createGain(), music = context.createGain();
    effects.gain.value = music.gain.value = 0;
    effects.connect(context.destination);
    music.connect(context.destination);
    context.onstatechange = syncAudio;
    return { context, effects, music };
  } catch (error) {
    void context.close().catch(() => undefined);
    throw error;
  }
}

function stopMusic(audio: AudioBus) {
  const source = audio.source;
  if (!source) return;
  audio.source = undefined;
  source.stop();
  source.disconnect();
}

function syncAudio() {
  const audio = activeBus;
  if (!audio) return;
  const { context, effects, music } = audio;
  const { musicVolume, effectsVolume } = getEffectSettings();
  effects.gain.value = gainLevel * effectsVolume / 100;
  music.gain.value = musicGain * musicVolume / 100;
  if (!musicVolume || pageHidden || document.hidden || context.state !== 'running') {
    stopMusic(audio);
  } else if (!audio.source) {
    try {
      const source = context.createBufferSource();
      source.buffer = audio.loop ??= makeBackgroundLoop(context);
      source.loop = true;
      source.connect(music);
      source.start();
      audio.source = source;
    } catch { /* Keep gameplay usable if background audio is unavailable. */ }
  }
}

async function unlockAudio() {
  try {
    if (!activeBus) {
      const { musicVolume, effectsVolume } = getEffectSettings();
      if (!musicVolume && !effectsVolume) return;
      activeBus = createBus();
    }
    const audio = activeBus;
    if (!audio || audio.context.state === 'closed') return;
    if (audio.context.state !== 'running') await audio.context.resume();
    if (activeBus !== audio || audio.context.state !== 'running') return;
    syncAudio();
    return audio;
  } catch { /* Audio is optional when a browser cannot play it. */ }
}

export function activateAudio() {
  if (activeBus?.context.state !== 'running') void unlockAudio();
}

function releaseAudio() {
  const audio = activeBus;
  if (!audio) return;
  activeBus = null;
  stopMusic(audio);
  audio.context.onstatechange = null;
  if (audio.context.state !== 'closed') void audio.context.close().catch(() => undefined);
}

export function useAppAudio() {
  useEffect(() => {
    const unsubscribe = subscribeEffectSettings(syncAudio);
    const activate = (event: Event) => {
      if (event.isTrusted) activateAudio();
    };
    const hide = (event: PageTransitionEvent) => {
      pageHidden = true;
      if (!event.persisted) releaseAudio();
      else if (activeBus) stopMusic(activeBus);
    };
    const show = () => {
      pageHidden = false;
      if (activeBus) void unlockAudio();
    };
    const inputs = ['pointerdown', 'pointerup', 'keydown'] as const;
    for (const input of inputs) window.addEventListener(input, activate, true);
    document.addEventListener('visibilitychange', syncAudio);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);
    return () => {
      unsubscribe();
      for (const input of inputs) window.removeEventListener(input, activate, true);
      document.removeEventListener('visibilitychange', syncAudio);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
      releaseAudio();
    };
  }, []);
}

function play(audio: AudioBus, sound: Sound) {
  const { context, effects } = audio;
  const { wave, notes } = tones[sound];
  for (const [frequency, duration, offset] of notes) {
    const start = context.currentTime + offset;
    const oscillator = context.createOscillator();
    const shape = context.createGain();
    oscillator.type = wave;
    oscillator.frequency.value = frequency;
    oscillator.connect(shape);
    shape.connect(effects);
    shape.gain.setValueAtTime(0.001, start);
    shape.gain.exponentialRampToValueAtTime(0.19, start + 0.013);
    shape.gain.exponentialRampToValueAtTime(0.001, start + duration);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.015);
    oscillator.onended = () => { oscillator.disconnect(); shape.disconnect(); };
  }
}

export function useGameplayAudio(events: readonly PlaybackEvent[], scope: string | null) {
  const cursor = useRef<{ scope: string | null; key: string | undefined }>({ scope, key: events.at(-1)?.key });
  const onImpact = useCallback(({ kind }: TileImpact) => {
    const bus = activeBus;
    if (!bus || bus.context.state !== 'running' || bus.effects.gain.value === 0) return;
    const sound = { BOOST: 'boost', TRAP: 'trap', COIN: 'coin', MYSTERY: 'mystery', SHIELD: 'shield' } as const;
    play(bus, sound[kind]);
  }, []);

  useEffect(() => {
    const previous = cursor.current;
    cursor.current = { scope, key: events.at(-1)?.key };
    const audio = activeBus;
    if (!scope || previous.scope !== scope || !audio || audio.context.state !== 'running' || audio.effects.gain.value === 0) return;
    const latest = events.findIndex(({ key }) => key === previous.key);
    // Only the latest meaningful event sounds after a reconnect or a burst.
    let sound: Sound | null = null;
    for (const { event } of events.slice(latest + 1)) {
      if (event.type === 'TILE_TRIGGERED' || event.type === 'PLAYER_PROTECTED') continue; // Played on arrival instead.
      sound = gameSound(event) ?? sound;
    }
    if (sound) play(audio, sound);
  }, [events, scope]);

  return { onImpact };
}

export function useEffectSoundPreview() {
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const playPreview = useCallback(async () => {
    try {
      const bus = await unlockAudio();
      if (!mounted.current || !bus || bus.effects.gain.value === 0) return false;
      play(bus, 'roll');
      return true;
    } catch {
      return false;
    }
  }, []);
  return { supported: typeof audioContext() === 'function', playPreview };
}
