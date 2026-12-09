import { useId, useLayoutEffect, useRef, useState } from 'react';
import { activateAudio, useEffectSoundPreview } from '../board-media/game-audio';
import { type EffectQuality, useEffectSettings } from './preferences';
import './effect-settings.css';

const qualityOptions = [
  { value: 'low', label: 'Thấp' },
  { value: 'medium', label: 'Trung' },
  { value: 'high', label: 'Cao' },
] as const satisfies ReadonlyArray<{ value: EffectQuality; label: string }>;

function EffectIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" aria-hidden="true" focusable="false">
    <path d="M4 6h5m4 0h7M4 12h10m4 0h2M4 18h2m4 0h10" />
    <circle cx="11" cy="6" r="2" /><circle cx="16" cy="12" r="2" /><circle cx="8" cy="18" r="2" />
  </svg>;
}

function VolumeSlider({ id, label, volume, disabled, onChange }: {
  id: string; label: string; volume: number; disabled: boolean; onChange: (value: number) => void;
}) {
  return <div className="effect-volume">
    <label htmlFor={id}>{label}</label>
    <span aria-hidden="true">{volume}%</span>
    <input id={id} type="range" min={0} max={100} step={1} value={volume} aria-valuetext={`${volume}%`}
      disabled={disabled} onChange={(event) => {
        onChange(event.currentTarget.valueAsNumber);
        activateAudio();
      }} />
  </div>;
}

function EffectSettingsPanel({ dialogId, onClose }: { dialogId: string; onClose: () => void }) {
  const panel = useRef<HTMLDialogElement>(null);
  const { quality, setQuality, musicVolume, setMusicVolume, effectsVolume, setEffectsVolume } = useEffectSettings();
  const { supported, playPreview } = useEffectSoundPreview();
  const [previewing, setPreviewing] = useState(false);
  const [status, setStatus] = useState('');
  const qualityIndex = qualityOptions.findIndex(({ value }) => value === quality);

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

      <div className="effect-quality">
        <label htmlFor={`${dialogId}-quality`}>Đồ họa</label>
        <input id={`${dialogId}-quality`} type="range" min={0} max={2} step={1} value={qualityIndex}
          aria-valuetext={qualityOptions[qualityIndex].label} onChange={(event) => setQuality(qualityOptions[event.currentTarget.valueAsNumber].value)} />
        <div className="effect-quality-levels" aria-hidden="true">
          {qualityOptions.map(({ value, label }) => <span key={value} data-selected={value === quality}>{label}</span>)}
        </div>
      </div>

      <section className="effect-sound" aria-label="Âm thanh">
        <VolumeSlider id={`${dialogId}-music`} label="Nhạc nền" volume={musicVolume} disabled={!supported} onChange={setMusicVolume} />
        <VolumeSlider id={`${dialogId}-effects`} label="Hiệu ứng" volume={effectsVolume} disabled={!supported} onChange={(value) => {
          setEffectsVolume(value);
          setStatus('');
        }} />
        <div className="effect-sound-preview-row">
          <button type="button" className="effect-sound-preview" disabled={!supported || effectsVolume === 0 || previewing} onClick={() => void previewSound()}>
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5 19 12 8 18.5z" /></svg>
            {previewing ? 'Đang phát…' : 'Nghe thử'}
          </button>
          <div className="effect-sound-status" role="status">{!supported ? 'Thiết bị không hỗ trợ âm thanh.' : effectsVolume === 0 ? 'Hiệu ứng đang tắt.' : status}</div>
        </div>
      </section>
    </div>
  </dialog>;
}

export function EffectSettings({ hub = false, onOpenChange }: { hub?: boolean; onOpenChange?: (open: boolean) => void }) {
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
    {open && <EffectSettingsPanel dialogId={id} onClose={close} />}
  </>;
}
