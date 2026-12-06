"""Intégrité des modèles : un fichier modifié, ajouté ou absent du manifeste n'est jamais chargé.
Lancer : python -m unittest discover -s tests -v   (depuis fastapi-ai/)"""
import hashlib
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.core import integrity  # noqa: E402


class TestIntegrite(unittest.TestCase):
    def setUp(self):
        self.dossier = Path(tempfile.mkdtemp())
        (self.dossier / "iot").mkdir()
        self.modele = self.dossier / "iot" / "m.joblib"
        self.modele.write_bytes(b"contenu du modele")
        self.ancien = integrity.MANIFEST
        integrity.MANIFEST = self.dossier / "MANIFEST.sha256"

    def tearDown(self):
        integrity.MANIFEST = self.ancien
        shutil.rmtree(self.dossier)

    def ecrire_manifeste(self, contenu: bytes):
        integrity.MANIFEST.write_text(f"{hashlib.sha256(contenu).hexdigest()}  iot/m.joblib\n", encoding="utf-8")

    def test_un_modele_conforme_est_accepte(self):
        self.ecrire_manifeste(b"contenu du modele")
        integrity.verify_model_file(self.modele)

    def test_un_modele_modifie_est_refuse(self):
        self.ecrire_manifeste(b"contenu du modele")
        self.modele.write_bytes(b"contenu piege")
        with self.assertRaises(integrity.ModelIntegrityError):
            integrity.verify_model_file(self.modele)

    def test_un_modele_absent_du_manifeste_est_refuse(self):
        integrity.MANIFEST.write_text("# vide\n", encoding="utf-8")
        with self.assertRaises(integrity.ModelIntegrityError):
            integrity.verify_model_file(self.modele)

    def test_le_manifeste_du_depot_couvre_les_modeles_livres(self):
        integrity.MANIFEST = self.ancien
        for f in (self.ancien.parent).rglob("*.joblib"):
            integrity.verify_model_file(f)


if __name__ == "__main__":
    unittest.main()
