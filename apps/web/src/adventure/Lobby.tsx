import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react';
import type { Inventory, Profile } from './types';
import { MapCover } from '../board-media/CosmeticPreview';
import { boardThemes, equippedAppearance, pawnSkins, themeForBoard, type PawnSkinId } from '../board-media/style-catalog';
import { PawnPortrait } from '../board-media/PawnPortrait';

const BoardSkinScene = lazy(() => import('../board-media/MapSkinPreview').then(({ BoardSkinScene }) => ({ default: BoardSkinScene })));

export function Lobby({ profile, inventory, adventure, collection, continues }: {
  profile: Profile; inventory?: Inventory; adventure: () => void; collection: () => void; continues: boolean;
}) {
  const [picking, setPicking] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const equipment = equippedAppearance(inventory?.equipped);
  const pawn = pawnSkins[equipment.pawn?.id as PawnSkinId] ?? pawnSkins['pawn-classic'];
  const board = equipment.board!;
  const theme = boardThemes[themeForBoard(board.id)];

  useLayoutEffect(() => {
    const panel = dialog.current;
    if (!picking || !panel) return;
    panel.showModal();
    return () => panel.close();
  }, [picking]);

  function closePicker() {
    setPicking(false);
    window.requestAnimationFrame(() => opener.current?.focus({ preventScroll: true }));
  }

  return <section className="game-lobby" data-testid="game-lobby" aria-labelledby="lobby-title">
    <div className="lobby-world" aria-hidden="true">
      <Suspense fallback={<MapCover id={board.id} />}>
        <BoardSkinScene id={board.id} colors={board} decorative />
      </Suspense>
    </div>
    <div className="lobby-world-caption"><i aria-hidden="true" />{theme.name}</div>
    <div className="lobby-deck">
      <div className="lobby-intro">
        <p className="hub-kicker">Sảnh chính</p>
        <h1 id="lobby-title">Chào, {profile.displayName}</h1>
        <p>Sẵn sàng cho một đường đua mới?</p>
        <button type="button" className="lobby-outfit" onClick={collection} data-testid="race-loadout" data-pawn={pawn.id} data-board={board.id} aria-label="Xem bộ trang bị">
          <PawnPortrait {...pawn} />
          <span><small>{inventory ? 'Đang trang bị' : 'Bộ khởi đầu'}</small><strong>{pawn.name}</strong></span>
          <span className="lobby-outfit-arrow" aria-hidden="true">›</span>
        </button>
      </div>
      <button type="button" ref={opener} className="lobby-play-cta" data-testid="lobby-mode-open" aria-haspopup="dialog"
        aria-expanded={picking} onClick={() => setPicking(true)}>
        <span className="lobby-play-icon" aria-hidden="true">▶</span>
        <span><strong>Chọn chế độ</strong><small>Bắt đầu chơi</small></span>
        <span className="lobby-play-arrow" aria-hidden="true">›</span>
      </button>
    </div>
    {picking && <dialog ref={dialog} className="lobby-picker" data-testid="lobby-mode-picker" aria-labelledby="lobby-picker-title"
      onCancel={(event) => { event.preventDefault(); closePicker(); }}
      onClick={(event) => { if (event.target === event.currentTarget) closePicker(); }}>
      <div className="lobby-picker-panel">
        <header>
          <div><p className="hub-kicker">Phòng chờ</p><h2 id="lobby-picker-title">Chọn chế độ</h2></div>
          <button type="button" className="quiet lobby-picker-close" autoFocus onClick={closePicker} aria-label="Đóng chọn chế độ">×</button>
        </header>
        <div className="lobby-mode-grid">
          <article className="lobby-mode lobby-mode-bot">
            <div className="lobby-mode-icon" aria-hidden="true">⚄</div>
            <div className="lobby-mode-content"><p className="hub-kicker">Không tốn năng lượng</p><h3>Đấu với bot</h3><p>Chơi một mình và chọn độ dài đường đua.</p>
              <div className="lobby-mode-actions"><a href="/play?course=standard" className="primary" data-testid="lobby-play-short">Đua đường ngắn</a><a href="/play?course=expedition" className="secondary" data-testid="lobby-play-long">Đường dài</a></div>
            </div>
          </article>
          <article className="lobby-mode lobby-mode-adventure">
            <div className="lobby-mode-icon" aria-hidden="true">✦</div>
            <div className="lobby-mode-content"><p className="hub-kicker">Chiến dịch</p><h3>Adventure</h3><p>Thu thập sao, mở chặng và nhận thưởng.</p>
              <div className="lobby-mode-actions"><button type="button" className="secondary" onClick={() => { setPicking(false); adventure(); }} data-testid="lobby-adventure">{continues ? 'Tiếp tục hành trình' : 'Khám phá các chặng'}</button></div>
            </div>
          </article>
          <article className="lobby-mode lobby-mode-multiplayer">
            <div className="lobby-mode-icon" aria-hidden="true">⚑</div>
            <div className="lobby-mode-content"><p className="hub-kicker">2–4 tay đua</p><h3>Nhiều người</h3><p>Tạo phòng cùng bạn hoặc ghép trận nhanh.</p>
              <div className="lobby-mode-actions"><a href="/multiplayer" className="secondary" data-testid="lobby-multiplayer">Vào phòng đua</a></div>
            </div>
          </article>
        </div>
      </div>
    </dialog>}
  </section>;
}
