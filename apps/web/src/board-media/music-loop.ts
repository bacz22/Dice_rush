const beat = .62;
const measures = [
  { root:50, notes:[62,69,76,65,69,76,74,69] },
  { root:46, notes:[58,65,69,72,65,69,77,69] },
  { root:53, notes:[65,72,79,69,72,77,81,72] },
  { root:48, notes:[60,67,74,64,67,74,76,67] },
] as const;

export function makeBackgroundLoop(context: AudioContext): AudioBuffer {
  const rate = 22_050;
  const length = Math.round(measures.length * 4 * beat * rate);
  const track = context.createBuffer(1, length, rate);
  const samples = track.getChannelData(0);

  function addNote(pitch: number, start: number, duration: number, loudness: number, decay: number) {
    const offset = Math.round(start * rate);
    const frequency = 440 * 2 ** ((pitch - 69) / 12);
    const frames = Math.floor(duration * rate);
    for (let index = 0; index < frames; index++) {
      const time = index / rate;
      const phase = 2 * Math.PI * frequency * time;
      const envelope = Math.min(1, time / .022, (duration - time) / .055) * Math.exp(-time * decay);
      const wave = Math.sin(phase) + .22 * Math.sin(2 * phase) + .08 * Math.sin(3 * phase);
      samples[(offset + index) % length] += wave * envelope * loudness;
    }
  }

  measures.forEach(({ root, notes }, bar) => {
    const start = bar * 4 * beat;
    addNote(root, start, 1.73 * beat, .11, 2.5);
    addNote(root + 7, start + 2 * beat, 1.63 * beat, .08, 2.7);
    notes.forEach((pitch, index) => addNote(pitch, start + index * beat / 2, 1.05 * beat, index % 2 ? .057 : .074, 4.2));
  });

  return track;
}
