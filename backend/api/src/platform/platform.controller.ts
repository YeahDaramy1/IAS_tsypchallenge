import {
  Body,
  Controller,
  Get,
  Headers,
  MessageEvent,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  Res,
  Sse,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  EMPTY,
  Observable,
  concat,
  defer,
  finalize,
  interval,
  map,
  merge,
  of,
} from 'rxjs';
import { SESSION_COOKIE, readCookie } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import { ASSETS, DMZ_TAGS } from './assets';
import { IngestService } from './ingest.service';
import {
  GenealogyService,
  InvestigationService,
  ManualEventsService,
} from './operations.service';
import { SOURCES, type Ack, type Source } from './platform.types';

const HTTP: Record<Ack['outcome'], number> = {
  delivered: 201,
  duplicate: 409,
  invalid: 422,
};
const list = (v?: string) =>
  v
    ? v
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : undefined;
const sourcesOf = (v?: string) =>
  list(v)?.filter((s): s is Source => SOURCES.includes(s as Source));

/**
 * Platform API.
 *  Ingestion (devices, mandatory X-Device-Id + X-Device-Key):
 *    POST /api/v1/ingest                201 delivered · 409 duplicate (delivered) · 422 invalid (kept) · 401 · 503 retry
 *    GET  /api/v1/sim/commands          SSE production_start / scenario_start commands for the 3D simulation
 *    POST /api/v1/iot/power-on          ESP32 "power on" (physical_iot device): the first one starts scenario 6
 *  Read side (dashboard):
 *    GET  /api/v1/assets · /events · /timeseries · /ingest/overview · /ingest/stream
 *    GET  /api/v1/lots · /lots/:lotId/genealogy
 *    POST /api/v1/investigations
 *  Operators (session cookie):
 *    POST /api/v1/manual-events · GET /manual-events · /reminders
 */
@Controller('api/v1')
export class PlatformController {
  constructor(
    private readonly ingestSvc: IngestService,
    private readonly manual: ManualEventsService,
    private readonly genealogySvc: GenealogyService,
    private readonly investigation: InvestigationService,
    private readonly auth: AuthService,
  ) {}

  @Post('ingest')
  async ingest(
    @Body() body: unknown,
    @Headers('x-device-id') deviceId: string | undefined,
    @Headers('x-device-key') key: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Ack> {
    const device = this.ingestSvc.devices.authenticate(deviceId, key);
    if (!device)
      throw new UnauthorizedException(
        'Source non authentifiée : X-Device-Id et X-Device-Key obligatoires',
      );
    const ack = await this.ingestSvc.ingest(body, device);
    res.status(HTTP[ack.outcome]);
    return ack;
  }

  /** ESP32 "power on" (forwarded by the MQTT bridge). Only the first one ever starts the exchanger-anomaly scenario. */
  @Post('iot/power-on')
  async powerOn(
    @Headers('x-device-id') deviceId: string | undefined,
    @Headers('x-device-key') key: string | undefined,
  ) {
    const device = this.ingestSvc.devices.authenticate(deviceId, key);
    if (!device || device.source !== 'physical_iot')
      throw new UnauthorizedException('Appareil IoT non authentifié');
    return this.ingestSvc.powerOn(device);
  }

  /** Reached through the web app's server relay (/api/sim/commands), which adds the device headers: no key in URLs. */
  @Sse('sim/commands')
  commands(
    @Headers('x-device-id') deviceId?: string,
    @Headers('x-device-key') key?: string,
  ): Observable<MessageEvent> {
    const d = this.ingestSvc.devices.authenticate(deviceId, key);
    if (!d || d.source !== 'simulation_3d')
      throw new UnauthorizedException('Simulation non authentifiée');
    this.ingestSvc.simConnected();
    return merge(
      this.ingestSvc.commands$.pipe(
        map((c) => ({ type: 'production_start', data: c })),
      ),
      // power on received while no twin page was open: the first page to connect runs it
      concat(
        defer(() => {
          const c = this.ingestSvc.takePendingScenario();
          return c ? of(c) : EMPTY;
        }),
        this.ingestSvc.scenarios$,
      ).pipe(map((c) => ({ type: 'scenario_start', data: c }))),
      interval(15000).pipe(
        map(() => ({ type: 'ping', data: { t: Date.now() } })),
      ),
    ).pipe(finalize(() => this.ingestSvc.simDisconnected()));
  }

  @Get('assets')
  assets() {
    return { assets: ASSETS, dmzTags: DMZ_TAGS };
  }

  @Get('events')
  events(@Query() q: Record<string, string | undefined>) {
    return this.ingestSvc.store.listEvents({
      assetTags: list(q.asset),
      sources: sourcesOf(q.source),
      types: list(q.type),
      statuses: list(q.status),
      from: q.from,
      to: q.to,
      limit: q.limit ? Number(q.limit) : undefined,
    });
  }

  @Get('timeseries')
  series(@Query() q: Record<string, string | undefined>) {
    if (!q.asset) throw new NotFoundException('paramètre asset obligatoire');
    return this.ingestSvc.store.listSeries({
      assetTag: q.asset,
      signal: q.signal,
      sources: sourcesOf(q.source),
      from: q.from,
      to: q.to,
      limit: q.limit ? Number(q.limit) : undefined,
    });
  }

  @Get('ingest/overview')
  async overview() {
    const s = this.ingestSvc;
    const [samples, starts, counts] = await Promise.all([
      s.store.recentSamples(20),
      s.store.listStarts(undefined, 20),
      s.store.countEvents(),
    ]);
    return {
      storage: s.store.storage,
      simulationOnline: s.simulationOnline,
      devices: s.devices.list(),
      totals: s.totals,
      counts,
      feed: s.feed,
      samples,
      starts,
    };
  }

  @Sse('ingest/stream')
  stream(): Observable<MessageEvent> {
    return merge(
      this.ingestSvc.changes$.pipe(map((c) => ({ type: 'change', data: c }))),
      interval(15000).pipe(
        map(() => ({ type: 'ping', data: { t: Date.now() } })),
      ),
    );
  }

  @Post('manual-events')
  async createManual(@Body() body: unknown, @Req() req: Request) {
    const user = await this.auth.me(readCookie(req, SESSION_COOKIE));
    if (!user)
      throw new UnauthorizedException(
        'Connexion requise pour saisir un événement manuel',
      );
    const e = await this.manual.create(body, user.fullName);
    this.ingestSvc.changes$.next({ at: new Date().toISOString() });
    return e;
  }

  @Get('manual-events')
  listManual(@Query() q: Record<string, string | undefined>) {
    return this.manual.list({
      assetTag: q.asset,
      kind: q.kind,
      from: q.from,
      to: q.to,
      lotId: q.lot,
    });
  }

  @Get('reminders')
  reminders() {
    return this.manual.reminders();
  }

  @Get('lots')
  lots() {
    return this.genealogySvc.lots();
  }

  @Get('lots/:lotId/genealogy')
  genealogy(@Param('lotId') lotId: string, @Query('session') session?: string) {
    return this.genealogySvc.genealogy(lotId, session);
  }

  @Post('investigations')
  investigate(@Body() body: unknown) {
    return this.investigation.investigate(body);
  }
}
