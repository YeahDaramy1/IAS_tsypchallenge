import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  MessageEvent,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Sse,
  UnauthorizedException,
  DefaultValuePipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Observable, interval, map, merge } from 'rxjs';
import { TwinService } from './twin.service';
import type { TwinPayload } from './twin.types';

/**
 * API du jumeau numérique :
 *  - POST /api/v1/twin/telemetry  ← envoi par le jumeau 3D (état complet + nouveaux événements)
 *  - GET  /api/v1/twin/state | storage | history | events | sessions | batches | sensors/:id[/history] | export.csv
 *  - GET  /api/v1/twin/stream     → flux temps réel (Server-Sent Events) pour le tableau de bord
 */
@Controller('api/v1/twin')
export class TwinController {
  constructor(
    private readonly twin: TwinService,
    private readonly config: ConfigService,
  ) {}

  private checkKey(key?: string) {
    const expected = this.config.get<string>('TWIN_API_KEY');
    if (expected && key !== expected)
      throw new UnauthorizedException('Clé X-API-Key invalide');
  }

  @Post('telemetry')
  @HttpCode(200)
  ingest(@Body() payload: TwinPayload, @Headers('x-api-key') key?: string) {
    this.checkKey(key);
    return this.twin.ingest(payload);
  }

  @Get('state')
  state() {
    return this.twin.getState();
  }

  @Get('storage')
  storage() {
    return this.twin.storageStats();
  }

  @Get('history')
  history(
    @Query('limit', new DefaultValuePipe(600), ParseIntPipe) limit: number,
    @Query('session') session?: string,
  ) {
    return this.twin.getHistory(limit, session);
  }

  @Get('events')
  events(
    @Query('limit', new DefaultValuePipe(200), ParseIntPipe) limit: number,
    @Query('session') session?: string,
  ) {
    return this.twin.getEvents(limit, session);
  }

  @Get('sessions')
  sessions(
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
  ) {
    return this.twin.sessions(limit);
  }

  @Get('batches')
  batches(
    @Query('limit', new DefaultValuePipe(100), ParseIntPipe) limit: number,
    @Query('session') session?: string,
  ) {
    return this.twin.batches(limit, session);
  }

  @Get('sensors/:id')
  sensor(@Param('id') id: string) {
    const s = this.twin.getSensor(id);
    if (!s)
      throw new NotFoundException(
        `Capteur ${id} inconnu ou aucune donnée reçue`,
      );
    return s;
  }

  @Get('sensors/:id/history')
  sensorHistory(
    @Param('id') id: string,
    @Query('limit', new DefaultValuePipe(720), ParseIntPipe) limit: number,
    @Query('session') session?: string,
  ) {
    return this.twin.sensorHistory(id, limit, session);
  }

  /** Export CSV des mesures d'une session (par défaut la session courante). */
  @Get('export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header(
    'Content-Disposition',
    'attachment; filename="milkscan-jumeau-mesures.csv"',
  )
  async exportCsv(@Query('session') session?: string) {
    const rows = await this.twin.getHistory(20000, session);
    const cols = [
      'sentAt',
      'simTime',
      'state',
      'feedFlow',
      'holdTemp',
      'requiredTemp',
      'regenOut',
      'bufferTemp',
      'hwTemp',
      'cipTemp',
    ] as const;
    const esc = (v: unknown) => {
      const t =
        v instanceof Date
          ? v.toISOString()
          : typeof v === 'number' ||
              typeof v === 'string' ||
              typeof v === 'boolean'
            ? String(v)
            : '';
      return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    };
    return [
      cols.join(';'),
      ...rows.map((r) =>
        cols
          .map((c) => esc((r as unknown as Record<string, unknown>)[c]))
          .join(';'),
      ),
    ].join('\n');
  }

  @Delete()
  @HttpCode(204)
  async clear(
    @Headers('x-api-key') key?: string,
    @Query('database') database?: string,
  ) {
    this.checkKey(key);
    await this.twin.clear(database === 'true');
  }

  @Sse('stream')
  stream(): Observable<MessageEvent> {
    const messages = this.twin.stream.pipe(
      map((m) => ({ type: m.type, data: m.data })),
    );
    const heartbeat = interval(15000).pipe(
      map(() => ({ type: 'ping', data: { t: Date.now() } })),
    );
    return merge(messages, heartbeat);
  }
}
