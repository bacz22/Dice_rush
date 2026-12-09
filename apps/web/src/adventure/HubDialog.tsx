import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { HubIcon, type HubIconName } from './HubMenu';
import './hub-dialog.css';

export function HubDialog({ title, icon, subtitle, actions, className, onClose, children }: {
  title: string; icon: HubIconName; subtitle?: ReactNode; actions?: ReactNode; className: string; onClose: () => void; children: ReactNode;
}) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const panel = dialog.current;
    if (!panel) return;
    panel.showModal();
    closeButton.current?.focus({ preventScroll: true });
    return () => panel.close();
  }, []);

  return <dialog className={`hub-dialog ${className}`} ref={dialog} aria-labelledby={titleId}
    onCancel={(event) => {
      if (event.target !== event.currentTarget) return;
      event.preventDefault();
      onClose();
    }}
    onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="hub-dialog-panel">
      <header className="hub-dialog-header">
        <span className="hub-dialog-emblem"><HubIcon name={icon} /></span>
        <div><h1 id={titleId}>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>
        <div className="hub-dialog-actions">
          {actions}
          <button type="button" className="hub-dialog-close" ref={closeButton} aria-label={`Đóng ${title}`} onClick={onClose}>×</button>
        </div>
      </header>
      <div className="hub-dialog-content">{children}</div>
    </div>
  </dialog>;
}
