# Module d'évaluation de l'exposition et de détection des lots affectés

Ce module répond à une question précise après un incident de procédé :

> **Quels lots ont pu recevoir du produit exposé, quel volume, et pourquoi ?**

Il est intégré à la plateforme MilQ existante : topologie dans `usine.yaml`, données dans InfluxDB, API FastAPI, page dans l'interface Streamlit, tableau Grafana et outil du chatbot. Il n'introduit **aucune nouvelle dépendance**.

> **Avertissement.** Le module ne déclare **jamais** un lot contaminé, ni sûr ou conforme. Les capteurs physico-chimiques (débit, pression, position de vanne) peuvent établir qu'une **voie de transfert** était ouverte. Ils n'établissent pas la sécurité microbiologique. La décision sur un lot relève des analyses de laboratoire et du responsable qualité.

---

## 1. Fichiers créés ou modifiés

| Fichier | Nature | Contenu |
|---|---|---|
| `exposition.py` | **créé** | Cœur du module : conditions à trois états, topologie, grille temporelle, traçage, volumes, mélange en cuve, attribution et classement des lots, estimation de la chronologie, historique des lots. Point d'entrée : `estimate_affected_batches(...)`. |
| `usine.yaml` | modifié | Nouveaux équipements : `V13` (by-pass), `V21` (vanne double siège CIP/produit) et `COND01` (conditionneuse). Nouveaux capteurs : `PAST01.P_cru`, `PAST01.P_pasteurise`, `T02.Lot`. Nouvelles sections `topologie` (noeuds, conduites, voies de transfert, points d'enregistrement des lots) et `exposition` (paramètres). |
| `simulateur.py` | modifié | Planning des lots, avec des arrêts de ligne possibles. Bilan matière de T02 (niveau intégré à partir des débits). Soutirage régulé par COND01. Pressions de la régénération. Trois pannes : `fuite_echangeur_PAST01`, `vanne_V21_non_fermee`, `ouverture_V13`. Fonction `simuler_historique(...)` pour les tests. Le fonctionnement normal est inchangé : production continue, aucune alarme. |
| `serveur_laiterie.py` | modifié | Les consignes de **toutes** les vannes sont inscriptibles (avant : liste figée V10/V11/V12). |
| `regles.py` | modifié | Chaque alarme porte un `code` stable. **Règle 7** : une voie de transfert de la topologie est ouverte (par exemple, pression côté cru supérieure au côté pasteurisé), ce qui déclenche une ANOMALIE invitant à ouvrir un incident. |
| `historien.py` | modifié | Écrit les alarmes actives (mesure `alarmes`). Ajoute `series()` (séries brutes d'un intervalle), `evenements()` (épisodes d'alarme) et `ecrire_exposition()` (résultats, pour Grafana). |
| `api.py` | modifié | Ajoute les points d'accès `/topologie`, `/evenements`, `/incidents`, `/incidents/depuis-evenement`, `/incidents/{id}` (GET, PATCH), `/incidents/{id}/lots` et `/exposition/evaluer`. Les incidents sont stockés dans `incidents.json`, ignoré par git. |
| `pages/1_Incidents_et_lots.py` | **créé** | Page « Incidents et lots » de l'interface Streamlit existante, ouverte par `streamlit run app.py`. |
| `chatbot.py` | modifié | Outil `lots_exposes` et consigne n° 10 : ne jamais dire qu'un lot est contaminé ou sûr. |
| `grafana/dashboards/laiterie.json` | modifié | Tableau « Exposition des lots — dernière évaluation » et courbes des pressions de la régénération. |
| `demo.py` | modifié | Étape « vanne CIP V21 ouverte », avec ouverture d'incident. |
| `documents/procedure_incident_exposition.md` | **créé** | Procédure opérateur, indexée par le RAG. |
| `tests/test_exposition.py` | **créé** | 28 tests sur données simulées. |
| `README.md` | modifié | Présentation du module, lancement des tests. |

---

## 2. Algorithme et architecture

### Pourquoi un algorithme déterministe et pas un classifieur

- **Pas de données étiquetées.** Il n'existe aucun historique d'incidents réels avec la liste des lots réellement touchés. Un classifieur appris sur le simulateur apprendrait le simulateur, pas l'usine.
- **Le problème est physique.** Un lot ne peut recevoir du produit exposé que si une voie existe, si le produit s'écoule et s'il atteint le point où le lot est enregistré. Ces trois conditions se calculent à partir de la topologie et des mesures. Il n'y a rien à « deviner ».
- **Traçabilité HACCP.** Chaque résultat doit être justifiable ligne par ligne devant un auditeur : condition vraie ou fausse, débit intégré, hypothèse de mélange. Un score appris ne fournit pas cette justification.
- **Où l'apprentissage pourrait aider plus tard :**
  - estimer le **début** d'un défaut progressif (fuite de plaque qui s'aggrave, dérive) par détection de rupture. Le détecteur T² de Hotelling existant (`detecteur_ml.py`) pourrait fournir un « début au plus tôt » ;
  - reconnaître une signature de fuite dans des mesures (conductivité, pression), si l'usine dispose un jour de données réelles annotées.

  Dans les deux cas, l'apprentissage fournirait une **entrée** de la chronologie (début au plus tôt), jamais le classement des lots. Ce n'est pas implémenté, faute de données réelles.

### Architecture

```mermaid
flowchart LR
    Y["usine.yaml<br/>topologie + liaisons + lots"] --> X
    S["Usine (OPC UA)"] --> A["API FastAPI<br/>règles (règle 7 : voie ouverte)"]
    A -->|chaque seconde : capteurs + alarmes codées| H["InfluxDB"]
    H -->|/evenements| UI["Page Streamlit<br/>Incidents et lots"]
    UI -->|ouvrir un incident| A
    A -->|séries + lots relus| X["exposition.py<br/>estimate_affected_batches"]
    X -->|résultat JSON| UI
    X -->|statut et volume par lot| H --> G["Grafana<br/>tableau d'exposition"]
    X --> C["Chatbot<br/>outil lots_exposes"]
```

### Signature

```python
estimate_affected_batches(incident, process_topology, batch_history, process_measurements, parametres=None)
```

| Argument | Structure réelle |
|---|---|
| `incident` | `{"type", "equipement", "debut_estime", "debut_au_plus_tot", "detection", "isolation"}`, horodatages en secondes epoch ; `isolation = None` : incident non isolé |
| `process_topology` | section `topologie` de `usine.yaml` |
| `batch_history` | `[{"id", "point", "type", "debut", "fin"}]`, reconstitué par `lots_depuis_mesures()` à partir des capteurs `T02.Lot` et `COND01.Lot` |
| `process_measurements` | `{"EQUIP.Capteur": [(t, valeur), ...]}`, la forme relue dans InfluxDB (`historien.series`) ou produite par `simuler_historique` |

### Trois instants distincts

| Instant | Rôle |
|---|---|
| **Début au plus tôt** | Scénario prudent (par exemple, dernier test d'intégrité réussi). |
| **Début estimé** | Scénario probable. Depuis une alarme, il est estimé sur les mesures : début de la période continue où la voie est ouverte (`estimer_chronologie`). |
| **Détection** | Heure de l'alarme ou du constat. |
| **Isolement** | Fermeture de la voie ; vide si l'incident n'est pas isolé. L'évaluation est alors provisoire et s'arrête à la dernière mesure. |

---

## 3. Traçage du chemin et attribution aux lots

### Topologie (`usine.yaml`, section `topologie`)

- **Noeuds** : cuves (capacité, capteur de niveau, talon), pompes, vannes, échangeur (PAST01 côté cru et côté pasteurisé), jonction, conditionneuse et source CIP. Chaque noeud appartient à un circuit : `cru`, `pasteurise` ou `cip`.
- **Arêtes** : une par conduite, orientée dans le sens de l'écoulement. Chaque arête porte :
  - son débitmètre ;
  - son volume interne ;
  - ses **conditions de passage**, par exemple `V12.Position == ouverte` ou `PAST01.FDV_position == forward`.
- **Liaisons** : les voies physiques par lesquelles un autre fluide peut entrer dans le produit.

| Liaison | Équipement | Conditions pour qu'un transfert soit physiquement possible |
|---|---|---|
| `fuite_PHE_PAST01` | PAST01 | `P_cru − P_pasteurise > 0 ± 0,05 bar` : sens de fuite du cru vers le pasteurisé |
| `cip_vers_produit_V21` | V21 | V21 pas fermée, P03 en marche, phase CIP différente de « attente » |
| `bypass_V13` | V13 | V13 pas fermée, P01 en marche |

### Étapes du traçage (pas de 1 s)

1. **Rééchantillonnage.** Chaque capteur prend la dernière mesure si elle date de moins de 5 s ; au-delà, la mesure est **manquante**.
2. **Conditions à trois états.** Une condition est *vraie*, *fausse* ou *indéterminée* : mesure manquante, ou écart compris dans l'incertitude (± 0,05 bar pour les pressions).
3. **Voie de transfert.** La voie est fermée si une condition est fausse, indéterminée si une condition est inconnue, ouverte sinon. Hors de l'intervalle [début, isolement], elle est fermée. **Une anomalie sans voie ouverte n'expose aucun lot.**
4. **Injection au point d'entrée.** Pour chaque seconde :

   | Voie | Débit | Volume compté |
   |---|---|---|
   | ouverte | mesuré, non nul | **exposé confirmé** |
   | indéterminée | mesuré, non nul | **exposition indéterminée** |
   | ouverte ou indéterminée | manquant | **non quantifiable** |
   | ouverte ou indéterminée | nul (ligne à l'arrêt) | produit immobile : à la reprise, les premiers litres (volume retenu déclaré : 40 L pour PAST01, 15 L pour la jonction CIP) sont comptés « indéterminés » |

5. **Routage.** À chaque noeud, le volume exposé est réparti sur les conduites sortantes au prorata de leur débit. Une conduite dont une condition est fausse a un débit nul. La FDV en « divert » envoie donc le produit vers T01, et rien vers le côté pasteurisé.
6. **Transport piston.** Le produit sort d'une conduite quand le volume écoulé depuis son entrée atteint le volume de la conduite. Un arrêt de ligne retarde donc l'arrivée, et le produit arrive dans le lot suivant. Si le débit manque pendant le trajet, l'arrivée est inconnue : drapeau « non quantifiable » en aval.
7. **Cuves.** Les cuves sont modélisées en mélange parfait (voir section 4).
8. **Attribution.** Chaque lot est enregistré en un point du graphe : `T02` pour les lots de production, `COND01` pour les lots conditionnés. Le lot reçoit :
   - le volume exposé **arrivé à ce point pendant sa fenêtre** ;
   - pour un lot de cuve, le volume exposé **présent dans la cuve** pendant sa fenêtre (mélange avec le lot précédent).

### Classement

| Statut | Règle |
|---|---|
| **potentiellement exposé** | Voie ouverte, et volume exposé **confirmé** ≥ 1 L arrivé pendant le lot, ou présent dans la cuve pendant le lot. |
| **à vérifier** | Un des cas suivants : volume indéterminé > 0 ; une partie non quantifiable ; contribution résiduelle entre 0 et 1 L (dilution) ; exposé seulement dans le scénario prudent (début au plus tôt) ; équipement ou point de lot absent de la topologie. |
| **aucune exposition identifiée** | Cas restants : voie fermée pendant tout l'intervalle ; lot hors de la période suivie ; point du lot pas en aval du point d'entrée ; aucun produit exposé arrivé pendant la fenêtre du lot ; équipement sans voie vers un autre fluide (par exemple, V12 bloquée). |

**Le recouvrement des horaires ne suffit jamais.** Un lot dont la fenêtre recouvre l'incident reste « aucune exposition identifiée » si la voie était fermée, si le produit ne s'écoulait pas ou s'il n'a pas atteint le lot. Les tests le démontrent.

Chaque lot renvoie :

- identifiant et statut ;
- équipement ;
- intervalle d'exposition au point du lot, avec sa durée ;
- chemin de procédé (par exemple `PAST01_PAST → J_CIP → P02 → T02`) ;
- volume exposé : `null` s'il n'est pas calculable, avec dans ce cas un `volume_expose_minimum_L` ;
- volume indéterminé ;
- volume présent en cuve ;
- explication en français ;
- informations manquantes et incertitudes.

---

## 4. Calcul du volume

- **V = ∫ Q(t) dt**, intégré pas à pas (méthode des rectangles, pas de 1 s) sur le débit **mesuré**, en L/h converti en L/s. Seules les secondes où la voie est ouverte et où le débit dépasse `debit_nul_Lh` (100 L/h) sont comptées. Les périodes sans écoulement sont exclues.
- **Point de mesure.** Le débit utilisé est celui qui traverse le point d'entrée : somme des conduites sortantes, chacune nulle si ses conditions sont fausses. Pour la fuite du PHE, la FDV en « divert » annule le débit côté pasteurisé.
- **Pas de double comptage.**
  - Deux voies qui entrent au même point se combinent par le maximum, pas par la somme.
  - En chaque point, le volume exposé sortant est plafonné au volume qui traverse le point. L'excédent dû à la discrétisation est reporté, pas perdu.
  - La conservation est vérifiée par les tests : volume à la source = volume arrivé en COND01 + volume encore en cuve + volume encore en conduite + volume non localisé.
  - Le « volume présent en cuve » d'un lot décrit un mélange : il n'est **pas** additionné au total.
- **Cuve en mélange parfait.**
  - Volume de la cuve : V_cuve(t) = niveau × capacité, jamais sous le talon.
  - À chaque pas, le soutirage emporte la fraction Q_sortie·Δt / V_cuve de l'inventaire exposé.
  - Si le niveau ou le débit de sortie manque, la fraction n'est pas calculée : le produit soutiré pendant ces périodes est marqué « non quantifiable » et l'inventaire est conservé (choix prudent).
- **Bilan matière.** Le module compare la variation du niveau (moyennée sur 30 s) à ∫(Q_entrée − Q_sortie) dt. La tolérance est de 60 L + 0,5 % du volume entré. Un écart signale un débit non mesuré ou un capteur défaillant. Dans les tests, il détecte l'ouverture du by-pass V13, qui n'a pas de débitmètre.
- **Mesures manquantes.** Aucun volume n'est inventé. Le volume est renvoyé à `null` (« non calculable »), avec le minimum mesuré et la liste des capteurs manquants (pourcentage de la période).

---

## 5. Intégration : API, base de données, interface

### API (FastAPI)

| Point d'accès | Rôle |
|---|---|
| `GET /topologie` | Topologie utilisée, problèmes de cohérence, types d'incident |
| `GET /evenements?minutes=120` | Épisodes d'alarme (début, fin, code) relus dans InfluxDB |
| `POST /incidents` | Déclaration manuelle (type, équipement, début estimé, début au plus tôt, détection, isolement) |
| `POST /incidents/depuis-evenement` | Ouverture depuis une alarme ; la chronologie est estimée sur les mesures |
| `GET /incidents`, `GET /incidents/{id}`, `PATCH /incidents/{id}` | Consultation et correction de la chronologie (par exemple, heure d'isolement) |
| `GET /incidents/{id}/lots` | Évaluation complète. Les résultats sont aussi écrits dans InfluxDB pour Grafana. |
| `POST /exposition/evaluer` | Évaluation d'un incident hypothétique, sans l'enregistrer |

### Base de données (InfluxDB)

- Les mesures `capteurs` existantes contiennent maintenant les pressions, les identifiants de lot (`T02.Lot`, `COND01.Lot`) et la conditionneuse.
- Nouvelle mesure `alarmes` (étiquettes `equipement` et `code`) : une ligne par seconde d'alarme active, regroupée en épisodes.
- Nouvelle mesure `exposition` (étiquettes `incident` et `lot`) : statut, volume et explication de la dernière évaluation.

### Interface

- **Streamlit.** Page « Incidents et lots », avec :
  - liste des événements récents et bouton « Ouvrir un incident » ;
  - formulaire de déclaration (début incertain, incident non isolé) ;
  - chronologie et état de chaque condition de la voie (durées vraie, fausse et indéterminée) ;
  - volume exposé à la source ;
  - tableau des lots : statut, intervalle, volume, volume présent en cuve, chemin ;
  - explication détaillée par lot ;
  - devenir du produit, bilans matière, hypothèses et avertissement.
- **Grafana.** Tableau coloré « Exposition des lots — dernière évaluation par incident » et courbes des pressions de la régénération.
- **Chatbot.** Outil `lots_exposes` (« quels lots sont touchés par l'incident ? »). La consigne lui interdit de dire qu'un lot est contaminé, sain ou conforme.

---

## 6. Résultats des tests

Commande : `python -m unittest discover -s tests -v`. Résultat : **28 tests, 28 réussis**, en environ 2,6 s. Les mêmes tests passent aussi avec six autres graines aléatoires du simulateur (2 à 7). La chaîne réelle OPC UA → InfluxDB → API → Grafana a ensuite été vérifiée (voir plus bas).

**Tous ces tests sont des simulations.** Ils vérifient la logique du module, pas sa justesse sur une usine réelle (voir section 7).

| Scénario demandé | Test(s) | Résultat observé |
|---|---|---|
| Fuite PHE pendant la production | `TestFuiteEchangeur` | L0002 potentiellement exposé, chemin `PAST01_PAST → J_CIP → P02 → T02`. 392,8 L exposés à la source, égaux à l'intégrale indépendante du débit mesuré (± 0,5 L). L0001 : aucune exposition. Chronologie estimée à ± 10 s. |
| Défaillance de la vanne CIP | `TestVanneCIP` | Sur 400 s de vanne ouverte, la voie n'est ouverte que 271 s (phases CIP actives). Volume exposé : 904 L, contre 1 334 L si toute la fenêtre était comptée. Volume égal à l'intégrale sur les seules phases actives. |
| Vanne défaillante sans voie ouverte | `TestRecouvrementSansVoie` | V12 bloquée : tous les lots sans exposition, explication « recouvrement ». V21 ouverte pendant « attente » CIP : 0 L, L0002 sans exposition alors qu'il recouvre l'incident. Fuite déclarée avec des pressions normales : aucun lot exposé. |
| Incident hors production | `test_incident_hors_production` | By-pass V13 ouvert pendant un arrêt (P01 à l'arrêt) : voie fermée, aucun lot exposé. |
| Incident entre deux lots | `test_incident_entre_deux_lots` | V21 ouverte, CIP actif, ligne à l'arrêt. L0001 sans exposition. L0002 « à vérifier » avec 15,0 L indéterminés (volume retenu de la jonction, chassé à la reprise). 0 L confirmé. |
| Plusieurs lots dans un intervalle | `TestPlusieursLots` | Lots de 120 s : L2, L3 et L4 potentiellement exposés. La somme des volumes des lots est égale au volume à la source (pas de double comptage). |
| Mélange dans la cuve intermédiaire | `test_melange_dans_la_cuve_intermediaire` | L0003 n'a reçu aucun litre exposé directement, mais T02 en contenait encore 289 L : potentiellement exposé, par mélange. Lots conditionnés : 115 → 70 → 42 L, décroissance par dilution. |
| Début incertain | `TestIncertitudes` (2 tests) | Début au plus tôt reculé de 600 s, pressions mesurées : L0001 reste sans exposition (la mesure prouve la voie fermée). Même chose sans les pressions : L0001 « à vérifier » (« exposé seulement si… »). |
| Débit ou état de vanne manquant | `TestIncertitudes` (3 tests) | Débit manquant pendant 30 s : L0002 reste exposé, avec un volume « non calculable » et un minimum indiqué. Débit manquant pendant tout l'incident : « à vérifier », volume `null`. Position de V21 manquante : voie « indéterminée », lots « à vérifier », 0 L confirmé. |
| Information de procédé incomplète | `TestInformationIncomplete` | Équipement absent de la topologie : tous les lots « à vérifier ». Niveau de T02 non déclaré : lots conditionnés « à vérifier » (mélange non calculable), volume `null`. Point de lot inconnu : « à vérifier ». Chronologie incohérente : refusée. |
| Connexion non prévue | `TestConnexionNonPrevue` | By-pass V13 en production : L0002 potentiellement exposé. Bilan matière de T02 incohérent : écart de 100 L, pour un by-pass réel de 125 L non mesuré. |
| Règles et API | `TestRegles`, `TestAPI` | Aucune alarme en fonctionnement normal. Alarme `liaison:fuite_PHE_PAST01` en cas d'inversion de pression. Parcours API complet (création, lots, erreur 422) avec InfluxDB simulé. |

**Vérifications hors tests unitaires :**

- **Usine en direct.** OPC UA → API (`/etat`, `/alarmes`) vérifiés avec le serveur réel. La panne `vanne_V21_non_fermee` déclenche l'alarme de position immédiatement. L'alarme `liaison:cip_vers_produit_V21` n'apparaît qu'au démarrage d'une phase CIP active.
- **Page Streamlit.** Rendue et contrôlée visuellement contre l'API, avec un historique simulé à la place d'InfluxDB.
- **InfluxDB et Grafana (Docker, 1ᵉʳ décembre 2026).** Usine OPC UA + API + InfluxDB 2.10 + Grafana 13.3.1, panne `vanne_V21_non_fermee` pendant 200 s :
  - `/evenements` relit trois épisodes : alarme de position pendant 200 s, et alarme de voie pendant les deux seules phases CIP actives (114 s et 25 s) ;
  - incident ouvert depuis l'alarme de position : voie ouverte 140 s sur 200 s ; 466,9 L exposés (≈ 140 s × 3,33 L/s), L0001 et C0001 potentiellement exposés ; aucune donnée manquante ; bilan de T02 cohérent ; réponse en 0,14 s ;
  - incident ouvert depuis l'alarme de voie : chronologie estimée sur InfluxDB conforme à l'épisode ;
  - le tableau Grafana « Exposition des lots » et les courbes de pression renvoient les bonnes lignes via la source de données provisionnée, et s'affichent correctement.

---

## 7. Hypothèses, limites et données encore nécessaires

### Hypothèses

- Écoulement piston dans les conduites. Volumes internes déclarés à la main, valeurs indicatives.
- Mélange parfait et instantané dans les cuves. En réalité :
  - avec un agitateur arrêté ou une stratification, le produit exposé peut rester plus localisé, ou être soutiré plus vite ;
  - le modèle n'est ni plus ni moins prudent dans tous les cas : c'est une hypothèse, affichée comme telle.
- Tout le produit qui traverse le point d'entrée pendant que la voie est ouverte est compté comme exposé. La quantité de fluide étranger transférée (débit de fuite) n'est **pas** estimée.
- Seuil de 1 L pour « potentiellement exposé ». En dessous, une contribution non nulle donne « à vérifier », jamais « aucune ».
- Le produit renvoyé vers T01 par la FDV sort du périmètre des lots traités : il est signalé, pas attribué.

### Limites

- **Lots de cuve.** Le mélange parfait ne vide jamais complètement une cuve qui n'est pas vidangée : les lots suivants restent concernés avec des volumes décroissants. C'est la conséquence physique d'une cuve tampon jamais vidée. Un CIP de la cuve ou une vidange déclarée devraient remettre l'inventaire à zéro ; ce n'est pas encore modélisé.
- **Plusieurs voies à des points d'entrée différents** sur une même ligne, pour un même incident : le plafond limite les excédents simultanés, mais un litre exposé à deux endroits successifs pourrait être compté deux fois. Aucune configuration actuelle ne le permet ; une voie par équipement.
- **Retours en arrière** (cycles, par exemple FDV → T01) : ignorés en aval du point d'entrée.
- **Bilan matière.** Sa sensibilité dépend du bruit du niveau : 125 L non mesurés donnent un écart de 100 L, pour une tolérance de 82 L. La marge est faible pour de petits débits parasites.
- **Arrêt de ligne.** Le volume retenu (40 L, 15 L) est déclaré, pas mesuré.
- **Simulateur.** Les dynamiques (pressions, niveaux, phases CIP) sont simplifiées : les tests valident la logique, pas les ordres de grandeur réels.

### Données encore nécessaires pour une usine réelle

1. **Plan de tuyauterie (P&ID) vérifié** : conduites, volumes internes, vannes double siège et chambres de fuite, raccordements CIP, transcrits dans `usine.yaml`.
2. **Débitmètres** sur les raccordements aujourd'hui non mesurés (by-pass, retours CIP) et en sortie de chaque cuve.
3. **Pressions différentielles** de la régénération à une fréquence suffisante, et historique des tests d'intégrité des plaques (pour le « début au plus tôt »).
4. **Capteurs de fin de course** des vannes, à la place de la seule consigne. Détecteurs de fuite des chambres de vannes double siège.
5. **Identifiants de lot** issus du MES ou de l'ERP (ordres de fabrication, lots de conditionnement), avec des horodatages synchronisés sur ceux des automates.
6. **Événements de vidange et de CIP des cuves**, pour remettre l'inventaire exposé à zéro.

### Validation : simulation et terrain

| | Simulation (fait) | Validation industrielle (à faire) |
|---|---|---|
| Données | Simulateur MilQ, pannes injectées | Historique réel des automates et du MES |
| Ce qui est vérifié | Cohérence logique, conservation des volumes, gestion des données manquantes, absence d'exposition sur simple recouvrement | Justesse de la topologie, temps de transit réels (essais au traceur, conductivité), comportement réel des cuves |
| Qui | Tests automatiques | Responsable qualité, maintenance et production, sur des incidents passés documentés (rétro-analyse) |

**Aucune décision de libération ou de blocage de lot ne doit être prise sur la seule base de ce module.**

## Note sur les noms des vannes (fusion avec la nouvelle version du chatbot)

La nouvelle version de la laiterie virtuelle utilise **V20** pour une vanne de routage vers la cuve T02
(manœuvres régulières, position en %). Ce module utilisait V20 pour la vanne double siège CIP / produit :
celle-ci s'appelle désormais **V21** (consigne `fermee` / `ouverte`). Identifiants concernés :
`V21`, la voie `cip_vers_produit_V21` et la panne `vanne_V21_non_fermee`.
La voie de fuite de l'échangeur (`fuite_PHE_PAST01`) exige aussi un débit PAST01 d'au moins 100 L/h :
à l'arrêt, les deux pressions retombent à la même valeur et le bruit de mesure ne doit pas simuler une inversion.

