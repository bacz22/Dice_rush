import { lazy, Suspense, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { MapCover } from '../board-media/CosmeticPreview';
import { PawnPortrait } from '../board-media/PawnPortrait';
import { boardThemes, equippedAppearance, pawnSkins, themeForBoard, type PawnSkinId } from '../board-media/style-catalog';
import { HubIcon } from './HubMenu';
import type { Inventory } from './types';

const BoardSkinScene = lazy(() => import('../board-media/MapSkinPreview').then(({ BoardSkinScene }) => ({ default: BoardSkinScene })));

export function Lobby({
  choosingMode, inventory, activeStage, busy, hasQuestReward, accountControls, feedback,
  chooseMode, closeMode, adventure, resume, collection, shop, quests, achievements,
}: {
  choosingMode: boolean; inventory?: Inventory; activeStage?: string; busy: boolean; hasQuestReward: boolean;
  accountControls: ReactNode; feedback: ReactNode;
  chooseMode: () => void; closeMode: () => void; adventure: () => void; resume: () => void;
  collection: () => void; shop: () => void; quests: () => void; achievements: () => void;
}) {
  const opener = useRef<HTMLButtonElement>(null);
  const wasChoosingMode = useRef(choosingMode);
  const equipment = equippedAppearance(inventory?.equipped);
  const pawn = pawnSkins[equipment.pawn?.id as PawnSkinId] ?? pawnSkins['pawn-classic'];
  const board = equipment.board!;
  const theme = boardThemes[themeForBoard(board.id)];

  useLayoutEffect(() => {
    if (!choosingMode && wasChoosingMode.current) opener.current?.focus({ preventScroll: true });
    wasChoosingMode.current = choosingMode;
  }, [choosingMode]);

  if (choosingMode) return <ModeScreen back={closeMode} adventure={adventure} accountControls={accountControls} feedback={feedback} />;

  return <section className="game-lobby" data-testid="game-lobby" aria-labelledby="lobby-title">
    <div className="lobby-world" aria-hidden="true">
      <Suspense fallback={<MapCover id={board.id} />}>
        <BoardSkinScene id={board.id} colors={board} decorative />
      </Suspense>
    </div>
    {accountControls}
    <div className="lobby-menu">
      <h1 id="lobby-title">Dice <span>Rush</span></h1>
      {feedback}
      <nav className="lobby-actions-menu" aria-label="Menu chính">
        <button type="button" ref={opener} className="lobby-play-cta" data-testid="lobby-mode-open" onClick={chooseMode}>
          <span className="lobby-play-icon" aria-hidden="true">▶</span>
          <strong>Chơi</strong>
          <span className="lobby-arrow" aria-hidden="true">›</span>
        </button>
        {activeStage && <button type="button" className="lobby-resume" data-testid="lobby-resume" disabled={busy} onClick={resume}>
          <HubIcon name="adventure" />
          <span><strong>Tiếp tục hành trình</strong><small>{activeStage}</small></span>
          <span className="lobby-arrow" aria-hidden="true">›</span>
        </button>}
        <div className="lobby-utilities">
          <button type="button" data-testid="nav-collection" onClick={collection}><HubIcon name="collection" />Trang bị</button>
          <button type="button" data-testid="nav-shop" onClick={shop}><HubIcon name="shop" />Cửa hàng</button>
          <details className="lobby-progress">
            <summary data-testid="lobby-progress"><HubIcon name="quests" />Tiến độ
              {hasQuestReward && <span className="lobby-reward-dot" role="img" aria-label="Có thưởng chờ nhận" />}
            </summary>
            <div className="lobby-progress-links">
              <button type="button" data-testid="nav-quests" onClick={quests}><HubIcon name="quests" />Nhiệm vụ</button>
              <button type="button" data-testid="nav-achievements" onClick={achievements}><HubIcon name="achievements" />Thành tựu</button>
            </div>
          </details>
        </div>
      </nav>
    </div>
    <button type="button" className="lobby-outfit" onClick={collection} data-testid="race-loadout" data-pawn={pawn.id} data-board={board.id}>
      <PawnPortrait {...pawn} />
      <span><small>{theme.name}</small><strong>{pawn.name}</strong></span>
      <span className="lobby-outfit-edit">Đổi trang bị <span aria-hidden="true">›</span></span>
    </button>
  </section>;
}

function ModeScreen({ back, adventure, accountControls, feedback }: {
  back: () => void; adventure: () => void; accountControls: ReactNode; feedback: ReactNode;
}) {
  const [botOpen, setBotOpen] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const coursesId = useId();

  useLayoutEffect(() => title.current?.focus({ preventScroll: true }), []);

  return <section className="lobby-mode-screen" data-testid="lobby-mode-screen" aria-labelledby="lobby-mode-title">
    {accountControls}
    <div className="lobby-mode-inner">
      <button type="button" className="lobby-mode-back quiet" data-testid="lobby-mode-back" onClick={back}>
        <span aria-hidden="true">←</span> Menu chính
      </button>
      <h1 id="lobby-mode-title" ref={title} tabIndex={-1}>Chọn chế độ</h1>
      {feedback}
      <div className="lobby-mode-grid">
        <article className="lobby-mode lobby-mode-bot">
          <button type="button" className="lobby-mode-choice" data-testid="lobby-bot" aria-expanded={botOpen} aria-controls={coursesId}
            onClick={() => setBotOpen((open) => !open)}>
            <span className="lobby-mode-art" aria-hidden="true"><MapCover id="board-ember" /><span>⚄</span></span>
            <span className="lobby-mode-copy"><strong>Đấu với bot</strong><small>Một người chơi · Không tốn năng lượng</small></span>
            <span className="lobby-mode-arrow" aria-hidden="true">{botOpen ? '−' : '+'}</span>
          </button>
          <div id={coursesId} className="lobby-mode-courses" hidden={!botOpen}>
            <a href="/play?course=standard" className="primary" data-testid="lobby-play-short">Đường ngắn</a>
            <a href="/play?course=expedition" className="secondary" data-testid="lobby-play-long">Đường dài</a>
          </div>
        </article>
        <article className="lobby-mode lobby-mode-adventure">
          <button type="button" className="lobby-mode-choice" data-testid="lobby-adventure" onClick={adventure}>
            <span className="lobby-mode-art" aria-hidden="true"><MapCover id="board-classic" /><HubIcon name="adventure" /></span>
            <span className="lobby-mode-copy"><strong>Adventure</strong><small>Vượt chặng và thu thập sao</small></span>
            <span className="lobby-mode-arrow" aria-hidden="true">›</span>
          </button>
        </article>
        <article className="lobby-mode lobby-mode-multiplayer">
          <a href="/multiplayer" className="lobby-mode-choice" data-testid="lobby-multiplayer">
            <span className="lobby-mode-art" aria-hidden="true"><MapCover id="board-frost" /><HubIcon name="multiplayer" /></span>
            <span className="lobby-mode-copy"><strong>Nhiều người</strong><small>Ghép nhanh hoặc lập phòng với bạn</small></span>
            <span className="lobby-mode-arrow" aria-hidden="true">›</span>
          </a>
        </article>
      </div>
    </div>
  </section>;
}
