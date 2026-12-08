import { BadRequestException, Body, Controller, Get, Header, Headers, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { AuthService } from '../account/auth.service';
import { JourneyService } from './journey.service';

@Controller('api/v1/adventure/journeys')
export class JourneyController {
  constructor(@Inject(AuthService) private readonly auth: AuthService, @Inject(JourneyService) private readonly journeys: JourneyService) {}

  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async open(@Headers('authorization') authorization?: string) {
    return this.journeys.open(await this.auth.requirePlayer(authorization));
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  async snapshot(@Param('id') id: string, @Headers('authorization') authorization?: string) {
    return this.journeys.snapshot(await this.auth.requirePlayer(authorization), id);
  }

  @Get(':id/updates')
  @Header('Cache-Control', 'no-store')
  async updates(@Param('id') id: string, @Query('afterVersion') cursor: unknown, @Headers('authorization') authorization?: string) {
    const actor = await this.auth.requirePlayer(authorization);
    const version = typeof cursor === 'string' && /^\d+$/.test(cursor) ? Number(cursor) : NaN;
    if (!Number.isSafeInteger(version)) throw new BadRequestException({ code: 'INVALID_VERSION' });
    return this.journeys.updates(actor, id, version);
  }

  @Post(':id/commands')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async command(@Param('id') id: string, @Body() body: unknown, @Headers('authorization') authorization?: string) {
    return this.journeys.command(await this.auth.requirePlayer(authorization), id, body);
  }
}
