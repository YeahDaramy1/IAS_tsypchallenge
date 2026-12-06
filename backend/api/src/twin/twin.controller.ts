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
import { DeviceRegistry } from '../platform/devices';
import { Observable, interval, map, merge } from 'rxjs';
import { TwinService } from './twin.service';
import type { TwinPayload } from './twin.types';

/**
 * API du jumeau numérique :
 *  - POST /api/v1/twin/telemetry  ← envoi par le jumeau 3D (état complet + nouveaux événements)
 *  - GET  /api/v1/twin/state | storage | history | events | sessions | batches | archive | sensors/:id[/history] | export.csv
 *  - GET  /api/v1/twin/stream     → flux temps réel (Server-Sent Events) pour le tableau de bord
 */
@Controller('api/v1/twin')
export class TwinController {
  constructor(
    private readonly twin: TwinService,
    private readonly devices: DeviceRegistry,
  ) {}

  /** Mandatory source authentication: only a registered simulation_3d device may write twin data. */
  private checkDevice(deviceId?: string, key?: string) {
    const d = this.devices.authenticate(deviceId, key);
    if (!d || d.source !== 'simulation_3d')
      throw new UnauthorizedException(
        'Simulation non authentifiée : X-Device-Id et X-Device-Key (source simulation_3d) obligatoires',
      );
  }

  @Post('telemetry')
  @HttpCode(200)
  ingest(
    @Body() payload: TwinPayload,
    @Headers('x-device-id') deviceId?: string,
    @Headers('x-device-key') key?: string,
  ) {
    this.checkDevice(deviceId, key);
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

  /** Lots des scénarios terminés, avec leurs événements. */
  @Get('archive')
  archive(
    @Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number,
  ) {
    return this.twin.archived(limit);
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
    @Headers('x-device-id') deviceId?: string,
    @Headers('x-device-key') key?: string,
    @Query('database') database?: string,
  ) {
    this.checkDevice(deviceId, key);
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
