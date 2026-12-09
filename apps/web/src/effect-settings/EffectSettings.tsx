import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useEffectSoundPreview } from '../board-media/game-audio';
import { type EffectQuality, useEffectSettings } from './preferences';
import './effect-settings.css';

const qualityOptions: { value: EffectQuality; label: string; description: string; bars: number }[] = [
  { value: 'low', label: 'Thấp', description: 'Tắt hiệu ứng nền', bars: 1 },
  { value: 'medium', label: 'Trung', description: 'Giảm mật độ hiệu ứng', bars: 2 },
  { value: 'high', label: 'Cao', description: 'Hiệu ứng đầy đủ', bars: 3 },
];

function EffectIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" aria-hidden="true" focusable="false">
    <path d="M4 6h5m4 0h7M4 12h10m4 0h2M4 18h2m4 0h10" />
    <circle cx="11" cy="6" r="2" /><circle cx="16" cy="12" r="2" /><circle cx="8" cy="18" r="2" />
  </svg>;
}

function SoundIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M4 9h4l5-4v14l-5-4H4zM17 9a4 4 0 0 1 0 6m2-8a7 7 0 0 1 0 10" />
  </svg>;
}

function EffectSettingsPanel({ dialogId, onClose, onToggleSound }: { dialogId: string; onClose: () => void; onToggleSound?: () => void }) {
  const panel = useRef<HTMLDialogElement>(null);
  const { quality, setQuality, soundEnabled, setSoundEnabled } = useEffectSettings();
  const { supported, playPreview } = useEffectSoundPreview();
  const [previewing, setPreviewing] = useState(false);
  const [status, setStatus] = useState('');

  useLayoutEffect(() => {
    const dialog = panel.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  async function previewSound() {
    setPreviewing(true);
    setStatus('');
    try {
      const played = await playPreview();
      setStatus(played ? 'Đã phát âm thanh mẫu.' : 'Không phát được âm thanh trên thiết bị này.');
    } finally {
      setPreviewing(false);
    }
  }

  return <dialog ref={panel} id={dialogId} className="effect-settings-dialog" aria-labelledby={`${dialogId}-title`}
    onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <div className="effect-settings-content">
      <header className="effect-settings-heading">
        <span className="effect-settings-emblem"><EffectIcon /></span>
        <h2 id={`${dialogId}-title`}>Cài đặt hiệu ứng</h2>
        <button type="button" className="effect-settings-close" aria-label="Đóng cài đặt" autoFocus onClick={onClose}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17" /></svg>
        </button>
      </header>

      <fieldset className="effect-quality">
        <legend>Hiệu ứng cảnh</legend>
        <div className="effect-quality-options">
          {qualityOptions.map(({ value, label, description, bars }) => <label className="effect-quality-option" key={value}>
            <input type="radio" name={`${dialogId}-quality`} value={value} checked={quality === value}
              aria-label={label} aria-describedby={`${dialogId}-${value}-description`} onChange={() => setQuality(value)} />
            <span className="effect-quality-card">
              <span className="effect-quality-bars" data-bars={bars} aria-hidden="true"><i /><i /><i /></span>
              <strong>{label}</strong>
              <small id={`${dialogId}-${value}-description`}>{description}</small>
            </span>
          </label>)}
        </div>
      </fieldset>

      <section className="effect-sound" aria-label="Âm thanh">
        <span className="effect-sound-emblem"><SoundIcon /></span>
        <div className="effect-sound-label">
          <strong>Âm thanh</strong>
          <small>Tiếng xúc xắc và hiệu ứng trong trận</small>
        </div>
        <button type="button" className="effect-sound-toggle" role="switch" aria-checked={soundEnabled}
          aria-label="Âm thanh trong trận" disabled={!supported} onClick={onToggleSound ?? (() => setSoundEnabled(!soundEnabled))}><span /></button>
        <button type="button" className="effect-sound-preview" disabled={!supported || previewing} onClick={() => void previewSound()}>
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5 19 12 8 18.5z" /></svg>
          {previewing ? 'Đang phát…' : 'Nghe thử'}
        </button>
        <div className="effect-sound-status" role="status">{!supported ? 'Thiết bị không hỗ trợ âm thanh.' : status}</div>
      </section>
    </div>
  </dialog>;
}

export function EffectSettings({ hub = false, onToggleSound, onOpenChange }: { hub?: boolean; onToggleSound?: () => void; onOpenChange?: (open: boolean) => void }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  function close() {
    setOpen(false);
    onOpenChange?.(false);
    window.requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  }

  return <>
    <button ref={trigger} type="button" className={`effect-settings-trigger${hub ? ' effect-settings-trigger--hub' : ''}`}
      data-testid="effect-settings-open" aria-label="Cài đặt hiệu ứng" title="Cài đặt hiệu ứng" aria-haspopup="dialog"
      aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => {
        setOpen(true);
        onOpenChange?.(true);
      }}><EffectIcon /></button>
    {open && <EffectSettingsPanel dialogId={id} onClose={close} onToggleSound={onToggleSound} />}
  </>;
}
