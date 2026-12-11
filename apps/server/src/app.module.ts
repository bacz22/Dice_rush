import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import type { PrismaClient } from '@prisma/client';
import { MultiplayerRewardController } from './multiplayer/match/multiplayer-reward.controller';
import { DemoController } from './demo/demo.controller';
import { DemoMatches } from './demo/demo-matches';
import type { DemoOptions } from './demo/demo-matches';
import { HealthController } from './health.controller';
import { AdminController } from './admin/admin.controller';
import { AdminAuthService } from './admin/admin-auth.service';
import { AdminService } from './admin/admin.service';
import { AuthController, PlayersController } from './account/account.controller';
import { AuthService } from './account/auth.service';
import { AdventureController } from './adventure/adventure.controller';
import { ADVENTURE_OPTIONS, AdventureService, type AdventureOptions } from './adventure/adventure.service';
import { JourneyController } from './adventure/journey.controller';
import { JourneyService } from './adventure/journey.service';
import { Database, DB } from './database';
import { InventoryService } from './progression/inventory.service';
import { ProgressionController } from './progression/progression.controller';
import { ProgressionService } from './progression/progression.service';
import { WalletController } from './wallet/wallet.controller';
import { ShopController } from './shop/shop.controller';
import { MatchmakingController, MultiplayerRoomsController } from './multiplayer/lobby/multiplayer-lobby.controller';
import { MULTIPLAYER_LOBBY_OPTIONS, MultiplayerLobbyService, type MultiplayerLobbyOptions } from './multiplayer/lobby/multiplayer-lobby.service';
import { MULTIPLAYER_MATCH_OPTIONS, MultiplayerMatchService, type MultiplayerMatchOptions } from './multiplayer/match/multiplayer-match.service';
import { MultiplayerGateway } from './multiplayer/multiplayer.gateway';

export type MultiplayerOptions = { lobby?: MultiplayerLobbyOptions; match?: MultiplayerMatchOptions };

@Module({ controllers: [HealthController, DemoController, AuthController, PlayersController,
  AdventureController, JourneyController, ProgressionController, WalletController, ShopController, MultiplayerRoomsController, MatchmakingController, MultiplayerRewardController, AdminController] })
export class AppModule {
  static withDemo(options: DemoOptions = {}, adventure: AdventureOptions = {}, multiplayer: MultiplayerOptions = {}): DynamicModule {
    return {
      module: AppModule,
      providers: [
        { provide: DemoMatches, inject: [DB], useFactory: (db: PrismaClient) => new DemoMatches(options, db) },
        { provide: DB, useFactory: () => new Database() },
        { provide: ADVENTURE_OPTIONS, useValue: adventure },
        { provide: MULTIPLAYER_LOBBY_OPTIONS, useValue: multiplayer.lobby ?? {} },
        { provide: MULTIPLAYER_MATCH_OPTIONS, useValue: multiplayer.match ?? {} },
        AuthService, AdventureService, JourneyService, InventoryService, ProgressionService, MultiplayerLobbyService, MultiplayerMatchService, MultiplayerGateway,
        AdminAuthService, AdminService,
      ],
    };
  }
}
