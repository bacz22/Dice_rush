import { describe, expect, it } from 'vitest';
import { parseGameCommand } from '../src/index';

const roll = {
  protocolVersion: 1, roomId: 'room-1', matchId: 'match-1', requestId: '2983d27f-495c-4e15-b360-9032c6ee7c83',
  type: 'ROLL_DICE', diceType: 'DOUBLE', expectedVersion: 17, turnNumber: 4,
};

describe('demo command envelope', () => {
  it('accepts a valid roll and its server-facing fields', () => {
    expect(parseGameCommand(roll)).toEqual({ ok: true, command: roll });
  });

  it('rejects an injected die face or actor field', () => {
    for (const untrusted of [{ actorId: 'bot' }, { result: 12 }]) {
      expect(parseGameCommand({ ...roll, ...untrusted })).toMatchObject({ ok: false, code: 'INVALID_PAYLOAD' });
    }
  });

  it('requires the current selection identifier when choosing a path', () => {
    const { diceType: _diceType, ...envelope } = roll;
    const command = { ...envelope, type: 'CHOOSE_PATH', pathId: 'route', selectionId: 'selection' };
    expect(parseGameCommand(command)).toEqual({ ok: true, command });
    expect(parseGameCommand({ ...command, selectionId: '' })).toMatchObject({ ok: false, code: 'INVALID_PAYLOAD' });
  });

  it('returns distinct rejection for unsupported protocol or command', () => {
    expect(parseGameCommand({ ...roll, protocolVersion: 2 })).toMatchObject({ ok: false, code: 'UNSUPPORTED_PROTOCOL' });
    expect(parseGameCommand({ ...roll, type: 'USE_SKILL' })).toMatchObject({ ok: false, code: 'UNSUPPORTED_COMMAND' });
  });
});
