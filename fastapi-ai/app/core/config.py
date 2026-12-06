from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "fastapi-ai"
    environment: str = "development"
    cors_origins: list[str] = ["http://localhost:3000", "http://localhost:3001"]
    database_url: str
    # Si défini, l'API /api/v1 exige l'en-tête « X-API-Key: <valeur> »
    milkscan_api_key: str | None = None
    # Taille maximale d'un fichier CSV envoyé à /api/v1/iot/predict/csv
    max_upload_bytes: int = 2 * 1024 * 1024

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")


settings = Settings()

# Hors développement, l'API refuse de démarrer sans clé : un service de modèles ouvert est un service ouvert à tous.
if settings.environment != "development" and not settings.milkscan_api_key:
    raise RuntimeError("MILKSCAN_API_KEY est obligatoire quand ENVIRONMENT n'est pas « development ».")
