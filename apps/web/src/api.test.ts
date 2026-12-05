import { afterEach, describe, expect, it, vi } from 'vitest';
import { request } from './api';
import { isCommandAck } from './match';

afterEach(() => vi.unstubAllGlobals());

describe('authoritative ACK responses', () => {
  it('rejects an unreadable successful response so the action remains retryable', async () => {
    vi.stubGlobal('fetch', async () => new Response('{', { status: 200 }));
    await expect(request('/commands', { method: 'POST' })).rejects.toThrow();
  });

  it('requires a boolean acknowledgement and a positive version', () => {
    expect(isCommandAck({ ok: true, version: 7 })).toBe(true);
    expect(isCommandAck({ ok: false, version: 7, code: 'STALE_STATE' })).toBe(true);
    expect(isCommandAck({ ok: true })).toBe(false);
    expect(isCommandAck({ ok: true, version: '7' })).toBe(false);
    expect(isCommandAck(undefined)).toBe(false);
  });
});
