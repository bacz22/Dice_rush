export const raceThemes = ['canyon', 'forest', 'frost', 'ember'] as const;
export type RaceTheme = (typeof raceThemes)[number];
export type RaceLength = 'standard' | 'expedition';
export type PveMode = 'solo' | 'chaos';
export type RacePoint = readonly [number, number];
export type RaceSketch = { main: readonly RacePoint[]; forks: readonly (readonly RacePoint[])[] };

export const raceSketches = {
  canyon: {
    expedition: { main: [[0,12],[12,12],[12,9],[1,9],[1,6],[12,6],[12,3],[2,3],[2,0],[7,0]], forks: [[[4,12],[4,11],[9,11],[9,12]],[[10,9],[10,8],[5,8],[5,9]],[[5,6],[5,5],[10,5],[10,6]],[[5,3],[5,1],[4,1],[4,0]]] },
    standard: { main: [[0,2],[7,2],[7,4],[0,4],[0,6],[3,6]], forks: [[[3,2],[3,1],[5,1],[6,2]],[[4,4],[4,5],[2,5],[1,4]]] },
  },
  forest: {
    expedition: { main: [[1,13],[1,2],[12,2],[12,12],[7,12],[7,9],[10,9],[10,5],[5,5],[5,7],[7,7]], forks: [[[1,7],[3,7],[3,2]],[[12,6],[11,6],[11,11],[7,11]],[[7,12],[5,12],[5,9],[7,9]],[[10,7],[8,7],[8,5]]] },
    standard: { main: [[0,6],[0,0],[7,0],[7,6],[3,6],[3,3],[5,3]], forks: [[[0,4],[2,4],[2,0]],[[7,2],[8,2],[8,5],[7,5]]] },
  },
  frost: {
    expedition: { main: [[1,13],[1,10],[4,10],[4,13],[8,13],[8,9],[5,9],[5,6],[10,6],[10,9],[13,9],[13,4],[10,4],[10,2],[5,2],[5,4],[2,4],[2,1],[0,1]], forks: [[[4,11],[6,11],[6,13]],[[8,13],[10,13],[10,11],[13,11],[13,9]],[[5,8],[7,8],[7,6]],[[13,8],[15,8],[15,5],[13,5]]] },
    standard: { main: [[0,7],[3,7],[3,4],[6,4],[6,7],[9,7],[9,2],[5,2],[5,0]], forks: [[[3,6],[4,6],[4,4]],[[6,7],[6,8],[9,8],[9,7]]] },
  },
  ember: {
    expedition: { main: [[0,1],[12,1],[12,12],[2,12],[2,4],[9,4],[9,9],[5,9],[5,7],[7,7]], forks: [[[3,1],[3,0],[9,0],[9,1]],[[12,9],[14,9],[14,11],[12,11]],[[2,7],[3,7],[3,5],[6,5],[6,4]]] },
    standard: { main: [[1,0],[8,0],[8,7],[1,7],[1,3],[5,3],[5,5],[4,5]], forks: [[[8,2],[9,2],[9,5],[8,5]],[[1,6],[2,6],[2,4],[4,4],[4,3]]] },
  },
} as const satisfies Record<RaceTheme, Record<RaceLength, RaceSketch>>;

export const raceDistance = (a: RacePoint, b: RacePoint) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
const polylineLength = (points: readonly RacePoint[]) => points.slice(1).reduce((sum, p, i) => sum + raceDistance(points[i], p), 0);

export function raceTileCount(theme: RaceTheme, length: RaceLength) {
  if (theme === 'canyon' && length === 'standard') return 28; // Legacy corner links are diagonal.
  const spec: RaceSketch = raceSketches[theme][length];
  return polylineLength(spec.main) + 1 + spec.forks.reduce((sum, fork) => sum + polylineLength(fork) - 1, 0);
}

export function raceBoardTheme(id: string): RaceTheme | undefined {
  if (id === 'ember-circuit' || id === 'canyon-expedition') return 'canyon'; // Legacy solo courses.
  return raceThemes.find((theme) => id === `${theme}-standard` || id === `${theme}-expedition`);
}
