import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { type DiceType, type GameEvent, type GameSnapshot, type RaceLength } from '@dice-rush/shared-types';
import { useMatch, type MatchSource } from './match';
import { errorMessage } from './api';
import type { AdventureOutcome, Appearance } from './adventure/types';
import { AdventureGoals, type AdventureGoalRules } from './adventure/AdventureGoals';
import { pawnColors } from './multiplayer/types';
import { useGameplayAudio } from './board-media/game-audio';
import { boardThemes, equippedAppearance, themeForBoard } from './board-media/style-catalog';
import './board-media/style-picker.css';
import { RaceReward, type RaceRewardLoader } from './board-media/RaceReward';
import { TileBadge, tileSignKinds, tileSigns } from './board-media/tile-signs';
import { clampBoardZoom } from './board-media/board-zoom';
import { DiceDrop } from './board-media/DiceDrop';
import { holdPawnPositions, useRollPresentation } from './board-media/roll-presentation';
import { branchOptions } from './board-media/branch-options';
import './race-layout.css';

const BoardView = lazy(() => import('./BoardView').then(({ BoardView }) => ({ default: BoardView })));

const mysteryLabels = { BOOST_1: 'Tiến 1 bước', TRAP_1: 'Lùi 1 bước', COIN_1: 'Thêm 1 xu' };

function isEffectTile(event: GameEvent): event is Extract<GameEvent, { type: 'TILE_TRIGGERED' }> {
  return event.type === 'TILE_TRIGGERED' && event.tile !== 'NORMAL';
}

export function Dice({ value = 5, palette }: { value?: number; palette?: Appearance['dice'] }) {
  const positions = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
  return <span className="die" aria-hidden="true" style={palette && { background: palette.primary, color: palette.accent }}>
    {Array.from({ length: 9 }, (_, index) => <i key={index} className={positions[value]?.includes(index) ? 'lit' : ''} />)}
  </span>;
}

function Countdown({ deadline }: { deadline: number | null }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (deadline === null) return;
    const timer = setInterval(() => setNow(Date.now()), 150);
    return () => clearInterval(timer);
  }, [deadline]);
  if (deadline === null) return <span aria-label="Trận đã kết thúc">—</span>;
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  return <span className={seconds < 5 ? 'timer urgent' : 'timer'} aria-label={`Thời gian còn lại ${seconds} giây`}>{seconds.toString().padStart(2, '0')}s</span>;
}

type MatchPlayer = GameSnapshot['state']['players'][number];

function Roster({ snapshot, appearances, myPlayerId, multiplayer }: { snapshot: GameSnapshot; appearances: Record<string, Appearance>; myPlayerId?: string; multiplayer: boolean }) {
  return <div className="roster" aria-label="Người chơi">
    {snapshot.state.players.map((player, index) => {
      const pawn = appearances[player.id]?.pawn;
      return (
      <div className={`racer ${player.isBot ? 'bot' : ''}`} key={player.id} data-testid={multiplayer && player.id === myPlayerId ? 'mp-local-pawn' : `pawn-${player.id}`} data-player-id={player.id} data-node-id={player.nodeId} data-pawn-skin={pawn?.id}>
        <span className="racer-avatar" aria-hidden="true" style={multiplayer ? { background: pawnColors[index % pawnColors.length], color: '#06110b' } : player.isBot ? undefined : pawn ? { background: pawn.primary, color: '#251e14' } : undefined}>{multiplayer ? index + 1 : player.isBot ? 'B' : 'Y'}</span>
        <div>
          <strong>{multiplayer ? `${player.name}${player.id === myPlayerId ? ' (bạn)' : ''}${player.isBot && player.id === myPlayerId ? ' · Bot đang điều khiển' : ''}` : player.isBot ? 'Bot' : 'Bạn'}</strong>
          <span>{player.nodeId === snapshot.board.startNodeId ? 'Xuất phát' : player.nodeId === snapshot.board.finishNodeId ? 'Về đích' : `Ô ${player.nodeId.replace(/^n-?/i, '')}`}</span>
          {player.shielded && <span>Đang có khiên</span>}
        </div>
        <span className="coin-stat" title="Số xu trong trận">● {player.runCoins}</span>
      </div>
    ); })}
  </div>;
}

type AdventureGame = { source: MatchSource; stage: AdventureGoalRules; appearance?: Appearance; finish: () => Promise<AdventureOutcome>; onBack: () => void };
type MatchControls = Omit<ReturnType<typeof useMatch>, 'start' | 'starting' | 'expired'> & Partial<Pick<ReturnType<typeof useMatch>, 'start' | 'starting' | 'expired'>>;
type MultiplayerGame = { playerId?: string; roomCode: string; name: string; onBack: () => void; reward?: RaceRewardLoader };
type BotProgress = { reward: RaceRewardLoader; retry: () => void };

function AdventureResult({ game, atLinhSon }: { game: AdventureGame; atLinhSon: boolean }) {
  const [outcome, setOutcome] = useState<AdventureOutcome>();
  const [failure, setFailure] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let stale = false;
    game.finish().then((result) => { if (!stale) setOutcome(result); }, (error: unknown) => {
      if (!stale) setFailure(errorMessage(error));
    });
    return () => { stale = true; };
  }, [game.finish, attempt]);

  return <section className="result-card adventure-result" data-testid="adventure-result" data-stars={outcome?.stars} data-gold={outcome?.gold} data-xp={outcome?.xp} aria-live="polite">
    {outcome ? <>
      <h2>{outcome.status === 'WON' ? (atLinhSon ? 'Đã đến Linh Sơn!' : 'Hoàn thành chặng!') : outcome.status === 'ABANDONED' ? 'Đã bỏ chặng' : 'Đã hết lượt'}</h2>
      <p className="star-line" aria-label={`${outcome.stars} trên 3 sao`}>{'★'.repeat(outcome.stars)}<span>{'☆'.repeat(3 - outcome.stars)}</span></p>
      <dl className="reward-grid"><div><dt>Vàng</dt><dd>+{outcome.gold}</dd></div><div><dt>XP</dt><dd>+{outcome.xp}</dd></div><div><dt>Lượt</dt><dd>{outcome.turns}</dd></div></dl>
    </> : failure ? <><h2>Chưa nhận được kết quả</h2><p className="notice" role="alert">{failure}</p><button className="quiet" onClick={() => { setFailure(''); setAttempt((value) => value + 1); }}>Thử lại</button></> : <p role="status">Đang xác nhận kết quả…</p>}
    <button className="primary" type="button" data-testid="adventure-back" onClick={game.onBack}>Về bản đồ</button>
  </section>;
}

export function GameView({ adventure }: { adventure?: AdventureGame }) {
  const match = useMatch(adventure?.source);
  return <RaceView match={match} adventure={adventure} />;
}

export function RaceView({ match, adventure, multiplayer, bot }: { match: MatchControls; adventure?: AdventureGame; multiplayer?: MultiplayerGame; bot?: BotProgress }) {
  const { snapshot, visualEvents, start, send, starting, sending, retrying, online, syncing, message, finished, expired } = match;
  const playbackScope = snapshot ? `${snapshot.matchId}:${match.animationEpoch}` : null;
  const { played, scene, settling } = useRollPresentation(visualEvents, playbackScope);
  const shownBoard = snapshot ? holdPawnPositions(snapshot, visualEvents, played) : null;
  const audio = useGameplayAudio(played, playbackScope);
  const [pendingDie, setPendingDie] = useState<DiceType | null>(null);
  useEffect(() => { if (!sending && !retrying) setPendingDie(null); }, [sending, retrying]);
  function requestRoll(diceType: DiceType) {
    setPendingDie(diceType);
    void send({ type: 'ROLL_DICE', diceType });
  }
  const state = snapshot?.state;
  const player = state?.players.find((entry) => multiplayer ? entry.id === multiplayer.playerId : !entry.isBot);
  const yourTurn = Boolean(player && !player.isBot && state?.currentPlayerId === player.id);
  const name = (other?: MatchPlayer) => other && other.id === player?.id ? 'Bạn' : multiplayer ? other?.name ?? 'Đối thủ' : 'Bot';
  const byId = (id: string | null | undefined) => state?.players.find((entry) => entry.id === id);
  const recent = played.map(({ event }) => event).reverse();
  const rollEntry = [...played].reverse().find(({ event }) => event.type === 'DICE_ROLLED');
  const roll = rollEntry?.event.type === 'DICE_ROLLED' ? rollEntry.event : undefined;
  const latestEffect = recent.find((event) => event.type === 'PLAYER_PROTECTED' || isEffectTile(event));
  const tileEvent = latestEffect?.type === 'TILE_TRIGGERED' ? latestEffect : undefined;
  const choice = state?.pathSelection;
  const board = snapshot?.board;
  const routes = useMemo(() => board && choice && yourTurn && !finished
    ? branchOptions(board, choice.allowedPathIds) : [], [board, choice, yourTurn, finished]);
  const canAct = yourTurn && !starting && !sending && !retrying && !syncing && online;
  // Keep the authoritative deadline, and never let playback consume a player's last few seconds.
  const actionDeadline = (state?.phase === 'WAITING_ROLL' || state?.phase === 'WAITING_PATH') && yourTurn ? state.deadlineAt : null;
  const [paceBypass, setPaceBypass] = useState<number | null>(null);
  useEffect(() => {
    if (!actionDeadline || !settling) return;
    const timer = window.setTimeout(() => setPaceBypass(actionDeadline), Math.max(0, actionDeadline - Date.now() - 4000));
    return () => window.clearTimeout(timer);
  }, [actionDeadline, settling, playbackScope]);
  const waitingForPlayback = Boolean(actionDeadline && settling && paceBypass !== actionDeadline);
  const result = state?.result;
  const turnTitle = finished ? 'Kết thúc' : waitingForPlayback ? (scene?.phase === 'drop' ? 'Đang tung xúc xắc…' : 'Chờ quân cờ dừng') : yourTurn ? 'Lượt của bạn' : `${name(byId(state?.currentPlayerId))} đang chơi`;
  const resultTitle = expired ? 'Phiên đã hết' : state?.phase === 'ABANDONED' ? 'Trận đã kết thúc sớm' : !result?.winnerId ? 'Đã hết lượt' : `${name(byId(result.winnerId))} về đích!`;
  const [cameraView, setCameraView] = useState<'overview' | 'follow'>('overview');
  const [boardZoom, setBoardZoom] = useState(100);
  const [atmosphere, setAtmosphere] = useState(() => {
    try { return localStorage.getItem('dice-rush:atmosphere') !== 'off'; } catch { return true; }
  });
  function toggleAtmosphere() {
    const enabled = !atmosphere;
    setAtmosphere(enabled);
    try { localStorage.setItem('dice-rush:atmosphere', enabled ? 'on' : 'off'); } catch { /* optional preference */ }
  }
  const raceMenu = useRef<HTMLDetailsElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const ownsFullscreen = useRef(false);
  const [fullscreenNotice, setFullscreenNotice] = useState('');
  useEffect(() => {
    const syncFullscreen = () => {
      const active = Boolean(document.fullscreenElement);
      if (!active) ownsFullscreen.current = false;
      setFullscreen(active);
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      if (ownsFullscreen.current && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, []);
  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else {
        await document.documentElement.requestFullscreen();
        ownsFullscreen.current = true;
      }
      setFullscreenNotice('');
    } catch {
      setFullscreenNotice('Trình duyệt không cho mở toàn màn hình. Bản đồ vẫn chiếm trọn chiều ngang.');
    }
  }
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      if (raceMenu.current?.open && event.target instanceof Node && !raceMenu.current.contains(event.target)) {
        raceMenu.current.open = false;
      }
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, []);
  function closeRaceMenu(restoreFocus = false) {
    const menu = raceMenu.current;
    if (!menu?.open) return;
    menu.open = false;
    if (restoreFocus) menu.querySelector('summary')?.focus();
  }
  const zoomBy = (factor: number) => setBoardZoom((zoom) => clampBoardZoom(zoom * factor));
  const selectCameraView = (view: 'overview' | 'follow') => {
    closeRaceMenu(true);
    setCameraView(view);
    setBoardZoom(view === 'overview' ? 100 : 175);
  };
  const solo = !adventure && !multiplayer;
  const starter = equippedAppearance();
  const loadouts = snapshot?.cosmeticsByPlayer;
  const appearances: Record<string, Appearance> = Object.fromEntries(Object.entries(loadouts ?? {}).map(([id, loadout]) => [id, equippedAppearance(loadout)]));
  if (player && (adventure?.appearance || !appearances[player.id])) appearances[player.id] = { ...starter, ...adventure?.appearance };
  const appearance = (player && appearances[player.id]) || starter;
  const themeId = themeForBoard(appearance.board?.id);
  const activeLength: RaceLength = snapshot?.board.id.endsWith('-expedition') ? 'expedition' : 'standard';
  const rewardLoader = multiplayer?.reward ?? bot?.reward;
  const replayRace = () => {
    selectCameraView('overview');
    void start?.(activeLength);
  };

  return <div className={snapshot ? 'app-shell race-shell' : 'app-shell'}>
    {!snapshot && <header className="topbar">
      <a href="#main" className="wordmark" aria-label="Dice Rush, đến nội dung trận đấu"><Dice value={5} /><span>DICE<span>RUSH</span></span></a>
      <span className="mode"><i /> {multiplayer?.name ?? (adventure ? 'Adventure' : 'Đấu với bot')}</span>
    </header>}
    <main id="main" className={snapshot ? 'game-layout race-layout' : 'hub-main'} tabIndex={-1}>
      {!snapshot ? <section className="load-panel race-loading" aria-label="Mở trận đấu">
        {message ? <><p className="notice" role="alert">{message}</p>{bot && <button className="primary" onClick={bot.retry} disabled={starting}>Thử lại</button>}</>
          : <p role="status">Đang tạo đường đua…</p>}
        <a href="/" className="quiet">← Về sảnh</a>
      </section> : <>
        <section className={`course${themeId === 'frost' ? ' course-ice' : ''}`} aria-labelledby="course-title" data-map-theme={themeId} data-board-id={snapshot.board.id} data-board-size={snapshot.board.nodes.length} data-board-seed={snapshot.board.seed} data-pawn-skin={appearance?.pawn?.id} data-dice-skin={appearance?.dice?.id} data-board-skin={appearance?.board?.id}>
          <div className="race-stage">
            <Suspense fallback={<div className="board-render" role="status">Đang dựng bàn đua…</div>}>
              <BoardView key={snapshot.matchId} snapshot={shownBoard ?? snapshot} events={played} epoch={match.animationEpoch} appearance={appearance} playerAppearances={appearances} themeId={themeId} multiplayer={Boolean(multiplayer)} localPlayerId={player?.id} view={cameraView} zoom={boardZoom} onZoom={zoomBy} onTileImpact={audio.onImpact} routes={routes} atmosphere={atmosphere} />
            </Suspense>
            <DiceDrop scene={scene} pending={sending && !retrying ? pendingDie : null}
              name={scene ? name(byId(scene.roll.playerId)) : 'Bạn'}
              palette={scene ? appearances[scene.roll.playerId]?.dice : appearance.dice} />
          </div>
        </section>

        <aside className={`race-hud race-console${multiplayer ? ' multiplayer-console' : ''}`} aria-label="Điều khiển trận đấu">
          <div className="race-hud-top">
            <div className="race-utility glass-panel" aria-label="Thao tác nhanh">
              {multiplayer ? <button type="button" className="quiet" data-testid="mp-game-back" onClick={multiplayer.onBack}>← Về sảnh</button>
                : adventure ? <button type="button" className="quiet" data-testid="adventure-leave" onClick={adventure.onBack}>← Bản đồ</button>
                  : <a href="/" className="quiet race-lobby-link">← Sảnh</a>}
              {audio.supported && <button type="button" className="quiet audio-toggle" data-testid="game-audio-toggle"
                title={audio.enabled ? 'Tắt âm thanh' : 'Bật âm thanh'} aria-label={audio.enabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
                aria-pressed={audio.enabled} onClick={audio.toggle}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 4 7 8H3v8h4l5 4z" />
                  {audio.enabled ? <path d="M16 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12" /> : <path d="m16 10 5 5m0-5-5 5" />}
                </svg>
              </button>}
            </div>
            <div className="race-hud-right">
              <div className="race-map-label glass-panel">
                <p className="course-kicker">{multiplayer ? `Phòng ${multiplayer.roomCode}` : adventure ? 'Adventure' : 'Đấu bot'} · Lượt {state?.turnNumber}</p>
                <h1 id="course-title">{adventure?.stage.title ?? boardThemes[themeId].name}</h1>
              </div>
              <details className="race-menu" ref={raceMenu} onKeyDown={(event) => { if (event.key === 'Escape') closeRaceMenu(true); }}>
                <summary className="glass-panel" aria-label="Menu bàn đua" title="Menu bàn đua" data-testid="race-menu-toggle">⋯</summary>
                <div className="race-menu-panel glass-panel">
                  <div className="race-menu-heading"><strong>Bàn đua</strong><output aria-label="Mức thu phóng" data-testid="board-zoom-level">{Math.round(boardZoom)}%</output></div>
                  <div className="board-view-tools" role="group" aria-label="Góc nhìn bản đồ">
                    <button type="button" data-testid="board-view-overview" aria-pressed={cameraView === 'overview'} onClick={() => selectCameraView('overview')}>Toàn cảnh</button>
                    <button type="button" data-testid="board-view-follow" aria-pressed={cameraView === 'follow'} onClick={() => selectCameraView('follow')}>Nhìn gần quân cờ</button>
                  </div>
                  <p className="race-gesture-help"><span className="zoom-mouse-hint">Cuộn để zoom · Kéo để xem các góc</span><span className="zoom-touch-hint">Chụm hoặc tách hai ngón để zoom</span></p>
                  <div className="race-menu-actions">
                    <button type="button" className="quiet" data-testid="board-atmosphere-toggle" aria-pressed={atmosphere} onClick={toggleAtmosphere}>Hiệu ứng cảnh: {atmosphere ? 'Bật' : 'Tắt'}</button>
                    {typeof document !== 'undefined' && document.fullscreenEnabled && <button className="quiet race-fullscreen" type="button" data-testid="board-fullscreen" aria-pressed={fullscreen}
                      onClick={() => { closeRaceMenu(true); void toggleFullscreen(); }}>
                      <span aria-hidden="true">{fullscreen ? '▣' : '⛶'}</span> {fullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
                    </button>}
                    {solo && <button className="quiet" type="button" data-testid="restart-match" onClick={replayRace} disabled={starting || sending}>↻ Trận mới</button>}
                  </div>
                  <div className="race-menu-heading"><strong>Người chơi</strong></div>
                  <Roster snapshot={snapshot} appearances={appearances} myPlayerId={player?.id} multiplayer={Boolean(multiplayer)} />
                  <div className="race-menu-heading"><strong>Chú thích ô cờ</strong></div>
                  <div className="course-legend" aria-label="Chú thích ô cờ">{tileSignKinds.map((kind) => <span key={kind}><TileBadge kind={kind} />{tileSigns[kind].label}</span>)}</div>
                </div>
              </details>
            </div>
          </div>
          {adventure && !finished && state && <AdventureGoals stage={adventure.stage} turn={state.turnNumber} coins={player?.runCoins ?? 0} />}
          <div className="race-dock glass-panel">
          <div className="race-command-row">
          <section className="current-turn" data-testid="current-turn" data-phase={state?.phase} data-turn-pace={waitingForPlayback ? 'settling' : undefined} data-player-id={state?.currentPlayerId ?? ''} data-turn-number={state?.turnNumber} aria-label="Lượt hiện tại">
            <div className="turn-label"><i className={yourTurn ? 'your-turn' : ''} /> <h2>{turnTitle}</h2></div>
            <Countdown deadline={finished ? null : state?.deadlineAt ?? null} />
          </section>
          {finished && adventure && !expired ? <AdventureResult game={adventure} atLinhSon={themeId === 'journey'} /> : finished ? <section className="result-card" data-testid="match-result" aria-live="polite">
            <h2>{themeId === 'journey' && result?.winnerId && !expired && state?.phase !== 'ABANDONED'
              ? `${name(byId(result.winnerId))} đã đến Linh Sơn!` : resultTitle}</h2>
            {result && !expired && state?.phase !== 'ABANDONED' && (rewardLoader
              ? <RaceReward key={snapshot.matchId} matchId={snapshot.matchId} load={rewardLoader} />
              : null)}
            {result?.rankings.map(({ playerId, rank, distance }) => <div key={playerId} className="ranking"><strong>#{rank} {name(byId(playerId))}</strong><span>{distance ? `Còn ${distance} bước` : 'Tại đích'}</span></div>)}
            {multiplayer ? <button className="primary" type="button" data-testid="mp-result-back" onClick={multiplayer.onBack}>Về sảnh</button> : adventure ? <button className="primary" type="button" data-testid="adventure-back" onClick={adventure.onBack}>Về bản đồ</button> : <button className="primary" type="button" data-testid="play-again" onClick={replayRace} disabled={starting}>{starting ? 'Đang mở trận…' : 'Chơi lại'} <span aria-hidden="true">↻</span></button>}
          </section> : choice && yourTurn ? <section className="path-controls" aria-label="Chọn nhánh">
            <h2>Chọn nhánh</h2><p>Còn {choice.remainingSteps} bước.</p>
            {routes.map(({ id, to, number, color }) => <button type="button" className="path-button"
              key={id} data-testid={`path-choice-${id}`} aria-label={`Nhánh ${number}, tới ô ${to.replace(/^n-?/i, '')}`}
              disabled={!canAct || waitingForPlayback} onClick={() => void send({ type: 'CHOOSE_PATH', selectionId: choice.selectionId, pathId: id })}>
              <b className="path-number" style={{ backgroundColor: color }}>{number}</b> Nhánh <span>→ Ô {to.replace(/^n-?/i, '')}</span>
            </button>)}
          </section> : <section className="roll-controls" aria-label="Xúc xắc">
            <h2>Xúc xắc</h2>
            <button className="primary" data-testid="roll-normal" disabled={!canAct || waitingForPlayback || state?.phase !== 'WAITING_ROLL'} onClick={() => requestRoll('NORMAL')}><Dice palette={appearance?.dice} /> Tung xúc xắc <span aria-hidden="true">↗</span></button>
            <button className="secondary" data-testid="roll-double" disabled={!canAct || waitingForPlayback || state?.phase !== 'WAITING_ROLL' || player?.doubleUses !== 1} onClick={() => requestRoll('DOUBLE')}><span className="double-icon">×2</span> Xúc xắc kép <small>{player?.doubleUses ?? 0} lượt</small></button>
            {multiplayer && <button className="secondary" data-testid="roll-shield" disabled={!canAct || waitingForPlayback || state?.phase !== 'WAITING_ROLL' || !player?.shieldUses} onClick={() => requestRoll('SHIELD')}><span className="double-icon">◆</span> Xúc xắc khiên <small>{player?.shielded ? 'Đang bảo vệ' : `${player?.shieldUses ?? 0} lượt`}</small></button>}
          </section>}
          </div>
          {fullscreenNotice && <p role="status" className="notice">{fullscreenNotice}</p>}
          {retrying && <button className="quiet retry" onClick={() => void send()} disabled={sending || syncing}>Gửi lại thao tác</button>}
          {(syncing || !online || message) && <p className="notice" role="status">{syncing ? 'Đang đồng bộ trạng thái trận…' : message || 'Đang kết nối lại với máy chủ…'}</p>}
          <div className="activity">
            {roll && <div className="last-roll" data-testid="roll-feedback"><span key={rollEntry?.key} className="roll-die"><Dice value={roll.base} palette={appearances[roll.playerId]?.dice} /></span><span>{name(byId(roll.playerId))} tung <strong>{roll.base}</strong>{roll.diceType === 'DOUBLE' ? ` × 2 = ${roll.result}` : roll.diceType === 'SHIELD' ? ' · Khiên' : ''}</span></div>}
            <div className="tile-feedback" data-testid="tile-feedback" aria-live="polite" data-tile={tileEvent?.tile ?? ''}>
              {tileEvent && <><TileBadge kind={tileEvent.tile} /><span>{name(byId(tileEvent.playerId))} đáp ô {tileSigns[tileEvent.tile].label.toLowerCase()}{tileEvent.outcome ? ` · ${mysteryLabels[tileEvent.outcome]}` : ''}</span></>}
              {latestEffect?.type === 'PLAYER_PROTECTED' && <><i>◆</i><span>{name(byId(latestEffect.playerId))} dùng khiên đỡ bẫy</span></>}
            </div>
          </div>
          </div>
        </aside>
      </>}
    </main>
  </div>;
}

