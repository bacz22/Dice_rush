import { createDemoBoard, createThemedDemoBoard } from '@dice-rush/game-config';
import { startServer } from '../src/bootstrap';

const seed = Number(process.env.DICE_RUSH_FIXTURE_SEED ?? 1);
if (!Number.isInteger(seed) || seed < 0 || seed >= 2 ** 32) throw new Error('Invalid fixture seed');

const draws = (process.env.DICE_RUSH_FIXTURE_ROLLS ?? '')
  .split(',')
  .filter(Boolean)
  .map(Number);

void startServer({
  createSeed: () => seed,
  createBoard: (theme, length, boardSeed) => createThemedDemoBoard(theme === 'forest' ? 'canyon' : theme, length, boardSeed),
  allowPreviewCosmetics: true,
  botDelayMs: 15,
  createRandom() {
    // Each browser race starts from the same fixture, even when an old demo times out.
    let index = 0;
    return (maxExclusive) => {
      const draw = draws[index++] ?? 0;
      if (!Number.isInteger(draw) || draw < 0 || draw >= maxExclusive) {
        throw new Error(`Fixture draw ${index} (${draw}) is outside 0–${maxExclusive - 1}`);
      }
      return draw;
    };
  },
}, { random: () => 0, journeyRandom: (max) => max === 6 ? 2 : 0, createBoard: (authored) => authored, rollWindowMs: 60_000, sweepIntervalMs: 0 }, {
  lobby: { sweepIntervalMs: 250 },
  match: { createSeed: () => 42, createBoard: createDemoBoard, random: (max) => max === 6 ? 2 : 0, rollWindowMs: 9000, botDelayMs: 15 },
}).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
