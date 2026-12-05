import { ConflictException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { Prisma, type PrismaClient } from '@prisma/client';
import { DB } from '../database';
import { initializeInventory } from '../progression/inventory.service';
import { recordTelemetry } from '../telemetry/telemetry';
import { hashPassword, newToken, normalizeDisplayName, normalizeEmail, tokenHash, validatePassword, verifyPassword } from './credentials';

const accessLifetime = 15 * 60_000;
export const refreshLifetime = 30 * 24 * 60 * 60_000;
const logoutOverlap = 60_000;
const tokenFormat = /^[A-Za-z0-9_-]{43}$/;
const dummyPasswordHash = `scrypt$${'00'.repeat(16)}$${'00'.repeat(32)}`;

const selectProfile = {
  id: true,
  email: true,
  profile: { select: { displayName: true, xp: true } },
} satisfies Prisma.UserSelect;

type AccountRow = Prisma.UserGetPayload<{ select: typeof selectProfile }>;
export type Profile = { id: string; email: string; displayName: string; xp: number; level: number };

function publicProfile(user: AccountRow): Profile {
  if (!user.profile) throw new UnauthorizedException('Hồ sơ tài khoản không còn khả dụng.');
  const { displayName, xp } = user.profile;
  return { id: user.id, email: user.email, displayName, xp, level: Math.floor(xp / 100) + 1 };
}

function createTokens(at: Date) {
  const accessToken = newToken();
  const refreshToken = newToken();
  return {
    accessToken, refreshToken,
    data: {
      accessHash: tokenHash(accessToken), refreshHash: tokenHash(refreshToken),
      accessExpiresAt: new Date(at.getTime() + accessLifetime),
      refreshExpiresAt: new Date(at.getTime() + refreshLifetime),
    },
  };
}

@Injectable()
export class AuthService {
  constructor(@Inject(DB) private readonly db: PrismaClient) {}

  async register(input: { email?: unknown; password?: unknown; displayName?: unknown } | null | undefined) {
    const email = normalizeEmail(input?.email);
    const displayName = normalizeDisplayName(input?.displayName);
    const passwordHash = await hashPassword(validatePassword(input?.password));
    try {
      const user = await this.db.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: { email, passwordHash, profile: { create: { displayName } } }, select: selectProfile,
        });
        await initializeInventory(tx, user.id);
        await recordTelemetry(tx, { name: 'USER_REGISTERED', playerId: user.id });
        return user;
      });
      return { profile: publicProfile(user) };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({ code: 'EMAIL_TAKEN', message: 'Email này đã được đăng ký.' });
      }
      throw error;
    }
  }

  async login(input: { email?: unknown; password?: unknown } | null | undefined) {
    const email = normalizeEmail(input?.email);
    const password = validatePassword(input?.password);
    const user = await this.db.user.findUnique({ where: { email }, select: { ...selectProfile, passwordHash: true } });
    const verified = await verifyPassword(password, user?.passwordHash ?? dummyPasswordHash);
    if (!user || !verified) throw new UnauthorizedException('Email hoặc mật khẩu không đúng.');
    const profile = publicProfile(user);
    const { accessToken, refreshToken, data } = createTokens(new Date());
    await this.db.$transaction(async (tx) => {
      const session = await tx.authSession.create({ data: { playerId: user.id, ...data }, select: { id: true } });
      await recordTelemetry(tx, { name: 'USER_LOGIN', playerId: user.id, occurrenceId: session.id });
    });
    return { accessToken, refreshToken, profile };
  }

  async refresh(oldToken: string | undefined) {
    if (!oldToken || !tokenFormat.test(oldToken)) throw this.sessionExpired();
    const now = new Date();
    const refreshHash = tokenHash(oldToken);
    const session = await this.db.authSession.findUnique({ where: { refreshHash }, include: { user: { select: selectProfile } } });
    if (!session) throw this.sessionExpired();
    const profile = publicProfile(session.user);
    const { accessToken, refreshToken, data } = createTokens(now);
    const swapped = await this.db.authSession.updateMany({
      where: { id: session.id, refreshHash, revokedAt: null, refreshExpiresAt: { gt: now } },
      data: {
        ...data,
        previousRefreshHash: refreshHash,
        previousAccessHash: session.accessHash,
        previousLogoutExpiresAt: new Date(now.getTime() + logoutOverlap),
      },
    });
    if (!swapped.count) throw this.sessionExpired();
    return { accessToken, refreshToken, profile };
  }

  async logout(refreshToken: string | undefined, authorization: string | undefined) {
    const accessToken = readBearer(authorization);
    const refreshHash = refreshToken && tokenFormat.test(refreshToken) ? tokenHash(refreshToken) : undefined;
    const accessHash = accessToken ? tokenHash(accessToken) : undefined;
    if (!refreshHash && !accessHash) return;

    const now = new Date();
    const alternatives: Prisma.AuthSessionWhereInput[] = [];
    // Immediately superseded hashes can only revoke a session. This handles
    // logout requests sent before a concurrent refresh response arrives.
    if (refreshHash) alternatives.push({ refreshHash }, { previousRefreshHash: refreshHash, previousLogoutExpiresAt: { gt: now } });
    if (accessHash) alternatives.push({ accessHash }, { previousAccessHash: accessHash, previousLogoutExpiresAt: { gt: now } });
    await this.db.authSession.updateMany({ where: { revokedAt: null, OR: alternatives }, data: { revokedAt: now } });
  }

  async requirePlayer(authorization: string | undefined): Promise<Profile> {
    const token = readBearer(authorization);
    if (!token) throw this.sessionExpired();
    const session = await this.db.authSession.findUnique({
      where: { accessHash: tokenHash(token), revokedAt: null, accessExpiresAt: { gt: new Date() } },
      include: { user: { select: selectProfile } },
    });
    if (!session) throw this.sessionExpired();
    return publicProfile(session.user);
  }

  async updateProfile(authorization: string | undefined, input: { displayName?: unknown } | null | undefined) {
    const profile = await this.requirePlayer(authorization);
    const displayName = normalizeDisplayName(input?.displayName);
    const updated = await this.db.playerProfile.update({ where: { playerId: profile.id }, data: { displayName } });
    return { ...profile, displayName: updated.displayName, xp: updated.xp, level: Math.floor(updated.xp / 100) + 1 };
  }

  private sessionExpired() {
    return new UnauthorizedException('Phiên đăng nhập đã hết hạn.');
  }
}

function readBearer(authorization: string | undefined) {
  return /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(authorization ?? '')?.[1];
}
