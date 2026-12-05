import type { GameEvent } from '@dice-rush/shared-types';

type TileEvent = Extract<GameEvent, { type: 'TILE_TRIGGERED' }>;
type Entry = { key: string; event: GameEvent };
export type ImpactKind = Exclude<TileEvent['tile'], 'NORMAL'> | 'SHIELD';
export type TileImpact = { key: string; playerId: string; nodeId: string; kind: ImpactKind; outcome?: TileEvent['outcome'] };
export type PawnCue = { type: 'move'; path: string[] } | { type: 'tile'; impact: TileImpact };

export const impactStyle = {
  BOOST: { color: '#80fff0', shade: '#187b76', glyph: '↑', title: 'Tăng tốc', wait: .19, lifetime: 1450 },
  TRAP: { color: '#ff9a91', shade: '#96383e', glyph: '×', title: 'Dính bẫy', wait: .25, lifetime: 1450 },
  COIN: { color: '#ffd77a', shade: '#916122', glyph: '●', title: 'Nhận xu', wait: .09, lifetime: 1650 },
  MYSTERY: { color: '#dbbbff', shade: '#8154b7', glyph: '?', title: 'Bí ẩn', wait: .41, lifetime: 1820 },
  SHIELD: { color: '#c8edff', shade: '#456bad', glyph: '◇', title: 'Khiên đỡ bẫy', wait: .12, lifetime: 1550 },
} as const;

export const outcomeText = {
  BOOST_1: 'Tiến 1 bước',
  TRAP_1: 'Lùi 1 bước',
  COIN_1: '+1 xu',
} as const;

// The engine lists movement, tile resolution, then any forced movement in that order.
// Using these events rather than tile coordinates also prevents procs on pass-through steps.
export function pawnCues(entries: readonly Entry[], playerId: string): PawnCue[] {
  const cues: PawnCue[] = [];
  let lastImpact: TileImpact | undefined;
  for (const { key, event } of entries) {
    if (!('playerId' in event) || event.playerId !== playerId) continue;
    if (event.type === 'PLAYER_MOVED') {
      lastImpact = undefined;
      if (event.path.length > 1) cues.push({ type: 'move', path: event.path });
    } else if (event.type === 'TILE_TRIGGERED' && event.tile !== 'NORMAL') {
      lastImpact = { key, playerId, nodeId: event.nodeId, kind: event.tile, outcome: event.outcome };
      cues.push({ type: 'tile', impact: lastImpact });
    } else if (event.type === 'PLAYER_PROTECTED' && lastImpact) {
      lastImpact.kind = 'SHIELD';
      lastImpact.outcome = undefined;
      lastImpact = undefined;
    }
  }
  return cues;
}
