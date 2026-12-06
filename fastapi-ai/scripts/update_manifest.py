"""Régénère models/MANIFEST.sha256 (empreintes SHA-256 des modèles .joblib). À lancer après un réentraînement,
puis relire le diff : un modèle ne doit changer que volontairement.   python scripts/update_manifest.py"""
import hashlib
from pathlib import Path

MODELES = Path(__file__).resolve().parents[1] / "models"
lignes = ["# SHA-256 des modèles chargés avec joblib (voir app/core/integrity.py). Régénérer : python scripts/update_manifest.py"]
for f in sorted(MODELES.rglob("*.joblib")):
    lignes.append(f"{hashlib.sha256(f.read_bytes()).hexdigest()}  {f.relative_to(MODELES).as_posix()}")
(MODELES / "MANIFEST.sha256").write_text("\n".join(lignes) + "\n", encoding="utf-8")
print("\n".join(lignes))
