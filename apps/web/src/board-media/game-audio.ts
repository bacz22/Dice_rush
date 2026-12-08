import { useCallback, useEffect, useRef } from 'react';
import type { GameEvent } from '@dice-rush/shared-types';
import { useEffectSettings } from '../effect-settings/preferences';
import type { TileImpact } from './tile-impacts';

type Sound = 'roll' | 'boost' | 'trap' | 'coin' | 'mystery' | 'shield' | 'finish';
type PlaybackEvent = { key: string; event: GameEvent };
type Tone = readonly [frequency: number, duration: number, offset: number];
type AudioBus = { context: AudioContext; volume: GainNode };
const gainLevel = 0.32;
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
    const volume = context.createGain();
    volume.gain.value = gainLevel;
    volume.connect(context.destination);
    return { context, volume };
  } catch (error) {
    void context.close().catch(() => undefined);
    throw error;
  }
}

function useAudioBus() {
  const nodes = useRef<AudioBus | null>(null);
  useEffect(() => () => {
    const current = nodes.current;
    nodes.current = null;
    if (current && current.context.state !== 'closed') void current.context.close().catch(() => undefined);
  }, []);
  return nodes;
}

function play(audio: AudioBus, sound: Sound) {
  const { context, volume } = audio;
  const { wave, notes } = tones[sound];
  for (const [frequency, duration, offset] of notes) {
    const start = context.currentTime + offset;
    const oscillator = context.createOscillator();
    const shape = context.createGain();
    oscillator.type = wave;
    oscillator.frequency.value = frequency;
    oscillator.connect(shape);
    shape.connect(volume);
    shape.gain.setValueAtTime(0.001, start);
    shape.gain.exponentialRampToValueAtTime(0.19, start + 0.013);
    shape.gain.exponentialRampToValueAtTime(0.001, start + duration);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.015);
    oscillator.onended = () => { oscillator.disconnect(); shape.disconnect(); };
  }
}

export function useGameplayAudio(events: readonly PlaybackEvent[], scope: string | null) {
  const { soundEnabled: enabled, setSoundEnabled } = useEffectSettings();
  const cursor = useRef<{ scope: string | null; key: string | undefined }>({ scope, key: events.at(-1)?.key });
  const nodes = useAudioBus();
  const onImpact = useCallback(({ kind }: TileImpact) => {
    const bus = nodes.current;
    if (!enabled || !bus || bus.context.state !== 'running') return;
    const sound = { BOOST: 'boost', TRAP: 'trap', COIN: 'coin', MYSTERY: 'mystery', SHIELD: 'shield' } as const;
    play(bus, sound[kind]);
  }, [enabled, nodes]);

  const unlock = useCallback(() => {
    try {
      const bus = nodes.current ??= createBus();
      if (!bus) return;
      bus.volume.gain.value = gainLevel;
      if (bus.context.state === 'suspended') void bus.context.resume().catch(() => undefined);
    } catch {
      // Browsers without an available audio output can still play the match.
    }
  }, [nodes]);

  const toggle = useCallback(() => {
    const next = !enabled;
    setSoundEnabled(next);
    if (next) unlock();
    else if (nodes.current) nodes.current.volume.gain.value = 0;
  }, [enabled, nodes, setSoundEnabled, unlock]);

  useEffect(() => {
    if (nodes.current) nodes.current.volume.gain.value = enabled ? gainLevel : 0;
    if (!enabled) return;
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [enabled, nodes, unlock]);

  useEffect(() => {
    const previous = cursor.current;
    cursor.current = { scope, key: events.at(-1)?.key };
    const audio = nodes.current;
    if (!enabled || !scope || previous.scope !== scope || !audio || audio.context.state !== 'running') return;
    const latest = events.findIndex(({ key }) => key === previous.key);
    // Only the latest meaningful event sounds after a reconnect or a burst.
    let sound: Sound | null = null;
    for (const { event } of events.slice(latest + 1)) {
      if (event.type === 'TILE_TRIGGERED' || event.type === 'PLAYER_PROTECTED') continue; // Played on arrival instead.
      sound = gameSound(event) ?? sound;
    }
    if (sound) play(audio, sound);
  }, [events, scope, enabled, nodes]);

  return { enabled, toggle, onImpact, supported: typeof audioContext() === 'function' };
}

export function useEffectSoundPreview() {
  const nodes = useAudioBus();
  const playPreview = useCallback(async () => {
    try {
      const bus = nodes.current ??= createBus();
      if (!bus || bus.context.state === 'closed') return false;
      if (bus.context.state !== 'running') await bus.context.resume();
      if (nodes.current !== bus || bus.context.state !== 'running') return false;
      play(bus, 'roll');
      return true;
    } catch {
      return false;
    }
  }, [nodes]);
  return { supported: typeof audioContext() === 'function', playPreview };
}
