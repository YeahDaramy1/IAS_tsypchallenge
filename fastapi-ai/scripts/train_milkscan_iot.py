"""Entraîne le modèle MilkScan IoT (18 canaux) et le sauvegarde pour FastAPI.

Deux sources de données :
  - par défaut : canaux SIMULÉS à partir du dataset NIR (moyenne de 18 blocs de bandes)
  - --data mon_fichier.csv : VRAIES mesures du capteur, avec les colonnes
        Cow_ID, Fat, ch_1, ch_2, ..., ch_18
    (Cow_ID = identifiant de la vache, Fat = matière grasse labo en %,
     ch_1..ch_18 = valeurs brutes du capteur dans l'ordre de ses canaux)

Même méthode que le notebook NIR :
  - test final sur des vaches jamais vues (GroupShuffleSplit par Cow_ID)
  - normalisation des canaux par leur somme
  - PLS, nombre de composantes choisi par GroupKFold sur le train (règle 1 erreur standard)
  - fourchette de robustesse sur 20 découpages, contrôle T² / Q

Usage :
  python scripts/train_milkscan_iot.py
  python scripts/train_milkscan_iot.py --data data/mesures_capteur.csv
"""
import argparse
import json
import sys
import urllib.request
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.cross_decomposition import PLSRegression
from sklearn.impute import SimpleImputer
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import GroupKFold, GroupShuffleSplit, cross_val_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from app.services.milkscan_iot import (  # noqa: E402
    CHANNEL_COLS, MODEL_DIR, N_CHANNELS, normalize_channels, simulate_channels, t2_q)

NIR_URL = "https://zenodo.org/api/records/8263430/files/data_table.csv/content"
NIR_FILE = ROOT / "data" / "milk_nir_data_table.csv"
RANDOM_STATE = 42


def make_pls(n: int) -> Pipeline:
    return Pipeline([
        ("imputer", SimpleImputer(strategy="median")),
        ("scaler", StandardScaler()),
        ("model", PLSRegression(n_components=n)),
    ])


def load_data(path: str | None) -> tuple[pd.DataFrame, str]:
    if path:
        df = pd.read_csv(path)
        missing = [c for c in ["Cow_ID", "Fat", *CHANNEL_COLS] if c not in df.columns]
        if missing:
            raise SystemExit(f"Colonnes manquantes dans {path} : {missing}")
        return df[["Cow_ID", "Fat", *CHANNEL_COLS]], f"mesures réelles ({Path(path).name})"
    if not NIR_FILE.exists():  # dataset public utilisé seulement pour SIMULER les 18 canaux
        NIR_FILE.parent.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(NIR_URL, timeout=120) as r:
            NIR_FILE.write_bytes(r.read())
    nir = pd.read_csv(NIR_FILE)
    ch = simulate_channels(nir[[f"Trans_Tot_{i}" for i in range(1, 257)]].values)
    df = pd.DataFrame(ch, columns=CHANNEL_COLS)
    df.insert(0, "Fat", nir["Fat"].values)
    df.insert(0, "Cow_ID", nir["Cow_ID"].values)
    return df, "SIMULÉ à partir du dataset NIR (18 blocs de bandes)"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", help="CSV de vraies mesures : Cow_ID, Fat, ch_1..ch_18")
    args = ap.parse_args()

    df, source = load_data(args.data)
    df = df[df["Fat"].notna() & df["Cow_ID"].notna()].reset_index(drop=True)
    X = normalize_channels(df[CHANNEL_COLS].values)
    y = df["Fat"].values.astype(float)
    groups = df["Cow_ID"].values
    print(f"Source : {source} | {len(df)} mesures | {pd.Series(groups).nunique()} vaches")
    if pd.Series(groups).nunique() < 5:
        raise SystemExit("Il faut au moins 5 vaches différentes pour une validation par vache.")

    tr, te = next(GroupShuffleSplit(n_splits=1, test_size=0.20, random_state=RANDOM_STATE)
                  .split(X, y, groups))
    assert not set(groups[tr]) & set(groups[te])

    # 1. Nombre de composantes (train uniquement). Après normalisation, 17 composantes max.
    cv = GroupKFold(n_splits=min(5, pd.Series(groups[tr]).nunique()))
    rows = []
    for n in range(1, N_CHANNELS):
        s = -cross_val_score(make_pls(n), X[tr], y[tr], groups=groups[tr], cv=cv,
                             scoring="neg_mean_absolute_error")
        rows.append({"n_components": n, "cv_mae": s.mean(), "cv_se": s.std(ddof=1) / np.sqrt(len(s))})
    grid = pd.DataFrame(rows)
    best = grid.loc[grid.cv_mae.idxmin()]
    n_comp = int(grid.loc[grid.cv_mae <= best.cv_mae + best.cv_se, "n_components"].min())
    print(grid.round(4).to_string(index=False))
    print("n_components retenu :", n_comp)

    # 2. Test final
    model = make_pls(n_comp).fit(X[tr], y[tr])
    pred = np.asarray(model.predict(X[te])).reshape(-1)
    metrics = {
        "test_MAE_grouped": float(mean_absolute_error(y[te], pred)),
        "test_RMSE_grouped": float(mean_squared_error(y[te], pred) ** 0.5),
        "test_R2_grouped": float(r2_score(y[te], pred)),
    }
    print("Test (vaches inconnues) :", metrics)

    # 3. Robustesse
    rep = []
    for a, b in GroupShuffleSplit(n_splits=20, test_size=0.20, random_state=0).split(X, y, groups):
        p = np.asarray(make_pls(n_comp).fit(X[a], y[a]).predict(X[b])).reshape(-1)
        rep.append((mean_absolute_error(y[b], p), r2_score(y[b], p)))
    rep = np.array(rep)
    robustness = {"n_splits": 20, "MAE_mean": float(rep[:, 0].mean()), "MAE_min": float(rep[:, 0].min()),
                  "MAE_max": float(rep[:, 0].max()), "R2_mean": float(rep[:, 1].mean()),
                  "R2_min": float(rep[:, 1].min())}
    print("Robustesse :", {k: round(v, 4) for k, v in robustness.items()})

    # 4. Domaine d'application
    t2_tr, q_tr, score_var = t2_q(model, X[tr])
    domain = {"score_var": score_var, "t2_limit": float(np.percentile(t2_tr, 99)),
              "q_limit": float(np.percentile(q_tr, 99)), "percentile": 99}
    t2_te, q_te, _ = t2_q(model, X[te], score_var)
    out = (t2_te > domain["t2_limit"]) | (q_te > domain["q_limit"])
    print(f"Test : {out.sum()}/{len(out)} mesures hors domaine")

    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump({"model": model, "channel_columns": CHANNEL_COLS, "preprocessing": "normalisation_somme",
                 "target": "Fat", "domain": domain, "source": source},
                MODEL_DIR / "MilkScan_IoT_model.joblib")
    simulated = not args.data
    meta = {
        "version": "IoT-18",
        "model": f"PLS ({n_comp} composantes)",
        "n_components": n_comp,
        "n_features": N_CHANNELS,
        "input": "18 canaux bruts du capteur (ch_1..ch_18)",
        "preprocessing": "normalisation par la somme des canaux",
        "data_source": source,
        "simulated": simulated,
        "target": "Fat",
        "n_samples": int(len(df)),
        "n_cows": int(pd.Series(groups).nunique()),
        "n_train_cows": int(pd.Series(groups[tr]).nunique()),
        "n_test_cows": int(pd.Series(groups[te]).nunique()),
        **metrics,
        "robustness": robustness,
        "domain": {"t2_limit": domain["t2_limit"], "q_limit": domain["q_limit"], "percentile": 99,
                   "test_out_of_domain": int(out.sum()), "test_n": int(len(out))},
        "warning": ("Modèle entraîné sur des canaux SIMULÉS à partir d'un spectromètre NIR : "
                    "à ré-entraîner sur les mesures réelles du capteur avant toute utilisation."
                    if simulated else
                    "Modèle de recherche. Estimation de composition, pas un diagnostic microbiologique."),
    }
    (MODEL_DIR / "MilkScan_IoT_metadata.json").write_text(
        json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8")
    df.iloc[te].head(30).to_csv(MODEL_DIR / "sample_test_channels.csv", index=False)
    print("Sauvegardé dans", MODEL_DIR)


if __name__ == "__main__":
    main()
