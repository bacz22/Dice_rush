import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { PROFILE_NAME_CHANGE_COST, PROFILE_XP_PER_LEVEL, defaultProfileFrameIds, profileAvatarIds,
  type ProfileAvatarId, type ProfileFrameId, type ProfileFrameOption, type ProfileUpdate } from '@dice-rush/shared-types';
import { errorMessage, newRequestId, RequestError, type Requester } from '../api';
import { frameNames } from './frame-names';
import { PawnPortrait } from '../board-media/PawnPortrait';
import { pawnSkins } from '../board-media/style-catalog';
import { HubDialog } from './HubDialog';
import type { Profile } from './types';
import './profile-hub.css';

const tabs = [
  { id: 'avatar', label: 'Avatar' },
  { id: 'frame', label: 'Khung viền' },
  { id: 'account', label: 'Tài khoản' },
] as const;
type ProfileTab = typeof tabs[number]['id'];

const avatars = {
  initials: { label: 'Chữ cái', paint: null },
  knight: { label: 'Kỵ sĩ vàng', paint: pawnSkins['pawn-classic'] },
  scout: { label: 'Kiểm lâm ngọc bích', paint: pawnSkins['pawn-jade'] },
  mage: { label: 'Pháp sư sao chổi', paint: pawnSkins['pawn-comet'] },
} satisfies Record<ProfileAvatarId, { label: string; paint: typeof pawnSkins[keyof typeof pawnSkins] | null }>;

// Until the server answers, show the always-owned frames so the tab is never empty.
const defaultFrameOptions: ProfileFrameOption[] = defaultProfileFrameIds.map((id) => ({ id, owned: true, unlock: null }));

function ProfilePortrait({ name, avatar, frame, compact = false }: {
  name: string; avatar: ProfileAvatarId; frame: ProfileFrameId; compact?: boolean;
}) {
  const paint = avatars[avatar]?.paint;
  const initials = name.trim().split(/\s+/).slice(-2).map((word) => Array.from(word)[0]).join('').toLocaleUpperCase('vi') || 'DR';
  return <span aria-hidden="true" className={`profile-portrait${compact ? ' lobby-avatar' : ''}`} data-avatar-id={avatar} data-frame-id={frame}>
    {paint ? <PawnPortrait {...paint} /> : initials}
  </span>;
}

export function ProfileButton({ profile, buttonRef, open, onOpen }: {
  profile: Profile; buttonRef: RefObject<HTMLButtonElement>; open: boolean; onOpen: () => void;
}) {
  return <button type="button" ref={buttonRef} className="lobby-profile" onClick={onOpen}
    data-testid="nav-profile" aria-label="Hồ sơ người chơi" aria-haspopup="dialog" aria-expanded={open}>
    <span className="lobby-profile-name"><strong>{profile.displayName}</strong><small>Cấp {profile.level}</small></span>
    <ProfilePortrait name={profile.displayName} avatar={profile.avatarId} frame={profile.frameId} compact />
  </button>;
}

function ProfileChoice({ children, label, selected, busy, onSelect, lockedHint }: {
  children: ReactNode; label: string; selected: boolean; busy: boolean; onSelect: () => void; lockedHint?: string;
}) {
  const locked = lockedHint !== undefined;
  return <button type="button" className="profile-choice" aria-pressed={selected}
    aria-label={locked ? `${label}, đang khóa. ${lockedHint}` : label} data-locked={locked || undefined}
    disabled={busy || locked} onClick={onSelect}>
    {children}
    <strong>{label}</strong>
    <span className="profile-choice-state" aria-hidden="true">{selected ? 'Đang dùng' : locked ? lockedHint : null}</span>
  </button>;
}

function useFrameOptions(request: Requester | undefined, open: boolean) {
  const [frames, setFrames] = useState(defaultFrameOptions);
  useEffect(() => {
    if (!request || !open) return;
    const controller = new AbortController();
    request<{ frames: ProfileFrameOption[] }>('/api/v1/players/me/frames', { signal: controller.signal })
      .then(({ frames: loaded }) => { if (!controller.signal.aborted) setFrames(loaded); }, () => undefined);
    return () => controller.abort();
  }, [request, open]);
  return frames;
}

function profileError(error: unknown) {
  if (error instanceof RequestError && error.code === 'INSUFFICIENT_GOLD') return `Bạn cần ${PROFILE_NAME_CHANGE_COST} vàng để đổi tên hiển thị.`;
  if (error instanceof RequestError && error.code === 'FRAME_NOT_OWNED') return 'Bạn chưa mở khóa khung viền này.';
  return errorMessage(error);
}

type Rename = Extract<ProfileUpdate, { displayName: string }>;

export function ProfileDialog({ profile, gold, reloadWallet, saving, save, logout, onClose, request }: {
  profile: Profile; gold?: number; reloadWallet?: () => void; saving: boolean;
  save: (update: ProfileUpdate) => Promise<Profile>; logout: () => Promise<void>; onClose: () => void;
  /** Loads frame ownership; without it only the free frames are offered. */
  request?: Requester;
}) {
  const id = useId();
  const [tab, setTab] = useState<ProfileTab>('account');
  const [draft, setDraft] = useState<string>();
  const [working, setWorking] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; failed: boolean }>();
  const renameRequest = useRef<Rename>();
  const name = draft ?? profile.displayName;
  const displayName = name.normalize('NFC').trim();
  const levelXp = profile.xp % PROFILE_XP_PER_LEVEL;
  const busy = saving || working;
  const frames = useFrameOptions(request, tab === 'frame');

  function selectTab(next: ProfileTab) {
    setTab(next);
    setFeedback(undefined);
  }

  function navigateTabs(event: KeyboardEvent<HTMLDivElement>) {
    const { key } = event;
    if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'Home' && key !== 'End') return;
    event.preventDefault();
    const index = tabs.findIndex(({ id: tabId }) => tabId === tab);
    const step = key === 'ArrowLeft' ? -1 : 1;
    const next = key === 'Home' ? 0 : key === 'End' ? tabs.length - 1 : (index + step + tabs.length) % tabs.length;
    selectTab(tabs[next].id);
    event.currentTarget.querySelectorAll('button')[next]?.focus();
  }

  async function updateProfile(update: ProfileUpdate) {
    if (busy) return;
    setWorking(true);
    setFeedback(undefined);
    try {
      const saved = await save(update);
      if ('displayName' in update) {
        renameRequest.current = undefined;
        setDraft(undefined);
        setFeedback({ failed: false, message: saved.displayName === update.displayName
          ? 'Đã lưu tên hiển thị.' : 'Đã đồng bộ tên hiển thị hiện tại.' });
        reloadWallet?.();
      } else {
        setFeedback({ failed: false, message: 'avatarId' in update ? 'Đã đổi avatar.' : 'Đã đổi khung viền.' });
      }
    } catch (error) {
      setFeedback({ failed: true, message: profileError(error) });
    } finally {
      setWorking(false);
    }
  }

  function submitName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || displayName === profile.displayName) return;
    const length = Array.from(displayName).length;
    if (length < 2 || length > 32 || /[\p{Cc}\p{Cf}]/u.test(displayName)) {
      setFeedback({ failed: true, message: 'Tên hiển thị phải có từ 2 đến 32 ký tự hợp lệ.' });
      return;
    }
    const pending = renameRequest.current;
    const next = pending?.displayName === displayName ? pending : { displayName, requestId: newRequestId() };
    renameRequest.current = next;
    void updateProfile(next);
  }

  async function signOut() {
    if (busy) return;
    setWorking(true);
    setFeedback(undefined);
    try { await logout(); }
    catch (error) { setFeedback({ failed: true, message: profileError(error) }); }
    finally { setWorking(false); }
  }

  return <HubDialog title="Tài khoản" icon="profile" className="profile-hub" onClose={onClose}>
    <div className="profile-identity">
      <ProfilePortrait name={profile.displayName} avatar={profile.avatarId} frame={profile.frameId} />
      <div><h2>{profile.displayName}</h2><p>{profile.email}</p></div>
    </div>
    <div className="profile-tabs" role="tablist" aria-label="Cài đặt tài khoản" onKeyDown={navigateTabs}>
      {tabs.map(({ id: tabId, label }) => <button type="button" key={tabId} role="tab" id={`${id}-${tabId}-tab`}
        aria-selected={tab === tabId} aria-controls={`${id}-${tabId}-panel`} tabIndex={tab === tabId ? 0 : -1}
        onClick={() => selectTab(tabId)}>{label}</button>)}
    </div>
    <section role="tabpanel" id={`${id}-avatar-panel`} aria-labelledby={`${id}-avatar-tab`} hidden={tab !== 'avatar'} className="profile-tab-panel">
      <div className="profile-choices">
        {profileAvatarIds.map((avatarId) => <ProfileChoice key={avatarId} label={avatars[avatarId].label}
          selected={profile.avatarId === avatarId} busy={busy} onSelect={() => {
            if (profile.avatarId !== avatarId) void updateProfile({ avatarId });
          }}>
          <ProfilePortrait name={profile.displayName} avatar={avatarId} frame="plain" />
        </ProfileChoice>)}
      </div>
    </section>
    <section role="tabpanel" id={`${id}-frame-panel`} aria-labelledby={`${id}-frame-tab`} hidden={tab !== 'frame'} className="profile-tab-panel">
      <div className="profile-choices">
        {frames.map(({ id: frameId, owned, unlock }) => <ProfileChoice key={frameId} label={frameNames[frameId]}
          selected={profile.frameId === frameId} busy={busy}
          lockedHint={owned ? undefined : unlock ? `Đạt "${unlock.name}"` : 'Chưa mở khóa'} onSelect={() => {
            if (owned && profile.frameId !== frameId) void updateProfile({ frameId });
          }}>
          <ProfilePortrait name={profile.displayName} avatar={profile.avatarId} frame={frameId} />
        </ProfileChoice>)}
      </div>
    </section>
    <section role="tabpanel" id={`${id}-account-panel`} aria-labelledby={`${id}-account-tab`} hidden={tab !== 'account'} className="profile-tab-panel">
      <div className="profile-level">
        <div><strong>Cấp {profile.level}</strong><span>{levelXp}/{PROFILE_XP_PER_LEVEL} EXP</span></div>
        <progress max={PROFILE_XP_PER_LEVEL} value={levelXp} aria-label={`Tiến trình EXP cấp ${profile.level}`} />
      </div>
      <form className="profile-name-form" onSubmit={submitName}>
        <label htmlFor={`${id}-name`}>Tên hiển thị</label>
        <div className="profile-name-field">
          <input id={`${id}-name`} data-testid="profile-name" autoComplete="nickname" value={name} readOnly={busy}
            onChange={(event) => { setDraft(event.target.value); setFeedback(undefined); }} maxLength={64} required />
          <button type="submit" className="profile-save" data-testid="profile-save" disabled={busy || displayName === profile.displayName}
            aria-label={`Đổi tên với ${PROFILE_NAME_CHANGE_COST} vàng`}>
            Đổi tên <span aria-hidden="true"><i className="wallet-icon wallet-icon-gold" />{PROFILE_NAME_CHANGE_COST}</span>
          </button>
        </div>
      </form>
      <footer className="profile-account-footer">
        <button type="button" className="profile-logout" data-testid="auth-logout" disabled={busy} onClick={() => void signOut()}>Đăng xuất</button>
        {gold !== undefined && <span className="profile-gold" role="group" aria-label={`Số dư ${gold} vàng`}>
          <i className="wallet-icon wallet-icon-gold" aria-hidden="true" /><strong>{gold.toLocaleString('vi-VN')}</strong>
        </span>}
      </footer>
    </section>
    {saving ? <p className="profile-feedback" role="status">Đang lưu hồ sơ…</p>
      : feedback && <p className="profile-feedback" role={feedback.failed ? 'alert' : 'status'}>{feedback.message}</p>}
  </HubDialog>;
}
