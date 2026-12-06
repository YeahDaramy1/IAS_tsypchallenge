"""
Historien de la laiterie : enregistre les mesures dans InfluxDB et les relit.

- ecrire(...)      : appelé par l'API chaque seconde (mesures, statuts, nombre d'alarmes)
- historique(...)  : résumé de l'évolution d'un capteur sur les N dernières minutes,
                     utilisé par le chatbot pour répondre à "depuis quand ?" / "ça monte ?"
- series(...)      : séries brutes de capteurs sur un intervalle (module exposition des lots)
- evenements(...)  : épisodes d'alarmes (début, fin, code) relus dans l'historique
- ecrire_exposition(...) : résultat d'une évaluation d'exposition (affiché dans Grafana)

InfluxDB tourne dans Docker (docker compose up -d). Si InfluxDB est arrêté,
l'API continue de fonctionner normalement : seul l'historique est indisponible.
"""
import os
import re
from datetime import datetime, timezone

from influxdb_client import InfluxDBClient, Point
from influxdb_client.client.write_api import SYNCHRONOUS

INFLUX_URL = os.getenv("INFLUX_URL", "http://127.0.0.1:8086")
INFLUX_TOKEN = os.getenv("INFLUX_TOKEN", "laiterie-token-dev")
INFLUX_ORG = os.getenv("INFLUX_ORG", "laiterie")
INFLUX_BUCKET = os.getenv("INFLUX_BUCKET", "mesures")

NIVEAUX = {"OK": 0, "ALERTE": 1, "ANOMALIE": 2}
NB_POINTS_RESUME = 8     # nombre de points d'échantillon renvoyés au chatbot

_client = None


def _connexion():
    global _client
    if _client is None:
        _client = InfluxDBClient(url=INFLUX_URL, token=INFLUX_TOKEN, org=INFLUX_ORG, timeout=3000)
    return _client


# ---------------------------------------------------------------------------
# Écriture
# ---------------------------------------------------------------------------
def ecrire(config, mesures, alarmes, statuts, ml=None):
    """Enregistre un instantané de l'usine (appelé chaque seconde par l'API)."""
    maintenant = datetime.now(timezone.utc)
    points = []

    for equip, infos in config["equipements"].items():
        p = Point("capteurs").tag("equipement", equip).time(maintenant)
        for capteur in infos["capteurs"]:
            valeur = mesures.get((equip, capteur))
            if isinstance(valeur, (int, float)):
                p = p.field(capteur, float(valeur))
            elif valeur is not None:
                p = p.field(capteur, str(valeur))
        points.append(p)
        points.append(Point("statuts").tag("equipement", equip)
                      .field("niveau", NIVEAUX[statuts[equip]]).time(maintenant))

    points.append(Point("resume")
                  .field("nb_anomalies", sum(1 for a in alarmes if a["niveau"] == "ANOMALIE"))
                  .field("nb_alertes", sum(1 for a in alarmes if a["niveau"] == "ALERTE"))
                  .time(maintenant))

    # Alarmes actives (une ligne par seconde et par alarme) : permettent de retrouver
    # les épisodes d'alarme et d'ouvrir un incident a posteriori
    for a in alarmes:
        points.append(Point("alarmes").tag("equipement", a["equipement"]).tag("code", a.get("code", "autre"))
                      .field("niveau", NIVEAUX[a["niveau"]]).field("message", a["message"])
                      .time(maintenant))

    if ml and ml.get("score") is not None:
        points.append(Point("ml").tag("equipement", "P01")
                      .field("score", float(ml["score"])).field("seuil", float(ml["seuil"]))
                      .time(maintenant))

    _connexion().write_api(write_options=SYNCHRONOUS).write(bucket=INFLUX_BUCKET, record=points)


# ---------------------------------------------------------------------------
# Lecture
# ---------------------------------------------------------------------------
def _heure(t):
    return t.astimezone().strftime("%H:%M:%S")


def _duree(secondes):
    secondes = int(secondes)
    return f"{secondes // 60} min {secondes % 60} s" if secondes >= 60 else f"{secondes} s"


def analyser(points, reglage):
    """
    points  : liste de (datetime, valeur) triée dans le temps
    reglage : réglages du capteur dans usine.yaml (unite, min, max)
    Renvoie un résumé lisible : tendance, min/max, et depuis quand la valeur est anormale.
    """
    if not points:
        return {"resultat": "Aucune donnée enregistrée sur cette période."}

    maintenant = points[-1][0]
    pas = max(1, len(points) // NB_POINTS_RESUME)
    echantillon = [{"heure": _heure(t), "valeur": v} for t, v in points[::pas]]
    if echantillon[-1]["heure"] != _heure(points[-1][0]):
        echantillon.append({"heure": _heure(points[-1][0]), "valeur": points[-1][1]})

    # Capteur texte (position de vanne, phase du CIP...) : on liste les changements
    if not isinstance(points[-1][1], (int, float)):
        changements, precedente = [], None
        for t, v in points:
            if v != precedente:
                changements.append({"heure": _heure(t), "valeur": v})
                precedente = v
        debut_actuelle = points[0][0]
        for i in range(len(points) - 1, 0, -1):
            if points[i - 1][1] != points[-1][1]:
                debut_actuelle = points[i][0]
                break
        return {
            "valeur_actuelle": points[-1][1],
            "valeur_actuelle_depuis": f"{_heure(debut_actuelle)} "
                                      f"({_duree((maintenant - debut_actuelle).total_seconds())})",
            "changements": changements[-10:],
        }

    # Capteur numérique
    valeurs = [v for _, v in points]
    unite = reglage.get("unite", "")
    premier, dernier = valeurs[0], valeurs[-1]
    ecart = dernier - premier
    seuil_tendance = max(abs(premier) * 0.02, 0.05)   # moins de 2 % de variation : stable
    tendance = "stable" if abs(ecart) < seuil_tendance else ("en hausse" if ecart > 0 else "en baisse")

    resume = {
        "unite": unite,
        "periode": f"{_heure(points[0][0])} → {_heure(maintenant)}",
        "valeur_actuelle": round(dernier, 2),
        "minimum": round(min(valeurs), 2),
        "maximum": round(max(valeurs), 2),
        "moyenne": round(sum(valeurs) / len(valeurs), 2),
        "tendance": f"{tendance} ({ecart:+.2f} {unite} sur la période)",
        "echantillon": echantillon,
    }

    if "min" in reglage and "max" in reglage:
        resume["plage_normale"] = f"{reglage['min']} – {reglage['max']} {unite}"
        hors_plage = not (reglage["min"] <= dernier <= reglage["max"])
        if hors_plage:
            debut = points[-1][0]
            for t, v in reversed(points):
                if reglage["min"] <= v <= reglage["max"]:
                    break
                debut = t
            resume["hors_plage_depuis"] = (f"{_heure(debut)} "
                                           f"({_duree((maintenant - debut).total_seconds())})")
        else:
            resume["hors_plage_depuis"] = "valeur actuellement dans la plage normale"
    return resume


def historique(equipement, capteur, reglage, minutes=15):
    """Lit l'historique d'un capteur dans InfluxDB et le résume."""
    requete = f'''
from(bucket: "{INFLUX_BUCKET}")
  |> range(start: -{int(minutes)}m)
  |> filter(fn: (r) => r._measurement == "capteurs"
                       and r.equipement == "{equipement}"
                       and r._field == "{capteur}")
  |> sort(columns: ["_time"])
'''
    tables = _connexion().query_api().query(requete, org=INFLUX_ORG)
    points = [(enr.get_time(), enr.get_value()) for table in tables for enr in table.records]
    points.sort(key=lambda p: p[0])
    return analyser(points, reglage)


# ---------------------------------------------------------------------------
# Module d'exposition des lots
# ---------------------------------------------------------------------------
def _rfc3339(t):
    return datetime.fromtimestamp(float(t), tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def series(debut, fin, capteurs=None):
    """
    Séries brutes de capteurs entre debut et fin (secondes epoch) :
    {"EQUIP.Capteur": [(horodatage_s, valeur), ...]}. capteurs = liste "EQUIP.Capteur" ou None (tous).
    """
    filtre = ""
    if capteurs:
        equipements = sorted({c.split(".")[0] for c in capteurs})
        if not all(re.fullmatch(r"[A-Za-z0-9_]{1,30}", e) for e in equipements):
            raise ValueError("Nom d'équipement invalide pour la requête d'historique.")
        filtre = " and (" + " or ".join(f'r.equipement == "{e}"' for e in equipements) + ")"
    requete = f'''
from(bucket: "{INFLUX_BUCKET}")
  |> range(start: {_rfc3339(debut)}, stop: {_rfc3339(fin + 1)})
  |> filter(fn: (r) => r._measurement == "capteurs"{filtre})
  |> keep(columns: ["_time", "_field", "_value", "equipement"])
'''
    resultat = {}
    for table in _connexion().query_api().query(requete, org=INFLUX_ORG):
        for enr in table.records:
            cle = f"{enr.values['equipement']}.{enr.get_field()}"
            if capteurs and cle not in capteurs:
                continue
            resultat.setdefault(cle, []).append((enr.get_time().timestamp(), enr.get_value()))
    for points in resultat.values():
        points.sort(key=lambda p: p[0])
    return resultat


def evenements(minutes=120, ecart_max_s=5):
    """Épisodes d'alarme : suites de secondes où une même alarme (équipement + code) est active."""
    requete = f'''
from(bucket: "{INFLUX_BUCKET}")
  |> range(start: -{int(minutes)}m)
  |> filter(fn: (r) => r._measurement == "alarmes" and r._field == "message")
'''
    lignes = []
    for table in _connexion().query_api().query(requete, org=INFLUX_ORG):
        for enr in table.records:
            lignes.append((enr.values["equipement"], enr.values["code"], enr.get_time().timestamp(),
                           enr.get_value()))
    lignes.sort()
    episodes, courant = [], None
    for equip, code, t, message in lignes:
        if courant and (equip, code) == (courant["equipement"], courant["code"]) \
                and t - courant["fin"] <= ecart_max_s:
            courant["fin"] = t
            continue
        if courant:
            episodes.append(courant)
        courant = {"equipement": equip, "code": code, "debut": t, "fin": t, "message": message}
    if courant:
        episodes.append(courant)
    maintenant = datetime.now(timezone.utc).timestamp()
    for e in episodes:
        e["en_cours"] = maintenant - e["fin"] <= 3 * ecart_max_s
    episodes.sort(key=lambda e: e["debut"], reverse=True)
    return episodes


CODES_STATUT = {"aucune exposition identifiée": 0, "à vérifier": 1, "potentiellement exposé": 2}


def ecrire_exposition(incident_id, resultat):
    """Enregistre le statut et le volume de chaque lot évalué (tableau Grafana)."""
    maintenant = datetime.now(timezone.utc)
    points = []
    for lot in resultat.get("lots", []):
        p = (Point("exposition").tag("incident", incident_id).tag("lot", lot["lot"])
             .field("statut", lot["statut"]).field("code_statut", CODES_STATUT[lot["statut"]])
             .field("equipement", lot["equipement"]).field("point", lot.get("point") or "")
             .field("explication", lot["explication"][:500]).time(maintenant))
        if lot.get("volume_expose_L") is not None:
            p = p.field("volume_expose_L", float(lot["volume_expose_L"]))
        if lot.get("volume_present_en_cuve_L") is not None:
            p = p.field("volume_present_en_cuve_L", float(lot["volume_present_en_cuve_L"]))
        points.append(p)
    if points:
        _connexion().write_api(write_options=SYNCHRONOUS).write(bucket=INFLUX_BUCKET, record=points)
