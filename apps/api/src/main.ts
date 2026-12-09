import './env';
import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.setGlobalPrefix('api');
  // Behind Railway's proxy: take the client IP from X-Forwarded-For (used by the rate limit).
  app.set('trust proxy', 1);

  const origins = (process.env.WEB_ORIGIN ?? 'http://localhost:3000')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  app.enableCors({ origin: origins });
  app.enableShutdownHooks();

  const port = Number(process.env.PORT ?? 4000);
  // '::' accepts IPv4 and IPv6, which Railway's private network needs.
  await app.listen(port, '::');
  Logger.log(`API listening on :${port} (CORS: ${origins.join(', ')})`, 'Bootstrap');
}

void bootstrap();
