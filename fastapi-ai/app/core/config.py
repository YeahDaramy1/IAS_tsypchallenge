from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "fastapi-ai"
    environment: str = "development"
    cors_origins: list[str] = ["http://localhost:3000", "http://localhost:3001"]
    database_url: str
    # Si défini, l'API /api/v1 exige l'en-tête « X-API-Key: <valeur> »
    milkscan_api_key: str | None = None

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")


settings = Settings()
