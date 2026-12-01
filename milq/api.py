"""
API de la laiterie virtuelle.

Elle lit l'usine en OPC UA chaque seconde, applique le moteur de règles,
et expose le résultat en HTTP (JSON). Le chatbot interrogera cette API.

Lancer :  uvicorn api:app --reload
Docs   :  http://127.0.0.1:8000/docs
"""
import asyncio
import json
import threading
import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path
from typing import Literal, Optional

import yaml
from asyncua import Client
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

import exposition
import historien
from detecteur_ml import SurveillanceEquipements
from regles import evaluer, statut_equipement

URL_OPCUA = "opc.tcp://localhost:4840/laiterie/"
FICHIER_USINE = "usine.yaml"
FICHIER_INCIDENTS = Path("incidents.json")
DONNEES_TROP_VIEILLES = 5   # secondes

with open(FICHIER_USINE, encoding="utf-8") as f:
    CONFIG = yaml.safe_load(f)

# Modèle statistique : apprend au démarrage le fonctionnement normal de chaque équipement,
# dans chaque mode (production, CIP), à partir de journées simulées (quelques secondes)
detecteur = SurveillanceEquipements(CONFIG)

# Équipements liés : une panne de l'un change aussi les mesures de l'autre
LIES = {"P01": ["PAST01"], "PAST01": ["P01"], "P02": ["P01", "PAST01"], "V20": []}


def toutes_les_alarmes():
    """
    Alarmes des règles + alertes du modèle statistique.
    Une alerte du modèle est masquée si une règle signale déjà cet équipement ou un équipement lié
    (la règle suffit), ou si le modèle signale déjà l'équipement lié en amont (effet en cascade).
    """
    alarmes = evaluer(CONFIG, cache["mesures"], time.time() - cache["debut_phase_cip"])
    signales = {a["equipement"] for a in alarmes}
    for alarme_ml in detecteur.alarmes():
        equip = alarme_ml["equipement"]
        if equip in signales or any(lie in signales for lie in LIES.get(equip, [])):
            continue
        alarmes.append(alarme_ml)
        signales.add(equip)
    return alarmes

# Dernières données lues sur l'usine (mises à jour en arrière-plan)
cache = {
    "mesures": {},          # {(equipement, capteur): valeur}
    "pannes": "",
    "horodatage": 0.0,      # moment de la dernière lecture réussie
    "erreur": None,
    "phase_cip": None,
    "debut_phase_cip": 0.0,
    "historien": "pas encore démarré",
    "prochain_essai_historien": 0.0,
}


async def enregistrer_historique():
    """Envoie l'instantané courant à InfluxDB. Une panne d'InfluxDB ne bloque jamais l'API."""
    if time.time() < cache["prochain_essai_historien"]:
        return   # InfluxDB a échoué récemment : on attend avant de réessayer
    try:
        alarmes = toutes_les_alarmes()
        statuts = {nom: statut_equipement(nom, alarmes) for nom in CONFIG["equipements"]}
        await asyncio.to_thread(historien.ecrire, CONFIG, cache["mesures"], alarmes, statuts,
                                detecteur.etat["P01"])
        cache["historien"] = "ok"
    except Exception as e:
        cache["historien"] = f"InfluxDB indisponible ({type(e).__name__}). Lancer 'docker compose up -d'."
        cache["prochain_essai_historien"] = time.time() + 30


async def collecter():
    """Boucle d'arrière-plan : se connecte à l'usine et relit tous les capteurs chaque seconde."""
    while True:
        try:
            async with Client(URL_OPCUA) as client:
                idx = await client.get_namespace_index("http://laiterie/")
                racine = client.nodes.objects
                cles, noeuds = [], []
                for equip, infos in CONFIG["equipements"].items():
                    for capteur in infos["capteurs"]:
                        cles.append((equip, capteur))
                        noeuds.append(await racine.get_child([f"{idx}:{equip}", f"{idx}:{capteur}"]))
                noeud_pannes = await racine.get_child([f"{idx}:Simulation", f"{idx}:Pannes"])
                cache["erreur"] = None

                while True:
                    valeurs = await client.read_values(noeuds)
                    cache["mesures"] = dict(zip(cles, valeurs))
                    cache["pannes"] = await noeud_pannes.read_value() or ""
                    cache["horodatage"] = time.time()
                    detecteur.mettre_a_jour(cache["mesures"])

                    phase = cache["mesures"].get(("CIP01", "Phase"))
                    if phase != cache["phase_cip"]:
                        cache["phase_cip"] = phase
                        cache["debut_phase_cip"] = time.time()

                    await enregistrer_historique()

                    await asyncio.sleep(1)
        except asyncio.CancelledError:
            raise
        except Exception as e:
            cache["erreur"] = f"Usine injoignable ({type(e).__name__}). Le serveur OPC UA est-il lancé ?"
            await asyncio.sleep(3)


@asynccontextmanager
async def lifespan(app):
    tache = asyncio.create_task(collecter())
    yield
    tache.cancel()


app = FastAPI(title="API Laiterie virtuelle", lifespan=lifespan)


def donnees_fraiches():
    """Refuse de répondre avec des données périmées : mieux vaut 'je ne sais pas' qu'une valeur fausse."""
    age = time.time() - cache["horodatage"]
    if cache["horodatage"] == 0 or age > DONNEES_TROP_VIEILLES:
        raise HTTPException(status_code=503, detail=cache["erreur"] or "Pas encore de données de l'usine.")
    return cache["mesures"], toutes_les_alarmes()


def decrire_equipement(nom, mesures, alarmes):
    infos = CONFIG["equipements"][nom]
    return {
        "equipement": nom,
        "description": infos["description"],
        "statut": statut_equipement(nom, alarmes),
        "mesures": {
            capteur: {"valeur": mesures.get((nom, capteur)), "unite": reglage.get("unite", "")}
            for capteur, reglage in infos["capteurs"].items()
        },
        "alarmes": [a for a in alarmes if a["equipement"] == nom],
    }


@app.get("/")
def accueil():
    return {"usine": CONFIG["usine"], "documentation": "/docs", "historien": cache["historien"]}


@app.get("/etat")
def etat_global():
    """Résumé de toute l'usine : statut de chaque équipement + alarmes actives."""
    mesures, alarmes = donnees_fraiches()
    statuts = {nom: statut_equipement(nom, alarmes) for nom in CONFIG["equipements"]}
    return {
        "usine": CONFIG["usine"],
        "horodatage": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(cache["horodatage"])),
        "nb_anomalies": sum(1 for a in alarmes if a["niveau"] == "ANOMALIE"),
        "nb_alertes": sum(1 for a in alarmes if a["niveau"] == "ALERTE"),
        "statuts": statuts,
        "alarmes": alarmes,
    }


@app.get("/equipements")
def liste_equipements():
    mesures, alarmes = donnees_fraiches()
    return [decrire_equipement(nom, mesures, alarmes) for nom in CONFIG["equipements"]]


@app.get("/equipements/{nom}")
def un_equipement(nom: str):
    nom = nom.upper()
    if nom not in CONFIG["equipements"]:
        raise HTTPException(status_code=404, detail=f"Équipement inconnu : {nom}. "
                            f"Équipements : {', '.join(CONFIG['equipements'])}")
    mesures, alarmes = donnees_fraiches()
    return decrire_equipement(nom, mesures, alarmes)


@app.get("/alarmes")
def liste_alarmes():
    _, alarmes = donnees_fraiches()
    return alarmes


@app.get("/ml")
def etat_modele_statistique():
    """Modèle statistique : pour chaque équipement, mode, score, seuil appris et variables responsables."""
    donnees_fraiches()
    return {"methode": "T² de Hotelling, une référence par équipement et par mode (production, CIP)",
            "equipements": detecteur.etat}


@app.get("/historique/{nom}/{capteur}")
def historique_capteur(nom: str, capteur: str, minutes: int = 15):
    """Évolution d'un capteur sur les dernières minutes : tendance, min/max, depuis quand hors plage."""
    nom = nom.upper()
    if nom not in CONFIG["equipements"]:
        raise HTTPException(status_code=404, detail=f"Équipement inconnu : {nom}.")
    capteurs = CONFIG["equipements"][nom]["capteurs"]
    # Tolère la casse : "temperature" -> "Temperature"
    capteur = next((c for c in capteurs if c.lower() == capteur.lower()), capteur)
    if capteur not in capteurs:
        raise HTTPException(status_code=404, detail=f"Capteur inconnu pour {nom}. "
                            f"Capteurs : {', '.join(capteurs)}")
    minutes = max(1, min(minutes, 24 * 60))
    try:
        resume = historien.historique(nom, capteur, capteurs[capteur], minutes)
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Historique indisponible ({type(e).__name__}). "
                            "InfluxDB est-il lancé ? (docker compose up -d)")
    return {"equipement": nom, "capteur": capteur, "minutes": minutes, **resume}


# ---------------------------------------------------------------------------
# Incidents et exposition des lots (module exposition.py)
# ---------------------------------------------------------------------------
TOPOLOGIE = CONFIG.get("topologie", {})
PARAMETRES_EXPOSITION = CONFIG.get("exposition", {})
RECUL_LOTS_S = 6 * 3600       # on relit les identifiants de lot plus tôt, pour connaître le début des lots
_verrou_incidents = threading.Lock()


class IncidentEntree(BaseModel):
    type: Literal[tuple(exposition.TYPES_INCIDENT)] = Field(
        "autre", description="fuite_echangeur, defaillance_vanne_cip, vanne_non_fermee, connexion_non_prevue, autre")
    equipement: str = Field(..., description="Équipement en défaut, par exemple PAST01, V21, V13")
    debut_estime: Optional[datetime] = Field(None, description="Début estimé du défaut")
    debut_au_plus_tot: Optional[datetime] = Field(None, description="Début le plus précoce possible (début incertain)")
    detection: Optional[datetime] = Field(None, description="Heure de détection")
    isolation: Optional[datetime] = Field(None, description="Heure d'isolement ; vide = non isolé")
    description: str = ""
    source: Optional[dict] = None


class IncidentModification(BaseModel):
    debut_estime: Optional[datetime] = None
    debut_au_plus_tot: Optional[datetime] = None
    detection: Optional[datetime] = None
    isolation: Optional[datetime] = None
    description: Optional[str] = None


class EvenementEntree(BaseModel):
    equipement: str
    code: str
    debut: float = Field(..., description="Début de l'épisode d'alarme (epoch s), tel que renvoyé par /evenements")
    fin: Optional[float] = None
    en_cours: bool = False


def _epoch(d):
    return d.timestamp() if d is not None else None


def _charger_incidents():
    if not FICHIER_INCIDENTS.exists():
        return {}
    return json.loads(FICHIER_INCIDENTS.read_text(encoding="utf-8"))


def _sauver_incident(inc):
    with _verrou_incidents:
        incidents = _charger_incidents()
        incidents[inc["id"]] = inc
        FICHIER_INCIDENTS.write_text(json.dumps(incidents, ensure_ascii=False, indent=1), encoding="utf-8")
    return inc


def _incident(incident_id):
    inc = _charger_incidents().get(incident_id)
    if inc is None:
        raise HTTPException(status_code=404, detail=f"Incident inconnu : {incident_id}")
    return inc


def _capteurs_topologie():
    """Capteurs utilisés par la topologie (conditions, débits, niveaux, lots)."""
    capteurs = set()
    for a in TOPOLOGIE.get("aretes", []):
        if a.get("debit"):
            capteurs.add(a["debit"])
        for c in a.get("conditions") or []:
            capteurs.update(exposition.capteurs_condition(c))
    for l in TOPOLOGIE.get("liaisons", []):
        for c in l["conditions"]:
            capteurs.update(exposition.capteurs_condition(c))
    for n in TOPOLOGIE.get("noeuds", {}).values():
        if n.get("niveau"):
            capteurs.add(n["niveau"])
    return capteurs


def _lire_donnees(debut, fin):
    """Mesures du procédé et historique des lots, relus dans InfluxDB."""
    lots_capteurs = [l["capteur"] for l in TOPOLOGIE.get("lots", [])]
    try:
        mesures = historien.series(debut - 60, fin, sorted(_capteurs_topologie()))
        mesures_lots = historien.series(debut - RECUL_LOTS_S, fin, lots_capteurs)
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Historique indisponible ({type(e).__name__}). "
                            "InfluxDB est-il lancé ? (docker compose up -d)")
    lots = exposition.lots_depuis_mesures(TOPOLOGIE, mesures_lots,
                                          PARAMETRES_EXPOSITION.get("tolerance_donnees_s", 5))
    return mesures, lots


def evaluer_incident(inc):
    """Lit InfluxDB autour de l'incident et applique estimate_affected_batches."""
    debut = min(t for t in (inc.get("debut_au_plus_tot"), inc.get("debut_estime"), inc.get("detection"))
                if t is not None)
    fin_suivi = (inc.get("isolation") or time.time()) + PARAMETRES_EXPOSITION.get("horizon_aval_s", 7200)
    mesures, lots = _lire_donnees(debut, min(fin_suivi, time.time()))
    try:
        return exposition.estimate_affected_batches(inc, TOPOLOGIE, lots, mesures, PARAMETRES_EXPOSITION)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))


@app.get("/topologie")
def topologie():
    """Topologie du procédé utilisée pour le traçage : noeuds, conduites, voies de transfert, lots."""
    return {**TOPOLOGIE, "problemes": exposition.Topologie(TOPOLOGIE).problemes(),
            "types_incident": exposition.TYPES_INCIDENT}


@app.get("/evenements")
def liste_evenements(minutes: int = 120):
    """Épisodes d'alarme récents (relus dans InfluxDB) : point de départ pour ouvrir un incident."""
    try:
        episodes = historien.evenements(max(1, min(minutes, 7 * 24 * 60)))
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Historique indisponible ({type(e).__name__}).")
    for e in episodes:
        e["debut_iso"], e["fin_iso"] = exposition.iso(e["debut"]), exposition.iso(e["fin"])
    return episodes


@app.get("/incidents")
def liste_incidents():
    return sorted(_charger_incidents().values(), key=lambda i: i.get("cree_le", 0), reverse=True)


@app.post("/incidents")
def creer_incident(entree: IncidentEntree):
    """Déclare un incident (début estimé, début au plus tôt, détection, isolement)."""
    inc = {"id": uuid.uuid4().hex[:8], "cree_le": time.time(), "type": entree.type,
           "equipement": entree.equipement.upper(), "description": entree.description,
           "debut_estime": _epoch(entree.debut_estime), "debut_au_plus_tot": _epoch(entree.debut_au_plus_tot),
           "detection": _epoch(entree.detection), "isolation": _epoch(entree.isolation),
           "source": entree.source or {"origine": "déclaration manuelle"}, "remarques": []}
    try:
        exposition.normaliser_incident(inc)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    return _sauver_incident(inc)


@app.post("/incidents/depuis-evenement")
def incident_depuis_evenement(ev: EvenementEntree):
    """Ouvre un incident à partir d'un épisode d'alarme ; la chronologie est estimée sur les mesures."""
    equip = ev.equipement.upper()
    inc = {"id": uuid.uuid4().hex[:8], "cree_le": time.time(), "equipement": equip, "type": "autre",
           "description": f"Ouvert depuis l'alarme {ev.code} de {equip}", "detection": ev.debut,
           "debut_estime": ev.debut, "debut_au_plus_tot": None,
           "isolation": None if ev.en_cours else ev.fin,
           "source": {"origine": "alarme", "code": ev.code}, "remarques": []}
    if ev.code.startswith("liaison:"):
        liaison_id = ev.code.split(":", 1)[1]
        liaison = next((l for l in TOPOLOGIE.get("liaisons", []) if l["id"] == liaison_id), None)
        if liaison is None:
            raise HTTPException(status_code=404, detail=f"Voie inconnue : {liaison_id}")
        inc["type"] = (liaison.get("types") or ["autre"])[0]
        inc["equipement"] = liaison["equipement"]
        mesures, _ = _lire_donnees(ev.debut - 3600, time.time())
        chrono = exposition.estimer_chronologie(TOPOLOGIE, mesures, liaison_id, ev.debut,
                                                PARAMETRES_EXPOSITION.get("tolerance_donnees_s", 5))
        inc.update(debut_estime=chrono["debut_estime"], debut_au_plus_tot=chrono["debut_au_plus_tot"],
                   isolation=None if ev.en_cours else chrono["isolation"] or ev.fin,
                   remarques=chrono["remarques"])
    elif ev.code == "vanne_position":
        try:
            consignes = historien.series(ev.debut - 60, ev.debut + 5, [f"{equip}.Consigne"])
        except Exception:
            consignes = {}
        consignes = [v for _, v in consignes.get(f"{equip}.Consigne", [])]
        if consignes and consignes[-1] == "fermee":
            inc["type"] = "vanne_non_fermee"
        inc["remarques"].append("Début estimé = apparition de l'alarme (la position est relue chaque seconde).")
    return _sauver_incident(inc)


@app.patch("/incidents/{incident_id}")
def modifier_incident(incident_id: str, modif: IncidentModification):
    """Corrige la chronologie d'un incident (par exemple : heure d'isolement)."""
    inc = _incident(incident_id)
    for champ, valeur in modif.model_dump(exclude_unset=True).items():
        inc[champ] = _epoch(valeur) if isinstance(valeur, datetime) else valeur
    try:
        exposition.normaliser_incident(inc)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    return _sauver_incident(inc)


@app.get("/incidents/{incident_id}")
def un_incident(incident_id: str):
    return _incident(incident_id)


@app.get("/incidents/{incident_id}/lots")
def lots_exposes(incident_id: str):
    """Lots potentiellement exposés, à vérifier ou sans exposition identifiée, avec volumes et raisonnement."""
    inc = _incident(incident_id)
    resultat = evaluer_incident(inc)
    resultat["incident"]["id"] = incident_id
    try:
        historien.ecrire_exposition(incident_id, resultat)
    except Exception:
        pass   # Grafana ne sera pas à jour, mais le résultat reste valable
    return resultat


@app.post("/exposition/evaluer")
def evaluer_sans_enregistrer(entree: IncidentEntree):
    """Évalue un incident hypothétique sans l'enregistrer (même calcul que /incidents/{id}/lots)."""
    inc = {"type": entree.type, "equipement": entree.equipement.upper(),
           "debut_estime": _epoch(entree.debut_estime), "debut_au_plus_tot": _epoch(entree.debut_au_plus_tot),
           "detection": _epoch(entree.detection), "isolation": _epoch(entree.isolation)}
    try:
        exposition.normaliser_incident(inc)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    return evaluer_incident(inc)
