# MilkScan AI — Project Report

*Repository: `IAS_tsypchallenge` · Report date: 2026-12-01 · Current branch: `feature/milkscan-ai-models`*

---

## 1. The idea

**MilkScan AI is a milk-quality and dairy-plant intelligence platform.** It covers the milk's journey from the tanker truck to the release of a finished batch:

1. **Measure milk at the source.** A low-cost IoT station (ESP32 plus pH, conductivity, temperature and turbidity probes, with an optional 18-channel optical sensor) measures raw milk when the truck arrives.
2. **Turn signals into a decision.** AI models and explainable rules turn those readings into indicators: normal / watch / abnormal, fat content, and a check on whether the measurement can be trusted.
3. **Drive and supervise the plant.** A favourable evaluation starts production in a **3D digital twin** of a dairy line (reception → HTST pasteurisation → cooling → storage → post-process check → release). Every event is validated, stored and traceable.
4. **Help people investigate.** Dashboards, traceability, incident handling, predictive maintenance and a local-LLM chatbot answer operators' questions from real sensor data, and identify which batches may be affected after an incident.

**Core principle across the project: be honest about what the data proves.** Physico-chemical sensors never prove a milk is microbiologically safe. Models trained on simulated or public data are labelled as such (`simulated: true`, `available: false`). Real and simulated data are always shown apart (`ProvenanceBadge`), and no batch is ever declared "contaminated" or "safe" by the software.

### Target architecture (from the team's diagram)

```mermaid
flowchart LR
  subgraph S1["1. Data sources"]
    ESP["ESP32 IoT prototype<br/>real measurements + evaluation"]
    SIM["3D industrial simulation<br/>simulated measurements, equipment states"]
  end
  subgraph S2["2. Communication interfaces"]
    REST["Wi-Fi + REST/HTTPS JSON"]
    SAPI["Simulation API (SSE + status)"]
  end
  subgraph S3["3. Central reception & validation"]
    AUTH["Source authentication"] --> VAL["Schema, IDs, timestamps,<br/>units, provenance"]
    VAL -->|invalid| REJ["422 rejected + reasons"]
    VAL -->|valid| DUP{"Already registered?"}
    DUP -->|yes| ACKD["duplicate ack"]
    DUP -->|no| DB[("PostgreSQL<br/>measurements, events, history")]
  end
  subgraph S4["4. Data exploitation"]
    WEB["Web interface<br/>monitoring, traceability"]
    AI["AI services<br/>anomaly detection, incident ranking"]
  end
  subgraph S5["5. 3D simulation trigger"]
    TRIG{"Favourable evaluation<br/>+ valid sample?"} -->|yes| START["production_start event"]
    TRIG -->|no| NOSTART["No start"]
  end
  ESP --> REST --> AUTH
  SIM --> SAPI --> AUTH
  DB --> WEB
  DB --> AI
  DB --> TRIG
  START -->|start command| SAPI
```

---

## 2. Technology stack

| Layer | Technology | Path | Port |
|---|---|---|---|
| Web app (PWA) | Next.js 16, React, Tailwind 4, three.js / React Three Fiber / drei, Zustand, Recharts | `frontend/web-app` | 3000 |
| Business API | NestJS 11, TypeORM / `pg`, PostgreSQL | `backend/api` | 3001 |
| AI service | FastAPI (Python 3.14), scikit-learn (PLS, Random Forest), joblib | `fastapi-ai` | 8000 |
| Database | PostgreSQL 18 (Docker Compose) | `docker-compose.yml` | 5433 |
| IoT firmware | ESP32 Arduino (ArduinoJson 7, OneWire, DallasTemperature) | `iot/esp32-milkscan` *(digital-twin branch)* | — |
| Plant supervision assistant | Python, OPC UA (asyncua), FastAPI, Ollama (Qwen3 8B), RAG, InfluxDB 2, Grafana, Streamlit | separate stack *(`chatbot-laiterie` branch)* | 8501 / 8000 / 3000 |
| Notebooks | Jupyter / Colab | `notebooks/` | — |
| Spec workflow | Spec Kit (`.specify/`), Claude Code skills | `.specify`, `.claude` | — |

---

## 3. Where the work lives (branches)

Work is spread over several branches. **Nothing beyond the initial scaffold has been merged into `main` yet.**

| Branch | Owner | Location | State | Content |
|---|---|---|---|---|
| `main` | — | origin | scaffold only (`c64dec0`, 2026-11-26) | Empty Next.js / NestJS / FastAPI skeleton |
| `feature/milkscan-ai-models` | Salhi Firas | origin, **current checkout** | 1 commit pushed (`0d7c800`, 2026-11-29) + uncommitted changes | AI models, API v1, Docker |
| `claude/milkscan-3d-digital-twin-4a21a3` | Salhi Firas | **local only** (worktree) | 7 commits + ~78 uncommitted/staged files | 3D digital twin, twin persistence, IoT pipeline, auth, full dashboard navigation |
| `chatbot-laiterie` | — | origin | pushed | Real-time dairy plant supervision chatbot, predictive maintenance |
| `claude/exposition-lots` | — | **local only** (worktree) | 1 commit ahead of `chatbot-laiterie` | Batch-exposure module after an incident |
| `ahmed_akacha` | Ahmed Akacha | origin | 2 commits (2026-11-29/30) | Dashboard sidebar, role-based navigation |
| `ahmed_kbaier` | Ahmed Kbaier | origin | 1 commit (2026-11-28) | Login and signup pages |

The two teammate branches (sidebar, auth pages) have already been brought into the digital-twin worktree, where they are staged.

---

## 4. Progress by component

### 4.1 AI models and the FastAPI AI service ✅ committed (`feature/milkscan-ai-models`)

#### Model 1 — Sensors V8 (pH, conductivity, turbidity, temperature)

Hardware: pH SEN0161, conductivity DFR0300, temperature DS18B20, turbidity SEN0189, optional resazurin test.

**What works now (`POST /api/v1/sensors/analyze`):**
- Conductivity normalised to 25 °C: `EC25 = EC / (1 + 0.02 × (T − 25))`. It is skipped when the probe already compensates.
- Indicative ranges, still to be validated with a laboratory:

| Measure | Normal | Watch | Abnormal |
|---|---|---|---|
| pH | 6.6–6.8 | 6.4–6.6 or 6.8–7.0 | < 6.4 (acidification) or > 7.0 |
| EC at 25 °C (mS/cm) | 4.0–5.5 | 3.5–4.0 or 5.5–6.5 | < 3.5 or > 6.5 (often mastitis) |

- GOOD/BAD classification: the response format is ready, but it returns `available: false` until a model is trained on real prototype measurements with laboratory labels (at least 10 GOOD and 10 BAD). Script: `scripts/train_milkscan_sensors.py`.

**Why there is no GOOD/BAD yet (finding of notebook V8.1).** A classifier trained on the public *Milk Quality Prediction* dataset **does not apply to the prototype**:
- after removing duplicates, only 83 of 1,059 rows remain (976 exact duplicates);
- the dataset's temperature runs from 34 to 90 °C, while the prototype measures milk at 4–22 °C;
- its turbidity is binary (0/1), while the SEN0189 gives a continuous value;
- on realistic inputs, the model answers "GOOD" even for milk at pH 6.0.

**Fixes made in V8.1:**
- the "BAD recall" metric was actually the macro recall; it is now correct;
- duplicates that came back after reducing to 3 variables are removed;
- a depth-2 decision tree is compared with random forests: it scores almost as well and detects BAD milk better;
- in the future prototype model, temperature is no longer a feature (it only corrects EC), and validation groups repeated readings by `sample_id`.

#### Model 2 — IoT 18-channel optical sensor (fat content)

Sensor: AS7265x-type, 18 channels, 410–940 nm.

| Step | Detail |
|---|---|
| Input | 18 raw channels `ch_1..ch_18` |
| Preprocessing | each channel divided by the sum of all 18 (removes light-intensity effects) |
| Model | PLS with 11 components, chosen by cow-grouped CV with the "1 standard error" rule |
| Reliability check | Hotelling T² and Q residual, limits at the 99th percentile (T² ≤ 52.8, Q ≤ 0.0029); outside them, `reliable: false` |

**Results (on simulated channels):**

| Test | MAE (% fat) | RMSE | R² |
|---|---|---|---|
| Final test, 9 cows never seen in training | 0.072 | 0.095 | 0.987 |
| 20 cow-grouped splits | 0.045–0.067 (mean 0.056) | — | ≥ 0.961 (mean 0.984) |

Measurements flagged as unusual have about twice the error (0.135 vs 0.066). 24 of the 254 test samples were flagged.

⚠️ **Key limitation.** The 18 channels are **simulated** from a NIR spectroscopy dataset (Zenodo 8263430: 1,224 spectra, 41 cows, 256 bands). The NIR range does not match the AS7265x, which covers mostly visible light and is noisier, so real performance is likely lower. The model must be retrained on real `Cow_ID, Fat, ch_1..ch_18` measurements with laboratory fat values (`scripts/train_milkscan_iot.py --data ...`).

#### Reference study — NIR V1.1/V1.2, validation by cow (notebook in the repo root)

- Same dataset (1,224 samples × 256 spectral bands, 41 cows, fat 1.54–7.60 %, mean 3.52 %).
- Split by `Cow_ID`: 32 cows to train, 9 to test, none shared. This fixes the V1 notebook, whose random row split leaked the same cow into train and test.
- Compared Raw / SNV / Savitzky–Golay derivative × PLS / ExtraTrees / Random Forest. **Best: Savitzky–Golay derivative + PLS, CV MAE 0.059**, then SNV + PLS at 0.061.
- Added the PLS component search, 20-split robustness check and T²/Q domain check, which the IoT model reuses.
- V1 with a random split had reported MAE 0.0675 and R² 0.968. The cow-grouped scores are similar, but they are the only honest estimate for a new cow.

#### API v1 (FastAPI)

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/v1/health` | Service status (never needs a key) |
| GET | `/api/v1/sensors/info` | Expected inputs, ranges, classifier status |
| POST | `/api/v1/sensors/analyze` · `/analyze/batch` | One reading, or up to 1,000 |
| GET | `/api/v1/iot/model` · `/iot/examples` | Channel order, metrics, version; sample readings |
| POST | `/api/v1/iot/predict` · `/predict/batch` · `/predict/csv` | Fat prediction (single, batch, CSV upload) |

Also included:
- optional `X-API-Key`, CORS configuration, and 401 / 422 / 503 error contracts;
- Swagger at `/docs` and a test page at `/milkscan`;
- Dockerfile and a `fastapi-ai` service in `docker-compose.yml`;
- full integration guide with JavaScript and ESP32 examples in `fastapi-ai/docs/API.md`.

### 4.2 Main checkout — uncommitted work (`feature/milkscan-ai-models`)

| Change | Status |
|---|---|
| NestJS: TypeORM + PostgreSQL connection (`synchronize: false`, migrations only), new `HealthController`, `DATABASE_URL` in `.env.example` | uncommitted |
| Next.js: MilkScan **landing page** ("See the story inside every sample", sensor and 18-channel feature sections), new metadata | uncommitted |
| Architecture diagram (`423ed4f7-….jpeg`) | untracked |
| Notebook copies in the repo root (`MilkScan_AI_V8_… (1).ipynb`, `… (1) (1).ipynb`, `MilkScan_AI_IoT_18_canaux.ipynb` identical to `notebooks/`, NIR V1.1) | untracked; the duplicates should be removed and the NIR notebook moved to `notebooks/` |
| `frontend/web-app/public/manus-routes.json` | untracked, tooling artefact |

### 4.3 3D digital twin + IoT pipeline (`claude/milkscan-3d-digital-twin-4a21a3`, local)

#### Committed (7 commits, 2026-11-29)

- **`/usine-3d` interactive 3D digital twin** of a complete dairy line, with 7 stages and fully simulated values:
  1. truck arrival and MilkScan AI decision (button: milk accepted or refused);
  2. unloading;
  3. **realistic HTST pasteurisation**: three-section plate exchanger (regeneration / heating / cooling), 26 L holding tube, hot-water set, **FDV-301 three-way divert valve**, cabinet with HMI and temperature recorder;
  4. cooling with a jacketed buffer tank;
  5. storage in three tanks;
  6. MilkScan AI station 2 (post-process check);
  7. release.
- **Process logic**:
  - deterministic engine with a 0.1 s step and safety interlocks;
  - holding time = volume / flow; when temperature or holding time is out of spec, the valve diverts automatically, and manual forward flow is refused;
  - emergency stop and re-arm;
  - 5 scenarios, speed ×1 to ×8;
  - full **CIP cleaning cycle** (pre-rinse → caustic 1.5 % at 75 °C → rinse → acid 0.8 % at 65 °C → final rinse), with coloured flow.
- **Interface**:
  - selectable equipment with an inspector (editable alarm thresholds and controls) and 9 camera views;
  - flow particles and full-screen mode;
  - dashboard, Recharts telemetry, per-batch traceability and a filterable event log.
- **Headless check**: `npm run test:usine3d` runs the 5 scenarios, the MilkScan decision, CIP and the safety rules without a browser.
- **NestJS twin module**: `POST /telemetry`, `GET /state`, `/storage`, `/history`, `/events`, `/sessions`, `/batches`, `/sensors/:id(/history)` and `/export.csv`, persisted in PostgreSQL, with a real-time dashboard. Two fixes: a PostgreSQL connection in error is destroyed instead of returned to the pool, and CORS accepts any local origin.

#### Uncommitted / staged (large)

- **IoT pipeline** (`backend/api/src/iot`), the real implementation of the architecture diagram:
  - common JSON message envelope (`measurement`, `evaluation`, `simulation_status`) with `X-Device-Id` / `X-Device-Key` authentication;
  - validation that reports **every** error;
  - duplicate detection by `messageId`, stored in PostgreSQL (`iot` schema);
  - **three guarantees**:
    1. an evaluation must belong to a known, complete sample measured by the same device;
    2. production start is idempotent (`startEventId = "ps-" + sampleId`, `UNIQUE(sample_id)` with `ON CONFLICT DO NOTHING`);
    3. the simulation acknowledges each step (`pending → delivered → received → started | failed`), never goes backwards, and the command is resent every 10 s.
  - Covered by 7 tests in `iot.service.spec.ts`.
  - Routes: `POST /api/v1/iot/messages`, `GET /overview`, `GET /starts/:id`, and the SSE command stream for the twin (`_lib/simCommands.ts`).
- **ESP32 firmware** (`iot/esp32-milkscan`):
  - pH on GPIO34, EC on GPIO35, DS18B20 on GPIO4, BOOT button to take a sample;
  - NTP time, UUID v4 `messageId` kept across retries, 5 retries with growing backoff (only for network errors and 5xx), and calibration constants.
  - **Not yet compiled or tested on a real board.**
- **ESP32 simulator**: `npm run iot:sim favorable | retry | unfavorable | invalid | orphan | all`.
- **Authentication**: NestJS `auth` module (`register`, `login`, `me`, `logout`, with tests), a demo-user seed script, the login and signup screens (from `ahmed_kbaier`), and an `AuthGate`.
- **Dashboard shell** (from `ahmed_akacha`, then extended):
  - collapsible sidebar driven by `navConfig.ts`, icon-only mode, mobile drawer, light/dark theme;
  - three roles: `admin`, `controle_qualite`, `technicien`;
  - `ProvenanceBadge` with four visually distinct data origins.
- **26 app routes**, most still placeholders:

| Group | Routes |
|---|---|
| Dashboard | dashboard |
| Milk analysis | analyse-lait |
| IoT sensors | iot (working page: reception chain, starts, stream, samples, sources) |
| Production & traceability | reception, lots, produits-finis, cuves |
| Operations | production, cip, sterilisation |
| Investigation | incidents, anomalies, chronologie, classement-ia |
| History & reports | lots, equipements, comparaison, rapports |
| Consumables & interventions | interventions, rappels, remplacements |
| Events | evenements |
| Configuration (admin) | structure, utilisateurs, integrations, logs |

- Also staged: a new landing page, `docs/iot.md`, `CHANGELOG.md` and `FUTURE_WORK.md`.

### 4.4 Dairy plant supervision assistant (`chatbot-laiterie` + `claude/exposition-lots`)

This is a separate Python stack, an "operator copilot" for the plant:

- **Virtual plant over OPC UA**: HTST pasteuriser, 3 pumps, valves, 2 tanks and a CIP station, with realistic noise and dynamics, and faults that can be triggered on demand (stuck valve, cavitation, under-pasteurisation, hot tank, non-compliant CIP, exchanger leak, CIP valve not closing, bypass opening).
- **Explainable rule engine**: each alarm has a stable code, a message and a recommendation. Thresholds come from public references: FDA PMO (72 °C / 15 s), EU Regulation 853/2004 (≤ 6 °C), ISO 10816-3 (vibration 2.8 / 4.5 mm/s), and the Tetra Pak CIP handbook.
- **Local-LLM chatbot**: Ollama with Qwen3 8B, calling the API as a tool.
  - Read-only: it never commands equipment.
  - It refuses off-topic questions.
  - RAG over the plant's procedures (Qwen3-Embedding 0.6B), always citing the source file.
  - No data leaves the site.
- **History**: InfluxDB stores one reading per sensor per second, kept 7 days, with a provisioned Grafana dashboard. The chatbot can answer "since when?" and trend questions.
- **Predictive maintenance**: Hotelling T² on pump P01 (vibration, current, flow).
  - Validated on the real **SKAB** benchmark (34 failure experiments, 37,401 rows):

| Method | F1 | MCC | Precision | Recall |
|---|---|---|---|---|
| **Hotelling T²** | **0.763** | **0.431** | 0.687 | 0.859 |
| Isolation Forest | 0.710 | 0.364 | 0.700 | 0.720 |
| "Always anomaly" baseline | 0.698 | 0 | 0.537 | 1.0 |

  - SKAB: 34 of 34 failures detected, median delay 5–39 s. The false-alarm rate stays high (40–56 % of normal periods).
  - Live on simulated pump wear: 0 false alarms over 30 min of normal running, wear detected in about 40 s, while no threshold rule ever fired.
- **Batch-exposure module** (`exposition.py`, local branch only):
  - After an incident, a deterministic trace on the plant topology checks that a physical path was open, follows the product through pipes and tanks (mixing), and computes the exposed volume from measured flow.
  - Each batch is classed "potentially exposed", "to check" or "no exposure identified", never "contaminated" or "compliant".
  - Adds API routes, a Streamlit page, a Grafana panel, a chatbot tool and 28 tests.

---

## 5. Progress summary

| Area | Status |
|---|---|
| Project scaffold (Next.js / NestJS / FastAPI / Postgres) | ✅ Done (main) |
| Sensor V8 characterisation API (EC25, indicators) | ✅ Done, usable |
| GOOD/BAD milk classifier | ⏳ Blocked on real prototype data + lab labels (pipeline ready) |
| 18-channel fat model + reliability check | 🟡 Method validated, model trained on **simulated** data |
| NIR reference study (cow-grouped validation) | ✅ Done |
| FastAPI API v1, docs, Docker | ✅ Done, pushed |
| NestJS ↔ PostgreSQL | 🟡 Uncommitted |
| Landing page | 🟡 Uncommitted (two versions: main checkout and twin branch) |
| 3D digital twin `/usine-3d` | ✅ Done, committed locally (not pushed) |
| Twin telemetry persistence + real-time dashboard | ✅ Committed locally |
| IoT reception and validation pipeline (3 guarantees) | 🟡 Implemented + tests, uncommitted |
| ESP32 firmware | 🟡 Written, not compiled or tested on hardware |
| Authentication (API + screens) | 🟡 Implemented, uncommitted |
| Role-based dashboard navigation | 🟡 Done; most of the 26 pages are placeholders |
| AI analysis services (anomaly detection, incident correlation and ranking) | ❌ Not started in the main platform (exists as a prototype in the chatbot stack) |
| Plant chatbot + RAG + predictive maintenance | ✅ Done (separate stack, pushed) |
| Batch-exposure module | ✅ Done, local branch only |
| Spec Kit constitution | ❌ Template not filled in |

---

## 6. Risks and open issues

1. **Fragmented work.** The most advanced platform work (digital twin, IoT pipeline, auth, navigation) is on a **local-only** branch with ~78 uncommitted files, so it can be lost and teammates cannot see it. `main` still holds only the scaffold.
2. **Data gap.** Both headline models depend on data that does not exist yet:
   - GOOD/BAD needs real ESP32 readings with laboratory labels;
   - the fat model needs real AS7265x readings, and that sensor's spectral range differs from the NIR training data.
3. **Hardware not validated.** The ESP32 firmware has never run on a board, and the probes need calibration (pH 4/7 buffers, 1,413 µS/cm or 12.88 mS/cm EC standard).
4. **Two parallel stacks.** The chatbot stack (Python, OPC UA, InfluxDB, Streamlit) is not integrated with the Next/Nest/FastAPI platform. Its ports also clash with the platform: Grafana and Next.js both use 3000, and both FastAPI services use 8000.
5. **Production security gaps** (documented by the team):
   - the SSE command stream authenticates through URL parameters;
   - the simulation device key is exposed in the browser (`NEXT_PUBLIC_SIM_DEVICE_KEY`);
   - `GET /iot/overview` is public;
   - development credentials are in compose files.
6. **Repository hygiene:** duplicate notebooks in the root, the root NIR notebook not in `notebooks/`, the `manus-routes.json` artefact, and the unfilled constitution.

---

## 7. Recommended next steps

1. **Consolidate.**
   - Commit the digital-twin worktree in logical commits and push it.
   - Commit the NestJS / Postgres work on `feature/milkscan-ai-models`.
   - Choose one landing page.
   - Open PRs into `main` (AI models → twin + IoT → auth and navigation).
2. **Connect the pieces.** Have NestJS call FastAPI (`AI_SERVICE_URL`) so that the evaluation shown in `/analyse-lait`, and sent with an ESP32 measurement, comes from `/api/v1/sensors/analyze` instead of the demonstration rule.
3. **Data campaign.** Collect prototype samples with lab references (`sample_id, ph, conductivity_uScm, temperature_C, turbidity_raw, resazurin_score, reference_label`) and real 18-channel readings with lab fat values, then run the two training scripts.
4. **Hardware bring-up.** Compile and flash the ESP32, calibrate the probes, and run the `favorable` and `retry` scenarios end to end against the API.
5. **Build the business pages.** Replace the placeholders, starting with `/evenements`, `/analyse-lait` and the traceability pages, and connect `ProvenanceBadge` to the real data source.
6. **AI analysis services (block 4).** Bring the T² anomaly detector and the batch-exposure tracing from the chatbot stack into `fastapi-ai`, reading `iot.messages`, `iot.samples` and twin events. This feeds `/investigation/*`.
7. **Harden for production.** Use an SSE or WebSocket client with headers, a server-side relay for the simulation, a required `IOT_DEVICES` setting and authenticated read routes.
8. **Fill in the Spec Kit constitution** (accuracy and provenance rules, testing gates) so that future features follow the same discipline.

---

## 8. Quick start (current platform)

```bash
docker compose up -d --wait                       # PostgreSQL (5433)
docker compose up -d --build fastapi-ai           # AI service (8000) → /docs, /milkscan
cd backend/api && npm install && npm run start:dev
cd frontend/web-app && npm install && npm run dev  # 3000 (/usine-3d on the twin branch)
```

Key docs:
- `fastapi-ai/README.md` and `fastapi-ai/docs/API.md` (models and API)
- `notebooks/` (V8.1 sensors, 18-channel IoT)
- on the twin branch: `docs/iot.md`, `frontend/web-app/app/usine-3d/README.md`, `iot/esp32-milkscan/README.md`
- on `chatbot-laiterie`: `README.md`, `docs/module_exposition_lots.md`

> All models are research tools. They do not establish the microbiological safety of milk and do not replace laboratory analysis.
