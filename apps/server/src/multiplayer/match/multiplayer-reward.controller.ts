import { Controller, Get, Header, Headers, Inject, Param } from '@nestjs/common';
import { AuthService } from '../../account/auth.service';
import { MultiplayerMatchService } from './multiplayer-match.service';

@Controller('api/v1/multiplayer/matches')
export class MultiplayerRewardController {
  constructor(@Inject(AuthService) private readonly auth: AuthService,
    @Inject(MultiplayerMatchService) private readonly matches: MultiplayerMatchService) {}

  @Get(':matchId/reward')
  @Header('Cache-Control', 'no-store')
  async reward(@Param('matchId') matchId: string, @Headers('authorization') authorization?: string) {
    const account = await this.auth.requirePlayer(authorization);
    return this.matches.reward(account.id, matchId);
  }
}
