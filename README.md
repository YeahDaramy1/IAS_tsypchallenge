# IAS_tsypchallenge

| Service | Stack | Path | Port |
|---|---|---|---|
| Web app | Next.js 16 + Tailwind 4 | `frontend/web-app` | 3000 |
| API | NestJS 11 | `backend/api` | 3001 |
| AI service | FastAPI (Python 3.14) | `fastapi-ai` | 8000 |
| PostgreSQL 18 | Docker Compose | `docker-compose.yml` | 5433 |

## Setup

Each service has a `.env.example`; copy it to `.env` (`.env.local` for the web app). So does the repo root, for the database.

Start the database first (needs Docker Desktop running):

```bash
docker compose up -d --wait
```

Connection string: `postgresql://ias:ias_dev_password@localhost:5433/ias` (the AI service uses the `postgresql+psycopg://` prefix). Open a SQL shell with `docker exec -it ias-postgres psql -U ias -d ias`. Data persists in the `pgdata` volume; `docker compose down -v` wipes it.

```bash
cd frontend/web-app && npm install && npm run dev
```

```bash
cd backend/api && npm install && npm run start:dev
```

```bash
cd fastapi-ai && python3 -m venv venv && venv/bin/pip install -r requirements.txt && venv/bin/uvicorn app.main:app --reload --port 8000
```

Health checks: `GET http://localhost:3001/health` (API and PostgreSQL, the database is optional) and `GET http://localhost:8000/health`.

## MilkScan AI — API v1

- **Capteurs V8** (pH, conductivité, turbidité, température) : `POST http://localhost:8000/api/v1/sensors/analyze`
- **Capteur IoT 18 canaux** (matière grasse) : `POST http://localhost:8000/api/v1/iot/predict`

Description des modèles : [fastapi-ai/README.md](fastapi-ai/README.md). Notebooks : [`notebooks/`](notebooks/). Guide d'intégration (routes, format, exemples JS / ESP32) : [fastapi-ai/docs/API.md](fastapi-ai/docs/API.md). Documentation interactive : `http://localhost:8000/docs`. Page de test : `http://localhost:8000/milkscan`.

```bash
docker compose up -d --build fastapi-ai
```

## Jumeau numérique 3D (démonstration)

Route `http://localhost:3000/usine-3d` de la web app : simulation interactive de la ligne (réception, MilkScan AI 1,
pasteurisation avec vanne de dérivation, refroidissement, stockage, MilkScan AI 2, libération). Valeurs simulées,
règle de démonstration configurable. Documentation : [`frontend/web-app/app/usine-3d/README.md`](frontend/web-app/app/usine-3d/README.md).

## MilQ — supervision temps réel de la laiterie (dossier `milq/`)

Plateforme Python distincte : usine OPC UA simulée, API FastAPI, InfluxDB, Grafana, moteur de règles, chatbot local et
module d'exposition des lots après incident. Elle se lance depuis son dossier : voir [`milq/README.md`](milq/README.md)
et [`milq/docs/module_exposition_lots.md`](milq/docs/module_exposition_lots.md).

```bash
cd milq && python -m unittest discover -s tests -v
```
