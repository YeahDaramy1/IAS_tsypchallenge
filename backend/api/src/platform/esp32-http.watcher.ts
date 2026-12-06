import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { DeviceRegistry } from './devices';
import { IngestService } from './ingest.service';

/**
 * Reads the reception ESP32 over HTTP (its /data JSON) and watches for {"msg":"power on"}.
 * The first "power on" ever starts the heat-exchanger anomaly scenario in the 3D twin (IngestService.powerOn,
 * kept once in the database, same path as the MQTT bridge). Runs with no browser open.
 *
 * env: ESP32_DATA_URL  e.g. http://10.246.41.253/data (unset = watcher off)
 *      ESP32_HTTP_DEVICE  registered physical_iot device it acts for (default esp32-recv-01)
 *      ESP32_POLL_MS      default 2000
 */
const POWER_ON = /^power[\s_-]?on$/i;

/** True when the board's JSON carries "power on" in msg / message (or any string field). */
export function hasPowerOn(j: unknown): boolean {
  if (!j || typeof j !== 'object') return false;
  return Object.values(j as Record<string, unknown>).some(
    (v) => typeof v === 'string' && POWER_ON.test(v.trim()),
  );
}

@Injectable()
export class Esp32HttpWatcher implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Esp32HttpWatcher');
  private timer: NodeJS.Timeout | null = null;
  private busy = false;
  private handled = false; // power on already passed to the platform by this process
  private lastError = '';

  constructor(
    private readonly ingest: IngestService,
    private readonly devices: DeviceRegistry,
  ) {}

  onModuleInit() {
    const url = process.env.ESP32_DATA_URL;
    if (!url) return;
    const every = Number(process.env.ESP32_POLL_MS ?? 2000) || 2000;
    this.logger.log(
      `lecture HTTP de l'ESP32 : ${url} (toutes les ${every} ms)`,
    );
    this.timer = setInterval(() => void this.poll(url), every);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async poll(url: string) {
    if (this.busy || this.handled) return;
    this.busy = true;
    try {
      const res = await fetch(url, {
        cache: 'no-store',
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) return;
      const j: unknown = await res.json();
      if (!hasPowerOn(j)) return;
      const id = process.env.ESP32_HTTP_DEVICE ?? 'esp32-recv-01';
      const device = this.devices.find(id);
      if (!device || device.source !== 'physical_iot') {
        this.logger.error(
          `power on reçu mais appareil ${id} inconnu (PLATFORM_DEVICES)`,
        );
        this.handled = true;
        return;
      }
      const r = await this.ingest.powerOn(device);
      this.handled = true; // the board keeps "power on" in its JSON: act on it once
      this.logger.log(
        r.triggered
          ? 'ESP32 (HTTP) power on → scénario 6 lancé dans le jumeau 3D'
          : `ESP32 (HTTP) power on ignoré : premier power on déjà reçu le ${r.firedAt}`,
      );
    } catch (e) {
      // board unreachable or busy: next poll (each new error is logged once)
      const err = e as Error & { cause?: { code?: string } };
      const msg = `${err.message}${err.cause?.code ? ` (${err.cause.code})` : ''}`;
      if (msg !== this.lastError)
        this.logger.warn(`ESP32 injoignable en HTTP : ${msg}`);
      this.lastError = msg;
    } finally {
      this.busy = false;
    }
  }
}
