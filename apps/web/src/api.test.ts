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

it('describes a locked Adventure stage without assuming the previous stage is required', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ code: 'STAGE_LOCKED' }, { status: 403 }));
  await expect(request('/api/v1/adventure/stages/stage-2/start', { method: 'POST' })).rejects.toMatchObject({
    status: 403, code: 'STAGE_LOCKED', message: 'Bạn chưa đủ điều kiện để mở chặng này.',
  });
});
