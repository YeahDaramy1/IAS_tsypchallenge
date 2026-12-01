# Firmware ESP32 — station de réception MilkScan AI

Prototype IoT du schéma (bloc 1) : mesure un échantillon de lait cru, l'envoie à l'API, puis envoie
son évaluation. Voir l'architecture complète dans [`docs/iot.md`](../../docs/iot.md).

## Matériel

| Élément | Broche ESP32 |
| --- | --- |
| Sonde pH DFRobot SEN0161 (sortie analogique) | GPIO 34 |
| Conductivimètre DFRobot DFR0300 (sortie analogique) | GPIO 35 |
| Sonde de température DS18B20 (résistance de rappel 4,7 kΩ) | GPIO 4 |
| Bouton BOOT (prise d'échantillon) | GPIO 0 |
| Relais d'acceptation (vanne de dépotage / voyant vert) | GPIO 26 |
| Voyant de refus (camion refusé) | GPIO 27 |
| LED d'activité | GPIO 2 |

## Mise en route

1. Arduino IDE : carte **ESP32 Dev Module** ; bibliothèques **ArduinoJson** (v7), **OneWire**, **DallasTemperature**.
2. Copier `config.example.h` en `config.h` (ignoré par git) : Wi-Fi, `API_URL`, `DEVICE_ID`, `DEVICE_KEY`
   (doivent correspondre à une entrée `PLATFORM_DEVICES` de l'API, source `physical_iot`) et, en HTTPS, le certificat racine `API_ROOT_CA`.
3. Étalonner `PH_SLOPE` / `PH_OFFSET` (tampons pH 4 et 7) et `EC_K` (solution 12,88 mS/cm), puis
   passer `PROBES_CALIBRATED` à 1 : tant qu'il vaut 0, les mesures sont envoyées « uncalibrated » et
   ne peuvent pas déclencher de démarrage.
4. Téléverser, ouvrir le moniteur série (115200), appuyer sur **BOOT** : l'ESP32 affiche les accusés de l'API.

## Comportement

- Contrat v2 : `POST /api/v1/ingest`, source `physical_iot`, équipement `TRK-101`. La clé d'idempotence est
  `(deviceId, seq)` : `seq` est enregistré en mémoire flash, augmenté une fois par enregistrement et réutilisé
  à chaque nouvel essai. Une réponse perdue ne crée donc jamais de doublon (l'API répond 409, considéré comme livré).
- Chaque mesure porte son statut : `valid`, `sensor_unavailable` (DS18B20 absente), `acquisition_error`
  (entrée analogique bloquée), `uncalibrated` (sondes non étalonnées).
- **Évaluation et routage locaux** : la station décide elle-même (`accept_to_reception` → relais de dépotage,
  `reject_tanker` → voyant de refus), même si la plateforme est injoignable. La plateforme enregistre ensuite
  l'évaluation et n'envoie `production_start` qu'après un événement favorable validé et non dupliqué.
- 201, 409, 422 et 401 sont des réponses définitives ; seuls les échecs réseau et les 5xx sont retentés.
- La règle d'évaluation est la règle de démonstration du jumeau 3D (pH 6,4–7,0 ; EC25 3,5–6,5 mS/cm),
  pas un modèle validé.

> Ce firmware n'a pas encore été compilé ni testé sur une carte réelle.
