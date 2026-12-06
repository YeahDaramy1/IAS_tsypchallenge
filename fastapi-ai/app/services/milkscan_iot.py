"""Modèle MilkScan « IoT » : matière grasse à partir de 18 canaux d'un capteur multi-bandes.

Entrée : 18 valeurs brutes du capteur (ex. AS7265x : canaux dans l'ordre du capteur).
Prétraitement : normalisation par la somme des canaux (chaque canal / somme des 18),
ce qui supprime les variations d'intensité de la lumière.

Tant qu'aucune mesure réelle n'est disponible, le modèle est entraîné sur des canaux
SIMULÉS à partir du dataset NIR (moyennes de blocs de bandes) : il n'est donc pas
utilisable avec un vrai capteur avant ré-entraînement sur ses propres mesures.
"""
import io
import json
from functools import lru_cache
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from app.core.integrity import verify_model_file


MODEL_DIR = Path(__file__).resolve().parents[2] / "models" / "iot"
MODEL_FILE = MODEL_DIR / "MilkScan_IoT_model.joblib"
META_FILE = MODEL_DIR / "MilkScan_IoT_metadata.json"
SAMPLE_FILE = MODEL_DIR / "sample_test_channels.csv"
N_CHANNELS = 18
CHANNEL_COLS = [f"ch_{i}" for i in range(1, N_CHANNELS + 1)]


def t2_q(model, X: np.ndarray, score_var: np.ndarray | None = None):
    """Hotelling T² et résidu Q d'une mesure prétraitée dans l'espace du PLS.

    T² : distance au centre des données d'entraînement, dans le plan du modèle.
    Q  : part de la mesure que le modèle n'explique pas (profil jamais vu).
    """
    Xs = model[:-1].transform(X)          # imputer + scaler
    pls = model[-1]
    T = pls.transform(Xs)
    if score_var is None:
        score_var = T.var(axis=0, ddof=1)
    t2 = np.sum(T**2 / score_var, axis=1)
    q = np.sum((Xs - pls.inverse_transform(T)) ** 2, axis=1)
    return t2, q, score_var


def simulate_channels(spectra, n_channels: int = N_CHANNELS) -> np.ndarray:
    """Simule un capteur à n canaux larges : moyenne de blocs contigus du spectre NIR."""
    S = np.asarray(spectra, dtype=float)
    edges = np.linspace(0, S.shape[1], n_channels + 1).astype(int)
    return np.column_stack([np.nanmean(S[:, a:b], axis=1) for a, b in zip(edges[:-1], edges[1:])])


def normalize_channels(A) -> np.ndarray:
    """Chaque canal divisé par la somme des canaux du même échantillon."""
    A = np.asarray(A, dtype=float)
    total = np.nansum(A, axis=1, keepdims=True)
    total[~np.isfinite(total) | (total == 0)] = np.nan
    return A / total


@lru_cache
def load_bundle() -> dict:
    if not MODEL_FILE.exists():
        raise FileNotFoundError(
            "Modèle IoT introuvable. Lancez d'abord : python scripts/train_milkscan_iot.py")
    verify_model_file(MODEL_FILE)          # joblib.load exécute du code : l'empreinte du fichier doit correspondre
    return joblib.load(MODEL_FILE)


@lru_cache
def metadata() -> dict:
    return json.loads(META_FILE.read_text(encoding="utf-8")) if META_FILE.exists() else {}


def predict_details(channels: list[list[float]]) -> list[dict]:
    A = np.asarray(channels, dtype=float)
    if A.ndim != 2 or A.shape[1] != N_CHANNELS:
        raise ValueError(f"Chaque mesure doit contenir {N_CHANNELS} valeurs (ch_1..ch_{N_CHANNELS}).")
    if np.any(np.nansum(A, axis=1) == 0):
        raise ValueError("Mesure invalide : la somme des canaux est nulle (capteur dans le noir ?).")
    bundle = load_bundle()
    X = normalize_channels(A)
    model = bundle["model"]
    pred = np.asarray(model.predict(X)).reshape(-1)
    dom = bundle["domain"]
    t2, q, _ = t2_q(model, X, dom["score_var"])
    return [{
        "fat_predicted": round(float(p), 4),
        "t2": round(float(t2[i]), 3), "q": round(float(q[i]), 6),
        "t2_limit": round(dom["t2_limit"], 3), "q_limit": round(dom["q_limit"], 6),
        "in_domain": bool(t2[i] <= dom["t2_limit"] and q[i] <= dom["q_limit"]),
    } for i, p in enumerate(pred)]


def predict_csv(content: bytes) -> list[dict]:
    """CSV avec les colonnes ch_1..ch_18 (Cow_ID et Fat optionnelles), ou 18 colonnes numériques."""
    df = pd.read_csv(io.BytesIO(content))
    if all(c in df.columns for c in CHANNEL_COLS):
        X = df[CHANNEL_COLS]
    else:
        X = df.drop(columns=[c for c in ("Cow_ID", "Fat") if c in df.columns]).select_dtypes("number")
        if X.shape[1] != N_CHANNELS:
            raise ValueError(
                f"CSV invalide : colonnes ch_1..ch_{N_CHANNELS} absentes et {X.shape[1]} colonnes numériques trouvées.")
    details = predict_details(X.apply(pd.to_numeric, errors="coerce").values.tolist())
    out = []
    for i, d in enumerate(details):
        row = {"row": i + 1, **d}
        if "Cow_ID" in df.columns:
            row["cow_id"] = str(df["Cow_ID"].iloc[i])
        if "Fat" in df.columns and pd.notna(df["Fat"].iloc[i]):
            row["fat_lab"] = float(df["Fat"].iloc[i])
            row["abs_error"] = round(abs(row["fat_lab"] - d["fat_predicted"]), 4)
        out.append(row)
    return out


@lru_cache
def samples() -> list[dict]:
    if not SAMPLE_FILE.exists():
        return []
    df = pd.read_csv(SAMPLE_FILE)
    return [
        {"cow_id": str(int(r["Cow_ID"])), "fat_lab": float(r["Fat"]),
         "spectrum": [float(v) for v in r[CHANNEL_COLS]]}
        for _, r in df.iterrows()
    ]
