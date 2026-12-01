/**
 * Asset registry — one set of equipment IDs for the ESP32 prototype, the 3D simulation and the plant.
 *
 * The 13 tags and names come from the 3D model's catalog
 * (`frontend/web-app/app/usine-3d/_lib/catalog.ts`). `members` maps the sub-equipment of an
 * asset (sensors, valves, pumps, DMZ tags) to it, so an event raised on "TT-303" or "FDV-301"
 * is attached to the right asset. `flowsTo` is the product-flow topology used by the
 * investigation service; `cip` lists the assets cleaned by the CIP circuit.
 */
export interface Asset {
  tag: string;
  name: string;
  type:
    | 'transport'
    | 'tank'
    | 'exchanger'
    | 'pipe'
    | 'valve'
    | 'control'
    | 'utility'
    | 'station'
    | 'release';
  zone: string;
  members: string[];
  flowsTo: string[];
}

export const ASSETS: Asset[] = [
  {
    tag: 'TRK-101',
    name: 'Camion-citerne de collecte',
    type: 'transport',
    zone: 'Réception',
    members: ['HSE-101', 'CNX-101', 'TT-101'],
    flowsTo: ['TK-101'],
  },
  {
    tag: 'TK-101',
    name: 'Tank de réception',
    type: 'tank',
    zone: 'Réception',
    members: ['LT-101', 'V-101', 'V-102', 'V-103', 'P-101', 'P-102'],
    flowsTo: ['E-301'],
  },
  {
    tag: 'E-301',
    name: 'Pasteurisateur à plaques HTST (3 sections)',
    type: 'exchanger',
    zone: 'Pasteurisation',
    members: [
      'TT-302',
      'TT-304',
      'TT-305',
      'TT-306',
      'TT-310',
      'TT-311',
      'PI-301',
      'PI-302',
      'PDT-301',
      'AT-305',
      'FT-301',
      'FCV-301',
      'TCV-310',
      'V-305',
      'E-310',
      'TK-310',
      'P-301',
      'P-310',
      'PT-315',
      'V-203',
    ],
    flowsTo: ['HT-301', 'TK-401'],
  },
  {
    tag: 'HT-301',
    name: 'Chambreur (tube de maintien)',
    type: 'pipe',
    zone: 'Pasteurisation',
    members: ['TT-303', 'HT-301'],
    flowsTo: ['FDV-301'],
  },
  {
    tag: 'FDV-301',
    name: 'Vanne de dérivation 3 voies',
    type: 'valve',
    zone: 'Pasteurisation',
    members: ['FDV-301'],
    flowsTo: ['E-301', 'TK-101'],
  },
  {
    tag: 'CP-301',
    name: 'Armoire de commande du pasteurisateur',
    type: 'control',
    zone: 'Pasteurisation',
    members: ['CP-301'],
    flowsTo: [],
  },
  {
    tag: 'TK-401',
    name: 'Tank tampon lait pasteurisé',
    type: 'tank',
    zone: 'Refroidissement',
    members: [
      'LT-401',
      'TT-401',
      'TT-402',
      'TT-403',
      'V-401',
      'P-401',
      'P-402',
      'CH-401',
    ],
    flowsTo: ['T-501', 'T-502', 'T-503'],
  },
  ...[1, 2, 3].map((i): Asset => ({
    tag: `T-50${i}`,
    name: `Cuve de stockage T-50${i}`,
    type: 'tank',
    zone: 'Stockage',
    members: [`LT-50${i}`, `TT-50${i}`, `V-5${i}1`, `V-5${i}2`],
    flowsTo: ['ST-601'],
  })),
  {
    tag: 'ST-601',
    name: 'Station MilkScan AI 2 — vérification post-procédé',
    type: 'station',
    zone: 'Vérification',
    members: ['AT-601', 'AT-602', 'AT-602C', 'AT-603', 'TT-601', 'SV-601'],
    flowsTo: ['REL-701'],
  },
  {
    tag: 'REL-701',
    name: 'Poste de libération des lots',
    type: 'release',
    zone: 'Libération',
    members: ['GATE-701'],
    flowsTo: [],
  },
  {
    tag: 'CIP-901',
    name: 'Station NEP (nettoyage en place)',
    type: 'utility',
    zone: 'Utilités',
    members: [
      'TT-901',
      'AT-901',
      'FT-901',
      'P-901',
      'TK-901',
      'TK-902',
      'TK-903',
    ],
    flowsTo: [],
  },
];

/** Assets on the CIP circuit (cleaned in place by CIP-901). */
export const CIP_CIRCUIT = ['E-301', 'HT-301', 'FDV-301', 'TK-401'];
/** CP-301 supervises these assets (recorder and HMI). */
export const CONTROLLED_BY_CP301 = ['E-301', 'HT-301', 'FDV-301'];

const BY_TAG = new Map(ASSETS.map((a) => [a.tag, a]));
const MEMBER_OF = new Map<string, string>();
for (const a of ASSETS) {
  MEMBER_OF.set(a.tag, a.tag);
  for (const m of a.members) if (!MEMBER_OF.has(m)) MEMBER_OF.set(m, a.tag);
}

export const getAsset = (tag: string) => BY_TAG.get(tag) ?? null;
export const isAssetTag = (tag: unknown): tag is string =>
  typeof tag === 'string' && BY_TAG.has(tag);

/** Asset an equipment/sensor/valve/DMZ tag belongs to ("TT-303" → "HT-301"), or null. */
export const assetOf = (
  equipmentOrTag: string | null | undefined,
): string | null => (equipmentOrTag && MEMBER_OF.get(equipmentOrTag)) || null;

/**
 * Relation between two assets for incident investigation:
 * same asset, direct product-flow neighbour, two hops away, shared CIP circuit, shared control.
 */
export type Relation =
  | 'same_asset'
  | 'upstream'
  | 'downstream'
  | 'two_hops'
  | 'cip_circuit'
  | 'control'
  | 'unrelated';

export function relationOf(
  incidentAsset: string,
  eventAsset: string,
): Relation {
  if (incidentAsset === eventAsset) return 'same_asset';
  const inc = BY_TAG.get(incidentAsset);
  const ev = BY_TAG.get(eventAsset);
  if (!inc || !ev) return 'unrelated';
  if (ev.flowsTo.includes(incidentAsset)) return 'upstream';
  if (inc.flowsTo.includes(eventAsset)) return 'downstream';
  const hop2 = (a: Asset, b: string) =>
    a.flowsTo.some((n) => BY_TAG.get(n)?.flowsTo.includes(b));
  if (hop2(ev, incidentAsset) || hop2(inc, eventAsset)) return 'two_hops';
  const onCip = (t: string) => CIP_CIRCUIT.includes(t);
  if (
    (eventAsset === 'CIP-901' && onCip(incidentAsset)) ||
    (incidentAsset === 'CIP-901' && onCip(eventAsset))
  )
    return 'cip_circuit';
  const ctl = (t: string) => CONTROLLED_BY_CP301.includes(t);
  if (
    (eventAsset === 'CP-301' && ctl(incidentAsset)) ||
    (incidentAsset === 'CP-301' && ctl(eventAsset))
  )
    return 'control';
  return 'unrelated';
}

/**
 * Selected industrial tags exposed by the plant DMZ (read-only OPC UA mirror). Each tag is
 * bound to one asset and one unit: a DMZ message for another asset or unit is invalid.
 */
export const DMZ_TAGS: Record<
  string,
  { asset: string; signal: string; unit: string }
> = {
  'TT-101': { asset: 'TRK-101', signal: 'temperature', unit: '°C' },
  'LT-101': { asset: 'TK-101', signal: 'level', unit: '%' },
  'FT-301': { asset: 'E-301', signal: 'flow', unit: 'L/h' },
  'TT-306': { asset: 'E-301', signal: 'temperature_regen', unit: '°C' },
  'PDT-301': { asset: 'E-301', signal: 'pressure_differential', unit: 'bar' },
  'TT-303': { asset: 'HT-301', signal: 'temperature_hold', unit: '°C' },
  'FDV-301': { asset: 'FDV-301', signal: 'position', unit: 'state' },
  'TT-401': { asset: 'TK-401', signal: 'temperature', unit: '°C' },
  'LT-401': { asset: 'TK-401', signal: 'level', unit: '%' },
  'LT-501': { asset: 'T-501', signal: 'level', unit: '%' },
  'LT-502': { asset: 'T-502', signal: 'level', unit: '%' },
  'LT-503': { asset: 'T-503', signal: 'level', unit: '%' },
  'TT-901': { asset: 'CIP-901', signal: 'temperature_return', unit: '°C' },
  'AT-901': { asset: 'CIP-901', signal: 'conductivity', unit: 'mS/cm' },
};
