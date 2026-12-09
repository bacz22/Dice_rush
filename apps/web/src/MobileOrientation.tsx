import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import './mobile-orientation.css';

const portraitPhone = '(pointer: coarse) and (orientation: portrait)';

export function MobileOrientation({ children, enabled = true }: { children: ReactNode; enabled?: boolean }) {
  const [orientation, setOrientation] = useState(() => {
    const blocked = enabled && window.matchMedia(portraitPhone).matches;
    return { blocked, started: !blocked };
  });
  const game = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const query = window.matchMedia(portraitPhone);
    function sync() {
      const blocked = enabled && query.matches;
      setOrientation((state) => state.blocked === blocked ? state : { blocked, started: state.started || !blocked });
    }
    query.addEventListener('change', sync);
    sync();
    return () => query.removeEventListener('change', sync);
  }, [enabled]);

  useLayoutEffect(() => {
    const content = game.current;
    const prompt = dialog.current;
    if (!content || !prompt) return;

    if (orientation.blocked) {
      if (!prompt.open) {
        const active = document.activeElement;
        previousFocus.current = active instanceof HTMLElement && content.contains(active) ? active : null;
        prompt.showModal();
      }
      content.inert = true;
      title.current?.focus();
    } else {
      content.inert = false;
      if (!prompt.open) return;
      prompt.close();
      const previous = previousFocus.current;
      if (previous?.isConnected) previous.focus({ preventScroll: true });
      if (document.activeElement !== previous) {
        const modal = content.querySelector<HTMLDialogElement>('dialog:modal');
        const modalTarget = modal?.querySelector<HTMLElement>('[data-orientation-focus]') ?? modal;
        if (modalTarget) modalTarget.focus({ preventScroll: true });
        else if (!content.contains(document.activeElement)) content.focus({ preventScroll: true });
      }
      previousFocus.current = null;
    }
  }, [orientation.blocked]);

  return <>
    <div className="orientation-game" ref={game} tabIndex={-1}>{orientation.started && children}</div>
    <dialog ref={dialog} className="orientation-notice" data-testid="rotate-device"
      aria-labelledby="orientation-title" aria-describedby="orientation-hint" onCancel={(event) => event.preventDefault()}>
      <div className="orientation-copy">
        <span className="orientation-symbol" aria-hidden="true">↻</span>
        <h1 id="orientation-title" ref={title} tabIndex={-1}>Xoay ngang điện thoại</h1>
        <p id="orientation-hint">Nếu màn hình không xoay, hãy tắt khóa xoay trên điện thoại.</p>
      </div>
    </dialog>
  </>;
}
