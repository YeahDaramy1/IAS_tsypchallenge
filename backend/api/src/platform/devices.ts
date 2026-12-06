import { Injectable, Logger } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Source } from './platform.types';
import { SOURCES } from './platform.types';

export interface Device {
  deviceId: string;
  source: Source;
  keyHash: Buffer;
}

/** Development-only credentials (refused when NODE_ENV=production). */
const DEV_DEVICES =
  'esp32-recv-01:physical_iot:dev-esp32-key,sim-3d:simulation_3d:dev-sim-key,dmz-gw-01:dmz_tag:dev-dmz-key';

const sha256 = (s: string) => createHash('sha256').update(s).digest();

/**
 * Source authentication — mandatory for every record, including the 3D simulation telemetry.
 * Devices come from PLATFORM_DEVICES = "id:source:key,…" (source = physical_iot | simulation_3d | dmz_tag).
 * Keys are kept as SHA-256 digests and compared in constant time.
 */
@Injectable()
export class DeviceRegistry {
  private readonly logger = new Logger('DeviceRegistry');
  private readonly devices = new Map<string, Device>();
  readonly lastSeen = new Map<string, string>();

  constructor() {
    let spec = (process.env.PLATFORM_DEVICES ?? '').trim();
    if (!spec) {
      if (process.env.NODE_ENV === 'production')
        this.logger.error('PLATFORM_DEVICES absent : aucune source acceptée.');
      else {
        this.logger.warn(
          'PLATFORM_DEVICES absent : appareils de développement (esp32-recv-01, sim-3d, dmz-gw-01).',
        );
        spec = DEV_DEVICES;
      }
    }
    for (const part of spec
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean)) {
      const [deviceId, source, ...rest] = part.split(':');
      const key = rest.join(':');
      if (!deviceId || !SOURCES.includes(source as Source) || key.length < 8) {
        this.logger.warn(
          `PLATFORM_DEVICES : entrée ignorée « ${deviceId ?? part} » (format id:source:clé≥8)`,
        );
        continue;
      }
      this.devices.set(deviceId, {
        deviceId,
        source: source as Source,
        keyHash: sha256(key),
      });
    }
  }

  authenticate(
    deviceId: string | undefined,
    key: string | undefined,
  ): Device | null {
    const d = deviceId ? this.devices.get(deviceId) : undefined;
    const ok =
      timingSafeEqual(sha256(key ?? ''), d?.keyHash ?? sha256('\u0000none')) &&
      !!d;
    if (ok && d) this.lastSeen.set(d.deviceId, new Date().toISOString());
    return ok && d ? d : null;
  }

  /** Registered device by id (no key check: for server-side sources such as the HTTP watcher). */
  find(deviceId: string): Device | null {
    return this.devices.get(deviceId) ?? null;
  }

  list() {
    return [...this.devices.values()].map((d) => ({
      deviceId: d.deviceId,
      source: d.source,
      lastSeen: this.lastSeen.get(d.deviceId) ?? null,
    }));
  }
}
