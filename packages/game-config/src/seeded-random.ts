/** Stable, board-local random stream independent of dice and cosmetics. */
export function seededRandomInt(seed: number): (bound: number) => number {
  let value = seed >>> 0;
  return (bound) => {
    value = (value + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(value ^ (value >>> 15), value | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return Math.floor(((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32 * bound);
  };
}
