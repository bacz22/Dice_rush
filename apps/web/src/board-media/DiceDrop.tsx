import type { CSSProperties } from 'react';
import type { DiceType } from '@dice-rush/shared-types';
import type { Appearance } from '../adventure/types';
import { DICE_DROP_MS, type RollScene } from './roll-presentation';
import { DiceCube } from './DiceCube';
const endAngles = [[0, 0], [0, 0], [-90, 0], [0, -90], [0, 90], [90, 0], [0, 180]] as const;

const throwType = { NORMAL: 'Xúc xắc', DOUBLE: 'Xúc xắc kép', SHIELD: 'Xúc xắc khiên' } satisfies Record<DiceType, string>;

export function DiceDrop({ scene, pending, name, palette, playbackRate = 1 }: {
  scene: RollScene | null; pending: DiceType | null; name: string; palette?: Appearance['dice']; playbackRate?: number;
}) {
  if (!scene && !pending) return null;
  const type = scene?.roll.diceType ?? pending!;
  const isResult = scene?.phase === 'result';
  const base = scene?.roll.base ?? 0;
  const [x, y] = endAngles[base] ?? endAngles[1];
  const result = type === 'DOUBLE' && scene ? `${base} × 2 = ${scene.roll.result}` : String(scene?.roll.result ?? '');
  return <div
    key={scene?.key ?? 'pending'}
    className="dice-drop"
    data-testid="dice-drop"
    data-phase={scene?.phase ?? 'pending'}
    data-dice-type={type}
    data-roll-player={scene?.roll.playerId}
    role="status"
    aria-live="polite"
    style={{ '--drop-ms': `${DICE_DROP_MS / playbackRate}ms`, '--stop-x': `${x}deg`, '--stop-y': `${y}deg`,
      '--dice-skin': palette?.primary ?? (type === 'SHIELD' ? '#b9dcff' : type === 'DOUBLE' ? '#dcc4ff' : '#ffe6ae'),
      '--dice-mark': palette?.accent ?? '#30243b',
    } as CSSProperties}
  >
    <div className="dice-drop-glow" aria-hidden="true" />
    <div className="dice-drop-shadow" aria-hidden="true" />
    <div className="dice-drop-impact" aria-hidden="true" />
    {scene && <div className="dice-drop-motion" aria-hidden="true">
      <DiceCube />
    </div>}
    <div className="dice-drop-card">
      <span className="dice-drop-kicker">{name} · {throwType[type]}</span>
      {isResult ? <strong data-testid="dice-drop-result" data-roll-face={base} data-roll-total={scene.roll.result}>{result}</strong> :
        <span className="dice-drop-wait">{scene ? 'Đang lăn…' : 'Đang tung…'}</span>}
    </div>
  </div>;
}
