import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage, request, RequestError } from '../api';
import type { AuthSession, Profile } from './types';

const auth = '/api/v1/auth';

export function useAccount() {
  const current = useRef<AuthSession | null>(null);
  const refreshInFlight = useRef<Promise<AuthSession | null> | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [checking, setChecking] = useState(true);
  const [connectionError, setConnectionError] = useState('');

  const replace = useCallback((next: AuthSession | null) => {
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

  const saveProfile = useCallback(async (displayName: string) => {
    const saved = await authorized<Profile>('/api/v1/players/me', { method: 'PATCH', body: JSON.stringify({ displayName }) });
    if (current.current?.profile.id === saved.id) replace({ ...current.current, profile: saved });
    return saved;
  }, [authorized, replace]);

  const reloadProfile = useCallback(async () => {
    const saved = await authorized<Profile>('/api/v1/players/me');
    if (current.current?.profile.id === saved.id) replace({ ...current.current, profile: saved });
  }, [authorized, replace]);

  const accessToken = useCallback(() => current.current?.accessToken, []);
  const refreshAccessToken = useCallback(async () => (await refresh())?.accessToken, [refresh]);

  return { profile, checking, connectionError, restore, authorized, register, login, logout, saveProfile, reloadProfile, accessToken, refreshAccessToken };
}
