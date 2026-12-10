import { BadRequestException, Body, Controller, Get, Header, Headers, HttpCode, Inject, Param, Patch, Post, Query } from '@nestjs/common';
import { AuthService } from '../account/auth.service';
import { InventoryService } from './inventory.service';
import { ProgressionService } from './progression.service';

@Controller('api/v1')
export class ProgressionController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(ProgressionService) private readonly progression: ProgressionService,
    @Inject(InventoryService) private readonly inventory: InventoryService,
  ) {}

  @Get('quests')
  @Header('Cache-Control', 'no-store')
  async quests(@Headers('authorization') authorization: string | undefined, @Query('period') period?: unknown) {
    const player = await this.auth.requirePlayer(authorization);
    if (period !== undefined && period !== 'daily' && period !== 'weekly') throw new BadRequestException('Kỳ nhiệm vụ không hợp lệ.');
    return this.progression.listQuests(player.id, new Date(), period);
  }

  @Post('quests/:id/claim')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async claim(@Headers('authorization') authorization: string | undefined, @Param('id') questId: string, @Body() body: { periodId?: unknown } | null) {
    const player = await this.auth.requirePlayer(authorization);
    return this.progression.claim(player.id, questId, body?.periodId);
  }

  @Get('achievements')
  @Header('Cache-Control', 'no-store')
  async achievements(@Headers('authorization') authorization: string | undefined) {
    const player = await this.auth.requirePlayer(authorization);
    return this.progression.listAchievements(player.id);
  }

  @Get('inventory')
  @Header('Cache-Control', 'no-store')
  async listInventory(@Headers('authorization') authorization: string | undefined) {
    const player = await this.auth.requirePlayer(authorization);
    return this.inventory.list(player.id);
  }

  @Patch('inventory/equip')
  @Header('Cache-Control', 'no-store')
  async equip(@Headers('authorization') authorization: string | undefined, @Body() input: Parameters<InventoryService['equip']>[1]) {
    const player = await this.auth.requirePlayer(authorization);
    return this.inventory.equip(player.id, input);
  }
}
