import { Body, Controller, Get, Header, Headers, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common';
import { AdminAuthService } from './admin-auth.service';
import { AdminService } from './admin.service';

type HttpRequest = { ip?: string; socket?: { remoteAddress?: string } };
const clientIp = (request: HttpRequest) => request.ip ?? request.socket?.remoteAddress ?? null;

@Controller('api/admin')
export class AdminController {
  constructor(
    @Inject(AdminAuthService) private readonly auth: AdminAuthService,
    @Inject(AdminService) private readonly admin: AdminService,
  ) {}

  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  login(@Body() input: unknown, @Req() request: HttpRequest) {
    return this.auth.login(input, clientIp(request));
  }

  @Post('logout')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async logout(@Headers('authorization') authorization?: string) {
    await this.auth.logout(authorization);
  }

  @Get('me')
  @Header('Cache-Control', 'no-store')
  async me(@Headers('authorization') authorization?: string) {
    const { email, expiresAt } = await this.auth.requireAdmin(authorization);
    return { email, expiresAt };
  }

  @Get('players')
  @Header('Cache-Control', 'no-store')
  async players(@Query('q') q: unknown, @Query('cursor') cursor: unknown, @Headers('authorization') authorization?: string) {
    await this.auth.requireAdmin(authorization);
    return this.admin.searchPlayers(q, cursor);
  }

  @Get('players/:id')
  @Header('Cache-Control', 'no-store')
  async player(@Param('id') id: string, @Headers('authorization') authorization?: string) {
    await this.auth.requireAdmin(authorization);
    return this.admin.player(id);
  }

  @Get('players/:id/ledger')
  @Header('Cache-Control', 'no-store')
  async ledger(@Param('id') id: string, @Query('cursor') cursor: unknown, @Headers('authorization') authorization?: string) {
    await this.auth.requireAdmin(authorization);
    return this.admin.ledger(id, cursor);
  }

  @Post('players/:id/wallet-adjustments')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async adjust(@Param('id') id: string, @Body() input: unknown, @Req() request: HttpRequest, @Headers('authorization') authorization?: string) {
    await this.auth.requireAdmin(authorization);
    return this.admin.adjustWallet(id, input, clientIp(request));
  }

  @Post('players/:id/ban')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async ban(@Param('id') id: string, @Body() input: unknown, @Req() request: HttpRequest, @Headers('authorization') authorization?: string) {
    await this.auth.requireAdmin(authorization);
    return this.admin.ban(id, input, clientIp(request));
  }

  @Post('players/:id/password-reset')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async resetPassword(@Param('id') id: string, @Req() request: HttpRequest, @Headers('authorization') authorization?: string) {
    await this.auth.requireAdmin(authorization);
    return this.admin.resetPassword(id, clientIp(request));
  }

  @Post('players/:id/unban')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async unban(@Param('id') id: string, @Body() input: unknown, @Req() request: HttpRequest, @Headers('authorization') authorization?: string) {
    await this.auth.requireAdmin(authorization);
    return this.admin.unban(id, input, clientIp(request));
  }

  @Get('matches')
  @Header('Cache-Control', 'no-store')
  async matches(@Query('kind') kind: unknown, @Headers('authorization') authorization?: string) {
    await this.auth.requireAdmin(authorization);
    return this.admin.listMatches(kind);
  }

  @Get('matches/:kind/:id')
  @Header('Cache-Control', 'no-store')
  async match(@Param('kind') kind: string, @Param('id') id: string, @Headers('authorization') authorization?: string) {
    await this.auth.requireAdmin(authorization);
    return this.admin.matchDetail(kind, id);
  }

  @Post('matches/:kind/:id/close')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async close(@Param('kind') kind: string, @Param('id') id: string, @Body() input: unknown, @Req() request: HttpRequest,
    @Headers('authorization') authorization?: string) {
    await this.auth.requireAdmin(authorization);
    return this.admin.closeMatch(kind, id, input, clientIp(request));
  }

  @Get('dashboard')
  @Header('Cache-Control', 'no-store')
  async dashboard(@Query('from') from: unknown, @Query('to') to: unknown, @Headers('authorization') authorization?: string) {
    await this.auth.requireAdmin(authorization);
    return this.admin.dashboard(from, to);
  }

  @Get('audit')
  @Header('Cache-Control', 'no-store')
  async audit(@Query('action') action: unknown, @Query('targetId') targetId: unknown, @Query('cursor') cursor: unknown,
    @Headers('authorization') authorization?: string) {
    await this.auth.requireAdmin(authorization);
    return this.admin.audit(action, targetId, cursor);
  }
}
