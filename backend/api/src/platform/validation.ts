import { DMZ_TAGS, assetOf, isAssetTag } from './assets';
import {
  ALLOWED_TYPES,
  DEVICE_STATUSES,
  RANGES,
  REQUIRED_READINGS,
  SCHEMA_VERSION,
  SOURCES,
  UNITS,
  type Envelope,
  type QualityStatus,
  type Reading,
  type Source,
} from './platform.types';

/**
 * Validation of one record: schema · units · timestamps · source · asset · duplicates are
 * checked by the caller (store). Returns every problem found and the record's quality status:
 *   invalid          the record breaks the contract (answered 422, kept and flagged)
 *   incomplete       well-formed, but a required reading is missing
 *   sensor_unavailable / uncalibrated / acquisition_error   reported by the device or the DMZ
 *   valid            usable
 */
const ID_RE = /^[A-Za-z0-9._:-]{1,80}$/;
const MAX_FUTURE_MS = 5 * 60 * 1000;
const MAX_AGE_MS = 7 * 24 * 3600 * 1000; // device records
export const MANUAL_MAX_AGE_MS = 90 * 24 * 3600 * 1000; // operators may record past interventions

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function id(v: unknown, field: string, errors: string[]): v is string {
  if (typeof v === 'string' && ID_RE.test(v)) return true;
  errors.push(
    `${field} : identifiant invalide (1–80 caractères A-Z a-z 0-9 . _ : -)`,
  );
  return false;
}

export function time(
  v: unknown,
  field: string,
  errors: string[],
  now = Date.now(),
  maxAgeMs = MAX_AGE_MS,
): v is string {
  const t = typeof v === 'string' ? Date.parse(v) : NaN;
  if (!Number.isFinite(t))
    errors.push(`${field} : horodatage ISO-8601 attendu`);
  else if (t > now + MAX_FUTURE_MS)
    errors.push(`${field} : horodatage dans le futur`);
  else if (t < now - maxAgeMs)
    errors.push(
      `${field} : horodatage trop ancien (> ${Math.round(maxAgeMs / 86_400_000)} jours)`,
    );
  else return true;
  return false;
}

/** Worst device-reported status wins (order of severity). */
const SEVERITY: QualityStatus[] = [
  'valid',
  'incomplete',
  'uncalibrated',
  'sensor_unavailable',
  'acquisition_error',
  'invalid',
];
export const worst = (...s: QualityStatus[]) =>
  s.reduce(
    (a, b) => (SEVERITY.indexOf(b) > SEVERITY.indexOf(a) ? b : a),
    'valid' as QualityStatus,
  );

export interface Validated {
  env: Envelope;
  errors: string[];
  status: QualityStatus;
  notes: string[];
}

export function validate(
  body: unknown,
  auth: { deviceId: string; source: Source },
  now = Date.now(),
): Validated {
  const errors: string[] = [];
  const notes: string[] = [];
  const b = isObj(body) ? body : {};
  if (!isObj(body)) errors.push('corps JSON objet attendu');

  if (b.schemaVersion !== SCHEMA_VERSION)
    errors.push(`schemaVersion : ${SCHEMA_VERSION} attendu`);
  // Source: the source tag and the device must be those of the authenticated credentials.
  if (!SOURCES.includes(b.source as Source))
    errors.push(`source : ${SOURCES.join(', ')} attendu`);
  else if (b.source !== auth.source)
    errors.push(
      `source : « ${String(b.source)} » ne correspond pas à la source authentifiée (${auth.source})`,
    );
  if (id(b.deviceId, 'deviceId', errors) && b.deviceId !== auth.deviceId)
    errors.push(
      `deviceId : « ${String(b.deviceId)} » ne correspond pas à l'appareil authentifié (${auth.deviceId})`,
    );
  if (
    !Number.isInteger(b.seq) ||
    (b.seq as number) < 0 ||
    (b.seq as number) > Number.MAX_SAFE_INTEGER
  )
    errors.push(
      'seq : entier ≥ 0 attendu (compteur par appareil, inchangé lors des renvois)',
    );
  const type = b.type as Envelope['type'];
  if (!ALLOWED_TYPES[auth.source].includes(type))
    errors.push(
      `type : « ${String(b.type)} » non autorisé pour la source ${auth.source} (${ALLOWED_TYPES[auth.source].join(', ')})`,
    );
  time(b.eventTime, 'eventTime', errors, now);
  if (!isAssetTag(b.assetTag))
    errors.push(
      `assetTag : « ${String(b.assetTag)} » absent du registre des équipements`,
    );

  let status: QualityStatus = 'valid';
  const p = isObj(b.payload) ? b.payload : null;
  if (!p) errors.push('payload : objet attendu');
  else if (type === 'measurement') {
    id(p.sampleId, 'payload.sampleId', errors);
    if (p.tankerId !== undefined) id(p.tankerId, 'payload.tankerId', errors);
    if (p.status !== undefined && !DEVICE_STATUSES.includes(p.status as never))
      errors.push(`payload.status : ${DEVICE_STATUSES.join(', ')} attendu`);
    else if (p.status) status = worst(status, p.status as QualityStatus);
    const rs = p.readings;
    if (!Array.isArray(rs) || rs.length > 20)
      errors.push('payload.readings : liste de mesures attendue');
    else {
      const seen = new Set<string>();
      rs.forEach((r: unknown, i) => {
        const f = `payload.readings[${i}]`;
        if (!isObj(r)) return void errors.push(`${f} : objet attendu`);
        const q = r.quantity as Reading['quantity'];
        if (!(q in UNITS))
          return void errors.push(
            `${f}.quantity : ph, conductivity ou temperature attendu`,
          );
        if (seen.has(q)) errors.push(`${f}.quantity : ${q} en double`);
        seen.add(q);
        if (r.unit !== UNITS[q])
          errors.push(
            `${f}.unit : « ${String(r.unit)} » invalide pour ${q} (attendu ${UNITS[q]})`,
          );
        const st = (r.status ?? 'valid') as QualityStatus;
        if (!DEVICE_STATUSES.includes(st as never))
          errors.push(`${f}.status : ${DEVICE_STATUSES.join(', ')} attendu`);
        else status = worst(status, st);
        if (r.value === null) {
          if (st === 'valid')
            errors.push(
              `${f}.value : null seulement avec un statut capteur (sensor_unavailable, acquisition_error…)`,
            );
          return;
        }
        if (typeof r.value !== 'number' || !Number.isFinite(r.value))
          return void errors.push(`${f}.value : nombre ou null attendu`);
        const [lo, hi] = RANGES[q];
        if (r.value < lo || r.value > hi)
          errors.push(
            `${f}.value : ${r.value} hors plage physique [${lo} ; ${hi}] pour ${q}`,
          );
      });
      const missing = REQUIRED_READINGS.filter(
        (q) => !rs.some((r: Obj) => isObj(r) && r.quantity === q),
      );
      if (missing.length) {
        status = worst(status, 'incomplete');
        notes.push(`mesure incomplète : ${missing.join(', ')} manquant(s)`);
      }
    }
  } else if (type === 'evaluation') {
    id(p.evaluationId, 'payload.evaluationId', errors);
    id(p.sampleId, 'payload.sampleId', errors);
    if (p.decision !== 'favorable' && p.decision !== 'unfavorable')
      errors.push('payload.decision : favorable ou unfavorable attendu');
    if (p.route !== 'accept_to_reception' && p.route !== 'reject_tanker')
      errors.push(
        "payload.route : accept_to_reception ou reject_tanker attendu (routage local de l'ESP32)",
      );
    else if (
      (p.decision === 'favorable') !==
      (p.route === 'accept_to_reception')
    )
      errors.push(
        `payload.route : « ${String(p.route)} » incohérent avec la décision « ${String(p.decision)} »`,
      );
    if (typeof p.model !== 'string' || !p.model.trim() || p.model.length > 80)
      errors.push('payload.model : nom du modèle attendu');
    if (
      p.score !== undefined &&
      (typeof p.score !== 'number' || p.score < 0 || p.score > 1)
    )
      errors.push('payload.score : nombre entre 0 et 1 attendu');
    if (
      p.basedOnSeq !== undefined &&
      (!Array.isArray(p.basedOnSeq) ||
        !p.basedOnSeq.every((n) => Number.isInteger(n)))
    )
      errors.push('payload.basedOnSeq : liste de seq attendue');
  } else if (type === 'simulation_status') {
    id(p.startEventId, 'payload.startEventId', errors);
    if (!['received', 'started', 'failed'].includes(p.status as string))
      errors.push('payload.status : received, started ou failed attendu');
    if (p.simSessionId !== undefined)
      id(p.simSessionId, 'payload.simSessionId', errors);
    if (p.lotId !== undefined) id(p.lotId, 'payload.lotId', errors);
    if (
      p.detail !== undefined &&
      (typeof p.detail !== 'string' || p.detail.length > 300)
    )
      errors.push('payload.detail : texte ≤ 300 caractères');
  } else if (type === 'tag_value') {
    const def = typeof p.tag === 'string' ? DMZ_TAGS[p.tag] : undefined;
    if (!def)
      errors.push(
        `payload.tag : « ${String(p.tag)} » n'est pas un tag DMZ autorisé`,
      );
    else {
      if (b.assetTag !== def.asset)
        errors.push(
          `assetTag : le tag ${String(p.tag)} appartient à ${def.asset}`,
        );
      if (p.unit !== def.unit)
        errors.push(
          `payload.unit : « ${String(p.unit)} » invalide pour ${String(p.tag)} (attendu ${def.unit})`,
        );
      if (
        def.unit === 'state'
          ? typeof p.value !== 'string'
          : typeof p.value !== 'number' || !Number.isFinite(p.value)
      )
        errors.push(
          `payload.value : ${def.unit === 'state' ? 'état (texte)' : 'nombre'} attendu`,
        );
    }
    // OPC UA quality → IoT vocabulary
    if (p.quality === 'good') status = 'valid';
    else if (p.quality === 'uncertain') status = 'uncalibrated';
    else if (p.quality === 'bad') status = 'acquisition_error';
    else errors.push('payload.quality : good, uncertain ou bad attendu');
  }

  if (
    typeof b.assetTag === 'string' &&
    !isAssetTag(b.assetTag) &&
    assetOf(b.assetTag)
  )
    errors.push(
      `assetTag : utiliser l'équipement ${assetOf(b.assetTag)} (et non le sous-élément ${String(b.assetTag)})`,
    );

  return {
    env: b as unknown as Envelope,
    errors,
    status: errors.length ? 'invalid' : status,
    notes,
  };
}
