import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Client } from 'pg';

/**
 * GET /health : état de l'API et de PostgreSQL.
 * La base est facultative (DATABASE_URL vide = persistance en mémoire) : sans base configurée,
 * l'API est saine ; avec une base configurée mais injoignable, la route répond 503.
 */
@Controller('health')
export class HealthController {
  @Get()
  async check(@Res({ passthrough: true }) res: Response) {
    const url = process.env.DATABASE_URL;
    if (!url) return { status: 'ok', database: 'non configurée' };
    const client = new Client({ connectionString: url, connectionTimeoutMillis: 3000 });
    try {
      await client.connect();
      await client.query('SELECT 1');
      return { status: 'ok', database: 'up' };
    } catch {
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
      return { status: 'degraded', database: 'down' };
    } finally {
      await client.end().catch(() => undefined);
    }
  }
}
