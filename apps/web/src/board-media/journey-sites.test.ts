import { describe, expect, it } from 'vitest';
import type { Board } from '@dice-rush/shared-types';
import example from './cosmetic-preview-track.json';
import { journeySites } from './journey-sites';

describe('Journey landmarks', () => {
  it('fits all three landmarks away from playable lines and the finish', () => {
    const board = example as Board, spacing = 1.38;
    const sites = journeySites(board, spacing);
    expect(sites.map((site) => site.id)).toEqual(['five-peaks','flame-mountain','silk-cave']);
    for (const { point: [x,,z],scale } of sites) {
      const coords = (id: string) => {
        const node = board.nodes.find((item) => item.id === id)!;
        return [node.x * spacing,node.y * spacing] as const;
      };
      const [gx,gz] = coords(board.finishNodeId);
      expect(Math.hypot(x-gx,z-gz)).toBeGreaterThanOrEqual(2.2);
      for (const {from,to} of board.edges) {
        const [ax,az] = coords(from), [bx,bz] = coords(to);
        const dx=bx-ax, dz=bz-az;
        const t = Math.min(1,Math.max(0,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1)));
        expect(Math.hypot(x-ax-dx*t,z-az-dz*t)).toBeGreaterThan(1.47*scale+.20);
      }
    }
  });
});
