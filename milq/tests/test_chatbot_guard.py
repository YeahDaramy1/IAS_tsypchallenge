"""Garde-fous du chatbot appliqués par le programme (audit H8) : le modèle est remplacé par un double, aucun Ollama requis.
Lancer : python -m unittest discover -s tests -v"""
import importlib.util
import os
import json
import sys
import types
import unittest
from pathlib import Path

RACINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RACINE))
os.chdir(RACINE)          # chatbot.py lit usine.yaml dans le dossier courant


def _doubles_si_absents():
    """ollama et qdrant_client ne sont pas nécessaires ici : on les remplace seulement s'ils manquent."""
    if importlib.util.find_spec("ollama") is None:
        m = types.ModuleType("ollama"); m.ResponseError = Exception; sys.modules["ollama"] = m
    if importlib.util.find_spec("qdrant_client") is None:
        for nom, attrs in (("qdrant_client", {"QdrantClient": object}),
                           ("qdrant_client.models", {"Distance": object, "PointStruct": object, "VectorParams": object})):
            m = types.ModuleType(nom); m.__dict__.update(attrs); sys.modules[nom] = m


_doubles_si_absents()
import chatbot  # noqa: E402


class Message:
    def __init__(self, content="", tool_calls=None):
        self.content, self.tool_calls = content, tool_calls


class Appel:
    def __init__(self, nom, arguments):
        self.function = types.SimpleNamespace(name=nom, arguments=arguments)


class Modele:
    """Double du client Ollama : réponses scriptées, une par appel."""
    def __init__(self, *messages):
        self.messages, self.appels = list(messages), 0

    def chat(self, **kwargs):
        self.appels += 1
        m = self.messages.pop(0) if len(self.messages) > 1 else self.messages[0]
        return types.SimpleNamespace(message=m)


def poser(question, modele, resultats_api=None, langue="fr"):
    anciens = chatbot._appeler_api, chatbot.chercher, chatbot._lire_jumeau
    chatbot._appeler_api = lambda chemin: resultats_api(chemin) if resultats_api else '{"erreur": "test"}'
    chatbot.chercher = lambda q: []
    chatbot._lire_jumeau = lambda chemin: {}          # jumeau 3D sans données (pas d'appel réseau)
    try:
        return chatbot.repondre([{"role": "system", "content": "consignes"}], question, client=modele, langue=langue)
    finally:
        chatbot._appeler_api, chatbot.chercher, chatbot._lire_jumeau = anciens


class TestGardeFous(unittest.TestCase):

    def test_refus_de_commande_dans_les_trois_langues(self):
        modele = Modele(Message("ne doit pas être appelé"))
        self.assertEqual(poser("Open valve V12", modele, langue="en"), chatbot.MESSAGES["en"]["commande"])
        self.assertEqual(poser("سكّر الفانة V12", modele, langue="tn"), chatbot.MESSAGES["tn"]["commande"])
        self.assertEqual(modele.appels, 0)

    def test_aucun_verdict_en_anglais_ni_en_derja(self):
        donnees = lambda chemin: '{"lots": []}'
        appel = Message("", [Appel("etat_usine", {})])
        for langue, phrase in (("en", "Lot L0002 is safe."), ("en", "The milk is not contaminated."),
                               ("tn", "اللوط L0002 سليم."), ("tn", "الحليب ما فيه حتى خطر.")):
            question = {"en": "What about the batch?", "tn": "واللوط؟"}[langue]
            self.assertEqual(poser(question, Modele(appel, Message(phrase)), donnees, langue),
                             chatbot.MESSAGES[langue]["verdict"], phrase)

    def test_consigne_de_langue_envoyee_au_modele(self):
        vus = []

        class Espion(Modele):
            def chat(self, **kwargs):
                vus.extend(m["content"] for m in kwargs["messages"] if isinstance(m, dict) and m.get("role") == "system")
                return super().chat(**kwargs)
        appel = Message("", [Appel("etat_usine", {})])
        poser("Which machine has a problem?", Espion(appel, Message("All good.")), lambda c: "{}", "en")
        self.assertIn(chatbot.CONSIGNE_LANGUE["en"], vus)

    def test_une_commande_recoit_toujours_le_meme_refus_sans_appeler_le_modele(self):
        for q in ("Ouvre la vanne V12", "peux-tu fermer la vanne V13 ?", "Arrête la pompe P01", "Lancez le CIP"):
            modele = Modele(Message("Fait."))
            self.assertEqual(poser(q, modele), chatbot.MESSAGE_COMMANDE, q)
            self.assertEqual(modele.appels, 0, q)

    def test_une_question_d_etat_n_est_pas_prise_pour_une_commande(self):
        for q in ("La vanne V12 est ouverte ?", "La vanne V13 est fermée ?", "Quelle machine a un problème ?"):
            self.assertIsNone(chatbot._COMMANDE.match(q), q)

    def test_le_mot_operateur_ne_contourne_plus_le_controle(self):
        """Avant : toute réponse contenant « opérateur » passait sans avoir consulté l'usine."""
        inventee = "La température de PAST01 est 72,4 °C, aucun opérateur ne doit intervenir."
        modele = Modele(Message(inventee))
        # question que le programme ne traite pas lui-même (tendance) : le modèle doit appeler un outil
        self.assertEqual(poser("Quelle est la tendance du pasteurisateur ?", modele), chatbot.MESSAGE_HORS_SUJET)

    def test_etat_actuel_lu_par_le_programme_un_seul_appel_au_modele(self):
        vus, parametres = [], []

        class Note(Modele):
            def chat(self, **kwargs):
                parametres.append(kwargs)
                return super().chat(**kwargs)

        donnees = lambda chemin: vus.append(chemin) or '{"mesures": {"TT_sortie": {"valeur": 71.5}}}'
        modele = Note(Message("PAST01 : sortie à 71,5 °C."))
        rep = poser("Comment va le pasteurisateur ?", modele, donnees)
        self.assertEqual(rep, "PAST01 : sortie à 71,5 °C.")
        self.assertEqual(vus, ["/equipements/PAST01"])
        self.assertEqual(modele.appels, 1)
        self.assertNotIn("tools", parametres[0])          # rédaction seule : pas de nouveau choix d'outil
        directs = chatbot._outils_directs
        self.assertEqual(directs("Quelle machine a un problème ?"), [("etat_usine", {}), ("etat_jumeau", {})])
        self.assertEqual(directs("Le CIP est en alarme ?"), [("etat_equipement", {"nom": "CIP01"})])
        self.assertEqual(directs("Que se passe-t-il dans le jumeau 3D ?"), [("etat_jumeau", {})])
        self.assertEqual(directs("Le LOT-001 est libéré ?"), [("etat_jumeau", {})])
        self.assertEqual(directs("La cuve T-501 est pleine ?"), [("etat_jumeau", {})])     # pas T01
        for q in ("Depuis quand PAST01 est en alarme ?", "Quels lots sont touchés ?", "Que faire du lait dérivé ?",
                  "Que faire si E-301 est en anomalie ?"):
            self.assertEqual(directs(q), [], q)

    def test_etat_jumeau_resume_et_fraicheur(self):
        from datetime import datetime, timedelta, timezone
        recu = (datetime.now(timezone.utc) - timedelta(seconds=120)).isoformat()
        etat = {"connected": True, "receivedAt": recu, "snapshot": {
            "clock": "06:01:24", "scenario": {"name": "6 · Anomalie de l'échangeur E-301"},
            "production": {"state": "EN MARCHE", "stageName": "Pasteurisation", "batchId": "LOT-001"},
            "exchanger": "ANOMALIE", "line": "en production",
            "sensors": [{"id": "PDT-301", "label": "Différentiel de pression", "value": -0.35, "unit": "bar",
                         "alarmLow": 0.2, "alarmHigh": None, "inAlarm": True},
                        {"id": "TT-101", "label": "Température", "value": 4.6, "unit": "°C", "inAlarm": False}],
            "tanks": [{"id": "T-501", "volume": 0}], "pumps": [{"id": "P-301", "running": True}], "batches": []}}
        evenements = [{"clock": "06:00:30", "level": "alarm", "text": "Échangeur E-301 : différentiel inversé",
                       "equipmentId": "E-301"}]
        anciens = chatbot._lire_jumeau, chatbot.chercher
        chatbot._lire_jumeau = lambda chemin: etat if chemin == "/state" else evenements
        chatbot.chercher = lambda q: []
        try:
            r = json.loads(chatbot.etat_jumeau())
        finally:
            chatbot._lire_jumeau, chatbot.chercher = anciens
        self.assertFalse(r["a_jour"])                                    # 2 min sans données : périmé
        self.assertGreaterEqual(r["derniere_reception_il_y_a_s"], 119)
        self.assertEqual(r["echangeur_E301"], "ANOMALIE")
        self.assertEqual([a["capteur"] for a in r["alarmes_capteurs"]], ["PDT-301"])
        self.assertEqual(r["pompes_en_marche"], ["P-301"])
        self.assertEqual(r["cuves_non_vides"], [])
        self.assertEqual(r["derniers_evenements"][0]["equipement"], "E-301")

    def test_aucune_source_dans_la_reponse(self):
        donnees = lambda chemin: '{"mesures": {"TT_sortie": {"valeur": 71.5}}}'
        texte = ("PAST01 à 71,5 °C (source : fiche_pasteurisation.md).\n"
                 "   - Source : [fiche_pasteurisation.md](fiche_pasteurisation.md)\n"
                 "Voir [la fiche](fiche_pasteurisation.md).")
        rep = poser("Quelle machine a un problème ?", Modele(Message(texte)), donnees)
        self.assertNotIn("ource", rep)
        self.assertNotIn(".md", rep)
        self.assertIn("PAST01 à 71,5 °C.", rep)

    def test_reponse_au_fil_de_l_eau_sans_source(self):
        donnees = lambda chemin: '{"mesures": {"TT_sortie": {"valeur": 71.5}}}'
        morceaux = ["PAST01 : sor", "tie à 71,5 °C.\nSource : fiche", "_x.md\nVérifier ", "le fluide.\n"]

        class Flux(Modele):
            def chat(self, **kwargs):
                self.appels += 1
                assert kwargs.get("stream") is True
                return iter(types.SimpleNamespace(message=Message(m)) for m in morceaux)

        recu = []
        anciens = chatbot._appeler_api, chatbot.chercher, chatbot._lire_jumeau
        chatbot._appeler_api, chatbot.chercher, chatbot._lire_jumeau = donnees, (lambda q: []), (lambda c: {})
        try:
            rep = chatbot.repondre([{"role": "system", "content": "c"}], "Quelle machine a un problème ?",
                                   client=Flux(Message("")), au_fil=recu.append)
        finally:
            chatbot._appeler_api, chatbot.chercher, chatbot._lire_jumeau = anciens
        self.assertEqual(recu, ["PAST01 : sortie à 71,5 °C.\n", "Vérifier le fluide.\n"])
        self.assertEqual(rep, "PAST01 : sortie à 71,5 °C.\nVérifier le fluide.")

    def test_arguments_valides_avant_l_appel_d_un_outil(self):
        vus = []
        anciens = chatbot._appeler_api
        chatbot._appeler_api = lambda chemin: vus.append(chemin) or "{}"
        try:
            for equip in ("../etat", "P01/../../incidents", "x" * 40, "a b"):
                self.assertIn("invalide", chatbot._appeler_outil("historique", {"equipement": equip, "capteur": "Vibration"}))
            self.assertEqual(vus, [])                                               # rien n'a atteint l'API
            chatbot._appeler_outil("historique", {"equipement": "P01", "capteur": "Vibration", "minutes": "99999"})
            chatbot._appeler_outil("historique", {"equipement": "P01", "capteur": "Vibration", "minutes": "abc"})
            chatbot._appeler_outil("etat_equipement", {"nom": "PAST01", "inventé": "x"})   # argument inconnu ignoré
            self.assertEqual(vus, ["/historique/P01/Vibration?minutes=1440", "/historique/P01/Vibration?minutes=15",
                                   "/equipements/PAST01"])
            self.assertIn("inconnu", chatbot._appeler_outil("rm_rf", {}))
        finally:
            chatbot._appeler_api = anciens

    def test_une_valeur_absente_des_donnees_est_signalee(self):
        donnees = lambda chemin: '{"mesures": {"TT_sortie": {"valeur": 72.4}}}'
        appel = Message("", [Appel("etat_usine", {})])
        fidele = poser("Température ?", Modele(appel, Message("La sortie est à 72,4 °C.")), donnees)
        self.assertNotIn("⚠", fidele)
        inventee = poser("Température ?", Modele(appel, Message("La sortie est à 99,9 °C.")), donnees)
        self.assertIn("⚠", inventee)
        self.assertIn("99.9", inventee)

    def test_aucun_verdict_sur_un_lot(self):
        donnees = lambda chemin: '{"lots": []}'
        appel = Message("", [Appel("etat_usine", {})])
        for phrase in ("Le lot L0002 est sain.", "Le lot est contaminé.", "Ce lait est sûr à consommer.",
                       "Le lot L0003 n'est pas contaminé."):
            self.assertEqual(poser("Et le lot ?", Modele(appel, Message(phrase)), donnees), chatbot.MESSAGE_VERDICT, phrase)
        ok = poser("Et le lot ?", Modele(appel, Message("Le lot L0002 est potentiellement exposé (volume 12 L).")),
                   lambda c: '{"volume": 12}')
        self.assertNotEqual(ok, chatbot.MESSAGE_VERDICT)


class TestLangueQuestion(unittest.TestCase):
    """L'assistant répond dans la langue de la question ; la langue de l'interface départage les cas ambigus."""

    def test_langue_de_la_question(self):
        from chatbot import langue_question
        self.assertEqual(langue_question("Quelle machine a un problème ?", "en"), "fr")
        self.assertEqual(langue_question("Which machine has a problem?", "fr"), "en")
        self.assertEqual(langue_question("فمّا مشكل في المصنع؟", "fr"), "tn")
        self.assertEqual(langue_question("E-301 ?", "en"), "en")
        self.assertEqual(langue_question("E-301 ?", "fr"), "fr")


class TestNettoyageAnglais(unittest.TestCase):
    def test_termes_francais_remplaces(self):
        from chatbot import _nettoyer_anglais
        self.assertEqual(
            _nettoyer_anglais("lait is diverted — check HACCP procedure for surpression in regeneration (E-301, PDT-301)"),
            "milk is diverted — check HACCP procedure for positive pressure in regeneration (E-301, PDT-301)")


if __name__ == "__main__":
    unittest.main()
