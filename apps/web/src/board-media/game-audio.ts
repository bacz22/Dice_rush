import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameEvent } from '@dice-rush/shared-types';
import type { TileImpact } from './tile-impacts';

type Sound = 'roll' | 'boost' | 'trap' | 'coin' | 'mystery' | 'shield' | 'finish';
type PlaybackEvent = { key: string; event: GameEvent };
type Tone = readonly [frequency: number, duration: number, offset: number];
type AudioBus = { context: AudioContext; volume: GainNode };
const preferenceKey = 'dice-rush.sound-enabled';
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

function soundEnabled() {
  try { return typeof window !== 'undefined' && window.localStorage.getItem(preferenceKey) === '1'; }
  catch { return false; }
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
  const [enabled, setEnabled] = useState(soundEnabled);
  const cursor = useRef<{ scope: string | null; key: string | undefined }>({ scope, key: events.at(-1)?.key });
  const nodes = useRef<AudioBus | null>(null);
  const onImpact = useCallback(({ kind }: TileImpact) => {
    const bus = nodes.current;
    if (!enabled || !bus || bus.context.state !== 'running') return;
    const sound = { BOOST: 'boost', TRAP: 'trap', COIN: 'coin', MYSTERY: 'mystery', SHIELD: 'shield' } as const;
    play(bus, sound[kind]);
  }, [enabled]);

  const unlock = useCallback(() => {
    if (typeof window === 'undefined' || typeof window.AudioContext === 'undefined') return;
    try {
      if (!nodes.current) {
        const context = new window.AudioContext();
        const volume = context.createGain();
        volume.gain.value = 0.32;
        volume.connect(context.destination);
        nodes.current = { context, volume };
      }
      const { context, volume } = nodes.current;
      volume.gain.value = 0.32;
      if (context.state === 'suspended') void context.resume().catch(() => undefined);
    } catch {
      // Browsers without an available audio output can still play the match.
    }
  }, []);

  const toggle = useCallback(() => {
    const next = !enabled;
    setEnabled(next);
    try { window.localStorage.setItem(preferenceKey, next ? '1' : '0'); } catch { /* private storage disabled */ }
    if (next) unlock();
    else if (nodes.current) nodes.current.volume.gain.value = 0;
  }, [enabled, unlock]);

  useEffect(() => {
    if (!enabled) return;
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [enabled, unlock]);

  useEffect(() => () => {
    const current = nodes.current;
    nodes.current = null;
    if (current) void current.context.close().catch(() => undefined);
  }, []);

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
  }, [events, scope, enabled]);

  return { enabled, toggle, onImpact, supported: typeof window !== 'undefined' && typeof window.AudioContext !== 'undefined' };
}
