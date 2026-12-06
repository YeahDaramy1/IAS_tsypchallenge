"""Sécurité de l'API de la laiterie : clé optionnelle, équipement validé, incidents écrits sans corruption (audit H9, M10)."""
import json
import sys
import tempfile
import threading
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient


class TestApiSecurite(unittest.TestCase):
    def setUp(self):
        import api
        self.api = api
        self.client = TestClient(api.app)
        self.dossier = tempfile.TemporaryDirectory()
        self.ancien = api.FICHIER_INCIDENTS, api.CLE_API
        api.FICHIER_INCIDENTS = Path(self.dossier.name) / "incidents.json"

    def tearDown(self):
        self.api.FICHIER_INCIDENTS, self.api.CLE_API = self.ancien
        self.dossier.cleanup()

    def test_avec_une_cle_toute_route_l_exige(self):
        self.api.CLE_API = "cle-de-test"
        self.assertEqual(self.client.get("/incidents").status_code, 401)
        self.assertEqual(self.client.get("/incidents", headers={"X-API-Key": "mauvaise"}).status_code, 401)
        self.assertEqual(self.client.post("/chat", json={"message": "x"}).status_code, 401)
        self.assertEqual(self.client.get("/incidents", headers={"X-API-Key": "cle-de-test"}).status_code, 200)

    def test_sans_cle_l_api_reste_ouverte_en_developpement(self):
        self.api.CLE_API = ""
        self.assertEqual(self.client.get("/incidents").status_code, 200)

    def test_un_equipement_inconnu_est_refuse(self):
        self.api.CLE_API = ""
        corps = {"type": "autre", "equipement": 'x"; drop', "detection": "2026-12-01T10:00:00+00:00"}
        rep = self.client.post("/incidents", json=corps)
        self.assertEqual(rep.status_code, 422, rep.text)
        self.assertIn("Équipement inconnu", rep.json()["detail"])
        rep = self.client.post("/incidents", json={**corps, "equipement": "past01"})   # la casse est tolérée
        self.assertEqual(rep.status_code, 200, rep.text)

    def test_corrections_simultanees_sans_perte_ni_fichier_tronque(self):
        self.api.CLE_API = ""
        base = {"type": "autre", "equipement": "PAST01", "debut_estime": "2026-12-01T10:00:00+00:00",
                "detection": "2026-12-01T10:05:00+00:00"}
        ids = [self.client.post("/incidents", json={**base, "description": f"incident {i}"}).json()["id"] for i in range(4)]
        erreurs = []

        def corriger(identifiant, i):
            try:
                rep = self.client.patch(f"/incidents/{identifiant}", json={"description": f"corrigé {i}"})
                if rep.status_code != 200:
                    erreurs.append(rep.text)
            except Exception as e:           # pragma: no cover
                erreurs.append(repr(e))

        fils = [threading.Thread(target=corriger, args=(identifiant, i)) for i, identifiant in enumerate(ids)]
        [f.start() for f in fils]
        [f.join() for f in fils]
        self.assertEqual(erreurs, [])
        contenu = json.loads(self.api.FICHIER_INCIDENTS.read_text(encoding="utf-8"))   # JSON entier, jamais tronqué
        self.assertEqual({k: v["description"] for k, v in contenu.items()},
                         {identifiant: f"corrigé {i}" for i, identifiant in enumerate(ids)})   # aucune correction perdue
        self.assertFalse(self.api.FICHIER_INCIDENTS.with_suffix(".json.tmp").exists())


if __name__ == "__main__":
    unittest.main()
