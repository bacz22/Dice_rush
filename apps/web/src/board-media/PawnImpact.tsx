import type { CSSProperties } from 'react';
import type { PawnShape } from './style-catalog';
import { impactStyle, type ImpactKind } from './tile-impacts';
import './pawn-impact.css';

export const pawnSignature = {
  classic: { name: 'Hào quang Mặt Trời', color: '#ffd675', rim: '#ff9e4b', symbol: 'M16 8.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15Z M16 1v5m0 20v5M1 16h5m20 0h5M5.4 5.4 9 9m14 14 3.6 3.6m0-21.2L23 9M9 23l-3.6 3.6' },
  flame: { name: 'Tàn lửa từ mỏ', color: '#ff9a5a', rim: '#ff4932', symbol: 'M17 2c2 7-5 10-3 15 3-1 4-4 5-7 6 5 9 11 6 16-4 7-17 5-18-3-1-4 2-8 4-10-1 4 1 5 2 5-2-8 2-12 4-16Z M15 28c-3-2-2-5 2-9 3 5 4 7 0 10' },
  crystal: { name: 'Lốc lá Ngọc Bích', color: '#9ef6a9', rim: '#35cf91', symbol: 'M28 3C16 4 5 8 5 19c0 6 6 8 11 5C24 19 27 12 28 3ZM3 29 23 9M10 21l-1-7m5 3 7 1' },
  comet: { name: 'Vệt Sao Chổi', color: '#ddd0ff', rim: '#ae81ff', symbol: 'm22 2 2.2 6.8L31 11l-6.8 2.2L22 20l-2.2-6.8L13 11l6.8-2.2ZM14 17 3 28m17-6-6 6M9 13l-6 6' },
} satisfies Record<PawnShape, { name: string; color: string; rim: string; symbol: string }>;

type Props = { shape: PawnShape; kind: ImpactKind; demo?: boolean; playbackRate?: number };
const directions = [-158, -135, -112, -87, -62, -39, -15, 16, 42, 86, 139, 166];

export function PawnImpact({ shape, kind, demo = false, playbackRate = 1 }: Props) {
  const signature = pawnSignature[shape];
  const size = kind === 'MYSTERY' || kind === 'SHIELD' ? 1.12 : 1;
  return <span className="pawn-impact" data-pawn-impact={shape} data-pawn-impact-kind={kind} data-pawn-impact-demo={demo}
    aria-hidden="true" style={{
      '--sig': signature.color, '--sig-rim': signature.rim, '--tile-tone': impactStyle[kind].color,
      '--sig-time': `${impactStyle[kind].lifetime / playbackRate}ms`, '--sig-scale': size, '--sig-delay': demo ? '210ms' : '0ms',
    } as CSSProperties}>
    <svg className="pawn-impact-seal" viewBox="0 0 120 84" focusable="false">
      <ellipse className="pawn-impact-outer" cx="60" cy="46" rx="55" ry="30" />
      {shape === 'classic' && <path d="M60 8v9m0 58v9M2 46h10m96 0h10M18 20l9 6m66 0 9-6M18 72l9-6m66 0 9 6 M35 19l8 5m42-5-8 5" />}
      {shape === 'flame' && <path d="m4 43 23-2 9 8 12-12 11 8 16-16 10 9 12-3 18 5 M28 63l17-9 10 5 16-12 12 7 19-6" />}
      {shape === 'crystal' && <path d="M16 65C13 47 31 26 54 29m-40 30c7-1 13-5 13-11-8-1-14 3-13 11Zm17-22c5 2 14 0 18-8-8-5-15 0-18 8Zm74-8c3 18-20 36-42 36m44-30c-8 1-13 5-13 11 8 1 14-3 13-11ZM86 60c-7-4-14 0-17 8 8 4 14-1 17-8Z" />}
      {shape === 'comet' && <path d="M9 33c15-17 59-21 94-8M18 67c24 15 73 13 92-3M16 36l4 4 4-4-4-4zM100 61l4 4 4-4-4-4z M60 15l3 3-3 3-3-3z" />}
    </svg>
    <svg className="pawn-impact-crest" viewBox="0 0 32 32" focusable="false"><path d={signature.symbol} /></svg>
    {directions.map((angle, i) => <span key={angle} className="pawn-impact-particle" style={{
      '--sig-angle': `${angle}deg`, '--sig-lag': `${(i % 4) * 25 / playbackRate}ms`,
      '--sig-x': `${(i % 6 - 2.5) * 13}px`, '--sig-y': `${-(44 + (i * 19) % 64)}px`,
      '--sig-distance': `${47 + (i * 11) % 32}px`,
    } as CSSProperties}>
      <svg viewBox="0 0 32 32" focusable="false"><path d={signature.symbol} /></svg>
    </span>)}
  </span>;
}
