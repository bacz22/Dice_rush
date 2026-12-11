import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { GameView } from '../GameView';
import { errorMessage, newRequestId } from '../api';
import { createStageStarter, toGameAppearance } from '../adventure/flow';
import { HubIcon } from '../adventure/HubMenu';
import { InventoryDialog } from '../adventure/InventoryDialog';
import type { AdventureOutcome, AdventureSession, Profile, Stage, Wallet, World } from '../adventure/types';
import type { useAccount } from '../adventure/useAccount';
import { useInventory } from '../adventure/useInventory';
import { useResource } from '../adventure/useResource';
import { WalletBar } from '../adventure/WalletBar';
import { equippedAppearance } from '../board-media/style-catalog';
import { PVE_PATH } from '../routes';
import { isPlainLink } from './ModeTransition';
import '../adventure/hub-back.css';
import './pve-adventure.css';

const api = '/api/v1';
const adventure = `${api}/adventure`;
/** History entry pushed while a stage is on screen, so browser Back returns to the stage list. */
const gameEntry = 'diceRushAdventureGame';

export function Stars({ count }: { count: number }) {
  return <span className="star-line" aria-label={`${count} trên 3 sao`}>{'★'.repeat(count)}<span>{'☆'.repeat(3 - count)}</span></span>;
}

export function StageList({ worlds, world, selected, chooseWorld, chooseStage }: {
  worlds: World[]; world: World | undefined; selected: Stage | undefined;
  chooseWorld: (id: string) => void; chooseStage: (id: string) => void;
}) {
  return <div className="pve-adventure-panel">
    <div className="world-switch" aria-label="Thế giới Adventure">
      {worlds.map((entry, index) => (
        <button className="world-card" key={entry.id} data-testid={`adventure-world-${entry.id}`} aria-pressed={world?.id === entry.id} onClick={() => chooseWorld(entry.id)}>
          <span className={`world-icon world-${index % 2}`} aria-hidden="true">{index % 2 === 0 ? '◇' : '△'}</span>
          <span><strong>{entry.title}</strong><small>{entry.stages.filter(({ bestStars }) => bestStars > 0).length}/{entry.stages.length} chặng hoàn thành</small></span>
        </button>
      ))}
    </div>
    {world && <section className="world-stages" aria-label={`Chặng của ${world.title}`}>
      <p>{world.description}</p>
      <ol className="stage-list" data-testid="adventure-stage-list">
        {world.stages.map((stage, index) => <li key={stage.id}>
          <button className="stage-button" data-testid={`adventure-stage-${stage.id}`} data-unlocked={stage.unlocked} data-stars={stage.bestStars} aria-pressed={selected?.id === stage.id} onClick={() => chooseStage(stage.id)}>
            <span className="stage-index">{String(index + 1).padStart(2, '0')}</span>
            <span className="stage-title"><strong>{stage.title}</strong><small>{stage.unlocked ? (stage.bestTurns ? `Kỷ lục ${stage.bestTurns} lượt` : 'Có thể chơi') : 'Đang khóa'}</small></span>
            <Stars count={stage.bestStars} />
          </button>
        </li>)}
      </ol>
    </section>}
  </div>;
}

function ResourceNotice({ failure, reload }: { failure: string; reload: () => void }) {
  return failure ? <div className="load-panel"><p className="notice" role="alert">{failure}</p><button className="quiet" onClick={reload}>Thử lại</button></div>
    : <p className="load-panel" role="status">Đang tải…</p>;
}

/** Stage-based Adventure (GDD §5): pick a world and stage, spend 1 energy, play it on the server-run board. */
export default function PveAdventure({ account, profile, onBack }: {
  account: ReturnType<typeof useAccount>; profile: Profile; onBack: () => void;
}) {
  const { authorized, reloadProfile } = account;
  const back = useRef<HTMLAnchorElement>(null);
  const inventoryTab = useRef<HTMLButtonElement>(null);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [worldId, setWorldId] = useState('');
  const [stageId, setStageId] = useState('');
  const [game, setGame] = useState<AdventureSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [failed, setFailed] = useState(false);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const results = useRef(new Map<string, Promise<AdventureOutcome>>());
  const playing = useRef(false);
  playing.current = game !== null;

  const wallet = useResource<Wallet>(`${api}/wallet`, authorized, profile.id);
  const worlds = useResource<World[]>(`${adventure}/worlds`, authorized, profile.id);
  const active = useResource<AdventureSession | null>(`${adventure}/matches/active`, authorized, profile.id);
  const inventory = useInventory(authorized, profile.id);
  const world = worlds.data?.find(({ id }) => id === worldId) ?? worlds.data?.[0];
  const selected = world?.stages.find(({ id }) => id === stageId) ?? world?.stages[0];
  const stageDetails = useResource<Stage>(selected ? `${adventure}/stages/${encodeURIComponent(selected.id)}` : null, authorized, profile.id);
  const stage = stageDetails.data?.id === selected?.id ? stageDetails.data : selected;

  const refreshProgress = useCallback(() => {
    wallet.reload();
    worlds.reload();
    active.reload();
    inventory.reload();
    stageDetails.reload();
    void reloadProfile().catch(() => undefined);
  }, [wallet.reload, worlds.reload, active.reload, inventory.reload, stageDetails.reload, reloadProfile]);

  useLayoutEffect(() => {
    // A reload while a stage was open leaves its history entry behind; the list owns this entry now.
    if (window.history.state?.[gameEntry] === true) window.history.replaceState(null, '', location.href);
  }, []);

  useEffect(() => {
    function syncHistory() {
      if (window.history.state?.[gameEntry] === true) return;
      setConfirmAbandon(false);
      if (!playing.current) return;
      setGame(null);
      refreshProgress();
    }
    window.addEventListener('popstate', syncHistory);
    return () => window.removeEventListener('popstate', syncHistory);
  }, [refreshProgress]);

  useEffect(() => {
    if (game || inventoryOpen) return;
    const frame = window.requestAnimationFrame(() => {
      if (!document.activeElement || document.activeElement === document.body) back.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [game, inventoryOpen]);

  useEffect(() => {
    if (game) return;
    function handleEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.repeat || event.defaultPrevented || document.querySelector('dialog:modal')) return;
      event.preventDefault();
      if (confirmAbandon) setConfirmAbandon(false);
      else onBack();
    }
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [game, confirmAbandon, onBack]);

  const starter = useMemo(() => createStageStarter(newRequestId, (id, requestId) =>
    authorized<AdventureSession>(`${adventure}/stages/${encodeURIComponent(id)}/start`, { method: 'POST', body: JSON.stringify({ requestId }) })), [authorized]);

  const gameId = game?.snapshot.matchId;
  const finish = useCallback(() => {
    if (!gameId) return Promise.reject(new Error('Adventure session is missing'));
    const prior = results.current.get(gameId);
    if (prior) return prior;
    const operation = authorized<AdventureOutcome>(`${adventure}/matches/${encodeURIComponent(gameId)}/finish`, { method: 'POST' })
      .then((result) => { refreshProgress(); return result; })
      .catch((error: unknown) => { results.current.delete(gameId); throw error; });
    results.current.set(gameId, operation);
    return operation;
  }, [authorized, gameId, refreshProgress]);

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setNotice('');
    try {
      await action();
      setFailed(false);
    } catch (error) {
      setFailed(true);
      setNotice(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const enter = useCallback((session: AdventureSession) => {
    // A start request can resolve after the player has already left for /pve; don't push a game entry there.
    if (!mounted.current) return;
    setWorldId(session.stage.worldId);
    setStageId(session.stage.id);
    setConfirmAbandon(false);
    setNotice('');
    if (window.history.state?.[gameEntry] !== true) window.history.pushState({ [gameEntry]: true }, '', location.href);
    setGame(session);
  }, []);

  const leaveGame = useCallback(() => {
    if (window.history.state?.[gameEntry] === true) {
      window.history.back();
      return;
    }
    setGame(null);
    refreshProgress();
  }, [refreshProgress]);

  useEffect(() => {
    if (active.data === undefined) return;
    const url = new URL(location.href);
    if (url.searchParams.get('resume') !== '1') return;
    url.searchParams.delete('resume');
    window.history.replaceState(window.history.state, '', url);
    if (active.data) enter(active.data);
  }, [active.data, enter]);

  function startStage(id: string) {
    void run(async () => {
      try {
        const session = await starter(id);
        active.setData(session);
        wallet.reload();
        enter(session);
      } catch (error) {
        active.reload();
        wallet.reload();
        throw error;
      }
    });
  }

  function resumeStage() {
    void run(async () => {
      const session = await authorized<AdventureSession | null>(`${adventure}/matches/active`);
      active.setData(session);
      if (session) enter(session);
      else { refreshProgress(); setNotice('Chặng đang chơi đã kết thúc. Tiến trình đã được tải lại.'); }
    });
  }

  function abandonStage(id: string) {
    void run(async () => {
      const outcome = await authorized<AdventureOutcome>(`${adventure}/matches/${encodeURIComponent(id)}/abandon`, { method: 'POST' });
      active.setData(null);
      setConfirmAbandon(false);
      refreshProgress();
      setNotice(outcome.status === 'ABANDONED' ? 'Đã bỏ chặng. Năng lượng đã dùng sẽ không được hoàn lại.' : `Chặng đã kết thúc. Bạn nhận ${outcome.stars} sao, ${outcome.gold} vàng và ${outcome.xp} XP.`);
    });
  }

  function closeInventory() {
    setInventoryOpen(false);
    window.requestAnimationFrame(() => inventoryTab.current?.focus({ preventScroll: true }));
  }

  if (game) return <GameView key={game.snapshot.matchId} adventure={{
    source: { initial: game.snapshot, endpoint: `${adventure}/matches`, request: authorized },
    stage: game.stage,
    appearance: { ...equippedAppearance(game.cosmetics), ...toGameAppearance(game.cosmetics, inventory.data?.items ?? []) },
    finish,
    onBack: leaveGame,
  }} />;

  const noEnergy = wallet.data?.energy === 0;
  return <main className="pve-lobby-screen pve-adventure-screen" data-testid="pve-adventure" aria-labelledby="pve-adventure-title">
    <header className="pve-lobby-header">
      <a href={PVE_PATH} className="hub-back" data-testid="pve-adventure-back" aria-label="Về Đấu với máy" data-orientation-focus="" ref={back} onClick={(event) => {
        if (!isPlainLink(event)) return;
        event.preventDefault();
        onBack();
      }}><span aria-hidden="true">←</span></a>
      <span className="wordmark pve-wordmark">
        <span className="die" aria-hidden="true">{Array.from({ length: 9 }, (_, pip) => <i key={pip} className={pip % 2 === 0 ? 'lit' : undefined} />)}</span>
        <span>DICE<span>RUSH</span></span>
      </span>
      <div className="pve-adventure-tools">
        <WalletBar wallet={wallet.data} failure={wallet.failure} reload={wallet.reload} energy />
        <button type="button" className="pve-inventory-tab" ref={inventoryTab} data-testid="pve-tab-inventory" aria-haspopup="dialog"
          aria-expanded={inventoryOpen} onClick={() => setInventoryOpen(true)}><HubIcon name="collection" />Túi đồ</button>
      </div>
    </header>
    <div className="pve-adventure-body">
      <div className="pve-adventure-heading">
        <h1 id="pve-adventure-title">Adventure</h1>
        <p>Chọn thế giới, xem mục tiêu và vượt từng chặng để thu thập sao.</p>
      </div>
      {notice && <p className={`pve-adventure-message ${failed ? 'notice' : 'success-note'}`} role={failed ? 'alert' : 'status'}>{notice}</p>}
      {active.data && <section className="active-card" aria-label="Chặng đang chơi">
        <div><span className="hub-kicker">Đang chơi</span><h2>{active.data.stage.title}</h2></div>
        <div className="active-actions">
          <button className="primary" data-testid="adventure-resume" disabled={busy} onClick={resumeStage}>Tiếp tục chặng</button>
          <button className="quiet" data-testid="adventure-abandon" disabled={busy || confirmAbandon} onClick={() => setConfirmAbandon(true)}>Bỏ chặng</button>
        </div>
        {confirmAbandon && <div className="abandon-warning"><p>Năng lượng đã dùng cho chặng này sẽ không được hoàn lại.</p><button className="quiet" disabled={busy} onClick={() => setConfirmAbandon(false)}>Quay lại</button><button className="primary" data-testid="adventure-abandon-confirm" disabled={busy} onClick={() => abandonStage(active.data!.snapshot.matchId)}>Xác nhận bỏ</button></div>}
      </section>}
      {active.failure && <p className="notice" role="status">{active.failure} <button className="quiet" onClick={active.reload}>Tải chặng đang chơi</button></p>}
      {worlds.data ? <div className="adventure-layout">
        <StageList worlds={worlds.data} world={world} selected={selected} chooseWorld={(id) => { setWorldId(id); setStageId(''); }} chooseStage={setStageId} />
        {stage && <aside className="stage-detail" aria-label="Thông tin chặng đã chọn">
          <p className="hub-kicker">{world?.title} · Chi tiết chặng</p>
          <h2>{stage.title}</h2><p>{stage.description}</p>
          <Stars count={stage.bestStars} />
          <ul className="stage-goals"><li>Về đúng ô đích trong {stage.maxTurns} lượt</li><li>Hai sao trong tối đa {stage.twoStarTurnLimit} lượt</li><li>Ba sao khi đạt hai sao và thu {stage.threeStarMinRunCoins} xu</li></ul>
          <p className="reward-label">Thưởng khi thắng · +{stage.bestStars ? stage.repeatWinGold : stage.firstWinGold} vàng · +{stage.bestStars ? stage.repeatWinXp : stage.firstWinXp} XP</p>
          <button className="primary" data-testid="adventure-start" disabled={busy || !stage.unlocked || Boolean(active.data) || noEnergy} onClick={() => startStage(stage.id)}>{stage.unlocked ? 'Bắt đầu · 1 năng lượng' : 'Chặng đang khóa'}</button>
          {noEnergy && <p className="notice">Chờ hồi năng lượng để mở chặng.</p>}
        </aside>}
      </div> : <ResourceNotice failure={worlds.failure} reload={worlds.reload} />}
    </div>
    {inventoryOpen && <InventoryDialog inventory={inventory.data} failure={inventory.failure} reload={inventory.reload} equip={inventory.equip}
      busy={inventory.busy} feedback={inventory.feedback} onClose={closeInventory} />}
  </main>;
}
