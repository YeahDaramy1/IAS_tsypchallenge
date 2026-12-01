<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ npm install
```

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).

## Module `twin` — données du jumeau numérique 3D

Reçoit les données **simulées** envoyées par le jumeau (`frontend/web-app`, route `/usine-3d`), les **enregistre
dans PostgreSQL** et les diffuse en temps réel au tableau de bord (`/dashboard`).

### Base de données

`DATABASE_URL` (défaut : `postgresql://ias:ias_dev_password@localhost:5433/ias`, identique au service `postgres`
du `docker-compose.yml` du projet). Démarrer la base :

```bash
docker compose up -d postgres
```

Le schéma `twin` est créé automatiquement au démarrage (aucune migration à lancer) :

| Table | Contenu |
|---|---|
| `twin.sessions` | une ligne par session du jumeau (scénario, début, dernier envoi, dernier état) |
| `twin.measurements` | une ligne par envoi (≈ 1 / s en marche, 1 / 5 s à l'arrêt) : état, étape, lot, débit, T chambreur, T requise, régénération, tank tampon, eau chaude, NEP, conformité, position FDV |
| `twin.snapshots` | état complet JSONB (capteurs, vannes, pompes, cuves, lots) toutes les 5 s et à chaque événement |
| `twin.events` | journal des événements (unique par session + id) |
| `twin.batches` | traçabilité des lots (décision MilkScan AI, pasteurisation, dérivations, cuve, vérification, statut) |

Les écritures sont ordonnées et non bloquantes. Si PostgreSQL est injoignable, l'API continue **en mémoire**
et retente la connexion toutes les 30 s (`GET /api/v1/twin/storage` indique le mode). Après un redémarrage de
l'API, le dernier état, l'historique et les événements sont relus depuis la base. `DATABASE_URL=` (vide)
désactive la persistance.

### Endpoints

| Méthode | Route | Rôle |
|---|---|---|
| POST | `/api/v1/twin/telemetry` | `{ snapshot, events[] }` envoyé par le jumeau |
| GET | `/api/v1/twin/state` | dernier état + `connected` (données reçues < 5 s), `storage`, `fromDatabase` |
| GET | `/api/v1/twin/storage` | mode de stockage + nombre de lignes par table |
| GET | `/api/v1/twin/history?limit=600&session=` | mesures (session courante par défaut) |
| GET | `/api/v1/twin/events?limit=200&session=` | événements |
| GET | `/api/v1/twin/sessions?limit=20` | sessions enregistrées |
| GET | `/api/v1/twin/batches?limit=100&session=` | traçabilité des lots (toutes sessions) |
| GET | `/api/v1/twin/sensors/:id` | dernière valeur d'un capteur (ex. `TT-303`) |
| GET | `/api/v1/twin/sensors/:id/history?limit=720&session=` | historique d'un capteur (résolution 5 s) |
| GET | `/api/v1/twin/export.csv?session=` | export CSV des mesures |
| GET | `/api/v1/twin/stream` | flux temps réel Server-Sent Events (`snapshot`, `events`, `reset`, `ping`) |
| DELETE | `/api/v1/twin?database=true` | efface le cache (et la base si `database=true`) |

Variables : `PORT` (3001), `CORS_ORIGIN` (défaut : toute origine locale `localhost` / `127.0.0.1`, quel que soit le port), `DATABASE_URL`. L'écriture de la
télémétrie exige un appareil `simulation_3d` de `PLATFORM_DEVICES` (en-têtes `X-Device-Id` / `X-Device-Key`). Tests : `npx jest` ; test d'intégration PostgreSQL : `TWIN_TEST_DATABASE_URL=postgresql://ias:ias_dev_password@localhost:5433/ias npx jest`.

## Module `auth` — comptes et sessions (pages `/login` et `/signup` du front)

Sans dépendance supplémentaire : mots de passe hachés avec **scrypt** (`node:crypto`), session dans un
cookie **httpOnly** `milkscan_session` signé en HMAC-SHA256 (`SameSite=Lax`, `Secure` en production).

| Route | Corps | Réponses |
| --- | --- | --- |
| `POST /auth/register` | `{ fullName, email, password, role }` — `role` : `technicien` ou `controle_qualite` | 201 `{ user }` + cookie (30 j) · 400 champs invalides · 409 e-mail déjà utilisé |
| `POST /auth/login` | `{ email, password, remember }` | 200 `{ user }` + cookie (30 j si `remember`, sinon cookie de session, jeton 12 h) · 401 · 429 après 8 échecs en 15 min |
| `GET /auth/me` | — | 200 `{ user }`, ou `{ user: null }` sans session valide |
| `POST /auth/logout` | — | 204, efface le cookie |

- Les comptes sont stockés dans PostgreSQL (`auth.users`, créée au démarrage) ; si la base est
  désactivée ou injoignable au démarrage, ils sont gardés en mémoire (perdus au redémarrage).
- E-mail normalisé en minuscules ; même message 401 que l'e-mail existe ou non.
- Rôle (`auth.users.role`) : `technicien` ou `controle_qualite` à l'inscription ; `admin` seulement en base. Il pilote les rubriques visibles dans la barre latérale du front.
- Compte de démo : `npm run seed:demo` (identifiants dans `.env.example`).
- `AUTH_SECRET` (≥ 32 caractères) signe les sessions. Absent : secret fixe en développement (les
  sessions survivent aux redémarrages), secret aléatoire en production (à éviter : sessions perdues).
- CORS : `credentials: true`, nécessaire au `fetch(..., { credentials: "include" })` du front.

## Module `platform` — ingestion des sources IoT, simulation 3D et DMZ

Une API authentifiée (`POST /api/v1/ingest`, en-têtes `X-Device-Id` / `X-Device-Key` obligatoires) pour trois
sources : `physical_iot` (ESP32), `simulation_3d` (jumeau) et `dmz_tag` (tags industriels). Validation (schéma,
unités, horodatages, source, doublons), stockage idempotent sur `(device_id, seq)` dans le schéma PostgreSQL
`platform`, réponses 201 · 409 (livré) · 422 (conservé et signalé) · 401 · 503 (à renvoyer). Heure de
l'événement et heure d'arrivée stockées. Registre des équipements (`GET /api/v1/assets`), séries temporelles,
événements manuels et rappels, généalogie des lots, investigation d'incident. `production_start` n'est émis
qu'après une évaluation favorable, validée et non dupliquée d'un échantillon `valid`.

- Appareils : `PLATFORM_DEVICES` (voir `.env.example`).
- `npm run iot:sim [favorable|unfavorable|retry|incomplete|sensor|invalid|dmz|all]` : sources simulées.

Détails : [`docs/iot.md`](../../docs/iot.md).
