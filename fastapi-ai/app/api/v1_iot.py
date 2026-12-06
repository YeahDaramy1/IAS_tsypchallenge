"""API publique v1 du modèle MilkScan IoT (18 canaux) — pensée pour être intégrée facilement.

Endpoints :
  GET  /api/v1/health               état du service
  GET  /api/v1/iot/model            description du modèle et de l'entrée attendue
  POST /api/v1/iot/predict          une mesure  -> matière grasse
  POST /api/v1/iot/predict/batch    plusieurs mesures (max 1000)
"""
import math

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.api.deps import require_api_key
from app.core.config import settings
from app.services import milkscan_iot

# Ordre des canaux attendu. Pour un AS7265x (bibliothèque SparkFun), la fonction
# getCalibratedX() correspondant à chaque longueur d'onde est indiquée.
CHANNELS = [
    {"index": i + 1, "name": f"ch_{i + 1}", "wavelength_nm": nm, "as7265x_function": f"getCalibrated{fn}()"}
    for i, (nm, fn) in enumerate([
        (410, "A"), (435, "B"), (460, "C"), (485, "D"), (510, "E"), (535, "F"),
        (560, "G"), (585, "H"), (610, "R"), (645, "I"), (680, "S"), (705, "J"),
        (730, "T"), (760, "U"), (810, "V"), (860, "W"), (900, "K"), (940, "L"),
    ])
]

# Échantillon de test réel (vache 57013, Fat labo = 4.60 %)
EXAMPLE_CHANNELS = [4.66416, 5.04753, 5.56042, 5.08488, 3.05989, 2.80229, 3.10301, 2.73483, 1.4341,
                    0.335576, 0.00431669, 0.00285084, 0.00795913, 0.0488973, 0.15028, 0.268602,
                    0.359105, 0.380576]


router = APIRouter(prefix="/api/v1", tags=["MilkScan IoT v1"])
iot = APIRouter(prefix="/iot", dependencies=[Depends(require_api_key)])


# ---------- Schémas ----------

class Measurement(BaseModel):
    channels: list[float] = Field(
        ..., min_length=18, max_length=18,
        description="Les 18 valeurs brutes du capteur, dans l'ordre ch_1 … ch_18 (voir GET /api/v1/iot/model).",
    )
    measurement_id: str | None = Field(
        None, max_length=200, description="Identifiant libre, renvoyé tel quel dans la réponse.")

    model_config = ConfigDict(json_schema_extra={
        "examples": [{"channels": EXAMPLE_CHANNELS, "measurement_id": "tank-1-2026-11-29T08:00"}]})

    @field_validator("channels")
    @classmethod
    def finite_values(cls, v: list[float]) -> list[float]:
        if not all(math.isfinite(x) for x in v):
            raise ValueError("Toutes les valeurs doivent être des nombres finis.")
        if sum(v) == 0:
            raise ValueError("La somme des canaux est nulle (capteur dans le noir ?).")
        return v


class Quality(BaseModel):
    t2: float = Field(description="Distance au centre des données d'entraînement (Hotelling T²)")
    t2_limit: float
    q_ratio: float = Field(description="Résidu Q divisé par son seuil (> 1 = forme de profil jamais vue)")


class Prediction(BaseModel):
    measurement_id: str | None = None
    fat_percent: float = Field(description="Matière grasse prédite, en %")
    reliable: bool = Field(description="false = mesure inhabituelle : à refaire, ne pas utiliser la valeur")
    quality: Quality


class ModelRef(BaseModel):
    version: str
    simulated: bool = Field(description="true = entraîné sur des canaux simulés, pas sur un vrai capteur")


class PredictResponse(Prediction):
    model: ModelRef


class BatchRequest(BaseModel):
    measurements: list[Measurement] = Field(..., min_length=1, max_length=1000)


class BatchResponse(BaseModel):
    model: ModelRef
    predictions: list[Prediction]


# ---------- Logique ----------

def _model_ref() -> ModelRef:
    meta = milkscan_iot.metadata()
    return ModelRef(version=meta.get("version", "inconnue"), simulated=bool(meta.get("simulated", True)))


def _predict(measurements: list[Measurement]) -> list[Prediction]:
    try:
        details = milkscan_iot.predict_details([m.channels for m in measurements])
    except FileNotFoundError as e:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(e)) from e
    except ValueError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e)) from e
    return [
        Prediction(
            measurement_id=m.measurement_id,
            fat_percent=d["fat_predicted"],
            reliable=d["in_domain"],
            quality=Quality(t2=d["t2"], t2_limit=d["t2_limit"], q_ratio=round(d["q"] / d["q_limit"], 3)),
        )
        for m, d in zip(measurements, details)
    ]


# ---------- Endpoints ----------

@router.get("/health", summary="État du service")
def health() -> dict:
    try:
        milkscan_iot.load_bundle()
        loaded = True
    except FileNotFoundError:
        loaded = False
    return {"status": "ok" if loaded else "degraded", "iot_model_loaded": loaded}


@iot.get("/model", summary="Description du modèle et de l'entrée attendue")
def model_info() -> dict:
    meta = milkscan_iot.metadata()
    return {
        "version": meta.get("version"),
        "simulated": meta.get("simulated", True),
        "warning": meta.get("warning"),
        "target": "Matière grasse (Fat), en %",
        "input": {"field": "channels", "length": 18, "order": CHANNELS,
                  "note": "Valeurs brutes ou calibrées du capteur, toujours du même type et dans cet ordre."},
        "metrics_unknown_cows": {
            "mae": meta.get("test_MAE_grouped"), "rmse": meta.get("test_RMSE_grouped"),
            "r2": meta.get("test_R2_grouped"), "mae_range_20_splits": [
                meta.get("robustness", {}).get("MAE_min"), meta.get("robustness", {}).get("MAE_max")],
        },
        "trained_on": {"samples": meta.get("n_samples"), "cows": meta.get("n_cows"),
                       "source": meta.get("data_source")},
    }


@iot.post("/predict", response_model=PredictResponse, summary="Prédire la matière grasse d'une mesure")
def predict(m: Measurement) -> PredictResponse:
    p = _predict([m])[0]
    return PredictResponse(**p.model_dump(), model=_model_ref())


@iot.post("/predict/batch", response_model=BatchResponse, summary="Prédire plusieurs mesures (max 1000)")
def predict_batch(req: BatchRequest) -> BatchResponse:
    return BatchResponse(model=_model_ref(), predictions=_predict(req.measurements))


@iot.get("/examples", summary="Mesures d'exemple (vaches de test) avec leur valeur labo")
def examples() -> list[dict]:
    return [{"measurement_id": f"exemple-{i + 1}", "cow_id": e["cow_id"], "fat_lab_percent": e["fat_lab"],
             "channels": e["spectrum"]} for i, e in enumerate(milkscan_iot.samples())]


@iot.post("/predict/csv", summary="Prédire un fichier CSV (colonnes ch_1..ch_18, Cow_ID et Fat optionnelles)")
async def predict_csv(file: UploadFile = File(...)) -> dict:
    try:
        contenu = await file.read(settings.max_upload_bytes + 1)      # jamais plus que la limite en mémoire
        if len(contenu) > settings.max_upload_bytes:
            raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE,
                                f"Fichier trop volumineux (maximum {settings.max_upload_bytes // 1024} Ko).")
        rows = milkscan_iot.predict_csv(contenu)
    except FileNotFoundError as e:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(e)) from e
    except HTTPException:
        raise
    except ValueError as e:  # colonnes absentes, valeurs inexploitables : message de l'application
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e)) from e
    except Exception as e:  # CSV illisible : pas de détail interne dans la réponse
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT,
                            "CSV illisible : colonnes ch_1…ch_18 attendues, séparées par des virgules.") from e
    return {"model": _model_ref(), "results": [{
        "row": r["row"], "cow_id": r.get("cow_id"), "fat_percent": r["fat_predicted"], "reliable": r["in_domain"],
        "fat_lab_percent": r.get("fat_lab"), "abs_error": r.get("abs_error")} for r in rows]}


router.include_router(iot)
