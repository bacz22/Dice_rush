import { BadRequestException, Body, Controller, Get, Header, Headers, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { AuthService } from '../account/auth.service';
import { DB } from '../database';
import type { PrismaClient } from '@prisma/client';
import { equipmentTheme, InventoryService } from '../progression/inventory.service';
import { raceThemes } from '@dice-rush/shared-types';
import { DemoMatches } from './demo-matches';

function capability(authorization: string | undefined): string | undefined {
  return authorization?.match(/^Bearer ([A-Za-z0-9_-]+)$/i)?.[1];
}

@Controller('api/demo/matches')
export class DemoController {
  constructor(@Inject(DemoMatches) private readonly matches: DemoMatches,
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(InventoryService) private readonly inventory: InventoryService,
    @Inject(DB) private readonly db: PrismaClient) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  async create(@Body() body?: { course?: unknown; theme?: unknown; mode?: unknown }, @Headers('authorization') authorization?: string) {
    if (body?.course !== undefined && body.course !== 'standard' && body.course !== 'expedition') {
      throw new BadRequestException('Unknown demo course');
    }
    const mode = body?.mode;
    if (mode !== undefined && mode !== 'solo' && mode !== 'chaos') throw new BadRequestException('Unknown demo mode');
    if (mode === 'chaos' && body?.course === 'standard') throw new BadRequestException('Chaos uses the expedition course');
    const theme = raceThemes.find((id) => id === body?.theme);
    if (body?.theme !== undefined && !theme) throw new BadRequestException('Unknown demo map');
    if (authorization !== undefined) {
      const player = await this.auth.requirePlayer(authorization);
      const cosmetics = await this.inventory.getEquipped(this.db, player.id);
      return this.matches.create(body?.course, equipmentTheme(cosmetics.board), { id: player.id, cosmetics }, mode);
    }
    return this.matches.create(body?.course, this.matches.allowPreviewCosmetics ? theme : 'forest', undefined, mode);
  }

  @Post(':matchId/reward')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async reward(@Param('matchId') id: string, @Headers('authorization') authorization?: string) {
    return this.matches.reward(id, (await this.auth.requirePlayer(authorization)).id);
  }

  @Get(':matchId')
  @Header('Cache-Control', 'no-store')
  snapshot(@Param('matchId') id: string, @Headers('authorization') authorization: string | undefined) {
    return this.matches.snapshot(id, capability(authorization));
  }

  @Get(':matchId/updates')
  @Header('Cache-Control', 'no-store')
  updates(
    @Param('matchId') id: string,
    @Headers('authorization') authorization: string | undefined,
    @Query('afterVersion') input: string | undefined,
  ) {
    const version = typeof input === 'string' && /^\d+$/.test(input) ? Number(input) : NaN;
    if (!Number.isSafeInteger(version)) throw new BadRequestException('afterVersion must be a non-negative integer');
    return this.matches.updates(id, capability(authorization), version);
  }

  @Post(':matchId/commands')
  @HttpCode(200)
  command(
    @Param('matchId') id: string,
    @Headers('authorization') authorization: string | undefined,
    @Body() body: unknown,
  ) {
    return this.matches.command(id, capability(authorization), body);
  }
}
