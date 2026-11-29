"""API publique v1 — capteurs du prototype MilkScan V8 (pH, conductivité, turbidité, température).

Endpoints :
  GET  /api/v1/sensors/info             plages indicatives, état du classifieur
  POST /api/v1/sensors/analyze          une mesure  -> caractérisation (+ GOOD/BAD si modèle réel)
  POST /api/v1/sensors/analyze/batch    plusieurs mesures (max 1000)
"""
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field

from app.api.deps import require_api_key
from app.services import milkscan_sensors

router = APIRouter(prefix="/api/v1/sensors", tags=["MilkScan capteurs V8"],
                   dependencies=[Depends(require_api_key)])

Status = Literal["normal", "watch", "abnormal", "unknown", "not_interpreted"]


class SensorMeasurement(BaseModel):
    sample_id: str | None = Field(None, max_length=200, description="Identifiant libre, renvoyé tel quel.")
    ph: float = Field(..., ge=0, le=14, description="pH (sonde SEN0161 calibrée)")
    conductivity_uScm: float = Field(..., ge=0, le=200_000, description="Conductivité en µS/cm (DFR0300)")
    temperature_C: float = Field(..., ge=-10, le=100, description="Température du lait à la mesure, °C (DS18B20)")
    turbidity_raw: float | None = Field(None, description="Sortie brute du SEN0189 (non interprétée)")
    resazurin_score: float | None = Field(None, description="Score résazurine, seulement si le test est réalisé")
    ec_temperature_compensated: bool = Field(
        False, description="true si la conductivité envoyée est DÉJÀ compensée à 25 °C par la sonde")

    model_config = ConfigDict(json_schema_extra={"examples": [{
        "sample_id": "TANK-1-2026-11-29T08:00", "ph": 6.65, "conductivity_uScm": 4500,
        "temperature_C": 22.0, "turbidity_raw": 0.62}]})


class Indicator(BaseModel):
    key: str
    label: str
    value: float | None
    unit: str
    status: Status = Field(description="normal | watch | abnormal | unknown | not_interpreted")
    status_label: str
    message: str


class Classification(BaseModel):
    available: bool = Field(description="false tant qu'aucun modèle n'est entraîné sur des mesures réelles")
    label: Literal["GOOD", "BAD"] | None
    probability_bad: float | None
    reason: str
    cv_metrics: dict | None = None


class SensorAnalysis(BaseModel):
    sample_id: str | None
    conductivity_25C_mScm: float | None
    overall_status: Status = Field(description="Le pire statut entre pH et conductivité")
    overall_status_label: str
    indicators: list[Indicator]
    classification: Classification
    disclaimer: str


class SensorBatchRequest(BaseModel):
    measurements: list[SensorMeasurement] = Field(..., min_length=1, max_length=1000)


class SensorBatchResponse(BaseModel):
    results: list[SensorAnalysis]


def _analyze(m: SensorMeasurement) -> SensorAnalysis:
    return SensorAnalysis(sample_id=m.sample_id, **milkscan_sensors.analyze(m.model_dump()))


@router.get("/info", summary="Plages indicatives et état du classifieur")
def info() -> dict:
    return {
        "inputs": {
            "ph": "pH, 0–14 (obligatoire)",
            "conductivity_uScm": "µS/cm (obligatoire)",
            "temperature_C": "°C, température du lait à la mesure (obligatoire)",
            "turbidity_raw": "valeur brute SEN0189 (facultatif)",
            "resazurin_score": "score du test résazurine (facultatif)",
            "ec_temperature_compensated": "true si la sonde compense déjà à 25 °C (défaut false)",
        },
        **milkscan_sensors.model_info(),
    }


@router.post("/analyze", response_model=SensorAnalysis, summary="Analyser une mesure des capteurs")
def analyze(m: SensorMeasurement) -> SensorAnalysis:
    return _analyze(m)


@router.post("/analyze/batch", response_model=SensorBatchResponse, summary="Analyser plusieurs mesures (max 1000)")
def analyze_batch(req: SensorBatchRequest) -> SensorBatchResponse:
    return SensorBatchResponse(results=[_analyze(m) for m in req.measurements])
