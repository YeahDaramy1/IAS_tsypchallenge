import secrets
from typing import Annotated

from fastapi import Header, HTTPException, status

from app.core.config import settings


def require_api_key(x_api_key: Annotated[str | None, Header()] = None) -> None:
    """Si MILKSCAN_API_KEY est défini, exige l'en-tête « X-API-Key » correspondant."""
    expected = settings.milkscan_api_key
    if expected and not (x_api_key and secrets.compare_digest(x_api_key, expected)):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Clé API absente ou invalide (en-tête X-API-Key).")
