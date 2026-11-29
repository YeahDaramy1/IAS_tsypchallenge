# MilkScan AI — service IA (FastAPI)

Ce service contient les deux modèles MilkScan AI et l'API qui permet de les utiliser depuis le backend, l'application web ou directement depuis un ESP32.

| Modèle | Capteurs | Ce qu'il fait | État |
|---|---|---|---|
| **Capteurs V8** | pH SEN0161, conductivité DFR0300, température DS18B20, turbidité SEN0189, résazurine (optionnel) | Caractérisation du lait : conductivité ramenée à 25 °C, indicateurs pH / conductivité (habituel / à surveiller / anormal). Classification GOOD/BAD dès qu'un modèle est entraîné sur des mesures réelles | Indicateurs utilisables. GOOD/BAD en attente de données de laboratoire |
| **IoT 18 canaux** | Capteur multi-bandes 18 canaux (type AS7265x, 410–940 nm) | Prédiction de la matière grasse (%) + contrôle de fiabilité de la mesure | Méthode validée, mais **modèle entraîné sur des données simulées** : à ré-entraîner sur de vraies mesures |

> Ces modèles sont des outils de recherche. Ils ne prouvent pas la sécurité microbiologique du lait et ne remplacent pas une analyse de laboratoire.

---

## Démarrage rapide

Avec Docker, depuis la racine du projet :

```bash
docker compose up -d --build fastapi-ai
```

Sans Docker :

```bash
cd fastapi-ai && python3 -m venv venv && venv/bin/pip install -r requirements.txt && cp .env.example .env && venv/bin/uvicorn app.main:app --reload --port 8000
```

Le service a besoin de PostgreSQL pour la route `/health` (lancer `docker compose up -d --wait postgres`). Les routes `/api/v1/*` fonctionnent sans base de données.

| Adresse | Contenu |
|---|---|
| `http://localhost:8000/docs` | Documentation interactive (Swagger) |
| `http://localhost:8000/milkscan` | Page de test des deux modèles |
| `http://localhost:8000/api/v1/health` | État du service |

**Guide d'intégration complet** (routes, formats, erreurs, exemples JavaScript et ESP32) : [docs/API.md](docs/API.md).

---

## Modèle 1 — Capteurs V8 (pH, conductivité, turbidité, température)

**Notebook :** [`notebooks/MilkScan_AI_V8_1_capteurs_disponibles.ipynb`](../notebooks/MilkScan_AI_V8_1_capteurs_disponibles.ipynb)

### Ce que renvoie l'API (`POST /api/v1/sensors/analyze`)

1. **Conductivité ramenée à 25 °C** : `EC25 = EC / (1 + 0,02 × (T − 25))`. Elle n'est pas recalculée si la sonde compense déjà.
2. **Indicateurs indicatifs**, à valider avec le laboratoire :

   | Mesure | Habituel | À surveiller | Anormal |
   |---|---|---|---|
   | pH | 6,6 – 6,8 | 6,4 – 6,6 ou 6,8 – 7,0 | < 6,4 (acidification) ou > 7,0 |
   | Conductivité à 25 °C (mS/cm) | 4,0 – 5,5 | 3,5 – 4,0 ou 5,5 – 6,5 | < 3,5 ou > 6,5 (souvent associée à une mammite) |

3. **Classification GOOD/BAD** : `available: false` tant qu'aucun modèle n'est entraîné sur des mesures réelles du prototype avec des labels de laboratoire.

### Pourquoi pas de GOOD/BAD tout de suite ?

Le notebook teste d'abord un classifieur sur un dataset public (*Milk Quality Prediction*). La version V8.1 montre qu'il **ne s'applique pas au prototype** :
- dans ce dataset, la température va de 34 à 90 °C, et le lait du prototype est mesuré entre 4 et 22 °C ;
- la turbidité y vaut 0 ou 1, alors que le SEN0189 donne une valeur continue ;
- sur des mesures réalistes, le modèle répond « GOOD » même pour un lait à pH 6,0.

Il reste donc un simple exemple de méthode, et l'API ne l'utilise pas.

### Corrections apportées dans la V8.1
- Le score « recall BAD » calculait en fait le rappel moyen des deux classes. Il est corrigé.
- Les doublons qui réapparaissaient après la réduction à 3 variables sont retirés.
- Une règle simple (arbre de profondeur 2) est comparée aux forêts aléatoires : elle fait presque aussi bien et détecte mieux les laits BAD.
- Futur modèle prototype : la température n'est plus une variable du modèle (elle corrige la conductivité), et la validation regroupe les mesures répétées d'un même `sample_id`.

### Entraîner le classifieur GOOD/BAD (quand les données existent)

Il faut au moins 10 mesures GOOD et 10 mesures BAD, avec des labels issus du laboratoire. Colonnes du fichier : `sample_id, ph, conductivity_uScm, temperature_C, turbidity_raw, resazurin_score, reference_label`.

```bash
venv/bin/python scripts/train_milkscan_sensors.py --data data/MilkScan_prototype_measurements.csv
```

Le modèle est enregistré dans `models/sensors/`. Après un redémarrage, l'API renvoie `classification.available: true`, sans changer de format.

---

## Modèle 2 — IoT 18 canaux (matière grasse)

**Notebook :** [`notebooks/MilkScan_AI_IoT_18_canaux.ipynb`](../notebooks/MilkScan_AI_IoT_18_canaux.ipynb)

### Fonctionnement
1. **Entrée** : 18 valeurs du capteur, dans l'ordre 410 → 940 nm (le tableau de correspondance AS7265x est dans [docs/API.md](docs/API.md)).
2. **Normalisation** : chaque canal est divisé par la somme des 18 canaux, ce qui enlève l'effet de l'intensité lumineuse.
3. **PLS à 11 composantes**. Ce nombre est choisi par validation croisée par vache (règle « 1 erreur standard »).
4. **Contrôle T² / Q** : une mesure qui ne ressemble pas aux données d'entraînement est signalée (`reliable: false`).

### Résultats (sur données simulées)

| Test | MAE | R² |
|---|---|---|
| Test final, 9 vaches jamais vues | 0,072 % | 0,987 |
| 20 découpages par vache | 0,045 – 0,067 % | ≥ 0,961 |

Les mesures signalées comme inhabituelles ont environ deux fois plus d'erreur (0,135 contre 0,066).

### ⚠️ Limite
Les 18 canaux sont **simulés** à partir d'un dataset de spectroscopie NIR (Zenodo 8263430, 1224 mesures, 41 vaches). Ils ne correspondent pas à la plage de l'AS7265x, et un capteur bon marché est plus bruité. Il faut ré-entraîner le modèle sur de vraies mesures (`Cow_ID, Fat, ch_1..ch_18`, avec la matière grasse mesurée au laboratoire) :

```bash
venv/bin/python scripts/train_milkscan_iot.py --data data/mesures_capteur.csv
```

Sans `--data`, le script télécharge le dataset public et refait la version simulée.

---

## Structure

```
fastapi-ai/
├── app/
│   ├── main.py                    # application FastAPI
│   ├── api/
│   │   ├── v1_sensors.py          # /api/v1/sensors  (modèle V8)
│   │   ├── v1_iot.py              # /api/v1/iot      (modèle IoT 18 canaux)
│   │   ├── deps.py                # clé API optionnelle (X-API-Key)
│   │   └── milkscan.py            # page de test /milkscan
│   ├── services/
│   │   ├── milkscan_sensors.py    # caractérisation + classifieur prototype
│   │   └── milkscan_iot.py        # prétraitement, prédiction, contrôle T²/Q
│   └── static/milkscan.html       # page de test
├── models/iot/                    # modèle IoT entraîné + exemples
├── scripts/
│   ├── train_milkscan_sensors.py  # entraîne le GOOD/BAD sur mesures réelles
│   └── train_milkscan_iot.py      # entraîne le modèle 18 canaux
├── docs/API.md                    # guide d'intégration
└── Dockerfile
```

## Configuration

| Variable | Rôle | Défaut |
|---|---|---|
| `DATABASE_URL` | PostgreSQL (route `/health`) | voir `.env.example` |
| `CORS_ORIGINS` | Sites autorisés à appeler l'API depuis un navigateur | `localhost:3000`, `localhost:3001` |
| `MILKSCAN_API_KEY` | Si défini, `/api/v1/sensors/*` et `/api/v1/iot/*` exigent l'en-tête `X-API-Key` | vide |
