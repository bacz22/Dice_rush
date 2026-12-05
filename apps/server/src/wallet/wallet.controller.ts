import { Controller, Get, Headers, Inject } from '@nestjs/common';
import type { PrismaClient } from '@prisma/client';
import { AuthService } from '../account/auth.service';
import { DB, withPlayerLock } from '../database';
import { readWallet } from './wallet.service';

@Controller('api/v1/wallet')
export class WalletController {
  constructor(@Inject(DB) private readonly db: PrismaClient, @Inject(AuthService) private readonly auth: AuthService) {}

  @Get()
  async balance(@Headers('authorization') authorization: string | undefined) {
    const { id } = await this.auth.requirePlayer(authorization);
    return withPlayerLock(this.db, id, (tx) => readWallet(tx, id));
  }

  @Get('transactions')
  async transactions(@Headers('authorization') authorization: string | undefined) {
    const { id } = await this.auth.requirePlayer(authorization);
    return this.db.walletTransaction.findMany({
      where: { playerId: id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true, currency: true, amount: true, balance: true, reason: true, referenceId: true, createdAt: true },
    });
  }
}
