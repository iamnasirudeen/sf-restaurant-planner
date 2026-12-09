import { BadRequestException, Body, Controller, Get, HttpException, HttpStatus, MessageEvent, Param, Post, Req, Sse } from '@nestjs/common';
import type { Request } from 'express';
import { map, Observable } from 'rxjs';
import { Allergen, BudgetBand, DietaryNeed, PlanRequest, Style } from '@planner/shared';
import { loadKbMeta } from '../kb/meta';
import { PrismaService, RedisService } from '../prisma/infra.module';
import { RunsService } from './runs.service';

/**
 * POST /api/plans             start a run -> { runId }
 * GET  /api/plans/:id/stream  live trace and result (Server-Sent Events)
 * GET  /api/plans/:id         the saved run with its spans
 * GET  /api/meta              what the form offers: neighborhoods (with coverage), cuisines, options
 */
@Controller()
export class PlansController {
  constructor(
    private readonly runs: RunsService,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Post('plans')
  async create(@Body() body: unknown, @Req() req: Request) {
    await this.rateLimit(req.ip ?? 'unknown');
    const parsed = PlanRequest.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ message: 'Invalid request', issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
    }
    return { runId: await this.runs.start(parsed.data) };
  }

  @Sse('plans/:id/stream')
  stream(@Param('id') id: string): Observable<MessageEvent> {
    return this.runs.stream(id).pipe(map((event) => ({ data: event })));
  }

  @Get('plans/:id')
  get(@Param('id') id: string) {
    return this.runs.get(id);
  }

  @Get('meta')
  async meta() {
    const kb = await loadKbMeta(this.prisma);
    return {
      neighborhoods: kb.neighborhoods,
      cuisines: kb.cuisineLabels.filter((c) => c.count >= 3).map((c) => c.label),
      dietary: DietaryNeed.options,
      allergens: Allergen.options,
      styles: Style.options,
      budgets: BudgetBand.options,
    };
  }

  /** Each run costs real money, so the public endpoint is limited per IP per hour. */
  private async rateLimit(ip: string) {
    const client = this.redis.client;
    if (!client) return;
    const limit = Number(process.env.RATE_LIMIT_PER_HOUR ?? 20);
    const key = `rl:${ip}:${new Date().toISOString().slice(0, 13)}`;
    try {
      if (client.status === 'wait') await client.connect();
      const n = await client.incr(key);
      if (n === 1) await client.expire(key, 3600);
      if (n > limit) throw new HttpException(`Limit of ${limit} plans per hour reached. Try again later.`, HttpStatus.TOO_MANY_REQUESTS);
    } catch (e) {
      if (e instanceof HttpException) throw e;
      // Redis down: don't block users over a missing rate limiter.
    }
  }
}
