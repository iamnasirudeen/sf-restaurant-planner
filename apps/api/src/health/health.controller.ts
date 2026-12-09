import { Controller, Get } from '@nestjs/common';
import { PrismaService, RedisService } from '../prisma/infra.module';

@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Get()
  async check() {
    const [db, cache] = await Promise.all([this.prisma.ping(), this.redis.ping()]);
    return {
      status: 'ok',
      db,
      cache,
      commit: process.env.RAILWAY_GIT_COMMIT_SHA?.slice(0, 7) ?? null,
      time: new Date().toISOString(),
    };
  }
}
