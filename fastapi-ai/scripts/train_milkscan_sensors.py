"""Entraîne le classifieur GOOD/BAD du prototype MilkScan (V8.1, section 6 du notebook).

À lancer seulement avec de VRAIES mesures du prototype et des labels de laboratoire :

  python scripts/train_milkscan_sensors.py --data data/MilkScan_prototype_measurements.csv

Colonnes attendues (modèle de fichier : notebook V8, section 5) :
  sample_id, ph, conductivity_uScm, temperature_C, turbidity_raw,
  resazurin_score (optionnel), reference_label (GOOD / BAD, issu du laboratoire)

- La température n'est pas une variable du modèle : elle sert à ramener la conductivité à 25 °C.
- La validation regroupe les mesures répétées d'un même sample_id (StratifiedGroupKFold).
- Il faut au moins 10 mesures GOOD et 10 mesures BAD.
"""
import argparse
import sys
from pathlib import Path

import joblib
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.metrics import make_scorer, precision_score, recall_score
from sklearn.model_selection import StratifiedGroupKFold, cross_validate
from sklearn.pipeline import Pipeline

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from app.services.milkscan_sensors import (  # noqa: E402
    MODEL_DIR, MODEL_FILE, PROTOTYPE_FEATURES, conductivity_25c_mscm)

SEED = 42
MIN_PER_CLASS = 10


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True, help="CSV de mesures réelles avec reference_label")
    args = ap.parse_args()

    real = pd.read_csv(args.data)
    for c in ["ph", "conductivity_uScm", "temperature_C", "turbidity_raw", "resazurin_score"]:
        if c in real.columns:
            real[c] = pd.to_numeric(real[c], errors="coerce")
    if "reference_label" not in real.columns:
        raise SystemExit("Colonne reference_label absente.")
    real["reference_label"] = real["reference_label"].astype(str).str.strip().str.upper()
    real = real[real["reference_label"].isin(["GOOD", "BAD"])].copy()
    real["conductivity_25C_mScm"] = [conductivity_25c_mscm(ec, t) for ec, t in
                                     zip(real.get("conductivity_uScm"), real.get("temperature_C"))]

    features = [c for c in PROTOTYPE_FEATURES if c in real.columns and real[c].notna().any()]
    if "resazurin_score" in real.columns and real["resazurin_score"].notna().sum() >= 20:
        features.append("resazurin_score")
    groups = real["sample_id"].astype(str) if "sample_id" in real.columns else real.index.astype(str)
    counts = real["reference_label"].value_counts()
    print("Effectifs :", counts.to_dict(), "| échantillons distincts :", pd.Series(groups).nunique())
    print("Variables :", features)
    if len(features) < 2 or len(counts) < 2 or counts.min() < MIN_PER_CLASS:
        raise SystemExit(f"Données insuffisantes : au moins {MIN_PER_CLASS} GOOD et {MIN_PER_CLASS} BAD, "
                         "et au moins 2 variables mesurées.")

    X = real[features].astype(float)
    y = real["reference_label"]
    pipe = Pipeline([
        ("imputer", SimpleImputer(strategy="median")),
        ("model", RandomForestClassifier(n_estimators=400, min_samples_leaf=2,
                                         class_weight="balanced", random_state=SEED)),
    ])
    scores = cross_validate(
        pipe, X, y, groups=groups,
        cv=StratifiedGroupKFold(n_splits=min(5, int(counts.min())), shuffle=True, random_state=SEED),
        scoring={"balanced_accuracy": "balanced_accuracy",
                 "recall_BAD": make_scorer(recall_score, pos_label="BAD"),
                 "precision_BAD": make_scorer(precision_score, pos_label="BAD", zero_division=0)},
    )
    metrics = {k.replace("test_", ""): round(float(v.mean()), 3) for k, v in scores.items() if k.startswith("test_")}
    print("Validation par échantillon :", metrics)

    pipe.fit(X, y)
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump({
        "model": pipe, "features": features, "classes": list(pipe.classes_),
        "valid_input_ranges": {c: [float(X[c].min()), float(X[c].max())] for c in features},
        "cv_metrics": metrics, "n_samples": int(len(real)), "n_groups": int(pd.Series(groups).nunique()),
        "reference_method": "À documenter dans le fichier de collecte",
    }, MODEL_FILE)
    print("Sauvegardé :", MODEL_FILE)


if __name__ == "__main__":
    main()
