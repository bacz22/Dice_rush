import { describe, expect, it } from 'vitest';
import { themeForBoard, type ThemeId } from '../board-media/style-catalog';
import { createStageStarter, toGameAppearance } from './flow';

describe('Adventure browser flow', () => {
  it('retries an uncertain start with the same request ID', async () => {
    const ids = ['first', 'second'];
    const seen: string[] = [];
    const start = createStageStarter(() => ids.shift()!, async (_stage, id) => {
      seen.push(id);
      if (seen.length === 1) throw new Error('offline');
      return { accepted: true };
    });
    await expect(start('stage-1')).rejects.toThrow('offline');
    await start('stage-1');
    await start('stage-1');
    expect(seen).toEqual(['first', 'first', 'second']);
  });

  it('uses only a known matching-slot palette for the equipped ID', () => {
    const colors = { primary: '#4cb7b1', accent: '#121411' };
    const items = [
      { id: 'coin-blue', slot: 'pawn' as const, colors, owned: true },
      { id: 'dice-green', slot: 'dice' as const, colors, owned: false },
    ];
    expect(toGameAppearance({ pawn: 'coin-blue', dice: 'dice-green', board: 'coin-blue' }, items)).toEqual({
      pawn: { id: 'coin-blue', ...colors },
    });
  });

  it('uses the stage theme for the default board and keeps a custom board skin', () => {
    expect(themeForBoard('board-classic', 'frost')).toBe('frost');
    expect(themeForBoard('board-ember', 'frost')).toBe('ember');
    expect(themeForBoard('board-classic')).toBe('forest');
  });

  it('uses the default theme when the board carries an unknown stage theme', () => {
    expect(themeForBoard('board-classic', 'not-a-theme' as ThemeId)).toBe('forest');
  });
});
