import { lazy, Suspense, useId, useState, type CSSProperties } from 'react';
import type { Cosmetic } from '../adventure/types';
import { boardThemes, pawnShape, themeForBoard } from './style-catalog';
import { DiceCube } from './DiceCube';
import { PawnPortrait } from './PawnPortrait';
import './style-picker.css';
import './cosmetic-preview.css';

const PawnPreview = lazy(() => import('./PawnPreview').then(({ PawnPreview }) => ({ default: PawnPreview })));

const MapSkinPreview = lazy(() => import('./MapSkinPreview').then(({ MapSkinPreview }) => ({ default: MapSkinPreview })));

export function MapCover({ id }: { id: string }) {
  const gradient = useId();
  const key = themeForBoard(id), theme = boardThemes[key];
  return <svg className="map-skin-cover" data-skin-theme={key} viewBox="0 0 240 106" aria-hidden="true">
    <defs><linearGradient id={gradient} x2="0" y2="1"><stop stopColor={theme.sky}/><stop offset="1" stopColor={theme.mist}/></linearGradient></defs>
    <path fill={`url(#${gradient})`} d="M0 0h240v106H0z"/>
    <circle cx="179" cy="21" r="12" fill={theme.sun} opacity=".8"/>
    <path d="M0 58 37 30l28 17 27-17 39 26 29-18 36 19 20-16 24 10v55H0z" fill={theme.earth} opacity=".67"/>
    <path d="m24 64 50-23 52-10 78 32-12 13-44 24-44 5-47-13z" fill={theme.earth}/>
    <path d="m24 64 50-23 52-10 78 32-67 23-51 1z" fill={theme.rim}/>
    {key === 'ember' ? <><path d="m76 45 29 2 12-32 22 38 33 12-46 9z" fill={theme.earth}/><path d="m111 33 6-18 12 21-9-4-4 15 21 15 19-2 16 5-16 5-25-1-23-18 5-16z" fill={theme.detail}/></> :
      key === 'frost' ? <><path d="m49 65 26-42 22 42 22-49 28 46 21-26 24 33-56 11z" fill={theme.detail}/><path d="m65 40 10-17 10 18-10-5zm44-1 10-23 14 24-14-5z" fill="#edfaff"/></> :
      key === 'canyon' ? <><path d="m56 52 10-21 22-5 30 16 9 19-39 10z" fill={theme.prop}/><path d="m99 49 18 6 4 17-5 24-9-16-1-18z" fill="#82dbef"/></> :
      key === 'dragon' ? <path fill={theme.detail} d="m65 66 21-8 13-18L72 22l35 7 14 15 10-11 9 3 6-6 4 6 15 2-10 10-18-1-8 12 23 3-2 6-37 4-18-7-17 9-13-1z"/> :
      key === 'future' ? <><path fill={theme.prop} d="M56 69V39l19-8 15 9v30zm96 3V24l22-9 15 10v49z"/><path fill={theme.detail} d="m118 22 14 24-14 22-14-22zM62 47h22v4H62zm97-10h23v4h-23zm0 12h23v4h-23z"/></> :
      key === 'journey' ? <><path fill={theme.prop} d="m59 74 9-43 13-7 17 47m39 1 10-48 16-12 17 57z"/><path fill={theme.detail} d="m93 57 25-16 26 16h-13v14h-25V57zm10-14 15-12 16 12zM48 42q17-9 31 1h19v5H49z"/></> :
      key === 'tet' ? <><path fill={theme.detail} d="m65 48 29-15h52l29 15-16 5H82zm17 5h8v24h-8zm68 0h8v24h-8z"/><path fill="#ed5b49" d="M100 52h11v19h-11zm29 0h11v19h-11z"/><circle cx="61" cy="61" r="7" fill="#ffe182"/><circle cx="176" cy="60" r="7" fill="#ffe182"/></> :
      key === 'dino' ? <><path fill="#6b4632" d="m150 60 18-40h10l20 40z"/><path fill="#ff7a2a" d="m168 20 3 18 3-9 2 13 2-22z"/><circle cx="170" cy="11" r="6" fill="#e6e1dc" opacity=".85"/><circle cx="178" cy="5" r="5" fill="#e6e1dc" opacity=".7"/><path fill={theme.prop} d="M58 68q-2-18 4-30l2 1q-5 13-3 29z"/><path fill={theme.rim} d="M63 38q-14-4-22 4 10-2 20-1-12 4-16 13 9-8 18-12 4 9 3 17 4-9 1-18 10 1 18 8-5-9-15-11 8-4 18-3-10-6-25 3z"/><path fill="#7fa04a" d="M92 68v-9h4v9zm22 0v-9h4v9zM88 60q2-11 18-12 12 0 18 4l6-20q2-6 7-6h6l-1 4h-5l-7 26q-4 6-16 6H96q-9 0-8-2zm-6 0q4-6 10-6l-2 4z"/><ellipse cx="117" cy="80" rx="22" ry="6" fill="#5cc6d8"/></> :
      <><ellipse cx="117" cy="63" rx="36" ry="12" fill="#7acad2"/>{[46, 68, 155, 174].map((x, i) => <path key={x} fill={i % 2 ? theme.detail : theme.prop} d={`m${x-12} ${64-i*2} 12-31 12 31h-10v9h-4v-9z`}/>)}</>}
  </svg>;
}

function DiceSkinPreview({ item }: { item: Cosmetic }) {
  const [angle, setAngle] = useState(32);
  return <div className="cosmetic-model-preview">
    <div className="cosmetic-dice-stage" data-testid="dice-skin-preview" data-angle={angle} role="img" aria-label={`Mẫu 3D: ${item.name}`}>
      <div className="cosmetic-dice-stand" style={{ '--dice-skin': item.colors.primary, '--dice-mark': item.colors.accent, '--sample-angle': `${angle}deg` } as CSSProperties}>
        <DiceCube />
      </div>
    </div>
    <div className="cosmetic-model-actions"><button type="button" className="quiet" onClick={() => setAngle((value) => value + 90)}>↻ Xoay xúc xắc</button></div>
    <p className="cosmetic-model-note">Cùng mẫu xúc xắc khi tung trong trận. Skin không đổi xác suất.</p>
  </div>;
}

export function CosmeticPreview({ item, showIdentity = true }: { item: Cosmetic; showIdentity?: boolean }) {
  if (item.slot === 'pawn') {
    const paint = { ...item.colors, shape: pawnShape(item.id) };
    const portrait = <div className="cosmetic-portrait"><PawnPortrait {...paint} /></div>;
    return <Suspense fallback={portrait}><PawnPreview key={item.id} paint={paint} name={item.name} detail={item.description} showIdentity={showIdentity} /></Suspense>;
  }
  if (item.slot === 'board') return <Suspense fallback={<p className="cosmetic-loading" role="status">Đang dựng bản đồ 3D…</p>}>
    <MapSkinPreview key={item.id} id={item.id} colors={item.colors} />
  </Suspense>;
  return <DiceSkinPreview key={item.id} item={item} />;
}
