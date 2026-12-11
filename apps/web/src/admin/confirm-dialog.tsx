import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

export type ConfirmOptions = {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Red confirm button for destructive actions. */
  danger?: boolean;
};

type Pending = ConfirmOptions & { resolve: (ok: boolean) => void };
type Confirm = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<Confirm | null>(null);

/** In-page confirmation popup replacing window.confirm for admin actions. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);

  const confirm = useCallback<Confirm>((options) => new Promise<boolean>((resolve) => {
    setPending((previous) => {
      previous?.resolve(false);
      return { ...options, resolve };
    });
  }), []);

  const settle = useCallback((ok: boolean) => {
    setPending((current) => {
      current?.resolve(ok);
      return null;
    });
  }, []);

  return <ConfirmContext.Provider value={confirm}>
    {children}
    {pending && <ConfirmDialog options={pending} onSettle={settle} />}
  </ConfirmContext.Provider>;
}

export function useConfirm(): Confirm {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error('useConfirm must be used inside ConfirmProvider');
  return confirm;
}

function ConfirmDialog({ options, onSettle }: { options: ConfirmOptions; onSettle: (ok: boolean) => void }) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // Destructive actions focus Cancel so Enter never confirms by accident.
    (options.danger ? cancelRef : confirmRef).current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onSettle(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [options.danger, onSettle]);

  return <div className="admin-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onSettle(false); }}>
    <div className="admin-modal" role="alertdialog" aria-modal="true" aria-labelledby="admin-modal-title" aria-describedby="admin-modal-message">
      <h2 id="admin-modal-title">{options.title}</h2>
      <div id="admin-modal-message" className="admin-modal-message">{options.message}</div>
      <div className="admin-modal-actions">
        <button ref={cancelRef} type="button" onClick={() => onSettle(false)}>{options.cancelLabel ?? 'Hủy'}</button>
        <button ref={confirmRef} type="button" className={options.danger ? 'admin-danger' : 'admin-primary'} onClick={() => onSettle(true)}>
          {options.confirmLabel ?? 'Xác nhận'}
        </button>
      </div>
    </div>
  </div>;
}
