"""Tests de la route POST /chat (bulle de l'interface web). L'assistant est remplacé par un double :
aucun modèle ni Ollama n'est nécessaire. Lancer : python -m unittest discover -s tests -v"""
import sys
import threading
import types
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient


class ErreurOllama(Exception):
    """Même nom que ollama.ResponseError : l'API la reconnaît par son nom."""
    error = "model 'qwen3:8b' not found"


ErreurOllama.__name__ = "ResponseError"


def double_du_chatbot(comportement):
    module = types.ModuleType("chatbot")
    module.CONSIGNES = "consignes de test"
    module.MODELE = "qwen3:8b"
    module.repondre = comportement
    return module


class TestChat(unittest.TestCase):
    def setUp(self):
        import api
        self.api = api
        self.client = TestClient(api.app)
        self.ancien = sys.modules.get("chatbot")

    def tearDown(self):
        if self.ancien is None:
            sys.modules.pop("chatbot", None)
        else:
            sys.modules["chatbot"] = self.ancien

    def poser(self, comportement, message="Quelle machine a un problème ?"):
        sys.modules["chatbot"] = double_du_chatbot(comportement)
        return self.client.post("/chat", json={"message": message})

    def test_reponse_et_outils_consultes(self):
        def repondre(historique, question, **_):
            self.assertEqual(historique[0]["content"], "consignes de test")
            historique.append({"role": "tool", "tool_name": "etat_usine", "content": "{}"})
            historique.append({"role": "tool", "tool_name": "etat_usine", "content": "{}"})
            historique.append({"role": "tool", "tool_name": "historique", "content": "{}"})
            return f"Réponse à : {question}"
        rep = self.poser(repondre)
        self.assertEqual(rep.status_code, 200, rep.text)
        self.assertEqual(rep.json(), {"reponse": "Réponse à : Quelle machine a un problème ?",
                                      "outils": ["etat_usine", "historique"]})

    def test_langue_transmise_a_l_assistant(self):
        recues = []
        sys.modules["chatbot"] = double_du_chatbot(lambda h, q, langue="fr", **_: recues.append(langue) or "ok")
        self.client.post("/chat", json={"message": "Which machine has a problem?", "langue": "en"})
        self.client.post("/chat", json={"message": "Quelle machine ?"})
        self.assertEqual(recues, ["en", "fr"])
        rep = self.client.post("/chat", json={"message": "x", "langue": "de"})
        self.assertEqual(rep.status_code, 422)

    def test_question_vide_ou_trop_longue_refusee(self):
        appelee = []
        sys.modules["chatbot"] = double_du_chatbot(lambda h, q, **_: appelee.append(q) or "x")
        self.assertEqual(self.client.post("/chat", json={"message": ""}).status_code, 422)
        self.assertEqual(self.client.post("/chat", json={"message": "   "}).status_code, 422)
        self.assertEqual(self.client.post("/chat", json={"message": "x" * 1001}).status_code, 422)
        self.assertEqual(self.client.post("/chat", json={}).status_code, 422)
        self.assertEqual(appelee, [])

    def test_ollama_arrete_donne_503(self):
        def repondre(historique, question, **_):
            raise ConnectionError("refusée")
        rep = self.poser(repondre)
        self.assertEqual(rep.status_code, 503)
        self.assertIn("Ollama", rep.json()["detail"])

    def test_erreur_ollama_donne_503_avec_le_motif(self):
        def repondre(historique, question, **_):
            raise ErreurOllama()
        rep = self.poser(repondre)
        self.assertEqual(rep.status_code, 503)
        self.assertIn("qwen3:8b", rep.json()["detail"])
        self.assertIn("ollama pull qwen3:8b", rep.json()["detail"])

    def test_flux_envoie_les_lignes_puis_la_reponse_controlee(self):
        import json as _json

        def repondre(historique, question, au_fil=None, **_):
            au_fil("Ligne 1\n")
            au_fil("Ligne 2\n")
            historique.append({"role": "tool", "tool_name": "etat_usine", "content": "{}"})
            return "Ligne 1\nLigne 2"
        sys.modules["chatbot"] = double_du_chatbot(repondre)
        rep = self.client.post("/chat/flux", json={"message": "Quelle machine a un problème ?"})
        self.assertEqual(rep.status_code, 200, rep.text)
        evenements = [_json.loads(l) for l in rep.text.splitlines() if l.strip()]
        self.assertEqual(evenements, [{"t": "Ligne 1\n"}, {"t": "Ligne 2\n"},
                                      {"fin": "Ligne 1\nLigne 2", "outils": ["etat_usine"]}])
        self.assertTrue(self.api._places_chat.acquire(blocking=False))   # la place a été rendue
        self.api._places_chat.release()

    def test_flux_ollama_absent_donne_un_evenement_d_erreur(self):
        import json as _json

        def repondre(historique, question, au_fil=None, **_):
            raise ErreurOllama()
        sys.modules["chatbot"] = double_du_chatbot(repondre)
        rep = self.client.post("/chat/flux", json={"message": "bonjour"})
        dernier = _json.loads(rep.text.splitlines()[-1])
        self.assertEqual(dernier["statut"], 503)
        self.assertIn("ollama pull qwen3:8b", dernier["erreur"])

    def test_module_manquant_donne_503(self):
        sys.modules["chatbot"] = None            # import impossible
        rep = self.client.post("/chat", json={"message": "bonjour"})
        self.assertEqual(rep.status_code, 503)
        self.assertIn("Assistant indisponible", rep.json()["detail"])

    def test_assistant_occupe_donne_429_et_libere_la_place(self):
        pris = [self.api._places_chat.acquire() for _ in range(2)]
        try:
            rep = self.poser(lambda h, q, **_: "ne doit pas être appelée")
            self.assertEqual(rep.status_code, 429)
        finally:
            for _ in pris:
                self.api._places_chat.release()
        self.assertEqual(self.poser(lambda h, q, **_: "ok").json()["reponse"], "ok")

    def test_une_erreur_inattendue_libere_la_place(self):
        def repondre(historique, question, **_):
            raise RuntimeError("bug")
        sys.modules["chatbot"] = double_du_chatbot(repondre)
        client = TestClient(self.api.app, raise_server_exceptions=False)
        self.assertEqual(client.post("/chat", json={"message": "a"}).status_code, 500)
        self.assertEqual(self.poser(lambda h, q, **_: "ok").status_code, 200)


if __name__ == "__main__":
    unittest.main()
