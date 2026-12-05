import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';

async function postgresReady(): Promise<void> {
  const datasourceUrl = process.env.DATABASE_URL ??
    'postgresql://dice_rush:dice_rush_dev@127.0.0.1:5432/dice_rush?schema=public&connect_timeout=2';
  const client = new PrismaClient({ datasourceUrl });
  try {
    await client.$queryRaw`SELECT 1`;
  } finally {
    await client.$disconnect();
  }
}

async function redisReady(): Promise<void> {
  const client = new Redis(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379', {
    lazyConnect: true,
    connectTimeout: 750,
    commandTimeout: 750,
    retryStrategy: () => null,
  });
  client.on('error', () => undefined);
  try {
    await client.connect();
    if (await client.ping() !== 'PONG') throw new Error('Redis ping failed');
  } finally {
    client.disconnect();
  }
}

@Controller('api/health')
export class HealthController {
  @Get()
  live() {
    return { status: 'ok' };
  }

  @Get('ready')
  async ready() {
    const [postgres, redis] = await Promise.allSettled([postgresReady(), redisReady()]);
    const dependencies = {
      postgres: postgres.status === 'fulfilled' ? 'up' : 'down',
      redis: redis.status === 'fulfilled' ? 'up' : 'down',
    };
    if (dependencies.postgres === 'down' || dependencies.redis === 'down') {
      throw new ServiceUnavailableException({ status: 'unavailable', dependencies });
    }
    return { status: 'ready', dependencies };
  }
}
