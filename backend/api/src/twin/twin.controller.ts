import {
  Body,
  Controller,
  Delete,
  Get,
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
 *  - GET  /api/v1/twin/state | history | events | sensors/:id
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

  @Get('history')
  history(
    @Query('limit', new DefaultValuePipe(600), ParseIntPipe) limit: number,
  ) {
    return this.twin.getHistory(limit);
  }

  @Get('events')
  events(
    @Query('limit', new DefaultValuePipe(200), ParseIntPipe) limit: number,
  ) {
    return this.twin.getEvents(limit);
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

  @Delete()
  @HttpCode(204)
  clear(@Headers('x-api-key') key?: string) {
    this.checkKey(key);
    this.twin.clear();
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
