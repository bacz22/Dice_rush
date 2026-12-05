import { BadRequestException, Body, Controller, Get, Header, Headers, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { AuthService } from '../account/auth.service';
import { AdventureService } from './adventure.service';

@Controller('api/v1/adventure')
export class AdventureController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(AdventureService) private readonly adventure: AdventureService,
  ) {}

  @Get('worlds')
  @Header('Cache-Control', 'no-store')
  async worlds(@Headers('authorization') authorization?: string) {
    return this.adventure.worlds(await this.auth.requirePlayer(authorization));
  }

  @Get('stages/:id')
  @Header('Cache-Control', 'no-store')
  async stage(@Param('id') id: string, @Headers('authorization') authorization?: string) {
    return this.adventure.stage(await this.auth.requirePlayer(authorization), id);
  }

  @Post('stages/:id/start')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async start(@Param('id') id: string, @Body() body: unknown, @Headers('authorization') authorization?: string) {
    return this.adventure.start(await this.auth.requirePlayer(authorization), id, body);
  }

  @Get('matches/active')
  @Header('Cache-Control', 'no-store')
  @Header('Content-Type', 'application/json')
  async active(@Headers('authorization') authorization?: string) {
    const result = await this.adventure.active(await this.auth.requirePlayer(authorization));
    // Nest turns a top-level null result into an empty response body. Send literal JSON for clients.
    return result ?? 'null';
  }

  @Get('matches/:id')
  @Header('Cache-Control', 'no-store')
  async snapshot(@Param('id') id: string, @Headers('authorization') authorization?: string) {
    return this.adventure.snapshot(await this.auth.requirePlayer(authorization), id);
  }

  @Get('matches/:id/updates')
  @Header('Cache-Control', 'no-store')
  async updates(@Param('id') id: string, @Query('afterVersion') cursor: unknown, @Headers('authorization') authorization?: string) {
    const actor = await this.auth.requirePlayer(authorization);
    const version = typeof cursor === 'string' && /^\d+$/.test(cursor) ? Number(cursor) : NaN;
    if (!Number.isSafeInteger(version)) throw new BadRequestException({ code: 'INVALID_VERSION' });
    return this.adventure.updates(actor, id, version);
  }

  @Post('matches/:id/commands')
  @HttpCode(200)
  async command(@Param('id') id: string, @Body() body: unknown, @Headers('authorization') authorization?: string) {
    return this.adventure.command(await this.auth.requirePlayer(authorization), id, body);
  }

  @Post('matches/:id/finish')
  @HttpCode(200)
  async finish(@Param('id') id: string, @Headers('authorization') authorization?: string) {
    return this.adventure.finish(await this.auth.requirePlayer(authorization), id);
  }

  @Post('matches/:id/abandon')
  @HttpCode(200)
  async abandon(@Param('id') id: string, @Headers('authorization') authorization?: string) {
    return this.adventure.abandon(await this.auth.requirePlayer(authorization), id);
  }
}
