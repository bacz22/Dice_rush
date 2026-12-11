import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadEnvFile } from 'node:process';
import { NestFactory } from '@nestjs/core';
import { AppModule, type MultiplayerOptions } from './app.module';
import type { DemoOptions } from './demo/demo-matches';
import type { AdventureOptions } from './adventure/adventure.service';
import { MultiplayerGateway } from './multiplayer/multiplayer.gateway';
import { applyTrustProxy } from './trust-proxy';

export async function startServer(options?: DemoOptions, adventure?: AdventureOptions, multiplayer?: MultiplayerOptions) {
  const envPath = resolve(__dirname, '../../../.env');
  if (existsSync(envPath)) loadEnvFile(envPath);
  const app = await NestFactory.create(AppModule.withDemo(options, adventure, multiplayer), { abortOnError: false });
  app.enableShutdownHooks();
  applyTrustProxy(app);
  try {
    await app.get(MultiplayerGateway).attach(app.getHttpServer());
    await app.listen(Number(process.env.PORT ?? 3000), process.env.HOST ?? '127.0.0.1');
  } catch (error) {
    await app.close().catch(() => undefined);
    throw error;
  }
  return app;
}
