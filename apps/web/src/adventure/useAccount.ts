import { useCallback, useEffect, useRef, useState } from 'react';
import type { ProfileUpdate } from '@dice-rush/shared-types';
import { errorMessage, request, RequestError } from '../api';
import type { AuthSession, Profile } from './types';

const auth = '/api/v1/auth';

export function useAccount() {
  const current = useRef<AuthSession | null>(null);
  const refreshInFlight = useRef<Promise<AuthSession | null> | null>(null);
  const profileSave = useRef<AbortController>();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [checking, setChecking] = useState(true);
  const [connectionError, setConnectionError] = useState('');

  const replace = useCallback((next: AuthSession | null) => {
    if (current.current?.profile.id !== next?.profile.id) {
      profileSave.current?.abort();
      profileSave.current = undefined;
      setSavingProfile(false);
    }
    current.current = next;
    setProfile(next?.profile ?? null);
  }, []);

  const refresh = useCallback(() => {
    if (refreshInFlight.current) return refreshInFlight.current;
    const previous = current.current;
    const refreshSession = () => request<AuthSession>(`${auth}/refresh`, { method: 'POST' });
    const operation = (navigator.locks ? navigator.locks.request('dice-rush-auth-refresh', refreshSession) : refreshSession())
      .catch((error: unknown) => {
        if (error instanceof RequestError && (error.status === 401 || error.status === 403)) return null;
        throw error;
      })
      .then((next) => {
        if (current.current === previous) replace(next);
        return current.current;
      })
      .finally(() => { refreshInFlight.current = null; });
    refreshInFlight.current = operation;
    return operation;
  }, [replace]);

  const restore = useCallback(async () => {
    setChecking(true);
    setConnectionError('');
    try {
      await refresh();
    } catch (error) {
      setConnectionError(errorMessage(error));
    } finally {
      setChecking(false);
    }
  }, [refresh]);

  useEffect(() => { void restore(); }, [restore]);

  const authorized = useCallback(async <T,>(url: string, options?: RequestInit): Promise<T> => {
    const previous = current.current;
    if (!previous) throw new RequestError('Hãy đăng nhập để tiếp tục.', 401);
    try {
      return await request<T>(url, options, previous.accessToken);
    } catch (error) {
      if (!(error instanceof RequestError) || error.status !== 401 || options?.signal?.aborted) throw error;
      const next = current.current?.accessToken === previous.accessToken ? await refresh() : current.current;
      if (!next || next.profile.id !== previous.profile.id) throw error;
      return request<T>(url, options, next.accessToken);
    }
  }, [refresh]);

  async function register(values: { email: string; password: string; displayName: string }) {
    return request<{ profile: Profile }>(`${auth}/register`, { method: 'POST', body: JSON.stringify(values) });
  }

  async function login(values: { email: string; password: string }) {
    replace(await request<AuthSession>(`${auth}/login`, { method: 'POST', body: JSON.stringify(values) }));
  }

  async function logout() {
    await request(`${auth}/logout`, { method: 'POST' }, current.current?.accessToken);
    replace(null);
  }

  const saveProfile = useCallback(async (update: ProfileUpdate) => {
    const playerId = current.current?.profile.id;
    if (!playerId) throw new RequestError('Hãy đăng nhập để tiếp tục.', 401);
    if (profileSave.current) throw new RequestError('Hồ sơ đang được lưu. Hãy chờ trong giây lát.', 409);
    const operation = new AbortController();
    profileSave.current = operation;
    setSavingProfile(true);
    const save = () => authorized<Profile>('/api/v1/players/me', {
      method: 'PATCH', body: JSON.stringify(update), signal: operation.signal,
    });
    try {
      const saved = await save().catch((error: unknown) => {
        if ('requestId' in update && !operation.signal.aborted && current.current?.profile.id === playerId &&
          !(error instanceof RequestError)) return save();
        throw error;
      });
      const session = current.current;
      if (profileSave.current === operation && session?.profile.id === playerId && saved.id === playerId) {
        replace({ ...session, profile: saved });
      }
      return saved;
    } finally {
      if (profileSave.current === operation) {
        profileSave.current = undefined;
        setSavingProfile(false);
      }
    }
  }, [authorized, replace]);

  const reloadProfile = useCallback(async () => {
    const previous = current.current?.profile;
    const saved = await authorized<Profile>('/api/v1/players/me');
    const session = current.current;
    if (session?.profile.id === saved.id && session.profile === previous) replace({ ...session, profile: saved });
  }, [authorized, replace]);

  const accessToken = useCallback(() => current.current?.accessToken, []);
  const refreshAccessToken = useCallback(async () => (await refresh())?.accessToken, [refresh]);

  return { profile, savingProfile, checking, connectionError, restore, authorized, register, login, logout, saveProfile, reloadProfile, accessToken, refreshAccessToken };
}
