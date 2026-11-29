# IAS_tsypchallenge

| Service | Stack | Path | Port |
|---|---|---|---|
| Web app | Next.js 16 + Tailwind 4 | `frontend/web-app` | 3000 |
| API | NestJS 11 | `backend/api` | 3001 |
| AI service | FastAPI (Python 3.14) | `fastapi-ai` | 8000 |

## Setup

Each service has a `.env.example`; copy it to `.env` (`.env.local` for the web app).

```bash
cd frontend/web-app && npm install && npm run dev
```

```bash
cd backend/api && npm install && npm run start:dev
```

```bash
cd fastapi-ai && python3 -m venv venv && venv/bin/pip install -r requirements.txt && venv/bin/uvicorn app.main:app --reload --port 8000
```

Health checks: `GET http://localhost:3001/` and `GET http://localhost:8000/health`.

## Jumeau numérique 3D (démonstration)

Route `http://localhost:3000/usine-3d` de la web app : simulation interactive de la ligne (réception, MilkScan AI 1,
pasteurisation avec vanne de dérivation, refroidissement, stockage, MilkScan AI 2, libération). Valeurs simulées,
règle de démonstration configurable. Documentation : [`frontend/web-app/app/usine-3d/README.md`](frontend/web-app/app/usine-3d/README.md).
