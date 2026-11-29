from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.milkscan import router as milkscan_router
from app.api.routes import router
from app.api.v1_iot import router as v1_iot_router
from app.api.v1_sensors import router as v1_sensors_router
from app.core.config import settings

app = FastAPI(
    title="MilkScan AI API",
    version="1.0.0",
    description=(
        "MilkScan AI : (1) capteurs du prototype V8 — pH, conductivité, turbidité, température "
        "(caractérisation + classification GOOD/BAD quand un modèle réel existe) ; "
        "(2) capteur IoT 18 canaux — matière grasse. Guide d'intégration : fastapi-ai/docs/API.md"
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)
app.include_router(milkscan_router)
app.include_router(v1_iot_router)
app.include_router(v1_sensors_router)
