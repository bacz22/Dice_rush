import { BadRequestException, Body, ConflictException, Controller, Get, Header, Headers, HttpCode, Inject, NotFoundException, Post } from '@nestjs/common';
import type { PrismaClient } from '@prisma/client';
import { AuthService } from '../account/auth.service';
import { DB, withPlayerLock } from '../database';
import { reconcileAchievements } from '../progression/achievements';
import { shopCosmetics } from '../progression/inventory.service';
import { changeGold } from '../wallet/wallet.service';
import { applyShopAction, parseShopRequest, readShopHub, requestIdPattern } from './shop-hub';

const shopReason = 'SHOP_PURCHASE:';

@Controller('api/v1/shop')
export class ShopController {
  constructor(@Inject(DB) private readonly db: PrismaClient, @Inject(AuthService) private readonly auth: AuthService) {}

  @Get()
  async catalog(@Headers('authorization') authorization?: string) {
    const { id: playerId } = await this.auth.requirePlayer(authorization);
    const owned = await this.db.playerCosmetic.findMany({ where: { playerId }, select: { cosmeticId: true } });
    const ids = new Set(owned.map((row) => row.cosmeticId));
    return { currency: 'GOLD', items: shopCosmetics.map((item) => ({ ...item, owned: ids.has(item.id) })) };
  }

  @Get('hub')
  @Header('Cache-Control', 'no-store')
  async hub(@Headers('authorization') authorization?: string) {
    const { id } = await this.auth.requirePlayer(authorization);
    return withPlayerLock(this.db, id, (tx) => readShopHub(tx, id));
  }

  @Post('actions')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async actions(@Headers('authorization') authorization: string | undefined, @Body() body: unknown) {
    const { id } = await this.auth.requirePlayer(authorization);
    const request = parseShopRequest(body);
    return withPlayerLock(this.db, id, (tx) => applyShopAction(tx, id, request));
  }

  @Post('purchase')
  @HttpCode(200)
  async purchase(@Headers('authorization') authorization: string | undefined, @Body() body: unknown) {
    const { id: playerId } = await this.auth.requirePlayer(authorization);
    if (!body || typeof body !== 'object' || !('requestId' in body) || typeof body.requestId !== 'string' ||
      !requestIdPattern.test(body.requestId) || !('itemId' in body) || typeof body.itemId !== 'string' ||
      !('expectedPrice' in body) || typeof body.expectedPrice !== 'number' || !Number.isSafeInteger(body.expectedPrice)) {
      throw new BadRequestException({ code: 'INVALID_PURCHASE' });
    }
    const { requestId, itemId, expectedPrice } = body;
    return withPlayerLock(this.db, playerId, async (tx) => {
      const reason = shopReason + itemId;
      const receipt = await tx.walletTransaction.findFirst({ where: { playerId, currency: 'GOLD', referenceId: requestId, reason: { startsWith: shopReason } } });
      if (receipt) {
        if (receipt.reason !== reason || receipt.amount !== -expectedPrice) throw new ConflictException({ code: 'REQUEST_ID_CONFLICT' });
        return { itemId, price: -receipt.amount, gold: receipt.balance };
      }
      const item = shopCosmetics.find((entry) => entry.id === itemId);
      if (!item) throw new NotFoundException({ code: 'COSMETIC_NOT_FOR_SALE' });
      if (item.price !== expectedPrice) throw new ConflictException({ code: 'PRICE_CHANGED', price: item.price });
      const existing = await tx.playerCosmetic.findUnique({ where: { playerId_cosmeticId: { playerId, cosmeticId: itemId } } });
      if (existing) throw new ConflictException({ code: 'COSMETIC_ALREADY_OWNED' });
      const now = new Date();
      const gold = await changeGold(tx, playerId, -item.price, reason, requestId, now);
      await tx.playerCosmetic.create({ data: { playerId, cosmeticId: itemId } });
      await reconcileAchievements(tx, playerId, now);
      // Gold on this receipt is the debit's balance, including when the receipt is replayed.
      return { itemId, price: item.price, gold };
    });
  }
}
