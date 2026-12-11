import { createHash } from 'node:crypto';
import { ConflictException, ForbiddenException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { PROFILE_NAME_CHANGE_COST, PROFILE_XP_PER_LEVEL, type Profile } from '@dice-rush/shared-types';
import { Prisma, type PrismaClient } from '@prisma/client';
import { DB, withPlayerLock } from '../database';
import { lockAdventureContentForRead } from '../adventure/adventure-content-lock';
import { initializeInventory } from '../progression/inventory.service';
import { recordTelemetry } from '../telemetry/telemetry';
import { changeGold } from '../wallet/wallet.service';
import { hashPassword, newToken, normalizeDisplayName, normalizeEmail, tokenHash, validatePassword, verifyPassword } from './credentials';
import { assertProfileFrameOwned, listProfileFrames } from './profile-frames';
import { parseProfileUpdate } from './profile-update';

const accessLifetime = 15 * 60_000;
export const refreshLifetime = 30 * 24 * 60 * 60_000;
const logoutOverlap = 60_000;
const tokenFormat = /^[A-Za-z0-9_-]{43}$/;
const dummyPasswordHash = `scrypt$${'00'.repeat(16)}$${'00'.repeat(32)}`;

const selectPlayerProfile = { displayName: true, xp: true, avatarId: true, frameId: true } satisfies Prisma.PlayerProfileSelect;
const selectProfile = {
  id: true,
  email: true,
  profile: { select: selectPlayerProfile },
} satisfies Prisma.UserSelect;

type AccountRow = Prisma.UserGetPayload<{ select: typeof selectProfile }>;

function publicProfile(user: AccountRow): Profile {
  if (!user.profile) throw new UnauthorizedException('Hồ sơ tài khoản không còn khả dụng.');
  return { id: user.id, email: user.email, ...user.profile, level: Math.floor(user.profile.xp / PROFILE_XP_PER_LEVEL) + 1 };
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
        await lockAdventureContentForRead(tx);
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
    const user = await this.db.user.findUnique({ where: { email }, select: { ...selectProfile, passwordHash: true, bannedAt: true } });
    const verified = await verifyPassword(password, user?.passwordHash ?? dummyPasswordHash);
    if (!user || !verified) throw new UnauthorizedException('Email hoặc mật khẩu không đúng.');
    if (user.bannedAt) throw accountBanned();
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
    const session = await this.db.authSession.findUnique({ where: { refreshHash }, include: { user: { select: { ...selectProfile, bannedAt: true } } } });
    if (!session) throw this.sessionExpired();
    if (session.user.bannedAt) throw accountBanned();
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
      include: { user: { select: { ...selectProfile, bannedAt: true } } },
    });
    if (!session) throw this.sessionExpired();
    if (session.user.bannedAt) throw accountBanned();
    return publicProfile(session.user);
  }

  async updateProfile(authorization: string | undefined, input: unknown): Promise<Profile> {
    const { id, email } = await this.requirePlayer(authorization);
    const update = parseProfileUpdate(input);
    if ('displayName' in update) return this.updateDisplayName(id, email, update.displayName, update.requestId);
    // Frames are never revoked, so an ownership check before the update cannot be invalidated by a race.
    if ('frameId' in update) await assertProfileFrameOwned(this.db, id, update.frameId);

    const profile = await this.db.playerProfile.update({ where: { playerId: id }, data: update, select: selectPlayerProfile });
    return publicProfile({ id, email, profile });
  }

  async listFrames(authorization: string | undefined) {
    const { id } = await this.requirePlayer(authorization);
    return { frames: await listProfileFrames(this.db, id) };
  }

  private updateDisplayName(playerId: string, email: string, displayName: string, requestId: string): Promise<Profile> {
    const fingerprint = createHash('sha256').update(displayName).digest('hex');
    const where = { playerId };
    return withPlayerLock(this.db, playerId, async (tx) => {
      const prior = await tx.playerProfileNameRequest.findUnique({ where: { playerId_requestId: { playerId, requestId } } });
      if (prior && prior.fingerprint !== fingerprint) {
        throw new ConflictException({ code: 'REQUEST_ID_CONFLICT', message: 'Mã yêu cầu đã được dùng cho một tên khác.' });
      }

      let profile = await tx.playerProfile.findUniqueOrThrow({ where, select: selectPlayerProfile });
      if (!prior) {
        if (profile.displayName.normalize('NFC').trim() !== displayName) {
          await changeGold(tx, playerId, -PROFILE_NAME_CHANGE_COST, 'PROFILE_NAME_CHANGE', requestId);
          profile = await tx.playerProfile.update({ where, data: { displayName }, select: selectPlayerProfile });
        }
        await tx.playerProfileNameRequest.create({ data: { playerId, requestId, fingerprint } });
      }
      return publicProfile({ id: playerId, email, profile });
    });
  }

  private sessionExpired() {
    return new UnauthorizedException('Phiên đăng nhập đã hết hạn.');
  }
}

function accountBanned() {
  return new ForbiddenException({ code: 'ACCOUNT_BANNED', message: 'Tài khoản đã bị khóa.' });
}

function readBearer(authorization: string | undefined) {
  return /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(authorization ?? '')?.[1];
}
