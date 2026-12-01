# MilkScan AI — Jumeau numérique 3D de l'usine laitière

Route : **`/usine-3d`** de l'application `frontend/web-app` (Next.js 16 + Tailwind 4).

Simulation **pédagogique et interactive** d'une ligne industrielle de traitement du lait, destinée à la
démonstration devant le jury. **Toutes les valeurs sont simulées.** Ce n'est ni un automate (API) certifié,
ni un pasteurisateur homologué, ni un système de sécurité. Les capteurs (pH, conductivité, turbidité,
température) **n'établissent pas la sécurité microbiologique** : seule l'analyse de laboratoire le peut.

> Aucun modèle GOOD/BAD validé n'existe pour les mesures du prototype (le classifieur entraîné sur données
> publiques s'est révélé non applicable). Le dépistage utilise donc une **règle de démonstration
> configurable**, clairement étiquetée comme telle (bouton « Règles & profil »).

## Pourquoi dans `frontend/web-app` ?

L'intégration comme route Next.js (composants client chargés avec `dynamic(..., { ssr: false })`) évite une
seconde application, réutilise Tailwind 4 et le même `npm run dev`. Aucune contrainte technique ne justifiait
une application Vite séparée.

## Installation et démarrage

```bash
cd frontend/web-app
npm install
npm run dev            # http://localhost:3000/usine-3d
```

Production :

```bash
npm run build && npm start   # http://localhost:3000/usine-3d
```

Contrôle automatique du moteur de simulation (5 scénarios, décision MilkScan, NEP et règles de sûreté, sans navigateur) :

```bash
npm run test:usine3d
```

Versions figées : `three 0.187.0`, `@react-three/fiber 9.8.2`, `@react-three/drei 10.7.9`, `zustand 5.1.0`,
`recharts 3.11.3`, `lucide-react 1.84.0`, `tsx 4.20.6` (dev). Navigateur de bureau récent avec WebGL 2,
écran ≥ 1280 px de large conseillé.

## Arborescence

```
app/usine-3d/
├── page.tsx                      # route serveur (métadonnées) → UsineLoader
├── README.md
├── _lib/                         # LOGIQUE (aucune dépendance 3D)
│   ├── types.ts                  # Batch, Valve, Pump, Sensor, Tank, ProcessState, SimState…
│   ├── rules.ts                  # règle de démonstration, EC25, temps de chambrage
│   ├── scenarios.ts              # 5 scénarios, 7 étapes, horloge simulée
│   ├── engine.ts                 # moteur déterministe (pas fixe 0,1 s), interlocks
│   ├── engine.check.ts           # vérifications headless (npm run test:usine3d)
│   ├── store.ts                  # store Zustand central (simulation + interface)
│   ├── catalog.ts                # fiches équipements (ID, rôle, connexions) + vues caméra
│   └── layout.ts                 # implantation 3D, réseau de tuyauteries, états des conduites
└── _components/
    ├── UsineLoader.tsx           # chargement client uniquement (WebGL)
    ├── DigitalTwinApp.tsx        # mise en page SCADA + horloge de simulation
    ├── scene/                    # VISUELS (lisent le store, ne contiennent pas de logique procédé)
    │   ├── Scene.tsx             # Canvas, éclairage, ombres, caméra (CameraControls)
    │   ├── Plant.tsx             # assemblage des 7 zones
    │   ├── FlowPipe.tsx          # conduites transparentes + particules de flux, brides, supports
    │   ├── parts.tsx             # vanne papillon, pompe centrifuge, débitmètre, manomètre, sonde, cuve, échangeur à plaques
    │   ├── equipment.tsx         # camion, stations MilkScan, vanne de dérivation, utilités, libération, bâtiment
    │   └── core.tsx              # matériaux, sélection, contour, étiquettes, textures canvas
    └── ui/
        ├── Controls.tsx          # barre supérieure + barre latérale (pilotage, état, étapes, vues)
        ├── Inspector.tsx         # panneau d'inspection à droite
        ├── BottomPanel.tsx       # journal, télémétrie, tableau de bord, traçabilité (Recharts)
        ├── RulesDialog.tsx       # règle de démonstration & profil de pasteurisation
        └── common.tsx
```

## Procédé modélisé (7 étapes)

| # | Étape | Équipements (ID) |
|---|-------|------------------|
| 1 | Arrivée du camion + **décision MilkScan AI** | TRK-101 camion à quai — attente du bouton « MilkScan AI : lait ACCEPTÉ » (ou « lait refusé » → le camion repart sans dépotage) |
| 2 | Dépotage | HSE-101 flexible, CNX-101 raccord, V-101, P-101, FT-101, L-101, V-102, TK-101, V-103, P-102, V-203 |
| NEP | Station de nettoyage en place | CIP-901 armoire, TK-901 eau, TK-902 soude, TK-903 acide, P-901, L-902 aller, L-903 retour |
| 3 | Pasteurisation (skid HTST) | TK-301 bac de lancement à niveau constant, V-301, P-301, FT-301 + **FCV-301** régulation de débit, PI-301, **E-301 pasteurisateur à plaques 3 sections** (régénération / chauffage / refroidissement, 2 cadres de connexion), TT-306, HT-301 chambreur à pente montante, TT-302/TT-303, **FDV-301 vanne de dérivation 3 voies**, L-304 retour, TT-304, TT-305, V-305, **groupe eau chaude** (E-310 réchauffeur vapeur/eau, TCV-310 vanne vapeur, purgeur, TK-310 bâche d'expansion, P-310, TT-310), **CP-301 armoire avec IHM et enregistreur** |
| 4 | Refroidissement post-pasteurisation | CH-401 groupe d'eau glacée, P-401, TT-402, **TK-401 tank tampon à double enveloppe**, TT-401, V-401, P-402 pompe de transfert |
| 5 | Stockage | L-402 collecteur, T-501/T-502/T-503, V-5x1 (entrées), V-5x2 (sorties) |
| 6 | Station MilkScan AI 2 (vérification post-procédé) | SV-601, L-601, ST-601, ESP-601, AT-601…TT-601, CH-601, HMI-601, LS-601 |
| 7 | Libération | REL-701 poste de libération, GATE-701 barrière du quai |

La **station MilkScan AI 1 a été retirée de l'usine** : l'analyse du lait cru est faite par l'application
MilkScan AI et l'opérateur reporte sa décision avec un bouton. Trois contrôles distincts restent séparés :
**décision MilkScan AI sur le lait cru** (à l'arrivée du camion),
**vérification de pasteurisation** (TT-303 + temps de chambrage → FDV-301) et **vérification post-procédé**
(station 2, qui ne remplace jamais l'analyse microbiologique).

### Règle de démonstration (par défaut, modifiable)

- pH : habituel 6,6–6,8 ; à surveiller 6,4–7,0 ; sinon anormal.
- Conductivité normalisée : `EC25 = EC / (1 + 0,02·(T − 25))` ; habituel 4,0–5,5 mS/cm ; à surveiller 3,5–6,5.
- Température réception : habituelle ≤ 8 °C ; à surveiller ≤ 10 °C. Post-procédé : ≤ 6 °C / ≤ 8 °C.
- Turbidité (SEN0189) : affichée, **indicative**, non utilisée dans la décision.
- Décision station 2 : **CONFORME** / **VÉRIFICATION LABO REQUISE** (lot EN ATTENTE) / **NON CONFORME**.

### Pasteurisation (profil illustratif HTST 72 °C / 15 s)

Configuration inspirée d'un **pasteurisateur HTST industriel standard à plaques** (pas d'une machine d'un
fabricant précis) : skid inox avec bac de rétention, trajet réel du lait :

```
lait cru 4 °C → bac de lancement → pompe → débitmètre + vanne de régulation de débit
→ E-301 RÉGÉNÉRATION (préchauffage ≈ 63 °C par le lait déjà pasteurisé)
→ E-301 CHAUFFAGE (eau chaude produite par vapeur) ≥ 72 °C → CHAMBREUR (pente montante, 26 L)
→ FDV-301 ──AVANT──→ E-301 RÉGÉNÉRATION côté chaud (cède sa chaleur, ≈ 15 °C)
          └─DÉRIVATION→ retour au bac de lancement
→ E-301 REFROIDISSEMENT eau glacée (≈ 5,5 °C) → tank tampon TK-401 (double enveloppe → ≤ 4 °C) → stockage
```

- En dérivation, le lait chaud ne revient plus en régénération : le préchauffage chute et la vanne vapeur
  TCV-310 s'ouvre davantage (visible dans l'inspection et sur l'IHM).
- L'armoire CP-301 affiche une IHM et un **enregistreur de température** (exigence réglementaire réelle,
  ici simulée).

- Temps de chambrage = volume du chambreur (26 L) / débit. À 6 000 L/h → 15,6 s ; à 115 % de vitesse → 13,6 s (non conforme).
- Conforme si T sortie chambreur ≥ T requise **et** temps de chambrage ≥ temps requis.
- Non conforme → FDV-301 en **DÉRIVATION** : le lait retourne au bac de lancement, aucun volume ne passe vers
  le refroidissement. Retour **AVANT** après 2 s de conditions conformes. Démarrage toujours en dérivation (préchauffage).
- Passage AVANT manuel refusé (interlock) si non conforme ; dérivation manuelle toujours possible.

## Interactions implémentées

- **Bouton « MilkScan AI : lait ACCEPTÉ — lancer la production »** (sur la scène 3D et dans la barre latérale) :
  reporte la décision de l'application MilkScan AI et lance la production (démarre la simulation si besoin) ;
  le camion attend à quai tant qu'aucune décision n'est donnée. Bouton secondaire « lait refusé ».
- **Bouton « Nettoyage NEP de la ligne »** : cycle simulé pré-rinçage → soude 1,5 % à 75 °C → rinçage →
  acide 0,8 % à 65 °C → rinçage final, avec circulation visible (bleu eau, violet soude, jaune acide) dans le
  pasteurisateur, FDV-301 cyclée sur ses deux sorties, température / conductivité de retour, progression et
  état de la ligne (propre / en production / à nettoyer / nettoyage). Refusé tant que du lait est dans la ligne.
- **Plein écran** de la vue 3D (bouton en haut à droite de la scène, Échap pour quitter) avec les commandes
  essentielles en surimpression ; repli « plein fenêtre » si le navigateur refuse l'API plein écran.

- **Pilotage** : DÉMARRER, PAUSE, REPRENDRE, ÉTAPE SUIVANTE (avance jusqu'au changement d'étape, s'arrête sur
  attente / blocage / dérivation), RÉINITIALISER, ARRÊT D'URGENCE (pompes arrêtées, vannes fermées, dérivation forcée)
  puis RÉARMER ; vitesse ×1/×2/×4/×8 ; sélection du scénario.
- **Scène 3D** : clic sur n'importe quel équipement → contour de sélection, recentrage fluide de la caméra, fiche
  d'inspection ; survol → contour clair ; Échap ou « RETOUR À LA VUE COMPLÈTE » ; rotation / zoom / panoramique
  limités (pas de passage sous le sol, zone bornée) ; 9 vues prédéfinies (usine complète, réception, station
  MilkScan 1, échangeur, vanne de dérivation, refroidissement, stockage, station MilkScan 2, libération).
- **Panneau d'inspection** : nom, catégorie, description, rôle, état, connexions entrée/sortie (cliquables),
  capteurs simulés avec **seuils d'alarme modifiables**, commandes :
  vannes (ouvrir / fermer / mode auto), vanne de dérivation (AVANT / forcer DÉRIVATION / auto, schéma de principe,
  conditions en temps réel), pompes (marche / arrêt / auto, vitesse 60–130 %, impact sur le temps de chambrage),
  cuves (lot, volume, niveau, température, vannes d'entrée/sortie **surlignées en 3D**, dossier du lot,
  « destination du lot », vidange + NEP simulé), stations (mesures, niveaux, règle, saisie du résultat labo),
  échangeur (consigne eau chaude, acquittement du défaut, **circuits internes** visibles), camion (ferme,
  fournisseur, heure d'arrivée, volume, lot), poste de libération (liste des exigences).
- **Animations** : particules dans les conduites transparentes (blanc lait cru, orange lait chaud, bleu clair lait
  refroidi, bleu eau, rouge-orangé eau chaude, rouge lait rejeté/dérivé), bagues vertes (actives) / grises
  (inactives), rotation des pompes et ventilateurs, disques et indicateurs de vannes, tige et indicateur de la
  vanne de dérivation, niveaux des cuves (tube de niveau + « Vue transparente »), arrivée du camion, colonnes
  lumineuses, écrans des stations, barrière du quai. La pause fige animations et transitions.
- **Tableau de bord** : lots libérés / rejetés / en attente, volume pasteurisé, conformité pasteurisation,
  dérivations, occupation des cuves, volume par lot, tableau des lots (clic → cuve ciblée en 3D).
- **Télémétrie** (Recharts) : températures (sortie chambreur vs requise, eau chaude, sortie refroidisseur), débits.
- **Traçabilité** : par lot, ferme, dépistage, pasteurisation (T min / max, chambrage min, dérivations, début/fin),
  refroidissement, cuve, vérification finale, libération, historique.
- **Journal d'événements** filtrable ; clic sur un ID → équipement ciblé.

## Scénarios de test (tous vérifiés dans le navigateur et par `npm run test:usine3d`)

1. **Lot normal complet** — LOT-001 accepté, démarrage en dérivation puis passage AVANT (73 °C / 15,6 s),
   régénération ≈ 63 °C, sortie eau glacée ≈ 5,5 °C, tank tampon refroidi à ≈ 3,6 °C, stocké en T-501, CONFORME en station 2 → **LIBÉRÉ**.
2. **Lait refusé par MilkScan AI** — bouton « lait refusé » : le camion repart sans être dépoté, lot **REJETÉ**,
   aucun lait n'entre dans l'usine.
3. **Échec de pasteurisation** — défaut d'alimentation vapeur (l'eau chaude chute) à 35 % du lot : T chambreur 68,8 °C < 72 °C →
   **DÉRIVATION** ; le passage AVANT manuel est refusé ; après « Acquitter / réparer le défaut », retour AVANT,
   lot terminé et **LIBÉRÉ** avec 1 dérivation tracée.
4. **Vérification requise** — station 2 : pH 6,46 « à surveiller » → **VÉRIFICATION LABO REQUISE**, lot
   **EN ATTENTE** dans T-501 (vidange refusée) ; « Labo : conforme » → LIBÉRÉ, « non conforme » → REJETÉ.
5. **Plusieurs lots** — LOT-001/002/003 → T-501/T-502/T-503, tous LIBÉRÉS. Choisir une cuve déjà occupée
   déclenche l'alarme **« Mélange de lots interdit »** et bloque le remplissage jusqu'au choix d'une autre cuve.

Autres vérifications : arrêt manuel de P-101 → « Transfert arrêté » ; vitesse P-301 à 115 % → dérivation
(chambrage 13,6 s) ; profil 75 °C / 20 s + P-301 à 75 % → 20,8 s → conforme ; arrêt d'urgence / réarmement ;
réinitialisation complète.

## Limites connues

- La géométrie 3D est représentative d'un pasteurisateur HTST à plaques standard mais n'est pas la copie
  d'une machine d'un fabricant (dimensions, nombre de plaques et implantation sont illustratifs) ; pas
  d'écrémeuse, d'homogénéisateur ni de station NEP modélisés.
- Simulation pédagogique : modèles thermiques du premier ordre (efficacité de régénération fixe 85 %), régulation TCV illustrative, pas de
  mécanique des fluides. Aucune valeur ne provient des capteurs réels (pas encore de connexion à l'ESP32 ni à
  l'API `fastapi-ai` `/api/v1/sensors/...`).
- **Échelle de temps compressée** pour les transferts de volume (×60) ; les temps de chambrage et
  températures restent en valeurs de procédé. L'horloge affichée est simulée.
- Les lots sont traités **séquentiellement** (un lot à la fois sur la ligne), pas en parallèle.
- La caméra ne traverse pas le sol et reste dans une zone bornée, mais peut traverser un équipement lors d'un
  zoom très rapproché.
- Les étiquettes HTML ne sont pas masquées par les objets 3D (elles disparaissent automatiquement à distance) ;
  le bouton « Étiquettes » permet de les masquer.
- Une dérivation manuelle après la fin de la pasteurisation du lot n'a plus d'effet sur ce lot (le volume est
  déjà en aval).
- Les règles/profil modifiés sont conservés lors d'une réinitialisation (« Valeurs par défaut » pour revenir) ;
  l'état n'est pas persisté après rechargement de la page.
- Interface conçue pour écran de bureau (pas de mise en page mobile).
- En développement uniquement, `window.__milkscan` expose le store pour les tests automatisés.

## Envoi des données vers le système et tableau de bord

Le jumeau publie en continu ses données (simulées) vers l'API NestJS (`backend/api`, module `twin`) ;
la page **`/dashboard`** les affiche en temps réel.

```
/usine-3d (jumeau)  ──POST /api/v1/twin/telemetry (1 s, + événements < 0,5 s)──▶  backend/api :3001
                                                                                    │ mémoire : dernier état,
/dashboard  ◀──────────── GET /api/v1/twin/stream (Server-Sent Events) ─────────────┤ cache mémoire (temps réel)
                                                                                    └─▶ PostgreSQL (schéma twin)
```

Démarrage (3 terminaux ou 2 + navigateur) :

```bash
docker compose up -d postgres                             # PostgreSQL 18 (port 5433)
cd backend/api && npm install && npm run start:dev      # API sur http://localhost:3001
cd frontend/web-app && npm run dev                        # http://localhost:3000/usine-3d et /dashboard
```

- Chaque envoi contient : état de production (EN MARCHE, ATTENTE MILKSCAN AI, DÉRIVATION, NETTOYAGE,
  ARRÊT D'URGENCE…), étape, lot, message, état de la ligne et du NEP, grandeurs procédé (débit, T chambreur,
  temps de chambrage, conformité, position FDV), **tous les capteurs** (36, avec zone, unité, seuils et alarme),
  **toutes les vannes** (état OUVERTE / FERMÉE / AVANT / DÉRIVATION / RÉGULATION x %, mode AUTO/MANUEL),
  **toutes les pompes** (marche, vitesse, puissance et courant simulés), les cuves (volume, niveau, T, lot)
  et les lots ; plus les nouveaux événements (ex. « Décision MilkScan AI : lait ACCEPTÉ — lancement de la
  production », dérivations, alarmes, NEP).
- Instrumentation ajoutée au pasteurisateur : PI-302 (pression côté pasteurisé), PDT-301 (différentiel
  pasteurisé − cru), TT-311 (retour eau chaude), PT-315 (pression vapeur), AT-305 (conductivité en sortie),
  TT-403 (retour eau glacée), FT-901 (débit NEP).
- Indicateur « Système : connecté / hors ligne » dans la barre du jumeau (clic = activer / couper l'envoi),
  lien « Tableau de bord ↗ ».
- Endpoints : `POST /api/v1/twin/telemetry`, `GET /api/v1/twin/state`, `/history?limit=`, `/events?limit=`,
  `/sensors/:id`, `/stream` (SSE), `DELETE /api/v1/twin`. Écriture authentifiée par l’appareil `simulation_3d` de `PLATFORM_DEVICES` (en-têtes `X-Device-Id` / `X-Device-Key`) ; voir `docs/iot.md`.
- **Persistance PostgreSQL** (schéma `twin` créé automatiquement : sessions, mesures, états complets JSONB,
  événements, traçabilité des lots) ; l'historique survit au redémarrage de l'API. Sans base disponible, l'API
  bascule en mémoire (badge « Stockage » du tableau de bord). Détails : `backend/api/README.md`.
- Le tableau de bord affiche aussi l'**historique enregistré** : sessions de production (export CSV) et
  traçabilité de tous les lots, toutes sessions confondues.
