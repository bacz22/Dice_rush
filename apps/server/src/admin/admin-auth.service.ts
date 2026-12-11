import {
  HttpException, HttpStatus, Inject, Injectable, Logger, NotFoundException, UnauthorizedException, type OnModuleInit,
} from '@nestjs/common';
import type { Prisma, PrismaClient } from '@prisma/client';
import { DB } from '../database';
import { newToken, tokenHash, verifyPassword } from '../account/credentials';
import type { AdminAuditAction } from './admin-input';

export const ADMIN_SESSION_LIFETIME = 8 * 60 * 60_000;
export const LOGIN_WINDOW_MS = 15 * 60_000;
export const LOGIN_MAX_FAILURES = 5;
const HASH_FORMAT = /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{64}$/;
const TOKEN_FORMAT = /^Bearer ([A-Za-z0-9_-]{43})$/i;
const DUMMY_HASH = `scrypt$${'00'.repeat(16)}$${'00'.repeat(32)}`;

type Tx = Prisma.TransactionClient;
export type AdminConfig = { email: string; passwordHash: string };
export type AuditEntry = {
  action: AdminAuditAction; targetType?: string; targetId?: string; note?: string; data?: Prisma.InputJsonValue; ip?: string | null;
};

/** Reads the admin account from the environment. Missing or malformed values disable the admin console. */
export function readAdminConfig(env: NodeJS.ProcessEnv = process.env): AdminConfig | null {
  const email = env.ADMIN_EMAIL?.trim().toLowerCase();
  const passwordHash = env.ADMIN_PASSWORD_HASH?.trim();
  if (!email || !passwordHash || !HASH_FORMAT.test(passwordHash)) return null;
  return { email, passwordHash };
}

export function recordAudit(tx: Tx | PrismaClient, entry: AuditEntry) {
  return tx.adminAuditLog.create({ data: {
    action: entry.action, targetType: entry.targetType ?? null, targetId: entry.targetId ?? null,
    note: entry.note ?? null, data: entry.data, ip: entry.ip ?? null,
  } });
}

/**
 * In-memory failed-login limiter per IP (single server instance, Q5).
 * A login attempt reserves one failure synchronously before the slow password check and refunds it on success, so
 * parallel requests cannot all pass the limit check before any failure is recorded.
 */
export class LoginLimiter {
  private readonly failures = new Map<string, number[]>();
  private readonly announced = new Map<string, number>();

  constructor(private readonly windowMs = LOGIN_WINDOW_MS, private readonly maxFailures = LOGIN_MAX_FAILURES) {}

  private recent(ip: string, now: number) {
    const list = (this.failures.get(ip) ?? []).filter((at) => at > now - this.windowMs);
    if (list.length) this.failures.set(ip, list);
    else this.failures.delete(ip);
    return list;
  }

  /** Time (ms epoch) when the lock ends, or null when the IP may try. */
  lockedUntil(ip: string, now: number): number | null {
    const list = this.recent(ip, now);
    return list.length >= this.maxFailures ? list[0] + this.windowMs : null;
  }

  fail(ip: string, now: number) {
    const list = this.recent(ip, now);
    list.push(now);
    this.failures.set(ip, list);
  }

  /** Atomically checks the lock and, when open, records a provisional failure. Returns the lock end or null. */
  reserve(ip: string, now: number): number | null {
    const locked = this.lockedUntil(ip, now);
    if (locked === null) this.fail(ip, now);
    return locked;
  }

  /** Removes a provisional failure recorded by `reserve` at `at` (successful login). */
  refund(ip: string, at: number) {
    const list = this.failures.get(ip);
    const index = list?.lastIndexOf(at) ?? -1;
    if (!list || index < 0) return;
    list.splice(index, 1);
    if (!list.length) this.failures.delete(ip);
  }

  /** True only for the first blocked attempt of a given lock window, so a locked IP cannot flood the audit log. */
  firstBlock(ip: string, lockedUntil: number) {
    if (this.announced.get(ip) === lockedUntil) return false;
    this.announced.set(ip, lockedUntil);
    return true;
  }
}

/** Audit-safe form of a submitted login email: never the raw input, only a masked address. */
export function maskEmail(email: string): string | null {
  const at = email.lastIndexOf('@');
  if (at < 1 || at === email.length - 1) return null;
  return `${email.slice(0, Math.min(2, at))}***@${email.slice(at + 1)}`;
}

@Injectable()
export class AdminAuthService implements OnModuleInit {
  private readonly logger = new Logger(AdminAuthService.name);
  readonly limiter = new LoginLimiter();

  constructor(@Inject(DB) private readonly db: PrismaClient) {}

  onModuleInit() {
    if (!readAdminConfig()) this.logger.warn('Admin console disabled: ADMIN_EMAIL or ADMIN_PASSWORD_HASH is missing or invalid.');
  }

  requireEnabled(): AdminConfig {
    const config = readAdminConfig();
    if (!config) throw new NotFoundException({ code: 'ADMIN_DISABLED', message: 'Không tìm thấy.' });
    return config;
  }

  async login(input: unknown, ip: string | null) {
    const config = this.requireEnabled();
    const at = Date.now();
    const source = ip ?? 'unknown';
    const value = input && typeof input === 'object' ? input as Record<string, unknown> : {};
    const email = typeof value.email === 'string' ? value.email.trim().toLowerCase().slice(0, 254) : '';
    const password = typeof value.password === 'string' && value.password.length <= 256 ? value.password : '';

    const lockedUntil = this.limiter.reserve(source, at);
    const emailMatches = email === config.email;
    const attempted = { emailMatches, email: maskEmail(email) };
    if (lockedUntil !== null) {
      if (this.limiter.firstBlock(source, lockedUntil)) {
        await recordAudit(this.db, { action: 'ADMIN_LOGIN_FAILED', ip, data: { reason: 'LOCKED', ...attempted,
          lockedUntil: new Date(lockedUntil).toISOString() } });
      }
      throw new HttpException({ code: 'ADMIN_LOGIN_LOCKED', message: 'Đăng nhập tạm khóa. Hãy thử lại sau.',
        retryAt: new Date(lockedUntil).toISOString() }, HttpStatus.TOO_MANY_REQUESTS);
    }
    // Always run scrypt so a wrong email costs the same time as a wrong password.
    const verified = await verifyPassword(password, emailMatches ? config.passwordHash : DUMMY_HASH);
    if (!verified || !emailMatches || !password) {
      await recordAudit(this.db, { action: 'ADMIN_LOGIN_FAILED', ip, data: { reason: 'INVALID_CREDENTIALS', ...attempted } });
      throw new UnauthorizedException({ code: 'ADMIN_INVALID_CREDENTIALS', message: 'Email hoặc mật khẩu không đúng.' });
    }
    this.limiter.refund(source, at);
    const token = newToken();
    const expiresAt = new Date(at + ADMIN_SESSION_LIFETIME);
    await this.db.$transaction(async (tx) => {
      const session = await tx.adminSession.create({ data: { tokenHash: tokenHash(token), expiresAt, ip }, select: { id: true } });
      await recordAudit(tx, { action: 'ADMIN_LOGIN', ip, targetType: 'ADMIN_SESSION', targetId: session.id });
    });
    return { token, expiresAt: expiresAt.toISOString() };
  }

  async requireAdmin(authorization: string | undefined) {
    const config = this.requireEnabled();
    const token = TOKEN_FORMAT.exec(authorization ?? '')?.[1];
    if (!token) throw this.unauthorized();
    const session = await this.db.adminSession.findUnique({ where: { tokenHash: tokenHash(token) },
      select: { id: true, expiresAt: true, revokedAt: true } });
    if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now()) throw this.unauthorized();
    return { sessionId: session.id, email: config.email, expiresAt: session.expiresAt.toISOString() };
  }

  async logout(authorization: string | undefined) {
    const { sessionId } = await this.requireAdmin(authorization);
    await this.db.adminSession.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  private unauthorized() {
    return new UnauthorizedException({ code: 'ADMIN_UNAUTHORIZED', message: 'Phiên quản trị không hợp lệ hoặc đã hết hạn.' });
  }
}
