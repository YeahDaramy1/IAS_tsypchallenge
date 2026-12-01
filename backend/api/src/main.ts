import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.useBodyParser('json', { limit: '2mb' });
  // CORS_ORIGIN (liste séparée par des virgules) si défini ; sinon toute origine locale
  // (localhost / 127.0.0.1, quel que soit le port : 3000, 3010…) pour le développement.
  const allowed = process.env.CORS_ORIGIN?.split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  app.enableCors({
    origin: allowed?.length
      ? allowed
      : /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/,
    // cookies de session (/auth) envoyés par le front avec credentials: 'include'
    credentials: true,
  });
  await app.listen(process.env.PORT ?? 3001);
}
void bootstrap();
