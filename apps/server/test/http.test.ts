import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';

describe('demo HTTP API', () => {
  let app: INestApplication;
  let base: string;

  beforeAll(async () => {
    let seed = 1;
    app = await NestFactory.create(AppModule.withDemo({ createSeed: () => seed++ }), { logger: false });
    await app.listen(0, '127.0.0.1');
    base = await app.getUrl();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('exposes liveness independent of infrastructure', async () => {
    const response = await fetch(`${base}/api/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it('creates visibly and topologically different new rounds and keeps each round stable', async () => {
    const create = () => fetch(base + '/api/demo/matches', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ course: 'standard', theme: 'ember' }),
    });
    const firstResponse = await create(), secondResponse = await create();
    expect(firstResponse.status).toBe(201);
    expect(secondResponse.status).toBe(201);
    const first = await firstResponse.json(), second = await secondResponse.json();
    // Guest play never equips a paid theme supplied by the browser.
    expect(first.snapshot.board).toMatchObject({ id: 'forest-standard', version: 2, seed: 1 });
    expect(second.snapshot.board).toMatchObject({ id: 'forest-standard', version: 2, seed: 2 });
    expect(first.snapshot.board.nodes.map(({ x, y }: { x: number; y: number }) => [x, y]))
      .not.toEqual(second.snapshot.board.nodes.map(({ x, y }: { x: number; y: number }) => [x, y]));
    expect(first.snapshot.board.edges).not.toEqual(second.snapshot.board.edges);
    const restored = await fetch(base + '/api/demo/matches/' + first.snapshot.matchId, {
      headers: { Authorization: 'Bearer ' + first.token },
    });
    expect((await restored.json()).board).toEqual(first.snapshot.board);
  });

  it('starts a private demo and returns published batches for well-formed commands', async () => {
    const created = await fetch(`${base}/api/demo/matches`, { method: 'POST' });
    expect(created.status).toBe(201);
    const { token, snapshot } = await created.json();
    expect(snapshot.state.players.map(({ isBot }: { isBot: boolean }) => isBot)).toEqual([false, true]);
    const path = `${base}/api/demo/matches/${snapshot.matchId}`;
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    expect((await fetch(path)).status).toBe(404);
    const malformed = await fetch(`${path}/commands`, { method: 'POST', headers, body: '{}' });
    expect(await malformed.json()).toMatchObject({ ok: false, code: 'INVALID_PAYLOAD' });
    const response = await fetch(`${path}/commands`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        protocolVersion: 1,
        roomId: snapshot.roomId,
        matchId: snapshot.matchId,
        requestId: '2983d27f-495c-4e15-b360-9032c6ee7c83',
        turnNumber: snapshot.state.turnNumber,
        expectedVersion: snapshot.version,
        type: 'ROLL_DICE',
        diceType: 'NORMAL',
      }),
    });
    expect(await response.json()).toMatchObject({ ok: true, version: snapshot.version + 1 });
    const updates = await fetch(`${path}/updates?afterVersion=${snapshot.version}`, { headers });
    expect(await updates.json()).toMatchObject({
      batches: [{ version: snapshot.version + 1, events: expect.any(Array) }],
    });
  });

  it('validates the PvE mode and defaults a chaos match to the expedition', async () => {
    const create = (body: object) => fetch(`${base}/api/demo/matches`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    expect((await create({ mode: 'unknown' })).status).toBe(400);
    expect((await create({ mode: 'chaos', course: 'standard' })).status).toBe(400);
    const response = await create({ mode: 'chaos' });
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      snapshot: { board: { id: 'forest-expedition' }, state: { players: [
        { id: 'player', isBot: false }, { id: 'bot-1', isBot: true }, { id: 'bot-2', isBot: true }, { id: 'bot-3', isBot: true },
      ] } },
    });
    const legacy = await create({ course: 'expedition' });
    expect(legacy.status).toBe(201);
    expect(await legacy.json()).toMatchObject({
      snapshot: { board: { id: 'forest-expedition' }, state: { players: [{ id: 'player', isBot: false }, { id: 'bot', isBot: true }] } },
    });
  });
});
