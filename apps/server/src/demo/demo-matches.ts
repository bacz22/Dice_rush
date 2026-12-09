import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { ConflictException, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { PrismaClient } from '@prisma/client';
import { defaultEquipment } from '../progression/inventory.service';
import { DEMO_RACE_REWARD, raceGold, recentlyRolled } from '../progression/race-gold';
import { changeGold } from '../wallet/wallet.service';
import { createProceduralRaceBoard, demoTurnLimit, proceduralRaceTurnLimit } from '@dice-rush/game-config';
import { advanceMatch, createMatch, executeCommand, getSnapshot } from '@dice-rush/game-rules';
import { parseGameCommand } from '@dice-rush/shared-types';
import type { Board, CommandErrorCode, CosmeticLoadout, GameCommand, GameEventBatch, GameSnapshot, PveMode, RaceLength, RaceTheme } from '@dice-rush/shared-types';

export interface DemoOptions {
  random?: (maxExclusive: number) => number;
  createRandom?: () => NonNullable<DemoOptions['random']>;
  createSeed?: () => number;
  createBoard?: (theme: RaceTheme, course: RaceLength, seed: number) => Board;
  botDelayMs?: number;
  allowPreviewCosmetics?: boolean;
}

export interface DemoCreated {
  token: string;
  snapshot: GameSnapshot;
  cosmetics: CosmeticLoadout;
}

export interface DemoUpdates {
  batches: GameEventBatch[];
  snapshot?: GameSnapshot;
}

type CommandAck =
  | { ok: true; requestId: string; version: number }
  | { ok: false; requestId: string | null; version: number; code: CommandErrorCode };

interface CommandReceipt {
  fingerprint: string;
  ack: Extract<CommandAck, { ok: true }>;
}

interface DemoSession {
  token: string;
  random: NonNullable<DemoOptions['random']>;
  match: ReturnType<typeof createMatch>;
  batches: GameEventBatch[];
  receipts: Map<string, CommandReceipt>;
  timer: NodeJS.Timeout | null;
  lastAccess: number;
  accountId?: string;
  cosmetics: CosmeticLoadout;
  lastManualTurn?: number;
  award?: Promise<{ gold: number }>;
}

const HUMAN_ID = 'player';
const demoBots = {
  solo: [{ id: 'bot', name: 'Bot', isBot: true }],
  chaos: [1, 2, 3].map((number) => ({ id: `bot-${number}`, name: `Bot ${number}`, isBot: true })),
} satisfies Record<PveMode, { id: string; name: string; isBot: boolean }[]>;
const SESSION_LIFETIME_MS = 60 * 60 * 1_000;
const SESSION_LIMIT = 256;
const BATCH_LIMIT = 64;

function commandFingerprint(command: GameCommand): string {
  // parseGameCommand normalizes the accepted fields; order of input keys is not part of the command.
  return JSON.stringify(command);
}

export class DemoMatches {
  private readonly logger = new Logger(DemoMatches.name);
  private readonly sessions = new Map<string, DemoSession>();
  private readonly createRandom: NonNullable<DemoOptions['createRandom']>;
  private readonly createSeed: NonNullable<DemoOptions['createSeed']>;
  private readonly fixtureBoard?: DemoOptions['createBoard'];
  private readonly botDelayMs: number;

  readonly allowPreviewCosmetics: boolean;

  constructor(options: DemoOptions = {}, private readonly db?: PrismaClient) {
    this.allowPreviewCosmetics = options.allowPreviewCosmetics === true;
    this.createRandom = options.createRandom ?? (() => options.random ?? randomInt);
    this.createSeed = options.createSeed ?? (() => randomInt(2 ** 32));
    this.fixtureBoard = options.createBoard;
    this.botDelayMs = options.botDelayMs ?? 650;
  }

  create(course: RaceLength = 'standard', theme: RaceTheme = 'canyon', account?: { id: string; cosmetics: CosmeticLoadout }, mode: PveMode = 'solo'): DemoCreated {
    const now = Date.now();
    for (const [id, session] of this.sessions) {
      if (now - session.lastAccess >= SESSION_LIFETIME_MS) this.delete(id, session);
    }
    if (this.sessions.size >= SESSION_LIMIT) throw new ServiceUnavailableException('Demo capacity reached');

    const matchId = randomUUID();
    const length = mode === 'chaos' ? 'expedition' : course;
    const turnLimit = this.fixtureBoard ? demoTurnLimit(theme, length) : proceduralRaceTurnLimit(length);
    const maxTurns = turnLimit === undefined || mode === 'solo' ? turnLimit : turnLimit * 2;
    const match = createMatch({
      matchId,
      roomId: randomUUID(),
      board: (this.fixtureBoard ?? createProceduralRaceBoard)(theme, length, this.createSeed()),
      ...(maxTurns !== undefined ? { maxTurns } : {}),
      players: [
        { id: HUMAN_ID, name: 'Bạn', isBot: false },
        ...demoBots[mode],
      ],
      now,
    });
    const session: DemoSession = {
      match,
      token: randomBytes(32).toString('base64url'),
      random: this.createRandom(),
      batches: [],
      receipts: new Map(),
      timer: null,
      lastAccess: now,
      accountId: account?.id,
      cosmetics: account?.cosmetics ?? defaultEquipment,
    };
    this.sessions.set(matchId, session);
    this.schedule(session);
    return { token: session.token, snapshot: this.present(session), cosmetics: session.cosmetics };
  }

  snapshot(matchId: string, token: string | undefined): GameSnapshot {
    return this.present(this.requireSession(matchId, token));
  }

  updates(matchId: string, token: string | undefined, afterVersion: number): DemoUpdates {
    const session = this.requireSession(matchId, token);
    const snapshot = this.present(session);
    const firstVersion = session.batches[0]?.version ?? snapshot.version + 1;
    if (afterVersion < firstVersion - 1 || afterVersion > snapshot.version) return { batches: [], snapshot };
    return { batches: session.batches.filter(({ version }) => version > afterVersion) };
  }

  command(matchId: string, token: string | undefined, body: unknown): CommandAck {
    const now = Date.now();
    const session = this.requireSession(matchId, token);
    const snapshot = this.present(session);
    const parsed = parseGameCommand(body);
    if (!parsed.ok) return { ok: false, requestId: parsed.requestId, code: parsed.code, version: snapshot.version };

    const { command } = parsed;
    const { requestId } = command;
    const reject = (code: CommandErrorCode): CommandAck =>
      ({ ok: false, requestId, version: snapshot.version, code });
    if (command.roomId !== snapshot.roomId || command.matchId !== matchId) return reject('FORBIDDEN');

    // This demo has one externally authorized actor for each match.
    const fingerprint = commandFingerprint(command);
    const receipt = session.receipts.get(requestId);
    if (receipt) return receipt.fingerprint === fingerprint ? receipt.ack : reject('REQUEST_ID_CONFLICT');

    const result = executeCommand(session.match, HUMAN_ID, command, now, session.random);
    if (!result.ok) return reject(result.code);
    if (command.type === 'ROLL_DICE') session.lastManualTurn = command.turnNumber;
    this.publish(session, result.batches);
    const ack = { ok: true, requestId, version: getSnapshot(session.match).version } as const;
    session.receipts.set(requestId, { fingerprint, ack });
    this.schedule(session);
    return ack;
  }

  private present(session: DemoSession): GameSnapshot {
    const snapshot = getSnapshot(session.match);
    return { ...snapshot, cosmeticsByPlayer: Object.fromEntries(snapshot.state.players.map(({ id, isBot }) =>
      [id, isBot ? defaultEquipment : session.cosmetics])) };
  }

  async reward(matchId: string, accountId: string): Promise<{ gold: number }> {
    const session = this.sessions.get(matchId);
    if (session?.accountId === accountId) return this.settle(session);
    // Paid receipts remain available even after the in-memory race expires.
    const existing = await this.db?.walletTransaction.findUnique({
      where: { playerId_currency_reason_referenceId: { playerId: accountId, currency: 'GOLD', reason: DEMO_RACE_REWARD, referenceId: matchId } },
      select: { amount: true },
    });
    if (!existing) throw new NotFoundException('Không tìm thấy phần thưởng.');
    return { gold: existing.amount };
  }

  private async settle(session: DemoSession): Promise<{ gold: number }> {
    const { state, matchId } = getSnapshot(session.match);
    if (state.phase !== 'FINISHED') throw new ConflictException({ code: 'MATCH_IN_PROGRESS' });
    const player = state.players.find(({ id }) => id === HUMAN_ID);
    const gold = raceGold('demo', state.result?.winnerId === HUMAN_ID, player?.runCoins ?? 0,
      recentlyRolled(session.lastManualTurn, state.turnNumber, state.players.length));
    if (!gold) return { gold };
    const accountId = session.accountId;
    const db = this.db;
    if (!accountId || !db) throw new NotFoundException('Không tìm thấy phần thưởng.');
    session.award ??= db.$transaction((tx) => changeGold(tx, accountId, gold, DEMO_RACE_REWARD, matchId))
      .then(() => ({ gold }))
      .catch((error: unknown) => { session.award = undefined; throw error; });
    return session.award;
  }

  onModuleDestroy(): void {
    for (const [id, session] of this.sessions) this.delete(id, session);
  }

  private requireSession(matchId: string, token: string | undefined): DemoSession {
    const session = this.sessions.get(matchId);
    if (!session || !token || token !== session.token) throw new NotFoundException('Demo match not found');
    const now = Date.now();
    if (now - session.lastAccess >= SESSION_LIFETIME_MS) {
      this.delete(matchId, session);
      throw new NotFoundException('Demo match expired');
    }
    session.lastAccess = now;
    return session;
  }

  private delete(id: string, session: DemoSession): void {
    if (session.timer) clearTimeout(session.timer);
    this.sessions.delete(id);
  }

  private publish(session: DemoSession, batches: GameEventBatch[]): void {
    session.batches.push(...batches);
    if (session.batches.length > BATCH_LIMIT) session.batches.splice(0, session.batches.length - BATCH_LIMIT);
  }

  private schedule(session: DemoSession): void {
    if (session.timer) clearTimeout(session.timer);
    session.timer = null;
    const { state } = getSnapshot(session.match);
    if (state.deadlineAt === null) {
      if (state.phase === 'FINISHED' && session.accountId) {
        void this.settle(session).catch(() => this.logger.warn('Demo race gold could not be settled; the result can be retried.'));
      }
      return;
    }
    const current = state.players.find(({ id }) => id === state.currentPlayerId);
    const untilDeadline = Math.max(0, state.deadlineAt - Date.now());
    const delay = current?.isBot ? Math.min(untilDeadline, this.botDelayMs) : untilDeadline;
    const timer = setTimeout(() => {
      if (session.timer !== timer) return;
      session.timer = null;
      this.publish(session, advanceMatch(session.match, Date.now(), session.random));
      this.schedule(session);
    }, delay);
    session.timer = timer;
    timer.unref();
  }
}
