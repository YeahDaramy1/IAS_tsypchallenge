# Partie développement — plateforme d'ingestion MilkScan AI

La plateforme reçoit, contrôle, conserve et relie les événements de l'usine laitière. Elle **ne note pas la
qualité du lait** : l'évaluation est faite sur place par l'ESP32 ; la plateforme l'enregistre, en vérifie la
cohérence et en tire, au plus une fois, l'ordre `production_start`. Les modèles de qualité du lait relèvent
du service `fastapi-ai`, hors de ce document.

Code : `backend/api/src/platform/` (NestJS, module `PlatformModule`), firmware `iot/esp32-milkscan/`,
simulateur `backend/api/scripts/iot-device-sim.mjs`, pages du tableau de bord dans `frontend/web-app`.

## 1. Une API d'ingestion, trois sources

| Source (`source`) | Émetteur | Transport | Types admis |
|---|---|---|---|
| `physical_iot` | ESP32 de réception (TRK-101) | REST / HTTPS, `POST /api/v1/ingest` | `measurement`, `evaluation` |
| `simulation_3d` | jumeau numérique 3D (`/usine-3d`), via le relais serveur du front (`/api/sim/*`) | API de simulation : même `POST /api/v1/ingest` + `GET /api/v1/sim/commands` (SSE) + `POST /api/v1/twin/telemetry` | `measurement`, `evaluation`, `simulation_status` |
| `dmz_tag` | passerelle DMZ de l'usine (tags industriels sélectionnés) | REST / HTTPS, `POST /api/v1/ingest` | `tag_value` |

Chaque appareil est déclaré dans `PLATFORM_DEVICES` (`id:source:clé`, séparés par des virgules). Un appareil
ne peut publier que pour **sa** source : un ESP32 qui annonce `simulation_3d` est rejeté.

Clés de développement par défaut (hors production uniquement) :
`esp32-recv-01:physical_iot:dev-esp32-key`, `sim-3d:simulation_3d:dev-sim-key`, `dmz-gw-01:dmz_tag:dev-dmz-key`.
En production, `PLATFORM_DEVICES` est **obligatoire**.

## 2. Authentification obligatoire

- Toute écriture d'appareil porte `X-Device-Id` et `X-Device-Key`. Sans en-têtes ou avec une mauvaise clé : **401**.
  Les clés sont comparées par empreinte SHA-256 en temps constant (`timingSafeEqual`).
- La télémétrie du jumeau (`POST /api/v1/twin/telemetry`, `DELETE /api/v1/twin`) exige une source `simulation_3d` ;
  l'ancienne clé optionnelle `TWIN_API_KEY` est supprimée.
- Les saisies des opérateurs (`POST /api/v1/manual-events`) exigent la session (cookie `milkscan_session`) ;
  l'auteur est pris dans la session, pas dans le corps.

## 3. Contrat d'un enregistrement (v2)

```json
{
  "schemaVersion": 2,
  "source": "physical_iot",
  "deviceId": "esp32-recv-01",
  "seq": 1042,
  "type": "measurement",
  "assetTag": "TRK-101",
  "eventTime": "2026-12-01T08:14:03.120Z",
  "payload": {
    "sampleId": "SMP-20261201-0007",
    "tankerId": "CIT-12",
    "status": "valid",
    "readings": [
      { "quantity": "ph", "value": 6.68, "unit": "pH", "status": "valid" },
      { "quantity": "conductivity", "value": 4.9, "unit": "mS/cm", "status": "valid" },
      { "quantity": "temperature", "value": 4.3, "unit": "°C", "status": "valid" }
    ]
  }
}
```

- `seq` : compteur de l'appareil, croissant, persistant (mémoire `Preferences` sur l'ESP32) ; la paire
  `(deviceId, seq)` identifie l'enregistrement.
- `eventTime` : heure de l'événement côté appareil. La plateforme ajoute `receivedAt` (heure d'arrivée).
  **Les deux sont stockées.**
- Évaluation : `{ evaluationId, sampleId, decision: favorable|unfavorable, route: accept_to_reception|reject_tanker, model, score, basedOnSeq[] }`.
- Tag DMZ : `{ tag, value, unit, quality: good|uncertain|bad }`, avec `assetTag` = l'équipement qui porte le tag.

## 4. Validation

Contrôlé à chaque enregistrement (`validation.ts`) :

| Contrôle | Exemple de rejet |
|---|---|
| schéma | `schemaVersion` ≠ 2, type inconnu ou non admis pour la source, champ manquant |
| source | `source` / `deviceId` différents de l'appareil authentifié |
| équipement | `assetTag` hors registre ; un sous-équipement (`TT-101`) au lieu de l'actif (`TK-101`) est signalé avec l'actif attendu |
| unités | pH en `pH`, conductivité en `mS/cm`, température en `°C` ; unité du tag DMZ conforme au registre |
| plages | valeurs hors plage physique (ex. pH 19) |
| horodatage | `eventTime` illisible, plus de 5 min dans le futur, ou plus de 7 jours dans le passé (90 jours pour une saisie manuelle) |
| cohérence | `route` contraire à `decision` ; valeur `null` sans statut non valide |
| doublon | `(deviceId, seq)` déjà reçu (voir § 5) |

### Vocabulaire IoT

- Statut d'une mesure ou d'une lecture : `valid`, `invalid`, `incomplete`, `sensor_unavailable`,
  `uncalibrated`, `acquisition_error`. Une lecture obligatoire absente (pH, conductivité, température) rend
  l'échantillon `incomplete` ; le statut de l'échantillon est le plus défavorable de ses lectures.
- Qualité OPC UA des tags DMZ : `good` → `valid`, `uncertain` → `uncalibrated`, `bad` → `acquisition_error`.
- Décision : `favorable`, `unfavorable`.

## 5. Stockage idempotent et réponses

Clé primaire `platform.events (device_id, seq)`, insertion `ON CONFLICT DO NOTHING`, plus une empreinte
SHA-256 du contenu. Les enregistrements d'un même appareil sont traités en série.

| Réponse | Sens | Ce que fait l'appareil |
|---|---|---|
| **201** `delivered` | enregistré | passe au suivant |
| **409** `duplicate` | déjà reçu ; `samePayload` indique si le contenu est identique | **traité comme livré**, ne renvoie pas |
| **422** `invalid` | **conservé et signalé** (`status: invalid`, `reasons[]`), visible au tableau de bord, exclu des traitements | ne renvoie pas, journalise |
| **401** | authentification refusée | corrige sa configuration |
| **5xx** (503) | stockage indisponible | **renvoie plus tard avec le même `seq`** |

Le firmware ne renvoie que sur erreur réseau ou 5xx (`esp32-milkscan.ino`).

## 6. Registre des équipements

`GET /api/v1/assets` : la liste partagée par le jumeau 3D, les capteurs, la DMZ et les saisies manuelles,
pour que chaque événement porte le même identifiant.

| Tag | Équipement | Tag | Équipement |
|---|---|---|---|
| TRK-101 | camion-citerne de collecte | TK-401 | tank tampon lait pasteurisé |
| TK-101 | tank de réception | T-501 · T-502 · T-503 | cuves de stockage |
| E-301 | pasteurisateur à plaques HTST | ST-601 | station MilkScan AI 2 (vérification post-procédé) |
| HT-301 | chambreur | REL-701 | poste de libération des lots |
| FDV-301 | vanne de dérivation 3 voies | CIP-901 | station NEP |
| CP-301 | armoire de commande du pasteurisateur | | |

Le registre décrit aussi les membres de chaque actif (capteurs, pompes, vannes), le sens du flux
(`flowsTo`), le circuit NEP (E-301, HT-301, FDV-301, TK-401) et les équipements commandés par CP-301. Les tags
DMZ admis (TT-101, LT-101, FT-301, TT-303, TT-306, PDT-301, FDV-301, TT-401, LT-401, LT-501..503, TT-901,
AT-901) sont rattachés à leur actif et à leur unité.

## 7. Services

| Service | Routes | Rôle |
|---|---|---|
| Événements et séries temporelles | `GET /api/v1/events?asset=&source=&type=&status=&from=&to=&limit=` · `GET /api/v1/timeseries?asset=&signal=&source=&from=&to=` | journal de tous les enregistrements (valides et invalides) ; séries par signal pour les mesures et les tags |
| Vue d'ingestion | `GET /api/v1/ingest/overview` · `GET /api/v1/ingest/stream` (SSE) | compteurs 201 / 409 / 422, appareils et dernière activité, comptes par source et statut, ordres de démarrage |
| Événements manuels et rappels | `POST /api/v1/manual-events` (session) · `GET /api/v1/manual-events?asset=&kind=&lot=` · `GET /api/v1/reminders` | changement de filtre, de bobine, de produit, micro-arrêt (durée obligatoire), autre ; `reminderHours` planifie un rappel (`ok`, `due_soon`, `overdue`) |
| Généalogie des lots | `GET /api/v1/lots` · `GET /api/v1/lots/:lotId/genealogy?session=` | camion → échantillon → évaluation → `production_start` → lot → cuve → vérification → libération, avec la source de chaque maillon, les interventions rattachées et les maillons manquants |
| Investigation | `POST /api/v1/investigations` | voir § 9 |

Schéma PostgreSQL `platform`, créé au démarrage : `events`, `timeseries`, `samples`, `readings`,
`evaluations`, `production_starts`, `manual_events`. Sans base, la plateforme fonctionne en mémoire.

## 8. Logique de décision

1. L'**ESP32 évalue et oriente localement** : relais d'acceptation (broche 26) ou de refus du camion
   (broche 27). Le réseau n'est pas sur le chemin de la décision.
2. Il publie la mesure puis l'évaluation. La plateforme **enregistre l'évaluation**, quelle qu'elle soit.
3. La plateforme émet `production_start` **seulement** si :
   l'évaluation est validée et non dupliquée, la décision est `favorable`, et l'échantillon référencé est
   `valid` (un échantillon `incomplete`, `sensor_unavailable`, `uncalibrated`… ne démarre rien ; la raison
   est renvoyée dans `noStart`).
4. Un seul démarrage par échantillon (`production_starts` unique sur `sample_id`, identifiant `ps-<sampleId>`) :
   renvois, doublons et seconde évaluation favorable n'en créent pas d'autre.
5. L'ordre part vers la simulation par `GET /api/v1/sim/commands` (SSE, renvoyé toutes les 10 s tant qu'il
   n'est pas accusé). La simulation accuse par `simulation_status` : `received`, puis `started` (avec le
   `lotId` créé) ou `failed`. Cycle : `pending → delivered → received → started | failed`.

## 9. Investigation

Entrée : `{ assetTag, incidentAt, windowHours = 24, description?, sources? }`. Sortie : `incident`,
`relatedAssets`, `candidates` (30 au plus, classés), `timeline` pour la chronologie du tableau de bord,
`method` et `missing`.

Sources examinées : événements de la plateforme (les enregistrements `invalid` sont exclus), événements
manuels, alarmes et avertissements du jumeau. Score déterministe et expliqué :

```
score = 0,40 × relation + 0,35 × gravité + 0,25 × proximité temporelle
```

Relation avec l'équipement de l'incident, de la plus forte à la plus faible : même actif, amont, aval, à deux
étapes, même circuit NEP, commande (CP-301). Chaque candidat porte ses preuves (relation, écart de temps,
statut, valeur). C'est un classement d'aide à l'enquête, pas une cause établie.

## 10. Séparation physique / simulé

La source est portée par chaque ligne (`events.source`, `timeseries.source`, `samples.source`, ordres de
démarrage, lots) et affichée partout au tableau de bord (étiquettes « IoT physique », « Simulation 3D »,
« DMZ usine », « Saisie manuelle »). Les filtres `source=` des routes de lecture et de l'investigation
permettent de ne regarder qu'une source. Une donnée simulée n'est jamais présentée comme une mesure réelle.

## 11. Tableau de bord

| Page | Contenu |
|---|---|
| `/iot` | chaîne d'ingestion 201 / 409 / 422, appareils, ordres `production_start`, journal, échantillons |
| `/consommables/interventions` | saisie d'un événement manuel et liste |
| `/consommables/rappels` | rappels de maintenance en retard / bientôt / à jour |
| `/production/lots` | généalogie d'un lot |
| `/investigation/incidents` | incident + équipement → événements classés avec preuves et chronologie |

## 12. Lancer et tester

1. Base et API : `docker start ias-postgres` (ou `docker compose up -d postgres`), puis
   `cd backend/api && npm run start:dev` (port 3001).
2. Front : `cd frontend/web-app && npm run dev -- -p 3010`. Connexion avec le compte de démo (`.env.example`).
3. Sources simulées, depuis `backend/api` : `npm run iot:sim <scénario>`.
   - `favorable` : un démarrage ;
   - `unfavorable` : camion refusé ;
   - `retry` : 409, un seul démarrage ;
   - `incomplete` et `sensor` : aucun démarrage ;
   - `invalid` : 422 et 401 ;
   - `dmz` : tags industriels ;
   - `all` : tous les scénarios.
4. Tests : `npx jest` (`src/platform/platform.spec.ts` couvre l'authentification, la validation,
   l'idempotence, les deux horodatages, le vocabulaire, le démarrage sur favorable uniquement, la séparation
   des sources, la DMZ, les accusés et la généalogie, les rappels, le registre et l'investigation).
5. ESP32 réel : `iot/esp32-milkscan/README.md`.

## 13. Limites connues

- **Clé de la simulation côté serveur uniquement.** Le navigateur appelle le relais du front, sans secret :
  `POST /api/sim/telemetry`, `POST /api/sim/ingest` et `GET /api/sim/commands` (SSE). Ces route handlers Next.js
  ajoutent `X-Device-Id` / `X-Device-Key` à partir de `SIM_DEVICE_ID` / `SIM_DEVICE_KEY` (variables serveur, sans
  préfixe `NEXT_PUBLIC_`) et renvoient le statut de l'API. En production, sans ces variables, le relais répond 500
  (défauts de développement `sim-3d` / `dev-sim-key` seulement hors production). `/api/sim/ingest` ne relaie que
  les accusés de la simulation (`source: simulation_3d`, `deviceId` configuré, `type: simulation_status`), sinon 403.
  `GET /api/v1/sim/commands` s'authentifie désormais par en-têtes : plus de clé dans les URL ni dans les journaux.
- **Risque restant :** le relais est appelable par toute personne qui atteint le front, tant que le jumeau n'a
  pas d'authentification des utilisateurs. Elle peut publier de la télémétrie ou des accusés sous la source
  `simulation_3d` (jamais `physical_iot` ni `dmz_tag`). À fermer en exigeant la session sur `/api/sim/*`.
- Les routes de lecture et `POST /api/v1/investigations` ne demandent pas de session, comme le reste du
  tableau de bord de démonstration.
- Le firmware n'a pas été compilé ni testé sur carte ici ; les sondes doivent être étalonnées
  (`PROBES_CALIBRATED`), sinon les lectures sont publiées `uncalibrated`.
- La règle d'évaluation de l'ESP32 est une règle de démonstration, pas un modèle validé. Les mesures
  physico-chimiques n'établissent pas la sécurité microbiologique du lait, et la plateforme ne déclare
  jamais un lot sûr ou contaminé.

## 14. ESP32 analyseur de liquides via MQTT (pont)

Le croquis `iot/esp32-liquid-analyzer` (pH, conductivité DJS-1, température DS18B20, écran LCD ; réglages Wi-Fi et
broker dans `config.h`) publie une mesure toutes les 5 s sur un broker Mosquitto en TLS (port 8883), au lieu
d'appeler l'API :

| Sujet | Contenu |
|---|---|
| `lab/liquid01/data` | `{"ph":6.62,"temperature_c":4.31,"conductivity_mS_cm":4.812,"ph_ok":true,"temp_ok":true,"ec_ok":true,"liquid":"Milk","confidence":87}` |
| `lab/liquid01/status` | `online` / `offline` (retenu, dernière volonté) |

Le pont `backend/api/scripts/mqtt-bridge.mjs` s'abonne au broker et transmet chaque mesure à
`POST /api/v1/ingest` sous forme d'enregistrement `measurement` v2 (`source: physical_iot`) :

- pH, conductivité (mS/cm) et température (°C) deviennent les trois lectures ; `ph_ok: false` ou
  `temp_ok: false` (le croquis remplace alors la température par 25 °C) donnent une lecture
  `sensor_unavailable` à valeur nulle, jamais une fausse mesure ; `ec_ok: false` (sonde de conductivité hors du
  liquide), une valeur hors des plages de la plateforme (conductivité > 25 mS/cm) ou un pH bloqué à 0 / 14
  donnent une lecture `acquisition_error` sans valeur, et les autres lectures de l'échantillon sont conservées ;
- `liquid` / `confidence` (reconnaissance faite par l'ESP32) sont affichés par le pont, pas transmis ;
- `eventTime` est l'heure de réception par le pont (le croquis n'a pas d'horloge) ; la plateforme ajoute
  `receivedAt` ;
- `seq` croît même après un redémarrage ; erreur réseau ou 5xx : nouvel essai avec le même `seq` ; 409 est
  traité comme livré ; 401 arrête le pont ;
- une mesure au plus toutes les `MIN_INTERVAL_S` secondes (5 par défaut, le rythme du croquis ; augmenter pour
  créer moins d'échantillons).

Où apparaissent ces mesures :

- **Tableau de bord** : panneau « Prototype ESP32 · réception TRK-101 » (pH, conductivité à 25 °C, température),
  rafraîchi toutes les 5 s, avec l'âge de la mesure ; au-delà de 90 s elle est grisée (« capteur hors ligne ? »).
- **Usine 3D** : tant que le camion attend la décision à la réception, la dernière mesure fraîche (< 90 s)
  remplace les valeurs simulées du lot (pH, conductivité, température, capteur TT-101) et s'affiche à côté des
  boutons Accepter / Refuser (« Mesure réelle du prototype ESP32 »). La décision reste à l'opérateur. Désactivable
  dans Options → « Mesures du prototype ESP32 à la réception ». Le reste de la ligne reste simulé.
- **Capteurs IoT** (`/iot`) : chaque échantillon avec ses trois lectures.

Le pont **n'envoie jamais d'évaluation** : la reconnaissance du liquide faite par l'ESP32 (eau, lait, eau
salée, vinaigre) n'est pas une décision d'acceptation, donc ces mesures ne déclenchent aucun
`production_start`. Elles apparaissent sur `/iot` et dans les séries temporelles de `TRK-101`.

Lancement (API démarrée, broker joignable), depuis `backend/api`, avec les variables `MQTT_*` dans `.env`
(voir `.env.example`) :

```bash
npm run iot:mqtt-check     # se connecte au broker, affiche la première mesure reçue, s'arrête (sans l'API)
npm run iot:mqtt-bridge    # transmet les mesures à la plateforme
```

Le pont vérifie le certificat du broker avec `MQTT_CA` (le `ca.crt` du broker, ou son `server.crt` s'il
utilise un seul certificat auto-signé). Si le nom du certificat (`CN=mosquitto`) ne correspond pas à
l'adresse du broker, ajouter `MQTT_SKIP_HOSTNAME=1` : la chaîne reste vérifiée, seul le nom d'hôte ne l'est
pas (équivalent de `mosquitto_sub --insecure`). Sans `MQTT_CA`, le pont refuse de démarrer, sauf
`MQTT_INSECURE=1` (aucune vérification, essai de labo uniquement).

Par défaut le pont publie en tant que `esp32-recv-01` (clé de développement). Pour un appareil distinct,
le déclarer dans `PLATFORM_DEVICES` (ex. `esp32-liquid-01:physical_iot:<clé>`, en gardant les autres
appareils) et passer `ESP_ID` / `ESP_KEY` au pont.

Limites : côté ESP32, `secureClient.setInsecure()` chiffre le trafic sans vérifier le broker ; pour
l'authentifier, charger son `ca.crt` avec `secureClient.setCACert(...)`. Testé avec un broker TLS local et un
ESP32 simulé (messages identiques à ceux du croquis), pas avec la carte réelle.

