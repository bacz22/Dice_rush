import { useMemo, useState } from 'react';
import type { Board, GameSnapshot } from '@dice-rush/shared-types';
import { BoardView } from '../BoardView';
import type { Palette } from '../adventure/types';
import { clampBoardZoom } from './board-zoom';
import { themeForBoard } from './style-catalog';
import './journey-landmarks.css';
import { trials } from './journey-sites';
import example from './cosmetic-preview-track.json';

const atmosphereNames = { frost: 'Tuyết rơi và cực quang', ember: 'Dung nham phun, khói và tàn lửa', canyon: 'Mây nhiều tầng và đàn chim', forest: 'Nắng xuyên tán và đom đóm',
  dragon: 'Rồng bay và tàn sáng', future: 'Phi thuyền và tín hiệu neon',
  journey: 'Tôn Ngộ Không cưỡi Cân Đẩu Vân', tet: 'Lân múa, hoa mai và đèn lồng' };

const sample: GameSnapshot = {
  board: example as Board, protocolVersion: 1, roomId: 'preview', matchId: 'preview', version: 1,
  state: { version: 1, phase: 'WAITING', turnNumber: 1, currentPlayerId: null, deadlineAt: null, players: [] },
};

export function BoardSkinScene({ id, colors: { primary, accent }, zoom = 100, onZoom, decorative = false, scenicReplay = 0, cameraReset = 0 }: {
  id: string; colors: Palette; zoom?: number; onZoom?: (factor: number) => void; decorative?: boolean; scenicReplay?: number; cameraReset?: number;
}) {
  const appearance = useMemo(() => ({ board: { id, primary, accent } }), [id, primary, accent]);
  return <BoardView snapshot={sample} events={[]} epoch={0} routes={[]} themeId={themeForBoard(id)}
    appearance={appearance} preview zoom={zoom} onZoom={onZoom} decorative={decorative} scenicReplay={scenicReplay} cameraReset={cameraReset} effectQuality="high" />;
}

export function MapSkinPreview({ id, colors }: { id: string; colors: Palette }) {
  const theme = themeForBoard(id);
  const [zoom, setZoom] = useState(100);
  const [cameraReset, setCameraReset] = useState(0);
  function resetZoom(value: number) {
    setZoom(value);
    setCameraReset((previous) => previous + 1);
  }
  const [scenicReplay, setScenicReplay] = useState(0);
  const hasScenicActor = theme === 'dragon' || theme === 'future' || theme === 'journey' || theme === 'tet';
  return <div className="cosmetic-model-preview">
    <div className="cosmetic-map-stage" data-testid="map-skin-preview" data-skin-theme={theme}>
      <BoardSkinScene id={id} colors={colors} zoom={zoom} scenicReplay={scenicReplay} cameraReset={cameraReset} onZoom={(factor) => setZoom((value) => clampBoardZoom(value * factor))} />
    </div>
    <div className="cosmetic-model-actions" aria-label="Góc xem skin bản đồ">
      <button type="button" className="quiet" aria-pressed={zoom <= 100} onClick={() => resetZoom(100)}>Toàn cảnh</button>
      <button type="button" className="quiet" aria-pressed={zoom > 100} onClick={() => resetZoom(145)}>Xem gần</button>
      {hasScenicActor && <button type="button" className="quiet scenic-replay" onClick={() => setScenicReplay((n) => n + 1)}>Phát lại cảnh</button>}
    </div>
    {theme === 'journey' && <ul className="journey-trial-legend" aria-label="Các cảnh Tây Du Ký">
      {trials.map(({ id, name, color }) => <li key={id}><i style={{ backgroundColor: color }} />{name}</li>)}
      <li className="journey-legend-destination">⚑ Linh Sơn · Đích</li>
    </ul>}
    <p className="cosmetic-model-note"><strong>{atmosphereNames[theme]}.</strong> Địa hình 3D trong game; tuyến đua thay đổi mỗi ván.</p>
  </div>;
}
