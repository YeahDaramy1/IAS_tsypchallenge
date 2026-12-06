# IAS_tsypchallenge

| Service | Stack | Path | Port |
|---|---|---|---|
| Web app | Next.js 16 + Tailwind 4 | `frontend/web-app` | 3000 |
| API | NestJS 11 | `backend/api` | 3001 |
| AI service | FastAPI (Python 3.14) | `fastapi-ai` | 8000 |
| PostgreSQL 18 | Docker Compose | `docker-compose.yml` | 5433 |

## Setup

Each service has a `.env.example`; copy it to `.env` (`.env.local` for the web app). So does the repo root, for the database.
Install dependencies once:

```bash
cd frontend/web-app && npm install
```

```bash
cd backend/api && npm install
```

## Run

Start the services in this order, each from the repo root in its own terminal.

**1. Database** (needs Docker Desktop running):

```bash
docker compose up -d --wait
```

Connection string: `postgresql://ias:ias_dev_password@localhost:5433/ias` (the AI service uses the `postgresql+psycopg://` prefix). Open a SQL shell with `docker exec -it ias-postgres psql -U ias -d ias`. Data persists in the `pgdata` volume; `docker compose down -v` wipes it.

**2. API** (http://localhost:3001):

```bash
cd backend/api && npm run start:dev
```

**3. Web app** (http://localhost:3000):

```bash
cd frontend/web-app && npm run dev
```

To run the web app on another port (for example 3010, when 3000 is taken), start it with `-p` and add that origin to the API's CORS list:

```bash
cd frontend/web-app && npm run dev -- -p 3010
```

```bash
cd backend/api && CORS_ORIGIN=http://localhost:3000,http://localhost:3010 npm run start:dev
```

**4. Demo account** (once, with the API running). Uses `DEMO_EMAIL` / `DEMO_PASSWORD` from `backend/api/.env`, or the defaults in [`seed-demo-user.mjs`](backend/api/scripts/seed-demo-user.mjs):

```bash
cd backend/api && npm run seed:demo
```

**5. Optional services**

- AI service (http://localhost:8000):

  ```bash
  cd fastapi-ai && python3 -m venv venv && venv/bin/pip install -r requirements.txt && venv/bin/uvicorn app.main:app --reload --port 8000
  ```

- MilQ chatbot behind the dashboard's chat bubble (API on http://127.0.0.1:8100): see [`milq/README.md`](milq/README.md). The web app reaches it through `MILQ_API_URL` (and `MILQ_API_KEY` if MilQ requires one) in `frontend/web-app/.env.local`.
- Liquid-analyser ESP32 over MQTT (pH, conductivity, temperature): forwards the readings from the Mosquitto broker to the ingestion API, measurements only. Set the `MQTT_*` variables in `backend/api/.env` (see `.env.example` and [docs/iot.md § 14](docs/iot.md)):

  ```bash
  cd backend/api && npm run iot:mqtt-check
  ```

  ```bash
  cd backend/api && npm run iot:mqtt-bridge
  ```

  The sketch is in [`iot/esp32-liquid-analyzer`](iot/esp32-liquid-analyzer/README.md) (copy `config.example.h` to `config.h`).

- Simulated IoT sources for the ingestion page (`favorable`, `unfavorable`, `retry`, `incomplete`, `sensor`, `invalid`, `dmz`, `all`):

  ```bash
  cd backend/api && npm run iot:sim -- favorable
  ```

Health checks: `GET http://localhost:3001/health` (API and PostgreSQL, the database is optional) and `GET http://localhost:8000/health`.

**Stop**: press `Ctrl+C` in the API and web app terminals, then stop the database (data is kept):

```bash
docker compose stop
```

## Checks

```bash
cd frontend/web-app && npm run lint && npx tsc --noEmit && npm run test:usine3d && npm run build
```

```bash
cd backend/api && npm test
```

## MilkScan AI — API v1

- **Capteurs V8** (pH, conductivité, turbidité, température) : `POST http://localhost:8000/api/v1/sensors/analyze`
- **Capteur IoT 18 canaux** (matière grasse) : `POST http://localhost:8000/api/v1/iot/predict`

Description des modèles : [fastapi-ai/README.md](fastapi-ai/README.md). Notebooks : [`notebooks/`](notebooks/). Guide d'intégration (routes, format, exemples JS / ESP32) : [fastapi-ai/docs/API.md](fastapi-ai/docs/API.md). Documentation interactive : `http://localhost:8000/docs`. Page de test : `http://localhost:8000/milkscan`.

```bash
docker compose up -d --build fastapi-ai
```

## Jumeau numérique 3D (démonstration)

Route `/usine-3d` de la web app (http://localhost:3000/usine-3d) : simulation interactive de la ligne (réception, MilkScan AI 1,
pasteurisation avec vanne de dérivation, refroidissement, stockage, MilkScan AI 2, libération). Valeurs simulées,
règle de démonstration configurable. Documentation : [`frontend/web-app/app/usine-3d/README.md`](frontend/web-app/app/usine-3d/README.md).

## MilQ — supervision temps réel de la laiterie (dossier `milq/`)

Plateforme Python distincte : usine OPC UA simulée, API FastAPI, InfluxDB, Grafana, moteur de règles, chatbot local et
module d'exposition des lots après incident. Elle se lance depuis son dossier : voir [`milq/README.md`](milq/README.md)
et [`milq/docs/module_exposition_lots.md`](milq/docs/module_exposition_lots.md).

```bash
cd milq && python -m unittest discover -s tests -v
```
