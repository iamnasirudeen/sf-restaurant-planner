import { Module } from '@nestjs/common';
import { HealthController } from './health/health.controller';
import { PlansController } from './plans/plans.controller';
import { RunsService } from './plans/runs.service';
import { InfraModule } from './prisma/infra.module';

@Module({
  imports: [InfraModule],
  controllers: [HealthController, PlansController],
  providers: [RunsService],
})
export class AppModule {}
