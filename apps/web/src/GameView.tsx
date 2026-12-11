import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { type DiceType, type GameEvent, type GameSnapshot, type JourneyMap, type RaceLength } from '@dice-rush/shared-types';
import { useMatch, type MatchSource } from './match';
import { errorMessage } from './api';
import { MAIN_LOBBY_PATH } from './routes';
import type { AdventureOutcome, Appearance, Equipped, Wallet } from './adventure/types';
import { AdventureGoals, type AdventureGoalRules } from './adventure/AdventureGoals';
import { frameNames } from './adventure/frame-names';
import { pawnColors } from './multiplayer/types';
import { useGameplayAudio } from './board-media/game-audio';
import { boardThemes, equippedAppearance, themeForBoard } from './board-media/style-catalog';
import './board-media/style-picker.css';
import { RaceReward, type RaceRewardLoader } from './board-media/RaceReward';
import { TileBadge, tileSignKinds, tileSigns } from './board-media/tile-signs';
import { clampBoardZoom, MIN_JOURNEY_ZOOM } from './board-media/board-zoom';
import { DiceDrop } from './board-media/DiceDrop';
import { JourneyBranchWheel } from './board-media/JourneyBranchWheel';
import { holdPawnPositions, useRollPresentation } from './board-media/roll-presentation';
import { branchOptions } from './board-media/branch-options';
import { journeyClips, journeyScenes } from './board-media/journey-scenes';
import valleyMorningBackground from './board-media/valley-morning-bg.webp';
import { PASSAGE_COVER_MS, PASSAGE_REVEAL_MS } from './board-media/journey-passage-timing';
import { EffectSettings } from './effect-settings/EffectSettings';
import { useEffectSettings } from './effect-settings/preferences';
import './board-media/journey-passage.css';
import './race-layout.css';
import './board-media/journey-hub.css';

const BoardView = lazy(() => import('./BoardView').then(({ BoardView }) => ({ default: BoardView })));

const mysteryLabels = { BOOST_1: 'Tiến 1 bước', TRAP_1: 'Lùi 1 bước', COIN_1: 'Thêm 1 xu' };
const cellNumber = (id: string) => id.replace(/^(?:map[12]:)?n-?/i, '');
const AUTO_ROLL_DELAY_MS = 550;
const FOLLOW_CAMERA_ZOOM = 175;
const starterAppearance = equippedAppearance();
const noBranches: ReturnType<typeof branchOptions> = [];
const journeyBackgrounds: Partial<Record<JourneyMap, string>> = { 1: valleyMorningBackground };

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
      const numberedBot = !multiplayer && player.isBot && snapshot.state.players.length > 2;
      const avatar = multiplayer ? index + 1 : numberedBot ? index : player.isBot ? 'B' : 'Y';
      const tint = multiplayer || numberedBot ? { background: pawnColors[index % pawnColors.length], color: '#06110b' }
        : !player.isBot && pawn ? { background: pawn.primary, color: '#251e14' } : undefined;
      return (
      <div className={`racer ${player.isBot ? 'bot' : ''}`} key={player.id} data-testid={multiplayer && player.id === myPlayerId ? 'mp-local-pawn' : `pawn-${player.id}`} data-player-id={player.id} data-node-id={player.nodeId} data-pawn-skin={pawn?.id}>
        <span className="racer-avatar" aria-hidden="true" style={tint}>{avatar}</span>
        <div>
          <strong>{multiplayer ? `${player.name}${player.id === myPlayerId ? ' (bạn)' : ''}${player.isBot && player.id === myPlayerId ? ' · Bot đang điều khiển' : ''}` : player.isBot ? player.name : 'Bạn'}</strong>
          <span>{player.nodeId === snapshot.board.startNodeId ? 'Xuất phát' : player.nodeId === snapshot.board.finishNodeId ? 'Về đích' : `Ô ${cellNumber(player.nodeId)}`}</span>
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
type BotProgress = { preview?: boolean; reward: RaceRewardLoader; retry: () => void };
export type JourneyLobbyState = {
  action?: () => void; actionLabel?: string; hideRoll?: boolean; region?: { map: number; name: string };
  wallet?: Wallet; walletFailure?: string; reloadWallet?: () => void; sessionFailure?: string;
};
export type JourneyLobby = {
  ready: boolean; active: boolean; paused?: boolean; loadout: Appearance; openRace: () => void;
  openVip: (opener: HTMLButtonElement) => void; render: (state: JourneyLobbyState) => ReactNode;
};
type JourneyControls = {
  cosmetics: Equipped; wallet?: Wallet; walletReady: boolean; walletFailure: string; reloadWallet: () => void;
  onBack: () => void; lobby: JourneyLobby;
};

function TileLegend({ journeyMap }: { journeyMap?: JourneyMap }) {
  return <div className="course-legend" aria-label="Chú thích ô cờ">
    {tileSignKinds.filter((kind) =>
      kind !== 'JOURNEY_GATE' && (kind !== 'DICE_PICKUP' || journeyMap) && (kind !== 'FINISH' || journeyMap !== 1)).map((kind) =>
      <span key={kind}><TileBadge kind={kind} />{tileSigns[kind].label}</span>)}
  </div>;
}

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

  const unlockedAchievements = outcome?.unlockedAchievements ?? [];
  return <section className="result-card adventure-result" data-testid="adventure-result" data-stars={outcome?.stars} data-gold={outcome?.gold} data-xp={outcome?.xp} aria-live="polite">
    {outcome ? <>
      <h2>{outcome.status === 'WON' ? (atLinhSon ? 'Đã đến Linh Sơn!' : 'Hoàn thành chặng!') : outcome.status === 'ABANDONED' ? 'Đã bỏ chặng' : 'Đã hết lượt'}</h2>
      <p className="star-line" aria-label={`${outcome.stars} trên 3 sao`}>{'★'.repeat(outcome.stars)}<span>{'☆'.repeat(3 - outcome.stars)}</span></p>
      <dl className="reward-grid"><div><dt>Vàng</dt><dd>+{outcome.gold}</dd></div><div><dt>XP</dt><dd>+{outcome.xp}</dd></div><div><dt>Lượt</dt><dd>{outcome.turns}</dd></div></dl>
      {unlockedAchievements.length > 0 && <aside className="achievement-unlock-notice" data-testid="achievement-unlock-notice" aria-label="Thành tựu vừa mở">
        <strong>Thành tựu vừa mở</strong>
        <ul>{unlockedAchievements.map(({ id, name, reward, frame }) => <li key={id} data-frame-outcome={frame?.outcome}>
          <span>{name}</span>
          <span>+{reward.gold} vàng{frame && (frame.outcome === 'GRANTED'
            ? ` · Khung ${frameNames[frame.frameId]}` : ` · +${frame.gold} vàng (đã có khung ${frameNames[frame.frameId]})`)}</span>
        </li>)}</ul>
      </aside>}
    </> : failure ? <><h2>Chưa nhận được kết quả</h2><p className="notice" role="alert">{failure}</p><button className="quiet" onClick={() => { setFailure(''); setAttempt((value) => value + 1); }}>Thử lại</button></> : <p role="status">Đang xác nhận kết quả…</p>}
    <button className="primary" type="button" data-testid="adventure-back" onClick={game.onBack}>Danh sách chặng</button>
  </section>;
}

export function GameView({ adventure }: { adventure?: AdventureGame }) {
  const match = useMatch(adventure?.source);
  return <RaceView match={match} adventure={adventure} />;
}

export function RaceView({ match, adventure, multiplayer, bot, journey }: {
  match: MatchControls; adventure?: AdventureGame; multiplayer?: MultiplayerGame; bot?: BotProgress; journey?: JourneyControls;
}) {
  const { snapshot, visualEvents, start, send, starting, sending, retrying, online, syncing, message, finished, expired } = match;
  const preview = bot?.preview === true;
  const lobby = journey?.lobby;
  const inJourneyLobby = Boolean(lobby && !lobby.active);
  const state = snapshot?.state;
  const board = snapshot?.board;
  const player = state?.players.find((entry) => multiplayer ? entry.id === multiplayer.playerId : !entry.isBot);
  const queuedBotRolls = bot ? state?.players.filter(({ isBot }) => isBot).length ?? 0 : 0;
  const [autoRoll, setAutoRoll] = useState(false);
  const [fastPlayback, setFastPlayback] = useState(false);
  const journeyVip = journey?.wallet?.vip === true;
  const activeJourneyVip = journeyVip && lobby?.active === true;
  const playbackRate = journeyVip && fastPlayback ? 2 : 1;
  const playbackScope = snapshot ? `${snapshot.matchId}:${match.animationEpoch}` : null;
  const isJourney = Boolean(journey);
  const playingJourney = isJourney && !inJourneyLobby;
  const regions = useMemo(() => isJourney && board ? journeyScenes(board) : undefined, [isJourney, board]);
  const playbackEvents = useMemo(() => regions ? journeyClips(visualEvents, regions.gateId) : visualEvents, [regions, visualEvents]);
  const { played, scene, branch, settling, passage, presentationEpoch } = useRollPresentation(playbackEvents, playbackScope,
    (preview || regions) && board && player ? { board, playerId: player.id, regions: regions?.boards } : undefined, playbackRate, Math.max(2, queuedBotRolls));
  const waitingForChaosFinish = finished && queuedBotRolls > 2 && settling;
  const shownBoard = useMemo(() => snapshot ? holdPawnPositions(snapshot, playbackEvents, played) : null, [snapshot, playbackEvents, played]);
  const audio = useGameplayAudio(played, playbackScope);
  const { quality } = useEffectSettings();
  const [pendingDie, setPendingDie] = useState<DiceType | null>(null);
  const turnKey = snapshot ? `${snapshot.matchId}:${snapshot.state.turnNumber}` : undefined;
  const rollAttempt = useRef<string>();
  useEffect(() => { if (!sending && !retrying) setPendingDie(null); }, [sending, retrying]);
  function requestRoll(diceType: DiceType, automatic = false) {
    if (journey) rollAttempt.current = turnKey;
    setPendingDie(diceType);
    void send({ type: 'ROLL_DICE', diceType, ...(automatic ? { automatic: true } : {}) });
  }
  const latestRoll = useRef(requestRoll);
  useLayoutEffect(() => { latestRoll.current = requestRoll; });
  const yourTurn = Boolean(player && !player.isBot && state?.currentPlayerId === player.id);
  const name = (other?: MatchPlayer) => other && other.id === player?.id ? 'Bạn' : other?.name ?? (multiplayer ? 'Đối thủ' : 'Bot');
  const byId = (id: string | null | undefined) => state?.players.find((entry) => entry.id === id);
  const recent = played.map(({ event }) => event).reverse();
  const rollEntry = [...played].reverse().find(({ event }) => event.type === 'DICE_ROLLED');
  const roll = rollEntry?.event.type === 'DICE_ROLLED' ? rollEntry.event : undefined;
  const journeyEvents = journey ? played.slice(rollEntry ? played.indexOf(rollEntry) + 1 : 0).map(({ event }) => event) : [];
  const pickedUpDice = journeyEvents.some((event) => event.type === 'DICE_PICKED_UP' && event.amount !== 0);
  const reachedCheckpoint = journeyEvents.some((event) => event.type === 'JOURNEY_MAP_COMPLETED' && event.map === 1);
  const visibleNodeId = shownBoard?.state.players[0]?.nodeId;
  const approachingPassage = played.at(-1)?.passage === 'approach' && passage !== 'reveal';
  const mapNumber = isJourney && !approachingPassage ? board?.nodes.find(({ id }) => id === visibleNodeId)?.journeyMap ?? 1 : 1;
  const localBoard = regions?.boards[mapNumber];
  const renderedSnapshot = useMemo(() => shownBoard && localBoard ? { ...shownBoard, board: localBoard } : shownBoard, [shownBoard, localBoard]);
  const regionName = mapNumber === 1 ? 'Thung lũng Xanh' : 'Vương quốc Băng';
  const latestEffect = recent.find((event) => event.type === 'PLAYER_PROTECTED' || isEffectTile(event));
  const tileEvent = latestEffect?.type === 'TILE_TRIGGERED' ? latestEffect : undefined;
  const choice = state?.pathSelection;
  const routeBoard = localBoard ?? board;
  const wheelOptions = useMemo(() => branch && board ? branchOptions(board, branch.fork.allowedPathIds) : noBranches, [branch, board]);
  const routes = useMemo(() => {
    if (inJourneyLobby) return noBranches;
    if (branch) return branch.phase === 'result' ? wheelOptions.filter(({ id }) => id === branch.fork.pathId) : wheelOptions;
    return !isJourney && routeBoard && choice && yourTurn && !finished ? branchOptions(routeBoard, choice.allowedPathIds) : noBranches;
  }, [branch, wheelOptions, routeBoard, choice, yourTurn, finished, inJourneyLobby, isJourney]);
  const canAct = yourTurn && !starting && !sending && !retrying && !syncing && online;
  // Keep the authoritative deadline, and never let playback consume a player's last few seconds.
  const actionDeadline = (state?.phase === 'WAITING_ROLL' || state?.phase === 'WAITING_PATH') && yourTurn ? state.deadlineAt : null;
  const [paceBypass, setPaceBypass] = useState<number | null>(null);
  useEffect(() => {
    if (!actionDeadline || !settling) return;
    const timer = window.setTimeout(() => setPaceBypass(actionDeadline), Math.max(0, actionDeadline - Date.now() - 4000));
    return () => window.clearTimeout(timer);
  }, [actionDeadline, settling, playbackScope]);
  const waitingForPlayback = journey ? settling : Boolean(actionDeadline && settling && paceBypass !== actionDeadline);
  const diceDepleted = journey?.walletReady === true && journey.wallet?.dice === 0;
  const outOfDice = diceDepleted && state?.phase === 'WAITING_ROLL';
  const canRoll = canAct && (!journey || (journey.walletReady && (journey.wallet?.dice ?? 0) > 0));
  const normalRollReady = canRoll && !waitingForPlayback && state?.phase === 'WAITING_ROLL';
  const main = useRef<HTMLElement>(null);
  const result = state?.result;
  const turnTitle = waitingForPlayback ? (scene?.phase === 'drop' ? 'Đang tung xúc xắc…' : 'Chờ quân cờ dừng')
    : finished ? 'Kết thúc' : outOfDice ? 'Tạm dừng' : yourTurn ? 'Lượt của bạn' : `${name(byId(state?.currentPlayerId))} đang chơi`;
  const resultTitle = expired ? 'Phiên đã hết' : state?.phase === 'ABANDONED' ? 'Trận đã kết thúc sớm' : !result?.winnerId ? 'Đã hết lượt' : `${name(byId(result.winnerId))} về đích!`;
  const [cameraView, setCameraView] = useState<'overview' | 'follow'>(journey ? 'follow' : 'overview');
  const overviewZoom = playingJourney ? MIN_JOURNEY_ZOOM : 100;
  const [boardZoom, setBoardZoom] = useState(overviewZoom);
  const [cameraReset, setCameraReset] = useState(0);
  const wasInJourneyLobby = useRef(inJourneyLobby);
  useLayoutEffect(() => {
    if (inJourneyLobby) {
      setCameraView('follow');
      setBoardZoom(100);
    } else if (wasInJourneyLobby.current) {
      setBoardZoom(FOLLOW_CAMERA_ZOOM);
      main.current?.focus({ preventScroll: true });
    }
    wasInJourneyLobby.current = inJourneyLobby;
  }, [inJourneyLobby]);
  const raceMenu = useRef<HTMLDetailsElement>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  useEffect(() => {
    if (!activeJourneyVip || diceDepleted || finished) setAutoRoll(false);
    if (!activeJourneyVip && !sending && !settling) setFastPlayback(false);
    if (!activeJourneyVip) setSettingsOpen(false);
  }, [activeJourneyVip, diceDepleted, finished, sending, settling]);
  useLayoutEffect(() => {
    if (!activeJourneyVip || !autoRoll || !normalRollReady || finished || !turnKey || settingsOpen) return;
    let timer: number | undefined;
    const canStart = () => document.visibilityState === 'visible' && !raceMenu.current?.open && !document.querySelector('dialog[open]');
    function schedule() {
      window.clearTimeout(timer);
      if (!canStart() || rollAttempt.current === turnKey) return;
      timer = window.setTimeout(() => {
        if (canStart() && rollAttempt.current !== turnKey) latestRoll.current('NORMAL', true);
      }, AUTO_ROLL_DELAY_MS);
    }
    document.addEventListener('visibilitychange', schedule);
    document.addEventListener('close', schedule, true);
    document.addEventListener('toggle', schedule, true);
    schedule();
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', schedule);
      document.removeEventListener('close', schedule, true);
      document.removeEventListener('toggle', schedule, true);
    };
  }, [activeJourneyVip, autoRoll, normalRollReady, finished, turnKey, settingsOpen]);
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
  const changeBoardZoom = useCallback((factor: number, percent: number) => {
    setBoardZoom((zoom) => playingJourney ? clampBoardZoom(percent, true) : clampBoardZoom(zoom * factor));
  }, [playingJourney]);
  const selectCameraView = (view: 'overview' | 'follow') => {
    closeRaceMenu(true);
    setCameraView(view);
    setBoardZoom(view === 'overview' ? overviewZoom : FOLLOW_CAMERA_ZOOM);
    setCameraReset((previous) => previous + 1);
  };
  const boardView = inJourneyLobby ? (lobby?.ready ? 'follow' : 'overview') : cameraView;
  const previewShot = journey ? boardView === 'follow' : undefined;
  const renderedZoom = inJourneyLobby ? 100 : clampBoardZoom(boardZoom, playingJourney);
  function goJourneyHome(event: MouseEvent<HTMLAnchorElement>) {
    if (!journey || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    journey.onBack();
  }
  const standaloneRace = !adventure && !multiplayer && !journey;
  const loadouts = snapshot?.cosmeticsByPlayer;
  const playerId = player?.id;
  const stageAppearance = adventure?.appearance;
  const journeyLoadout = journey?.cosmetics;
  const appearances = useMemo(() => {
    const equipped: Record<string, Appearance> = Object.fromEntries(Object.entries(loadouts ?? {}).map(([id, loadout]) => [id, equippedAppearance(loadout)]));
    if (playerId && journeyLoadout) equipped[playerId] = equippedAppearance(journeyLoadout);
    else if (playerId && (stageAppearance || !equipped[playerId])) equipped[playerId] = { ...starterAppearance, ...stageAppearance };
    return equipped;
  }, [loadouts, playerId, stageAppearance, journeyLoadout]);
  const appearance = (playerId && appearances[playerId]) || starterAppearance;
  const dicePresentation = !inJourneyLobby && <DiceDrop scene={scene} pending={sending && !retrying ? pendingDie : null}
    name={scene ? name(byId(scene.roll.playerId)) : 'Bạn'}
    palette={scene ? appearances[scene.roll.playerId]?.dice : appearance.dice} playbackRate={playbackRate} />;
  const themeId = regions && mapNumber === 2 && appearance.board?.id === 'board-classic'
    ? 'frost'
    : themeForBoard(appearance.board?.id, adventure ? snapshot?.board.theme : undefined);
  const activeLength: RaceLength = snapshot?.board.id.endsWith('-expedition') ? 'expedition' : 'standard';
  const rewardLoader = multiplayer?.reward ?? bot?.reward;
  const replayRace = () => {
    selectCameraView('overview');
    void start?.(activeLength);
  };
  const feedback = <div className="activity">
    {roll && <div className="last-roll" data-testid="roll-feedback"><span key={rollEntry?.key} className="roll-die"><Dice value={roll.base} palette={appearances[roll.playerId]?.dice} /></span><span>{name(byId(roll.playerId))} tung <strong>{roll.base}</strong>{roll.diceType === 'DOUBLE' ? ` × 2 = ${roll.result}` : roll.diceType === 'SHIELD' ? ' · Khiên' : ''}</span></div>}
    <div className="tile-feedback" data-testid="tile-feedback" aria-live="polite" data-tile={tileEvent?.tile ?? ''}>
      {tileEvent && <><TileBadge kind={tileEvent.tile} /><span>{name(byId(tileEvent.playerId))} đáp ô {tileSigns[tileEvent.tile].label.toLowerCase()}{tileEvent.outcome ? ` · ${mysteryLabels[tileEvent.outcome]}` : ''}</span></>}
      {latestEffect?.type === 'PLAYER_PROTECTED' && <><i>◆</i><span>{name(byId(latestEffect.playerId))} dùng khiên đỡ bẫy</span></>}
      {pickedUpDice && <><TileBadge kind="DICE_PICKUP" /><span>+1 xúc xắc</span></>}
      {reachedCheckpoint && <span>Đã qua mốc Thung lũng Xanh</span>}
    </div>
  </div>;

  return <div className={snapshot ? 'app-shell race-shell' : 'app-shell'}>
    {!snapshot && <header className="topbar">
      <a href="#main" className="wordmark" aria-label="Dice Rush, đến nội dung trận đấu"><Dice value={5} /><span>DICE<span>RUSH</span></span></a>
      <span className="mode"><i /> {multiplayer?.name ?? (adventure || journey ? 'Adventure' : 'Đấu với máy')}</span>
    </header>}
    <main id="main" ref={main} className={snapshot ? `game-layout race-layout${lobby ? ' lobby-preview' : ''}` : 'hub-main'} tabIndex={-1}
      data-stage={lobby ? (lobby.active ? 'race' : lobby.ready ? 'ready' : 'entry') : undefined} data-testid={inJourneyLobby ? 'game-lobby' : undefined}
      aria-label={inJourneyLobby ? 'Sảnh Dice Rush' : undefined}>
      {!snapshot ? <section className="load-panel race-loading" aria-label="Mở trận đấu">
        {message ? <><p className="notice" role="alert">{message}</p>{bot && <button className="primary" onClick={bot.retry} disabled={starting}>Thử lại</button>}</>
          : <p role="status">Đang tạo đường đua…</p>}
        <a href={MAIN_LOBBY_PATH} className="quiet">← Về sảnh</a>
      </section> : <>
        <section className={`course${themeId === 'frost' ? ' course-ice' : ''}`} aria-labelledby={inJourneyLobby ? undefined : 'course-title'}
          aria-label={inJourneyLobby ? 'Bàn đua Adventure' : undefined} data-map-theme={themeId} data-board-id={snapshot.board.id}
          data-journey-node={journey ? visibleNodeId : undefined} data-journey-map={journey ? mapNumber : undefined}
          data-board-size={(localBoard ?? snapshot.board).nodes.length} data-board-seed={snapshot.board.seed}
          data-pawn-skin={appearance?.pawn?.id} data-dice-skin={appearance?.dice?.id} data-board-skin={appearance?.board?.id}
          data-testid={inJourneyLobby ? 'race-loadout' : undefined} data-pawn={lobby?.loadout.pawn?.id} data-board={lobby?.loadout.board?.id}>
          <div className="race-stage" data-testid={inJourneyLobby ? 'lobby-preview-board' : undefined} data-camera-focused={lobby?.ready}>
            <Suspense fallback={<div className="board-render" role="status">Đang dựng bàn đua…</div>}>
              <BoardView key={snapshot.matchId} snapshot={renderedSnapshot ?? snapshot} events={played} epoch={match.animationEpoch + presentationEpoch}
                appearance={appearance} playerAppearances={appearances} themeId={themeId} multiplayer={Boolean(multiplayer)} localPlayerId={player?.id}
                view={boardView} zoom={renderedZoom} previewShot={previewShot} decorative={inJourneyLobby}
                onZoom={inJourneyLobby ? undefined : changeBoardZoom} journeyCamera={playingJourney}
                onTileImpact={audio.onImpact} routes={routes} effectQuality={quality} turnLocalPawn={preview || Boolean(regions)}
                journeyGateId={regions?.gateId} playbackRate={playbackRate} paused={inJourneyLobby && lobby?.paused} cameraReset={cameraReset}
                backgroundImageUrl={isJourney && !inJourneyLobby ? journeyBackgrounds[mapNumber] : undefined} />
            </Suspense>
            {journey && !inJourneyLobby ? <div className="journey-roll-visuals" data-testid="journey-roll-visuals">
              {branch ? <JourneyBranchWheel key={branch.key} scene={branch} options={wheelOptions} playbackRate={playbackRate} /> : dicePresentation}
            </div> : dicePresentation}
            {passage && <div className="journey-passage" data-testid="journey-passage" data-phase={passage} aria-hidden="true"
              style={{ '--passage-cover': `${PASSAGE_COVER_MS / playbackRate}ms`, '--passage-reveal': `${PASSAGE_REVEAL_MS / playbackRate}ms` } as CSSProperties} />}
          </div>
        </section>

        {lobby?.render({
          action: lobby.active ? (normalRollReady ? () => requestRoll('NORMAL') : undefined) : lobby.openRace,
          actionLabel: lobby.active ? 'Tung xúc xắc' : finished ? 'Xem kết quả' : 'Tiếp tục hành trình',
          hideRoll: lobby.active && finished && !waitingForPlayback,
          region: { map: mapNumber, name: regionName },
          wallet: journey?.wallet, walletFailure: journey?.walletFailure, reloadWallet: journey?.reloadWallet,
        })}
        {!inJourneyLobby && <aside className={`race-hud race-console${multiplayer ? ' multiplayer-console' : ''}${preview ? ' preview-console' : ''}${journey ? ' journey-console' : ''}`} aria-label="Điều khiển trận đấu">
          <div className="race-hud-top">
            {!journey && <div className="race-utility glass-panel" aria-label="Thao tác nhanh">
              {multiplayer ? <button type="button" className="quiet" data-testid="mp-game-back" onClick={multiplayer.onBack}>← Về sảnh</button>
                : adventure ? <button type="button" className="quiet" data-testid="adventure-leave" onClick={adventure.onBack}>← Danh sách chặng</button>
                  : <a href={MAIN_LOBBY_PATH} className="quiet race-lobby-link">← Sảnh</a>}
            </div>}
            <div className="race-hud-right">
              {!journey && <div className="race-map-label glass-panel">
                <p className="course-kicker">{multiplayer ? `Phòng ${multiplayer.roomCode}` : adventure ? 'Adventure' : queuedBotRolls > 2 ? 'Loạn đấu' : 'Solo'} · Lượt {state?.turnNumber}</p>
                <h1 id="course-title">
                  {adventure?.stage.title ?? boardThemes[themeId].name}
                </h1>
              </div>}
              <EffectSettings hub={isJourney} onOpenChange={setSettingsOpen} />
              <div className={journey ? 'journey-tools-dock' : 'race-menu-wrap'}>
              {lobby?.active && !finished && <>
                <button type="button" className="journey-tool" data-testid="journey-auto-roll" data-locked={!journeyVip || undefined}
                  aria-pressed={journeyVip ? autoRoll : undefined} aria-haspopup={journeyVip ? undefined : 'dialog'} disabled={journeyVip && diceDepleted}
                  onClick={(event) => journeyVip ? setAutoRoll((enabled) => !enabled) : lobby.openVip(event.currentTarget)}>Tự tung</button>
                <button type="button" className="journey-tool" data-testid="journey-speed" data-locked={!journeyVip || undefined}
                  aria-label="Tốc độ trình diễn ×2" aria-pressed={journeyVip ? fastPlayback : undefined} aria-haspopup={journeyVip ? undefined : 'dialog'}
                  disabled={journeyVip && (sending || retrying || settling)}
                  onClick={(event) => journeyVip ? setFastPlayback((enabled) => !enabled) : lobby.openVip(event.currentTarget)}>×2</button>
              </>}
              <details className="race-menu" ref={raceMenu} onKeyDown={(event) => { if (event.key === 'Escape') closeRaceMenu(true); }}>
                <summary className="glass-panel" aria-label="Menu bàn đua" title="Menu bàn đua" data-testid="race-menu-toggle">⋯</summary>
                <div className="race-menu-panel glass-panel">
                  <div className="race-menu-heading"><strong>Bàn đua</strong><output aria-label="Mức thu phóng" data-testid="board-zoom-level">{Math.round(renderedZoom)}%</output></div>
                  <div className="board-view-tools" role="group" aria-label="Góc nhìn bản đồ">
                    <button type="button" data-testid="board-view-overview" aria-pressed={cameraView === 'overview'} onClick={() => selectCameraView('overview')}>Toàn cảnh</button>
                    <button type="button" data-testid="board-view-follow" aria-pressed={cameraView === 'follow'} onClick={() => selectCameraView('follow')}>Nhìn gần quân cờ</button>
                  </div>
                  <p className="race-gesture-help"><span className="zoom-mouse-hint">Cuộn để zoom · Kéo để xem các góc</span><span className="zoom-touch-hint">Chụm hoặc tách hai ngón để zoom</span></p>
                  <div className="race-menu-actions">
                    {typeof document !== 'undefined' && document.fullscreenEnabled && <button className="quiet race-fullscreen" type="button" data-testid="board-fullscreen" aria-pressed={fullscreen}
                      onClick={() => { closeRaceMenu(true); void toggleFullscreen(); }}>
                      <span aria-hidden="true">{fullscreen ? '▣' : '⛶'}</span> {fullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
                    </button>}
                    {standaloneRace && <button className="quiet" type="button" data-testid="restart-match" onClick={replayRace} disabled={starting || sending}>↻ Trận mới</button>}
                    {adventure && <a href={MAIN_LOBBY_PATH} className="quiet race-lobby-link" data-testid="adventure-home">Về sảnh</a>}
                  </div>
                  <div className="race-menu-heading"><strong>Người chơi</strong></div>
                  <Roster snapshot={snapshot} appearances={appearances} myPlayerId={player?.id} multiplayer={Boolean(multiplayer)} />
                  {!journey && <><div className="race-menu-heading"><strong>Chú thích ô cờ</strong></div><TileLegend /></>}
                </div>
              </details>
              </div>
            </div>
          </div>
          {adventure && !finished && state && <AdventureGoals stage={adventure.stage} turn={state.turnNumber} coins={player?.runCoins ?? 0} />}
          <div className={journey ? 'journey-race-dock' : 'race-dock glass-panel'}>
          <div className="race-command-row">
          <section className="current-turn" data-testid="current-turn" data-phase={state?.phase} data-turn-pace={waitingForPlayback ? 'settling' : undefined} data-player-id={state?.currentPlayerId ?? ''} data-turn-number={state?.turnNumber} aria-label="Lượt hiện tại">
            <div className="turn-label"><i className={yourTurn ? 'your-turn' : ''} /> <h2>{turnTitle}</h2></div>
            {!journey && <Countdown deadline={finished ? null : state?.deadlineAt ?? null} />}
          </section>
          {finished && journey && !waitingForPlayback ? <section className="result-card" data-testid="journey-result" aria-live="polite">
            <h2>{expired ? 'Phiên đã hết' : 'Hoàn thành hai map!'}</h2>
            {!expired && <p>Đã lưu mốc cuối hành trình.</p>}
            <a href={MAIN_LOBBY_PATH} className="primary" onClick={goJourneyHome}>Về sảnh</a>
          </section> : finished && adventure && !expired ? <AdventureResult game={adventure} atLinhSon={themeId === 'journey'} /> : waitingForChaosFinish ? null : finished && !journey ? <section className="result-card" data-testid="match-result" aria-live="polite">
            <h2>{themeId === 'journey' && result?.winnerId && !expired && state?.phase !== 'ABANDONED'
              ? `${name(byId(result.winnerId))} đã đến Linh Sơn!` : resultTitle}</h2>
            {result && !expired && state?.phase !== 'ABANDONED' && (rewardLoader
              ? <RaceReward key={snapshot.matchId} matchId={snapshot.matchId} load={rewardLoader} />
              : null)}
            {result?.rankings.map(({ playerId, rank, distance }) => <div key={playerId} className="ranking"><strong>#{rank} {name(byId(playerId))}</strong><span>{distance ? `Còn ${distance} bước` : 'Tại đích'}</span></div>)}
            {multiplayer ? <button className="primary" type="button" data-testid="mp-result-back" onClick={multiplayer.onBack}>Về sảnh</button> : adventure ? <button className="primary" type="button" data-testid="adventure-back" onClick={adventure.onBack}>Danh sách chặng</button> : <button className="primary" type="button" data-testid="play-again" onClick={replayRace} disabled={starting}>{starting ? 'Đang mở trận…' : 'Chơi lại'} <span aria-hidden="true">↻</span></button>}
          </section> : !journey && choice && yourTurn ? <section className="path-controls" aria-label="Chọn nhánh">
            <h2>Chọn nhánh</h2><p>Còn {choice.remainingSteps} bước.</p>
            {routes.map(({ id, to, number, color }) => <button type="button" className="path-button"
              key={id} data-testid={`path-choice-${id}`} aria-label={`Nhánh ${number}, tới ô ${cellNumber(to)}`}
              disabled={!canAct || waitingForPlayback} onClick={() => void send({ type: 'CHOOSE_PATH', selectionId: choice.selectionId, pathId: id })}>
              <b className="path-number" style={{ backgroundColor: color }}>{number}</b> Nhánh <span>→ Ô {cellNumber(to)}</span>
            </button>)}
          </section> : !journey && <section className="roll-controls" aria-label="Xúc xắc">
            <h2>Xúc xắc</h2>
            <button className="primary" data-testid="roll-normal" disabled={!normalRollReady} onClick={() => requestRoll('NORMAL')}><Dice palette={appearance?.dice} /> Tung xúc xắc <span aria-hidden="true">↗</span></button>
            {!journey && <button className="secondary" data-testid="roll-double" disabled={!canAct || waitingForPlayback || state?.phase !== 'WAITING_ROLL' || player?.doubleUses !== 1} onClick={() => requestRoll('DOUBLE')}><span className="double-icon">×2</span> Xúc xắc kép <small>{player?.doubleUses ?? 0} lượt</small></button>}
            {multiplayer && <button className="secondary" data-testid="roll-shield" disabled={!canAct || waitingForPlayback || state?.phase !== 'WAITING_ROLL' || !player?.shieldUses} onClick={() => requestRoll('SHIELD')}><span className="double-icon">◆</span> Xúc xắc khiên <small>{player?.shielded ? 'Đang bảo vệ' : `${player?.shieldUses ?? 0} lượt`}</small></button>}
          </section>}
          </div>
          {outOfDice && <p className="notice" role="status" data-testid="journey-paused">Hết xúc xắc. Hành trình đã lưu tại ô hiện tại.</p>}
          {journey?.wallet && !journey.walletReady && journey.walletFailure && <button type="button" className="quiet" onClick={journey.reloadWallet}>Tải lại ví</button>}
          {fullscreenNotice && <p role="status" className="notice">{fullscreenNotice}</p>}
          {retrying && <button className="quiet retry" onClick={() => void send()} disabled={sending || syncing}>Gửi lại thao tác</button>}
          {(syncing || !online || message) && <p className="notice" role="status">{syncing ? 'Đang đồng bộ trạng thái trận…' : message || 'Đang kết nối lại với máy chủ…'}</p>}
          {!journey && feedback}
          </div>
          {journey && <div className="journey-field-guide">
            {feedback}
            <details className="journey-legend" data-testid="journey-legend">
              <summary className="glass-panel">Chú thích ô cờ</summary>
              <div className="journey-legend-panel glass-panel"><TileLegend journeyMap={mapNumber} /></div>
            </details>
          </div>}
        </aside>}
      </>}
    </main>
  </div>;
}

