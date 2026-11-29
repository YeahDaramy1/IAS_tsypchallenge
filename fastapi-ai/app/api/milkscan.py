from pathlib import Path

from fastapi import APIRouter
from fastapi.responses import FileResponse

router = APIRouter(prefix="/milkscan", include_in_schema=False)
PAGE = Path(__file__).resolve().parents[1] / "static" / "milkscan.html"


@router.get("")
def page() -> FileResponse:
    """Page de test des modèles (utilise l'API /api/v1)."""
    return FileResponse(PAGE)
