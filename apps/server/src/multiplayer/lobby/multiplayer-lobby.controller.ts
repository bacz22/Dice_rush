import { Body, Controller, Get, Header, Headers, HttpCode, Inject, Param, Post, Res } from '@nestjs/common';
import { AuthService } from '../../account/auth.service';
import { MultiplayerLobbyService } from './multiplayer-lobby.service';

@Controller('api/v1/rooms')
export class MultiplayerRoomsController {
  constructor(@Inject(AuthService) private readonly auth: AuthService, @Inject(MultiplayerLobbyService) private readonly lobby: MultiplayerLobbyService) {}

  @Post()
  async create(@Headers('authorization') authorization?: string) {
    return this.lobby.create(await this.auth.requirePlayer(authorization));
  }

  @Get('current')
  @Header('Cache-Control', 'no-store')
  async current(@Res() response: { json(body: unknown): void }, @Headers('authorization') authorization?: string) {
    response.json(await this.lobby.current((await this.auth.requirePlayer(authorization)).id));
  }

  @Post('join')
  @HttpCode(200)
  async join(@Body() input: { code?: unknown } | undefined, @Headers('authorization') authorization?: string) {
    return this.lobby.join(await this.auth.requirePlayer(authorization), input?.code);
  }

  @Post(':roomId/join')
  @HttpCode(200)
  async joinRoom(@Param('roomId') roomId: string, @Body() input: { code?: unknown } | undefined, @Headers('authorization') authorization?: string) {
    const player = await this.auth.requirePlayer(authorization);
    return input?.code === undefined ? this.lobby.join(player, roomId) : this.lobby.join(player, input.code, roomId);
  }

  @Get(':roomId')
  @Header('Cache-Control', 'no-store')
  async room(@Param('roomId') roomId: string, @Headers('authorization') authorization?: string) {
    return this.lobby.getRoom((await this.auth.requirePlayer(authorization)).id, roomId);
  }

  @Post(':roomId/leave')
  @HttpCode(204)
  async leave(@Param('roomId') roomId: string, @Headers('authorization') authorization?: string) {
    await this.lobby.leave((await this.auth.requirePlayer(authorization)).id, roomId);
  }

  @Post(':roomId/ready')
  @HttpCode(200)
  async ready(@Param('roomId') roomId: string, @Body() input: { ready?: unknown } | undefined, @Headers('authorization') authorization?: string) {
    return this.lobby.ready((await this.auth.requirePlayer(authorization)).id, roomId, input?.ready);
  }

  @Post(':roomId/bots')
  @HttpCode(200)
  async bot(@Param('roomId') roomId: string, @Headers('authorization') authorization?: string) {
    return this.lobby.addBot((await this.auth.requirePlayer(authorization)).id, roomId);
  }

  @Post(':roomId/bots/:botId/remove')
  @HttpCode(200)
  async removeBot(@Param('roomId') roomId: string, @Param('botId') botId: string, @Headers('authorization') authorization?: string) {
    return this.lobby.removeBot((await this.auth.requirePlayer(authorization)).id, roomId, botId);
  }

  @Post(':roomId/start')
  @HttpCode(200)
  async start(@Param('roomId') roomId: string, @Headers('authorization') authorization?: string) {
    return this.lobby.start((await this.auth.requirePlayer(authorization)).id, roomId);
  }
}

@Controller('api/v1/matchmaking')
export class MatchmakingController {
  constructor(@Inject(AuthService) private readonly auth: AuthService, @Inject(MultiplayerLobbyService) private readonly lobby: MultiplayerLobbyService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async status(@Headers('authorization') authorization?: string) {
    return this.lobby.quickStatus((await this.auth.requirePlayer(authorization)).id);
  }

  @Post('join')
  @HttpCode(200)
  async join(@Headers('authorization') authorization?: string) {
    return this.lobby.joinQueue(await this.auth.requirePlayer(authorization));
  }

  @Post('cancel')
  @HttpCode(200)
  async cancel(@Headers('authorization') authorization?: string) {
    return this.lobby.cancelQueue((await this.auth.requirePlayer(authorization)).id);
  }
}
