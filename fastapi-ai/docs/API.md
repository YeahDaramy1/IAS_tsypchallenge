# MilkScan AI — API v1 : guide d'intégration

Deux parties indépendantes :

| Partie | Capteurs | Ce que l'API renvoie | État |
|---|---|---|---|
| **Capteurs V8** `/api/v1/sensors` | pH SEN0161, conductivité DFR0300, température DS18B20, turbidité SEN0189, résazurine (optionnel) | Conductivité ramenée à 25 °C, indicateurs pH / conductivité (habituel / à surveiller / anormal), et classification GOOD/BAD **quand** un modèle réel existe | Utilisable maintenant (indicateurs). GOOD/BAD : `available: false` tant qu'il n'y a pas de données de laboratoire |
| **IoT 18 canaux** `/api/v1/iot` | Capteur multi-bandes 18 canaux (type AS7265x) | Matière grasse en % + fiabilité de la mesure | API stable, **modèle simulé** (`simulated: true`) : à ré-entraîner sur de vraies mesures |

> Aucune de ces mesures ne prouve la sécurité microbiologique du lait. Les plages des indicateurs sont indicatives et doivent être validées avec le laboratoire.

---

## 1. Lancer le service

**Avec Docker**, depuis la racine du projet :

```bash
docker compose up -d --build fastapi-ai
```

**Sans Docker :**

```bash
cd fastapi-ai && python3 -m venv venv && venv/bin/pip install -r requirements.txt && venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000
```

- URL de base : `http://<machine>:8000/api/v1`
- Documentation interactive (tester chaque route dans le navigateur) : `http://<machine>:8000/docs`
- Spécification OpenAPI (générer un client automatiquement) : `http://<machine>:8000/openapi.json`
- Page de test : `http://<machine>:8000/milkscan`

### Configuration

| Variable | Rôle | Défaut |
|---|---|---|
| `MILKSCAN_API_KEY` | Si défini, toutes les routes `/api/v1/sensors/*` et `/api/v1/iot/*` exigent l'en-tête `X-API-Key` | vide (pas de clé) |
| `CORS_ORIGINS` | Sites web autorisés à appeler l'API depuis un navigateur (liste JSON) | `["http://localhost:3000","http://localhost:3001"]` |
| `AI_PORT` | Port exposé par Docker Compose | `8000` |

Un appel depuis un serveur (NestJS, Python…) ou un ESP32 n'est pas concerné par CORS. Seuls les appels faits depuis un navigateur le sont.

### Toutes les routes

| Méthode | Route | Rôle |
|---|---|---|
| `GET` | `/api/v1/health` | Le service est-il prêt ? (jamais protégé par la clé) |
| `GET` | `/api/v1/sensors/info` | Entrées attendues, plages indicatives, état du classifieur |
| `POST` | `/api/v1/sensors/analyze` | Une mesure pH / conductivité / température / turbidité |
| `POST` | `/api/v1/sensors/analyze/batch` | Jusqu'à 1000 mesures |
| `GET` | `/api/v1/iot/model` | Ordre des 18 canaux, métriques, version |
| `GET` | `/api/v1/iot/examples` | Mesures d'exemple avec leur valeur labo |
| `POST` | `/api/v1/iot/predict` | Une mesure 18 canaux → matière grasse |
| `POST` | `/api/v1/iot/predict/batch` | Jusqu'à 1000 mesures |
| `POST` | `/api/v1/iot/predict/csv` | Fichier CSV `ch_1..ch_18` (multipart, champ `file`) |

### Erreurs (toutes les routes)

| Code | Cas |
|---|---|
| `401` | Clé API absente ou fausse |
| `422` | Entrée invalide : champ manquant, valeur hors plage (pH > 14…), pas 18 valeurs, etc. Le champ `detail` liste chaque erreur (`loc`, `msg`) |
| `503` | Modèle absent sur le serveur |

---

## 2. Capteurs V8 — `/api/v1/sensors`

### `POST /api/v1/sensors/analyze`

Requête :

```json
{
  "sample_id": "TANK-1-2026-11-29T08:00",
  "ph": 6.65,
  "conductivity_uScm": 4500,
  "temperature_C": 22.0,
  "turbidity_raw": 0.62,
  "resazurin_score": null,
  "ec_temperature_compensated": false
}
```

| Champ | Obligatoire | Description |
|---|---|---|
| `ph` | oui | pH, 0 à 14 (sonde calibrée) |
| `conductivity_uScm` | oui | Conductivité en **µS/cm** (1 mS/cm = 1000 µS/cm) |
| `temperature_C` | oui | Température du lait au moment de la mesure |
| `turbidity_raw` | non | Valeur brute du SEN0189. Elle est renvoyée mais pas interprétée (pas d'étalonnage) |
| `resazurin_score` | non | Seulement si le test résazurine est réellement réalisé |
| `ec_temperature_compensated` | non | `true` si la sonde envoie déjà une conductivité compensée à 25 °C (sinon l'API la calcule : EC25 = EC / (1 + 0,02 × (T − 25))) |
| `sample_id` | non | Renvoyé tel quel |

Réponse `200` (abrégée) :

```json
{
  "sample_id": "TANK-1-2026-11-29T08:00",
  "conductivity_25C_mScm": 4.787,
  "overall_status": "normal",
  "overall_status_label": "habituel",
  "indicators": [
    { "key": "ph", "label": "pH", "value": 6.65, "unit": "", "status": "normal",
      "status_label": "habituel", "message": "pH habituel pour un lait cru frais." },
    { "key": "conductivity_25C", "label": "Conductivité à 25 °C", "value": 4.787, "unit": "mS/cm",
      "status": "normal", "status_label": "habituel", "message": "Conductivité habituelle." },
    { "key": "temperature", "status": "normal", "...": "..." },
    { "key": "turbidity", "status": "not_interpreted", "...": "..." },
    { "key": "resazurin", "status": "unknown", "...": "..." }
  ],
  "classification": {
    "available": false, "label": null, "probability_bad": null,
    "reason": "Aucun modèle entraîné sur des mesures réelles du prototype avec labels de laboratoire."
  },
  "disclaimer": "Indicateurs indicatifs, à valider avec le laboratoire. ..."
}
```

**Valeurs de `status`** (codes stables, à utiliser dans le code ; `status_label` est le texte français à afficher) :

| `status` | Sens | Couleur conseillée |
|---|---|---|
| `normal` | habituel | vert |
| `watch` | à surveiller | orange |
| `abnormal` | anormal, à vérifier | rouge |
| `unknown` | non mesuré | gris |
| `not_interpreted` | mesuré mais pas interprétable | gris |

`overall_status` est le pire statut entre pH et conductivité.

**Plages indicatives utilisées** (aussi renvoyées par `GET /api/v1/sensors/info`) :

| Mesure | Habituel | À surveiller | Anormal |
|---|---|---|---|
| pH | 6,6 – 6,8 | 6,4 – 6,6 ou 6,8 – 7,0 | < 6,4 (acidification) ou > 7,0 |
| Conductivité à 25 °C (mS/cm) | 4,0 – 5,5 | 3,5 – 4,0 ou 5,5 – 6,5 | < 3,5 ou > 6,5 (souvent associée à une mammite) |
| Température de mesure | 4 – 40 °C | en dehors : vérifier le protocole | — |

**Classification GOOD/BAD.** `classification.available` reste `false` tant qu'aucun modèle n'a été entraîné sur de vraies mesures du prototype avec des labels de laboratoire. Quand il existe, la réponse contient `label` (`"GOOD"` ou `"BAD"`) et `probability_bad`. Si une mesure sort des plages vues à l'entraînement, `available` repasse à `false` avec la raison. **Toujours tester `available` avant d'afficher `label`.**

Pour entraîner ce modèle (au moins 10 mesures GOOD et 10 BAD, labels issus du laboratoire, format du notebook V8 section 5) :

```bash
cd fastapi-ai && venv/bin/python scripts/train_milkscan_sensors.py --data data/MilkScan_prototype_measurements.csv
```

Puis redémarrer le service. Le format de l'API ne change pas.

### Exemple ESP32 (Arduino)

Bibliothèque : *ArduinoJson* (v7). Les fonctions `readPH()`, `readConductivity_uScm()`, `readTemperatureC()` et `readTurbidityRaw()` sont à remplacer par les lectures de ton câblage (ADS1115, OneWire…).

```cpp
#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>

const char* API_URL = "http://192.168.1.50:8000/api/v1/sensors/analyze";  // IP de la machine de l'API
const char* API_KEY = "";                                                  // vide si pas de clé

void sendMeasurement() {
  JsonDocument req;
  req["sample_id"] = String("esp32-") + millis();
  req["ph"] = readPH();
  req["conductivity_uScm"] = readConductivity_uScm();
  req["temperature_C"] = readTemperatureC();
  req["turbidity_raw"] = readTurbidityRaw();
  String body; serializeJson(req, body);

  HTTPClient http;
  http.begin(API_URL);
  http.addHeader("Content-Type", "application/json");
  if (strlen(API_KEY)) http.addHeader("X-API-Key", API_KEY);
  int code = http.POST(body);
  if (code == 200) {
    JsonDocument res; deserializeJson(res, http.getString());
    Serial.printf("État : %s | EC25 : %.2f mS/cm\n",
                  res["overall_status_label"].as<const char*>(), res["conductivity_25C_mScm"].as<float>());
    for (JsonObject i : res["indicators"].as<JsonArray>())
      Serial.printf("  %s : %s\n", i["label"].as<const char*>(), i["status_label"].as<const char*>());
  } else {
    Serial.printf("Erreur HTTP %d : %s\n", code, http.getString().c_str());
  }
  http.end();
}
```

### JavaScript / TypeScript

```ts
type Status = "normal" | "watch" | "abnormal" | "unknown" | "not_interpreted";
type SensorAnalysis = {
  sample_id: string | null;
  conductivity_25C_mScm: number | null;
  overall_status: Status;
  overall_status_label: string;
  indicators: { key: string; label: string; value: number | null; unit: string;
                status: Status; status_label: string; message: string }[];
  classification: { available: boolean; label: "GOOD" | "BAD" | null;
                    probability_bad: number | null; reason: string };
  disclaimer: string;
};

export async function analyzeSensors(m: {
  ph: number; conductivity_uScm: number; temperature_C: number;
  turbidity_raw?: number; resazurin_score?: number; sample_id?: string;
}): Promise<SensorAnalysis> {
  const res = await fetch(`${process.env.MILKSCAN_API_URL}/api/v1/sensors/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-Key": process.env.MILKSCAN_API_KEY ?? "" },
    body: JSON.stringify(m),
  });
  if (!res.ok) throw new Error(`MilkScan ${res.status}: ${JSON.stringify(await res.json())}`);
  return res.json();
}
```

---

## 3. IoT 18 canaux — `/api/v1/iot`

> ⚠️ Modèle entraîné sur des canaux **simulés** (`"simulated": true` dans les réponses). L'API peut être intégrée dès maintenant, mais les valeurs prédites ne sont pas fiables avec un vrai capteur tant que le modèle n'a pas été ré-entraîné.

### L'entrée : 18 valeurs, toujours dans cet ordre

| # | Longueur d'onde | AS7265x (SparkFun) | # | Longueur d'onde | AS7265x (SparkFun) |
|---|---|---|---|---|---|
| 1 | 410 nm | `getCalibratedA()` | 10 | 645 nm | `getCalibratedI()` |
| 2 | 435 nm | `getCalibratedB()` | 11 | 680 nm | `getCalibratedS()` |
| 3 | 460 nm | `getCalibratedC()` | 12 | 705 nm | `getCalibratedJ()` |
| 4 | 485 nm | `getCalibratedD()` | 13 | 730 nm | `getCalibratedT()` |
| 5 | 510 nm | `getCalibratedE()` | 14 | 760 nm | `getCalibratedU()` |
| 6 | 535 nm | `getCalibratedF()` | 15 | 810 nm | `getCalibratedV()` |
| 7 | 560 nm | `getCalibratedG()` | 16 | 860 nm | `getCalibratedW()` |
| 8 | 585 nm | `getCalibratedH()` | 17 | 900 nm | `getCalibratedK()` |
| 9 | 610 nm | `getCalibratedR()` | 18 | 940 nm | `getCalibratedL()` |

Les lettres SparkFun ne suivent **pas** l'ordre des longueurs d'onde (R vient après H, par exemple). Suivre ce tableau.

### `POST /api/v1/iot/predict`

```json
{
  "channels": [4.66416, 5.04753, 5.56042, 5.08488, 3.05989, 2.80229, 3.10301, 2.73483, 1.4341,
               0.335576, 0.00431669, 0.00285084, 0.00795913, 0.0488973, 0.15028, 0.268602,
               0.359105, 0.380576],
  "measurement_id": "tank-1-2026-11-29T08:00"
}
```

Réponse `200` :

```json
{
  "measurement_id": "tank-1-2026-11-29T08:00",
  "fat_percent": 4.679,
  "reliable": true,
  "quality": { "t2": 13.443, "t2_limit": 52.811, "q_ratio": 0.057 },
  "model": { "version": "IoT-18", "simulated": true }
}
```

- `reliable: false` = mesure inhabituelle (capteur sale, bulle, mauvaise lumière…). Ne pas utiliser la valeur : refaire la mesure.
- Envoyer les valeurs avec toute leur précision : arrondir les petits canaux peut rendre la mesure « inhabituelle ».

`/predict/batch` : `{ "measurements": [ { "channels": [...], "measurement_id": "a" }, ... ] }` → `{ "model": {...}, "predictions": [...] }`, dans le même ordre.

### Exemple ESP32 + AS7265x

```cpp
#include "SparkFun_AS7265X.h"   // + WiFi.h, HTTPClient.h, ArduinoJson.h comme plus haut
AS7265X sensor;   // sensor.begin() dans setup()

void sendSpectral() {
  sensor.takeMeasurementsWithBulb();   // toujours la même source de lumière
  float ch[18] = {
    sensor.getCalibratedA(), sensor.getCalibratedB(), sensor.getCalibratedC(),
    sensor.getCalibratedD(), sensor.getCalibratedE(), sensor.getCalibratedF(),
    sensor.getCalibratedG(), sensor.getCalibratedH(), sensor.getCalibratedR(),
    sensor.getCalibratedI(), sensor.getCalibratedS(), sensor.getCalibratedJ(),
    sensor.getCalibratedT(), sensor.getCalibratedU(), sensor.getCalibratedV(),
    sensor.getCalibratedW(), sensor.getCalibratedK(), sensor.getCalibratedL()
  };
  JsonDocument req;
  JsonArray arr = req["channels"].to<JsonArray>();
  for (float v : ch) arr.add(v);
  String body; serializeJson(req, body);

  HTTPClient http;
  http.begin("http://192.168.1.50:8000/api/v1/iot/predict");
  http.addHeader("Content-Type", "application/json");
  if (http.POST(body) == 200) {
    JsonDocument res; deserializeJson(res, http.getString());
    if (res["reliable"]) Serial.printf("Matière grasse : %.2f %%\n", res["fat_percent"].as<float>());
    else                 Serial.println("Mesure inhabituelle : à refaire");
  }
  http.end();
}
```

### Ré-entraîner sur de vraies mesures

CSV `Cow_ID, Fat, ch_1..ch_18` (Fat = analyse labo du même échantillon) :

```bash
cd fastapi-ai && venv/bin/python scripts/train_milkscan_iot.py --data data/mesures_capteur.csv
```

Puis redémarrer le service. Les routes et le format ne changent pas, seul `model.simulated` passe à `false`.
