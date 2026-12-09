import { useEffect, useId, useRef, useState } from 'react';
import type { Wallet } from './types';
import './wallet-info.css';

type Resource = 'gold' | 'energy' | 'dice';

export function WalletBar({ wallet, failure, reload, legacyEnergy = false }: {
  wallet?: Wallet; failure: string; reload: () => void; legacyEnergy?: boolean;
}) {
  const [open, setOpen] = useState<Resource | null>(null);
  const [now, setNow] = useState(Date.now);
  const group = useRef<HTMLDivElement>(null);
  const goldButton = useRef<HTMLButtonElement>(null);
  const balanceButton = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const resource = legacyEnergy ? 'energy' : 'dice';
  const refillAt = (legacyEnergy ? wallet?.nextEnergyAt : wallet?.nextDiceAt) ?? null;

  useEffect(() => {
    if (refillAt === null) return;
    function refresh() {
      reload();
      id = window.setTimeout(refresh, 8000);
    }
    let id = window.setTimeout(refresh, Math.max(0, refillAt - Date.now()) + 250);
    return () => window.clearTimeout(id);
  }, [refillAt, reload]);

  useEffect(() => {
    if (open !== resource || refillAt === null) return;
    const tick = () => setNow(Date.now());
    tick();
    const clock = window.setInterval(tick, 250);
    return () => window.clearInterval(clock);
  }, [open, resource, refillAt]);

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
    (resource === 'gold' ? goldButton : balanceButton).current?.focus({ preventScroll: true });
  }

  function toggle(resource: Resource) {
    setNow(Date.now());
    setOpen((previous) => previous === resource ? null : resource);
  }

  if (!wallet) return failure ? <button className="quiet" onClick={reload}>Tải lại ví</button> : null;
  const balance = legacyEnergy ? wallet.energy : wallet.dice;
  const cap = legacyEnergy ? wallet.energyCap : wallet.diceCap;
  const label = legacyEnergy ? 'Năng lượng' : 'Xúc xắc';
  const remaining = refillAt === null ? 0 : Math.max(0, Math.ceil((refillAt - now) / 1000));
  const countdown = `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`;
  const full = balance >= cap;
  const title = open === 'gold' ? 'Vàng' : label;

  return <div ref={group} className="wallet-strip" aria-label="Tài nguyên" onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(null);
  }}>
    <button type="button" ref={goldButton} className="wallet-token" data-testid="wallet-gold" data-value={wallet.gold}
      aria-label={`${wallet.gold} vàng`} aria-expanded={open === 'gold'} aria-controls={open === 'gold' ? panelId : undefined} onClick={() => toggle('gold')}>
      <i className="wallet-icon wallet-icon-gold" aria-hidden="true" /><strong>{wallet.gold}</strong>
    </button>
    <button type="button" ref={balanceButton} className="wallet-token energy-token" data-testid={`wallet-${resource}`} data-value={balance}
      aria-label={`${balance}/${cap} ${label.toLowerCase()}`} aria-expanded={open === resource} aria-controls={open === resource ? panelId : undefined} onClick={() => toggle(resource)}>
      {legacyEnergy ? <i aria-hidden="true">ϟ</i> : <i className="wallet-icon wallet-icon-dice" aria-hidden="true" />}
      <strong>{balance}/{cap}</strong>{legacyEnergy && <span> {label.toLowerCase()}</span>}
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
        <p>{legacyEnergy ? 'Mở chặng Adventure mới tốn 1 năng lượng. Đấu với bot và chơi nhiều người không tốn.'
          : 'Mỗi lượt tung trong Adventure tốn 1 xúc xắc. Dừng trên ô xúc xắc được cộng 1 viên.'}</p>
        <p className="wallet-info-note">{legacyEnergy ? 'Tự hồi 1 điểm mỗi 20 phút khi chưa đầy.' : 'Tự hồi 1 viên mỗi 10 phút, tối đa 25 viên.'}</p>
        <div className="wallet-info-value">
          <span>{full ? `${label} đã đầy` : `Hồi thêm 1 ${label.toLowerCase()} sau`}</span>
          {full ? <strong>{balance}/{cap}</strong>
            : remaining > 0 ? <strong role="timer" data-testid={`${resource}-countdown`}>{countdown}</strong>
              : failure ? <button type="button" className="quiet" onClick={reload}>Tải lại ví</button> : <strong>Đang cập nhật…</strong>}
        </div>
      </>}
    </section>}
  </div>;
}
