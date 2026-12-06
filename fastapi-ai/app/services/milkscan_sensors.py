"""MilkScan V8 — capteurs disponibles : pH (SEN0161), conductivité (DFR0300),
turbidité (SEN0189), température (DS18B20), résazurine (optionnel).

Deux fonctions, comme dans le notebook V8.1 :
1. Caractérisation (toujours disponible) : conductivité ramenée à 25 °C et
   indicateurs INDICATIFS pH / conductivité (habituel / à surveiller / anormal).
2. Classification GOOD/BAD : seulement si un modèle a été entraîné sur des mesures
   réelles du prototype avec des labels de laboratoire
   (scripts/train_milkscan_sensors.py). Le modèle du dataset public n'est PAS utilisé :
   sa température (34–90 °C) et sa turbidité (0/1) ne correspondent pas au prototype.
"""
import math
from functools import lru_cache
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from app.core.integrity import verify_model_file

MODEL_DIR = Path(__file__).resolve().parents[2] / "models" / "sensors"
MODEL_FILE = MODEL_DIR / "milkscan_prototype_classifier.joblib"

PH_RANGES = {"normal": (6.6, 6.8), "watch": (6.4, 7.0)}
EC25_RANGES_MSCM = {"normal": (4.0, 5.5), "watch": (3.5, 6.5)}
EC_TEMP_COEF = 0.02          # +2 % de conductivité par °C (approximation courante)
MEASURE_TEMP_RANGE = (4.0, 40.0)
PROTOTYPE_FEATURES = ["ph", "conductivity_25C_mScm", "turbidity_raw"]

STATUS_LABELS = {
    "normal": "habituel", "watch": "à surveiller", "abnormal": "anormal",
    "unknown": "inconnu", "not_interpreted": "non interprété",
}
_SEVERITY = {"normal": 0, "unknown": 0, "not_interpreted": 0, "watch": 1, "abnormal": 2}

DISCLAIMER = ("Indicateurs indicatifs, à valider avec le laboratoire. Ces mesures ne prouvent pas "
              "la sécurité microbiologique du lait.")


def _missing(v) -> bool:
    return v is None or (isinstance(v, float) and math.isnan(v))


def conductivity_25c_mscm(conductivity_uscm, temperature_c, compensated: bool = False):
    """Conductivité ramenée à 25 °C, en mS/cm. compensated=True si la sonde compense déjà."""
    if _missing(conductivity_uscm):
        return None
    if compensated:
        return conductivity_uscm / 1000.0
    if _missing(temperature_c):
        return None
    return conductivity_uscm / 1000.0 / (1 + EC_TEMP_COEF * (temperature_c - 25))


def classify_range(value, ranges) -> str:
    if _missing(value):
        return "unknown"
    lo, hi = ranges["normal"]
    if lo <= value <= hi:
        return "normal"
    lo, hi = ranges["watch"]
    return "watch" if lo <= value <= hi else "abnormal"


def _indicator(key, label, value, unit, status, message) -> dict:
    return {"key": key, "label": label, "value": value, "unit": unit,
            "status": status, "status_label": STATUS_LABELS[status], "message": message}


def characterize(m: dict) -> dict:
    ph, ec, temp = m.get("ph"), m.get("conductivity_uScm"), m.get("temperature_C")
    turb, resa = m.get("turbidity_raw"), m.get("resazurin_score")
    ec25 = conductivity_25c_mscm(ec, temp, bool(m.get("ec_temperature_compensated")))

    ph_status = classify_range(ph, PH_RANGES)
    ph_msg = {
        "normal": "pH habituel pour un lait cru frais.",
        "watch": "pH en limite de la plage habituelle : à surveiller.",
        "abnormal": ("pH bas : acidification possible." if not _missing(ph) and ph < PH_RANGES["watch"][0]
                     else "pH élevé : à vérifier (par exemple mammite)."),
        "unknown": "pH non mesuré.",
    }[ph_status]

    ec_status = classify_range(ec25, EC25_RANGES_MSCM)
    ec_msg = {
        "normal": "Conductivité habituelle.",
        "watch": "Conductivité en limite de la plage habituelle : à surveiller.",
        "abnormal": ("Conductivité élevée : souvent associée à une mammite, à vérifier."
                     if ec25 is not None and ec25 > EC25_RANGES_MSCM["watch"][1]
                     else "Conductivité basse : à vérifier (mesure, dilution ?)."),
        "unknown": "Conductivité ou température manquante.",
    }[ec_status]

    if _missing(temp):
        t_status, t_msg = "unknown", "Température non mesurée."
    elif MEASURE_TEMP_RANGE[0] <= temp <= MEASURE_TEMP_RANGE[1]:
        t_status, t_msg = "normal", "Température de mesure dans la plage du protocole."
    else:
        t_status, t_msg = "watch", "Température de mesure hors 4–40 °C : vérifier le protocole ou la sonde."

    indicators = [
        _indicator("ph", "pH", ph, "", ph_status, ph_msg),
        _indicator("conductivity_25C", "Conductivité à 25 °C",
                   None if ec25 is None else round(ec25, 3), "mS/cm", ec_status, ec_msg),
        _indicator("temperature", "Température de mesure", temp, "°C", t_status, t_msg),
        _indicator("turbidity", "Turbidité (brute)", turb, "brut",
                   "unknown" if _missing(turb) else "not_interpreted",
                   "Valeur brute du SEN0189 : non interprétée sans étalonnage."),
        _indicator("resazurin", "Résazurine", resa, "score",
                   "unknown" if _missing(resa) else "not_interpreted",
                   "Test non réalisé." if _missing(resa) else "Interpréter selon le protocole du test."),
    ]
    overall = max((i["status"] for i in indicators[:2]), key=lambda s: _SEVERITY[s])
    if overall in ("unknown", "not_interpreted"):
        overall = "unknown"
    return {
        "conductivity_25C_mScm": None if ec25 is None else round(ec25, 3),
        "indicators": indicators,
        "overall_status": overall,
        "overall_status_label": STATUS_LABELS[overall],
    }


@lru_cache
def load_classifier() -> dict | None:
    if not MODEL_FILE.exists():
        return None
    verify_model_file(MODEL_FILE)          # joblib.load exécute du code : l'empreinte du fichier doit correspondre
    return joblib.load(MODEL_FILE)


def classify(m: dict, ec25) -> dict:
    bundle = load_classifier()
    if bundle is None:
        return {"available": False, "label": None, "probability_bad": None,
                "reason": "Aucun modèle entraîné sur des mesures réelles du prototype avec labels de laboratoire."}
    row = {"ph": m.get("ph"), "conductivity_25C_mScm": ec25,
           "turbidity_raw": m.get("turbidity_raw"), "resazurin_score": m.get("resazurin_score")}
    feats = bundle["features"]
    outside = [f for f in feats if not _missing(row.get(f)) and not
               (bundle["valid_input_ranges"][f][0] <= row[f] <= bundle["valid_input_ranges"][f][1])]
    if outside:
        return {"available": False, "label": None, "probability_bad": None,
                "reason": f"Mesure hors du domaine d'entraînement du modèle : {', '.join(outside)}."}
    X = pd.DataFrame([[np.nan if _missing(row.get(f)) else row[f] for f in feats]], columns=feats)
    model = bundle["model"]
    proba = dict(zip(model.classes_, model.predict_proba(X)[0]))
    return {"available": True, "label": str(model.predict(X)[0]),
            "probability_bad": round(float(proba.get("BAD", 0.0)), 3),
            "reason": "Modèle prototype entraîné sur mesures réelles + labels de laboratoire.",
            "cv_metrics": bundle.get("cv_metrics")}


def analyze(m: dict) -> dict:
    c = characterize(m)
    return {**c, "classification": classify(m, c["conductivity_25C_mScm"]), "disclaimer": DISCLAIMER}


def model_info() -> dict:
    b = load_classifier()
    return {
        "classifier_available": b is not None,
        "classifier": None if b is None else {
            "features": b["features"], "classes": b["classes"], "cv_metrics": b.get("cv_metrics"),
            "n_samples": b.get("n_samples"), "n_groups": b.get("n_groups"),
            "valid_input_ranges": b["valid_input_ranges"]},
        "ranges": {"ph": PH_RANGES, "conductivity_25C_mScm": EC25_RANGES_MSCM,
                   "measurement_temperature_C": MEASURE_TEMP_RANGE},
        "ec_temperature_coefficient": EC_TEMP_COEF,
        "disclaimer": DISCLAIMER,
    }
