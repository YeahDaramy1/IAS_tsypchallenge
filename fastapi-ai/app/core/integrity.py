"""Intégrité des modèles : joblib.load exécute du code (format pickle). Un fichier .joblib modifié ou remplacé dans le
dépôt, l'image ou le volume serait exécuté au chargement. Chaque modèle est donc comparé, avant chargement, à l'empreinte
SHA-256 de `models/MANIFEST.sha256` (format `sha256sum`). Après un réentraînement, régénérer le manifeste :
    python scripts/update_manifest.py
"""
import hashlib
from pathlib import Path

MANIFEST = Path(__file__).resolve().parents[2] / "models" / "MANIFEST.sha256"


class ModelIntegrityError(RuntimeError):
    pass


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for bloc in iter(lambda: f.read(1 << 20), b""):
            h.update(bloc)
    return h.hexdigest()


def expected_hashes() -> dict[str, str]:
    if not MANIFEST.exists():
        return {}
    out = {}
    for ligne in MANIFEST.read_text(encoding="utf-8").splitlines():
        if ligne.strip() and not ligne.startswith("#"):
            empreinte, _, nom = ligne.partition("  ")
            out[nom.strip()] = empreinte.strip()
    return out


def verify_model_file(path: Path) -> None:
    """Refuse de charger un modèle dont l'empreinte diffère du manifeste (ou qui n'y figure pas)."""
    relatif = path.resolve().relative_to(MANIFEST.parent.resolve()).as_posix()
    attendue = expected_hashes().get(relatif)
    if attendue is None:
        raise ModelIntegrityError(
            f"{relatif} ne figure pas dans models/MANIFEST.sha256 : chargement refusé (python scripts/update_manifest.py).")
    if _sha256(path) != attendue:
        raise ModelIntegrityError(f"{relatif} : empreinte SHA-256 différente du manifeste, chargement refusé.")
