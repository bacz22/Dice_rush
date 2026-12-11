import { Body, Controller, Get, Header, Headers, HttpCode, Inject, Patch, Post, Req, Res } from '@nestjs/common';
import { AuthService, refreshLifetime } from './auth.service';

const refreshCookie = 'dice_rush_refresh';
const cookiePath = '/api/v1/auth';
type HttpResponse = { append(name: string, value: string): void };
type HttpRequest = { secure?: boolean };

function readRefresh(cookies: string | undefined) {
  return cookies?.split(';').map((value) => value.trim())
    .find((value) => value.startsWith(`${refreshCookie}=`))?.slice(refreshCookie.length + 1);
}

function setRefresh(response: HttpResponse, request: HttpRequest, token: string, seconds: number) {
  const secure = request.secure || process.env.NODE_ENV === 'production' ? '; Secure' : '';
  response.append('Set-Cookie', `${refreshCookie}=${token}; Path=${cookiePath}; HttpOnly; SameSite=Strict; Max-Age=${seconds}${secure}`);
}

@Controller('api/v1/auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Post('register')
  @Header('Cache-Control', 'no-store')
  register(@Body() input: Parameters<AuthService['register']>[0]) {
    return this.auth.register(input);
  }

  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async login(@Body() input: Parameters<AuthService['login']>[0], @Req() request: HttpRequest, @Res({ passthrough: true }) response: HttpResponse) {
    const { refreshToken, ...data } = await this.auth.login(input);
    setRefresh(response, request, refreshToken, refreshLifetime / 1000);
    return data;
  }

  @Post('refresh')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async refresh(@Headers('cookie') cookies: string | undefined, @Req() request: HttpRequest, @Res({ passthrough: true }) response: HttpResponse) {
    const { refreshToken, ...data } = await this.auth.refresh(readRefresh(cookies));
    setRefresh(response, request, refreshToken, refreshLifetime / 1000);
    return data;
  }

  @Post('logout')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async logout(
    @Headers('cookie') cookies: string | undefined, @Headers('authorization') authorization: string | undefined,
    @Req() request: HttpRequest, @Res({ passthrough: true }) response: HttpResponse,
  ) {
    await this.auth.logout(readRefresh(cookies), authorization);
    setRefresh(response, request, '', 0);
  }

  @Get('me')
  @Header('Cache-Control', 'no-store')
  me(@Headers('authorization') authorization: string | undefined) {
    return this.auth.requirePlayer(authorization);
  }
}

@Controller('api/v1/players/me')
export class PlayersController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  me(@Headers('authorization') authorization: string | undefined) {
    return this.auth.requirePlayer(authorization);
  }

  @Get('frames')
  @Header('Cache-Control', 'no-store')
  frames(@Headers('authorization') authorization: string | undefined) {
    return this.auth.listFrames(authorization);
  }

  @Patch()
  @Header('Cache-Control', 'no-store')
  update(@Headers('authorization') authorization: string | undefined, @Body() input: Parameters<AuthService['updateProfile']>[1]) {
    return this.auth.updateProfile(authorization, input);
  }
}
