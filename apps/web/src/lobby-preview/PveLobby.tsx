import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { HubIcon } from '../adventure/HubMenu';
import { InventoryDialog } from '../adventure/InventoryDialog';
import type { Profile } from '../adventure/types';
import { useInventory } from '../adventure/useInventory';
import type { Requester } from '../api';
import { equippedAppearance } from '../board-media/style-catalog';
import { MAIN_LOBBY_PATH, PVE_ADVENTURE_PATH } from '../routes';
import { isPlainLink } from './ModeTransition';
import soloArt from './pve-solo.webp';
import chaosArt from './pve-chaos.webp';
import '../adventure/hub-back.css';

const LobbyPreviewBoard = lazy(() => import('./LobbyPreviewBoard'));

const modes = [
  { id: 'solo', title: 'Solo', art: soloArt },
  { id: 'chaos', title: 'Loạn đấu', art: chaosArt },
] as const;

export default function PveLobby({ authorized, profile, blocked, onReady, onBack, onOpenAdventure }: {
  authorized: Requester; profile: Profile; blocked: boolean; onReady: () => void; onBack: () => void; onOpenAdventure: () => void;
}) {
  const back = useRef<HTMLAnchorElement>(null);
  const inventoryTab = useRef<HTMLButtonElement>(null);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const inventory = useInventory(authorized, profile.id);
  const equipped = inventory.data?.equipped;
  const appearance = useMemo(() => equipped ? equippedAppearance(equipped) : undefined, [equipped]);

  function closeInventory() {
    setInventoryOpen(false);
    window.requestAnimationFrame(() => inventoryTab.current?.focus({ preventScroll: true }));
  }

  useLayoutEffect(() => { onReady(); }, [onReady]);

  useLayoutEffect(() => {
    if (blocked) return;
    const frame = window.requestAnimationFrame(() => back.current?.focus({ preventScroll: true }));
    return () => window.cancelAnimationFrame(frame);
  }, [blocked]);

  useEffect(() => {
    if (blocked) return;
    function handleEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.repeat || event.defaultPrevented || document.querySelector('dialog:modal')) return;
      event.preventDefault();
      onBack();
    }
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [blocked, onBack]);

  return <main className="pve-lobby-screen" data-testid="pve-lobby" aria-labelledby="pve-lobby-title"
    ref={(element) => { if (element) element.inert = blocked; }}>
    <header className="pve-lobby-header">
      <a href={MAIN_LOBBY_PATH} className="hub-back" data-testid="pve-back" aria-label="Về sảnh" data-orientation-focus="" ref={back} onClick={(event) => {
        if (!isPlainLink(event)) return;
        event.preventDefault();
        onBack();
      }}><span aria-hidden="true">←</span></a>
      <span className="wordmark pve-wordmark">
        <span className="die" aria-hidden="true">{Array.from({ length: 9 }, (_, pip) => <i key={pip} className={pip % 2 === 0 ? 'lit' : undefined} />)}</span>
        <span>DICE<span>RUSH</span></span>
      </span>
      <button type="button" className="pve-inventory-tab" ref={inventoryTab} data-testid="pve-tab-inventory" aria-haspopup="dialog"
        aria-expanded={inventoryOpen} onClick={() => setInventoryOpen(true)}><HubIcon name="collection" />Túi đồ</button>
    </header>
    <div className="pve-lobby-body">
      <section className="pve-lobby-content">
        <h1 id="pve-lobby-title">Đấu với máy</h1>
        <nav className="pve-mode-list" aria-label="Chọn chế độ">
          {modes.map(({ id, title, art }) => <a className="pve-mode-card" key={id}
            href={inventory.busy ? undefined : `/play?mode=${id}&from=lobby`}
            role={inventory.busy ? 'link' : undefined} aria-disabled={inventory.busy || undefined} data-testid={`pve-mode-${id}`}>
            <img src={art} alt="" draggable={false} />
            <strong>{title}</strong>
          </a>)}
          <a className="pve-mode-card pve-mode-adventure" href={inventory.busy ? undefined : PVE_ADVENTURE_PATH}
            role={inventory.busy ? 'link' : undefined} aria-disabled={inventory.busy || undefined} data-testid="pve-mode-adventure"
            onClick={(event) => {
              if (inventory.busy || !isPlainLink(event)) return;
              event.preventDefault();
              onOpenAdventure();
            }}>
            <span className="pve-mode-adventure-art" aria-hidden="true"><HubIcon name="adventure" /></span>
            <strong>Adventure</strong>
          </a>
        </nav>
        {inventory.busy && !inventoryOpen && <p className="pve-equip-status" role="status">Đang lưu trang bị…</p>}
      </section>
      <div className="pve-island" aria-hidden="true" data-testid="pve-loadout"
        data-board={appearance?.board?.id} data-pawn={appearance?.pawn?.id}>
        {appearance && <Suspense fallback={null}>
          <LobbyPreviewBoard focused={false} appearance={appearance} paused={inventoryOpen} showcase entryOrbit={!blocked} />
        </Suspense>}
      </div>
    </div>
    {inventoryOpen && <InventoryDialog inventory={inventory.data} failure={inventory.failure} reload={inventory.reload} equip={inventory.equip}
      busy={inventory.busy} feedback={inventory.feedback} onClose={closeInventory} />}
  </main>;
}
