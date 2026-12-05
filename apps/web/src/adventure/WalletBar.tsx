import { useEffect, useId, useRef, useState } from 'react';
import type { Wallet } from './types';
import './wallet-info.css';

type Resource = 'gold' | 'energy';

export function WalletBar({ wallet, failure, reload }: { wallet?: Wallet; failure: string; reload: () => void }) {
  const [open, setOpen] = useState<Resource | null>(null);
  const [now, setNow] = useState(Date.now);
  const group = useRef<HTMLDivElement>(null);
  const goldButton = useRef<HTMLButtonElement>(null);
  const energyButton = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const nextEnergyAt = wallet?.nextEnergyAt ?? null;

  useEffect(() => {
    if (nextEnergyAt === null) return;
    const id = window.setTimeout(reload, Math.max(0, nextEnergyAt - Date.now()) + 250);
    return () => window.clearTimeout(id);
  }, [nextEnergyAt, reload]);

  useEffect(() => {
    if (open !== 'energy' || nextEnergyAt === null) return;
    const tick = () => setNow(Date.now());
    tick();
    const clock = window.setInterval(tick, 250);
    return () => window.clearInterval(clock);
  }, [open, nextEnergyAt]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !group.current?.contains(event.target)) setOpen(null);
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      close(open);
    };
    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('keydown', onEscape);
    return () => {
      document.removeEventListener('pointerdown', onOutside);
      document.removeEventListener('keydown', onEscape);
    };
  }, [open]);

  function close(resource: Resource) {
    setOpen(null);
    (resource === 'gold' ? goldButton : energyButton).current?.focus({ preventScroll: true });
  }

  function toggle(resource: Resource) {
    setNow(Date.now());
    setOpen((previous) => previous === resource ? null : resource);
  }

  if (!wallet) return failure ? <button className="quiet" onClick={reload}>Tải lại ví</button> : null;
  const remaining = nextEnergyAt === null ? 0 : Math.max(0, Math.ceil((nextEnergyAt - now) / 1000));
  const countdown = `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`;
  const full = wallet.energy >= wallet.energyCap;
  const title = open === 'gold' ? 'Vàng' : 'Năng lượng';

  return <div ref={group} className="wallet-strip" aria-label="Tài nguyên">
    <button type="button" ref={goldButton} className="wallet-token" data-testid="wallet-gold" data-value={wallet.gold}
      aria-label={`${wallet.gold} vàng`} aria-expanded={open === 'gold'} aria-controls={open === 'gold' ? panelId : undefined} onClick={() => toggle('gold')}>
      <i aria-hidden="true">●</i><strong>{wallet.gold}</strong><span> vàng</span>
    </button>
    <button type="button" ref={energyButton} className="wallet-token energy-token" data-testid="wallet-energy" data-value={wallet.energy}
      aria-label={`${wallet.energy}/${wallet.energyCap} năng lượng`} aria-expanded={open === 'energy'} aria-controls={open === 'energy' ? panelId : undefined} onClick={() => toggle('energy')}>
      <i aria-hidden="true">ϟ</i><strong>{wallet.energy}/{wallet.energyCap}</strong><span> năng lượng</span>
    </button>
    {open && <section id={panelId} className="wallet-info" data-resource={open} aria-labelledby={panelId + '-title'} data-testid="wallet-info">
      <header>
        <h2 id={panelId + '-title'}>{title}</h2>
        <button type="button" className="quiet" aria-label="Đóng thông tin" onClick={() => close(open)}>×</button>
      </header>
      {open === 'gold' ? <>
        <p>Dùng để mua skin quân cờ, bản đồ và xúc xắc trong Cửa hàng. Kiếm vàng qua ván đấu và phần thưởng nhiệm vụ.</p>
        <div className="wallet-info-value"><span>Số dư</span><strong>{wallet.gold.toLocaleString('vi-VN')} vàng</strong></div>
      </> : <>
        <p>Mở chặng Adventure mới tốn 1 năng lượng. Đấu với bot và chơi nhiều người không tốn.</p>
        <p className="wallet-info-note">Tự hồi 1 điểm mỗi 20 phút khi chưa đầy.</p>
        <div className="wallet-info-value">
          <span>{full ? 'Năng lượng đã đầy' : 'Hồi thêm 1 năng lượng sau'}</span>
          {full ? <strong>{wallet.energy}/{wallet.energyCap}</strong>
            : remaining > 0 ? <strong role="timer" data-testid="energy-countdown">{countdown}</strong>
              : failure ? <button type="button" className="quiet" onClick={reload}>Tải lại ví</button> : <strong>Đang cập nhật…</strong>}
        </div>
      </>}
    </section>}
  </div>;
}
