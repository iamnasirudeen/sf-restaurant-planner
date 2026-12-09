import { Global, Injectable, Module, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';

export type DependencyStatus = 'up' | 'down' | 'not_configured';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  async ping(): Promise<DependencyStatus> {
    if (!process.env.DATABASE_URL) return 'not_configured';
    try {
      await this.$queryRaw`SELECT 1`;
      return 'up';
    } catch {
      return 'down';
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}

@Injectable()
export class RedisService implements OnModuleDestroy {
  /** null when REDIS_URL is not set; callers must work without a cache. */
  readonly client: Redis | null = process.env.REDIS_URL
    ? new Redis(process.env.REDIS_URL, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        // family 0 lets ioredis resolve IPv6 hosts such as Railway's *.railway.internal.
        family: 0,
      })
    : null;

  async ping(): Promise<DependencyStatus> {
    if (!this.client) return 'not_configured';
    try {
      if (this.client.status === 'wait') await this.client.connect();
      await this.client.ping();
      return 'up';
    } catch {
      return 'down';
    }
  }

  async onModuleDestroy() {
    this.client?.disconnect();
  }
}

@Global()
@Module({
  providers: [PrismaService, RedisService],
  exports: [PrismaService, RedisService],
})
export class InfraModule {}
