"""
Tests du module d'exposition des lots — SIMULATION UNIQUEMENT.

Toutes les données viennent du simulateur de la laiterie (simulateur.py). Ces tests
vérifient la logique de traçage (voie physique, transport, mélange, volumes,
classement, gestion des données manquantes). Ils ne constituent PAS une validation
industrielle : voir docs/module_exposition_lots.md, section « Validation ».

Lancer :  python -m unittest discover -s tests -v
"""
import copy
import random
import sys
import unittest
from pathlib import Path

import yaml

RACINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RACINE))

from exposition import (A_VERIFIER, AUCUNE_EXPOSITION, POTENTIELLEMENT_EXPOSE,  # noqa: E402
                        estimate_affected_batches, estimer_chronologie, evaluer_condition,
                        lots_depuis_mesures)
from regles import evaluer  # noqa: E402
from simulateur import PHASES_CIP, Usine, simuler_historique  # noqa: E402

CONFIG = yaml.safe_load((RACINE / "usine.yaml").read_text(encoding="utf-8"))
T0 = 1_780_000_000.0          # horodatage de départ des simulations (epoch, s)
STATUTS = {POTENTIELLEMENT_EXPOSE, A_VERIFIER, AUCUNE_EXPOSITION}


def simuler(secondes, pannes=None, programme=None, programme_cond=None, config=CONFIG, graine=1):
    random.seed(graine)
    h = simuler_historique(config, secondes, pannes, programme, programme_cond, debut=T0)
    return h, lots_depuis_mesures(config["topologie"], h)


def evaluer_inc(h, lots, config=CONFIG, **incident):
    for cle in ("debut_estime", "debut_au_plus_tot", "detection", "isolation"):
        if incident.get(cle) is not None:
            incident[cle] = T0 + incident[cle]
    return estimate_affected_batches(incident, config["topologie"], lots, h, config.get("exposition"))


def par_lot(resultat):
    return {l["lot"]: l for l in resultat["lots"]}


def entre(seconde, debut, fin):
    return debut <= seconde < fin


def phases_cip(h):
    """Secondes (relatives) où le CIP est actif (pompe P03 en marche, phase différente d'attente)."""
    phases = dict(h["CIP01.Phase"])
    etats = dict(h["P03.Etat"])
    return {int(t - T0) for t in phases if phases[t] != "attente" and etats.get(t) == "marche"}


def retirer(h, capteur, debut, fin):
    """Supprime les mesures d'un capteur entre debut et fin (secondes relatives)."""
    h = dict(h)
    h[capteur] = [(t, v) for t, v in h[capteur] if not (T0 + debut <= t < T0 + fin)]
    return h


def verifier_conservation(test, r, tolerance=1.0):
    """Le volume exposé à la source se retrouve exactement une fois en aval (pas de double comptage)."""
    src = r["volume_expose_source"]["confirme_L"] + r["volume_expose_source"]["indetermine_L"]
    d = r["devenir_du_produit_expose"]
    aval = (sum(d["terminaux"].values()) + sum(d["en_cuve_L"].values()) + d["en_conduite_L"]
            + d["non_localise_L"])
    test.assertAlmostEqual(src, aval, delta=tolerance)


class TestConditions(unittest.TestCase):
    def test_tri_etat(self):
        self.assertTrue(evaluer_condition("V20.Position != fermee", {"V20.Position": "ouverte"}))
        self.assertFalse(evaluer_condition("V20.Position != fermee", {"V20.Position": "fermee"}))
        self.assertIsNone(evaluer_condition("V20.Position != fermee", {}))
        c = "PAST01.P_cru - PAST01.P_pasteurise > 0 ± 0.05"
        self.assertTrue(evaluer_condition(c, {"PAST01.P_cru": 3.0, "PAST01.P_pasteurise": 2.6}))
        self.assertFalse(evaluer_condition(c, {"PAST01.P_cru": 3.0, "PAST01.P_pasteurise": 3.6}))
        self.assertIsNone(evaluer_condition(c, {"PAST01.P_cru": 3.0, "PAST01.P_pasteurise": 2.98}))


class TestRegles(unittest.TestCase):
    def test_fonctionnement_normal_sans_alarme(self):
        random.seed(3)
        u = Usine(CONFIG)
        for _ in range(300):
            u.pas(set())
            self.assertEqual(evaluer(CONFIG, u.mesures(), 0), [])

    def test_inversion_de_pression_declenche_une_alarme_codee(self):
        random.seed(3)
        u = Usine(CONFIG)
        for _ in range(60):
            u.pas({"fuite_echangeur_PAST01"})
        codes = {a["code"] for a in evaluer(CONFIG, u.mesures(), 0)}
        self.assertIn("liaison:fuite_PHE_PAST01", codes)


class TestFuiteEchangeur(unittest.TestCase):
    """Fuite interne du PHE pendant la production (lot L0002 : 600–1200 s)."""

    @classmethod
    def setUpClass(cls):
        cls.h, cls.lots = simuler(3000, lambda s: {"fuite_echangeur_PAST01"} if 900 <= s < 1020 else set())
        chrono = estimer_chronologie(CONFIG["topologie"], cls.h, "fuite_PHE_PAST01", T0 + 905)
        cls.chrono = chrono
        cls.r = estimate_affected_batches(
            {"type": "fuite_echangeur", "equipement": "PAST01", "debut_estime": chrono["debut_estime"],
             "debut_au_plus_tot": chrono["debut_au_plus_tot"], "detection": T0 + 905,
             "isolation": chrono["isolation"]},
            CONFIG["topologie"], cls.lots, cls.h, CONFIG["exposition"])

    def test_chronologie_estimee_sur_les_mesures(self):
        self.assertTrue(900 <= self.chrono["debut_estime"] - T0 <= 910)
        self.assertTrue(1020 <= self.chrono["isolation"] - T0 <= 1035)

    def test_lot_en_production_potentiellement_expose(self):
        lots = par_lot(self.r)
        self.assertEqual(lots["L0002"]["statut"], POTENTIELLEMENT_EXPOSE)
        self.assertEqual(lots["L0001"]["statut"], AUCUNE_EXPOSITION)
        self.assertEqual(lots["L0002"]["chemin"], ["PAST01_PAST", "J_CIP", "P02", "T02"])

    def test_volume_egal_integrale_du_debit_mesure(self):
        # Calcul indépendant : somme de Q/3600 sur les secondes où la voie est ouverte
        p_cru, p_past, q = (dict(self.h[k]) for k in ("PAST01.P_cru", "PAST01.P_pasteurise", "PAST01.Debit"))
        attendu = sum(q[t] / 3600 for t in q
                      if self.chrono["debut_estime"] <= t <= self.chrono["isolation"]
                      and p_cru[t] - p_past[t] > 0.05 and q[t] >= 100)
        self.assertAlmostEqual(self.r["volume_expose_source"]["confirme_L"], attendu, delta=0.5)
        self.assertTrue(self.r["volume_expose_source"]["calculable"])

    def test_pas_de_double_comptage(self):
        verifier_conservation(self, self.r)
        lots = par_lot(self.r)
        conditionne = sum(l["volume_expose_L"] or 0 for l in lots.values() if l["point"] == "COND01")
        self.assertAlmostEqual(conditionne, self.r["devenir_du_produit_expose"]["terminaux"]["COND01"], delta=0.5)
        directs = sum(l["volume_expose_L"] or 0 for l in lots.values() if l["point"] == "T02")
        # tout le produit exposé a atteint T02 (le reste « en conduite » est en aval de T02)
        self.assertAlmostEqual(directs, self.r["volume_expose_source"]["confirme_L"], delta=0.5)

    def test_melange_dans_la_cuve_intermediaire(self):
        lots = par_lot(self.r)
        # L0003 n'a reçu aucun produit exposé directement, mais T02 en contenait encore
        self.assertEqual(lots["L0003"]["volume_expose_L"], 0.0)
        self.assertGreater(lots["L0003"]["volume_present_en_cuve_L"], 1.0)
        self.assertEqual(lots["L0003"]["statut"], POTENTIELLEMENT_EXPOSE)
        self.assertIn("mélange", lots["L0003"]["explication"])
        # Le soutirage dilue : les lots conditionnés après l'incident reçoivent des volumes décroissants
        v = [lots[c]["volume_expose_L"] for c in ("C0003", "C0004", "C0005")]
        self.assertTrue(v[0] > v[1] > v[2] > 0)
        self.assertEqual(lots["C0001"]["statut"], AUCUNE_EXPOSITION)

    def test_jamais_contamine_ni_sur(self):
        for l in self.r["lots"]:
            self.assertIn(l["statut"], STATUTS)
            for mot in ("contaminé", "sûr", "conforme", "sain"):
                self.assertNotIn(mot, l["explication"].lower())


class TestVanneCIP(unittest.TestCase):
    """Vanne CIP/produit V20 qui ne se ferme pas pendant la production."""

    @classmethod
    def setUpClass(cls):
        cls.h, cls.lots = simuler(2400, lambda s: {"vanne_V20_non_fermee"} if 1000 <= s < 1400 else set())
        cls.r = evaluer_inc(cls.h, cls.lots, type="defaillance_vanne_cip", equipement="V20",
                            debut_estime=1000, detection=1001, isolation=1400)

    def test_exposition_seulement_pendant_les_phases_cip_actives(self):
        actives = phases_cip(self.h)
        q = {int(t - T0): v for t, v in self.h["PAST01.Debit"]}
        attendu = sum(q[s] / 3600 for s in range(1000, 1400) if s in actives and q[s] >= 100)
        total_fenetre = sum(q[s] / 3600 for s in range(1000, 1400) if q[s] >= 100)
        self.assertAlmostEqual(self.r["volume_expose_source"]["confirme_L"], attendu, delta=1.0)
        self.assertLess(attendu, total_fenetre)       # la fenêtre entière n'est PAS comptée
        voie = self.r["liaisons"][0]
        self.assertLess(voie["duree_ouverte_s"], 400)

    def test_lots_concernes(self):
        lots = par_lot(self.r)
        self.assertEqual(lots["L0002"]["statut"], POTENTIELLEMENT_EXPOSE)
        self.assertEqual(lots["L0003"]["statut"], POTENTIELLEMENT_EXPOSE)   # 1200–1400 s
        self.assertEqual(lots["L0001"]["statut"], AUCUNE_EXPOSITION)
        verifier_conservation(self, self.r)


class TestRecouvrementSansVoie(unittest.TestCase):
    """Le recouvrement des horaires seul ne suffit jamais à exposer un lot."""

    def test_vanne_bloquee_sans_voie_physique(self):
        h, lots = simuler(1500, lambda s: {"vanne_bloquee_V12"} if 700 <= s < 900 else set())
        r = evaluer_inc(h, lots, type="autre", equipement="V12", debut_estime=700, detection=701, isolation=900)
        self.assertTrue(all(l["statut"] == AUCUNE_EXPOSITION for l in r["lots"]))
        self.assertIn("recouvrement", par_lot(r)["L0002"]["explication"])

    def test_vanne_cip_ouverte_pendant_attente_cip(self):
        h, _ = simuler(1500)
        actives = phases_cip(h)
        # première période d'au moins 40 s sans CIP actif pendant le lot L0002
        debut = next(s for s in range(600, 1150) if all(x not in actives for x in range(s, s + 40)))
        fin = debut + 30
        self.assertTrue(all(s not in phases_cip(h) for s in range(debut, fin + 1)))
        h, lots = simuler(1500, lambda s: {"vanne_V20_non_fermee"} if debut <= s < fin else set())
        r = evaluer_inc(h, lots, type="vanne_non_fermee", equipement="V20",
                        debut_estime=debut, detection=debut + 1, isolation=fin)
        lots_r = par_lot(r)
        self.assertEqual(lots_r["L0002"]["statut"], AUCUNE_EXPOSITION)   # le lot recouvre l'incident
        self.assertIn("CIP01.Phase != attente", lots_r["L0002"]["explication"])
        self.assertEqual(r["volume_expose_source"]["confirme_L"], 0.0)

    def test_fuite_declaree_sans_inversion_de_pression(self):
        h, lots = simuler(1500)       # pressions normales : côté pasteurisé plus haut
        r = evaluer_inc(h, lots, type="fuite_echangeur", equipement="PAST01",
                        debut_estime=700, detection=800, isolation=900)
        self.assertTrue(all(l["statut"] == AUCUNE_EXPOSITION for l in r["lots"]))


class TestHorsProductionEtEntreLots(unittest.TestCase):
    PROGRAMME = [(600, "L0001"), (400, None), (600, "L0002")]

    def test_incident_hors_production(self):
        # By-pass V13 ouvert pendant l'arrêt de ligne (P01 à l'arrêt), refermé avant la reprise
        h, lots = simuler(1700, lambda s: {"ouverture_V13"} if 700 <= s < 950 else set(), self.PROGRAMME)
        r = evaluer_inc(h, lots, type="connexion_non_prevue", equipement="V13",
                        debut_estime=700, detection=701, isolation=950)
        self.assertTrue(all(l["statut"] == AUCUNE_EXPOSITION for l in r["lots"]), r["lots"])
        self.assertEqual(r["liaisons"][0]["etat"], "fermée")

    def test_incident_entre_deux_lots(self):
        # V20 ouverte pendant l'arrêt, CIP actif : la ligne immobile reçoit la solution ;
        # le lot suivant chasse le volume retenu au point d'entrée -> à vérifier (et pas plus)
        h, lots = simuler(1700, lambda s: {"vanne_V20_non_fermee"} if 650 <= s < 980 else set(), self.PROGRAMME)
        self.assertTrue(any(650 <= s < 980 for s in phases_cip(h)))
        r = evaluer_inc(h, lots, type="defaillance_vanne_cip", equipement="V20",
                        debut_estime=650, detection=651, isolation=980)
        lots_r = par_lot(r)
        self.assertEqual(lots_r["L0001"]["statut"], AUCUNE_EXPOSITION)
        self.assertEqual(lots_r["L0002"]["statut"], A_VERIFIER)
        self.assertEqual(r["volume_expose_source"]["confirme_L"], 0.0)
        self.assertLessEqual(lots_r["L0002"]["volume_indetermine_L"], 15.0 + 0.5)   # volume retenu de J_CIP
        self.assertGreater(lots_r["L0002"]["volume_indetermine_L"], 0)


class TestPlusieursLots(unittest.TestCase):
    def test_un_incident_sur_plusieurs_lots(self):
        programme = [(120, f"L{i}") for i in range(1, 9)]
        h, lots = simuler(960, lambda s: {"fuite_echangeur_PAST01"} if 130 <= s < 370 else set(), programme)
        r = evaluer_inc(h, lots, type="fuite_echangeur", equipement="PAST01",
                        debut_estime=130, detection=140, isolation=400)
        lots_r = par_lot(r)
        for lot in ("L2", "L3", "L4"):
            self.assertEqual(lots_r[lot]["statut"], POTENTIELLEMENT_EXPOSE, lot)
        self.assertEqual(lots_r["L1"]["statut"], AUCUNE_EXPOSITION)
        directs = sum((lots_r[l]["volume_expose_L"] or 0) + (lots_r[l]["volume_indetermine_L"] or 0)
                      for l in lots_r if l.startswith("L"))
        source = r["volume_expose_source"]["confirme_L"] + r["volume_expose_source"]["indetermine_L"]
        self.assertAlmostEqual(directs, source, delta=0.5)      # réparti entre lots, sans double comptage
        # chaque lot n'est crédité que du produit arrivé pendant SA fenêtre
        self.assertLess(lots_r["L2"]["volume_expose_L"], r["volume_expose_source"]["confirme_L"])
        verifier_conservation(self, r)


class TestConnexionNonPrevue(unittest.TestCase):
    def test_bypass_en_production_et_bilan_matiere(self):
        h, lots = simuler(2000, lambda s: {"ouverture_V13"} if 700 <= s < 1000 else set())
        r = evaluer_inc(h, lots, type="connexion_non_prevue", equipement="V13",
                        debut_estime=700, detection=701, isolation=1000)
        self.assertEqual(par_lot(r)["L0002"]["statut"], POTENTIELLEMENT_EXPOSE)
        # Le débit du by-pass n'est pas mesuré : le bilan de T02 le révèle
        self.assertEqual(r["bilans_cuves"][0]["etat"], "incohérent")


class TestIncertitudes(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.h, cls.lots = simuler(2400, lambda s: {"fuite_echangeur_PAST01"} if 900 <= s < 1020 else set())

    def test_debut_incertain_mais_voie_mesuree_fermee(self):
        # Début au plus tôt = dernier test d'intégrité (300 s). Les pressions montrent que la voie
        # était fermée avant 900 s : L0001 reste sans exposition identifiée.
        r = evaluer_inc(self.h, self.lots, type="fuite_echangeur", equipement="PAST01",
                        debut_au_plus_tot=300, debut_estime=900, detection=905, isolation=1025)
        self.assertEqual(par_lot(r)["L0001"]["statut"], AUCUNE_EXPOSITION)

    def test_debut_incertain_et_pressions_manquantes(self):
        h = retirer(self.h, "PAST01.P_pasteurise", 300, 900)
        r = evaluer_inc(h, self.lots, type="fuite_echangeur", equipement="PAST01",
                        debut_au_plus_tot=300, debut_estime=900, detection=905, isolation=1025)
        l1 = par_lot(r)["L0001"]
        self.assertEqual(l1["statut"], A_VERIFIER)
        self.assertIn("début au plus tôt", l1["explication"])
        self.assertEqual(par_lot(r)["L0002"]["statut"], POTENTIELLEMENT_EXPOSE)

    def test_debit_manquant_pendant_une_partie_de_l_exposition(self):
        h = retirer(self.h, "PAST01.Debit", 950, 980)
        r = evaluer_inc(h, self.lots, type="fuite_echangeur", equipement="PAST01",
                        debut_estime=900, detection=905, isolation=1025)
        l2 = par_lot(r)["L0002"]
        self.assertEqual(l2["statut"], POTENTIELLEMENT_EXPOSE)       # le reste est mesuré
        self.assertFalse(l2["volume_calculable"])
        self.assertIsNone(l2["volume_expose_L"])                     # pas de valeur inventée
        self.assertGreater(l2["volume_expose_minimum_L"], 0)
        self.assertTrue(any("PAST01.Debit" in m for m in r["informations_manquantes"]))
        self.assertFalse(r["volume_expose_source"]["calculable"])

    def test_debit_manquant_sur_tout_l_incident(self):
        h = retirer(self.h, "PAST01.Debit", 880, 1100)
        r = evaluer_inc(h, self.lots, type="fuite_echangeur", equipement="PAST01",
                        debut_estime=900, detection=905, isolation=1025)
        l2 = par_lot(r)["L0002"]
        self.assertEqual(l2["statut"], A_VERIFIER)
        self.assertIsNone(l2["volume_expose_L"])
        self.assertEqual(r["volume_expose_source"]["confirme_L"], 0.0)

    def test_position_de_vanne_manquante(self):
        h, lots = simuler(2000, lambda s: {"vanne_V20_non_fermee"} if 1000 <= s < 1300 else set())
        h = retirer(h, "V20.Position", 990, 1310)
        r = evaluer_inc(h, lots, type="defaillance_vanne_cip", equipement="V20",
                        debut_estime=1000, detection=1001, isolation=1300)
        lots_r = par_lot(r)
        self.assertEqual(lots_r["L0002"]["statut"], A_VERIFIER)
        self.assertEqual(lots_r["L0003"]["statut"], A_VERIFIER)
        self.assertEqual(r["liaisons"][0]["etat"], "indéterminée")
        self.assertGreater(r["volume_expose_source"]["indetermine_L"], 0)
        self.assertEqual(r["volume_expose_source"]["confirme_L"], 0.0)


class TestInformationIncomplete(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.h, cls.lots = simuler(2400, lambda s: {"fuite_echangeur_PAST01"} if 900 <= s < 1020 else set())

    def test_equipement_absent_de_la_topologie(self):
        r = evaluer_inc(self.h, self.lots, type="vanne_non_fermee", equipement="V99",
                        debut_estime=900, detection=905, isolation=1000)
        self.assertTrue(all(l["statut"] == A_VERIFIER for l in r["lots"]))

    def test_niveau_de_cuve_non_declare(self):
        config = copy.deepcopy(CONFIG)
        del config["topologie"]["noeuds"]["T02"]["niveau"]
        r = evaluer_inc(self.h, self.lots, config=config, type="fuite_echangeur", equipement="PAST01",
                        debut_estime=900, detection=905, isolation=1025)
        lots_r = par_lot(r)
        self.assertEqual(lots_r["L0002"]["statut"], POTENTIELLEMENT_EXPOSE)    # arrivée directe mesurée
        for c in ("C0002", "C0003", "C0004"):
            self.assertEqual(lots_r[c]["statut"], A_VERIFIER, c)                # mélange non calculable
            self.assertIsNone(lots_r[c]["volume_expose_L"])

    def test_point_de_lot_inconnu(self):
        lots = self.lots + [{"id": "X1", "point": "ATELIER_INCONNU", "debut": T0 + 800, "fin": T0 + 1000}]
        r = evaluer_inc(self.h, lots, type="fuite_echangeur", equipement="PAST01",
                        debut_estime=900, detection=905, isolation=1025)
        self.assertEqual(par_lot(r)["X1"]["statut"], A_VERIFIER)

    def test_chronologie_incoherente_refusee(self):
        with self.assertRaises(ValueError):
            evaluer_inc(self.h, self.lots, type="fuite_echangeur", equipement="PAST01",
                        debut_estime=1000, detection=900)


class TestAPI(unittest.TestCase):
    """Branchement FastAPI : InfluxDB remplacé par l'historique simulé."""

    def test_incident_puis_lots(self):
        import tempfile
        import time

        from fastapi.testclient import TestClient

        import api
        import historien

        debut = time.time() - 2500
        random.seed(5)
        h = simuler_historique(CONFIG, 2400, lambda s: {"fuite_echangeur_PAST01"} if 900 <= s < 1020 else set(),
                               debut=debut)

        def series(d, f, capteurs=None):
            return {k: [p for p in v if d <= p[0] <= f] for k, v in h.items() if not capteurs or k in capteurs}

        anciens = historien.series, historien.ecrire_exposition, api.FICHIER_INCIDENTS
        with tempfile.TemporaryDirectory() as dossier:
            historien.series, historien.ecrire_exposition = series, lambda *a: None
            api.FICHIER_INCIDENTS = Path(dossier) / "incidents.json"
            try:
                client = TestClient(api.app)
                iso = lambda s: time.strftime("%Y-%m-%dT%H:%M:%S%z", time.localtime(debut + s))
                rep = client.post("/incidents", json={"type": "fuite_echangeur", "equipement": "PAST01",
                                                      "debut_estime": iso(900), "detection": iso(905),
                                                      "isolation": iso(1025)})
                self.assertEqual(rep.status_code, 200, rep.text)
                inc = rep.json()
                rep = client.get(f"/incidents/{inc['id']}/lots")
                self.assertEqual(rep.status_code, 200, rep.text)
                lots = {l["lot"]: l["statut"] for l in rep.json()["lots"]}
                self.assertEqual(lots["L0002"], POTENTIELLEMENT_EXPOSE)
                self.assertEqual(lots["L0001"], AUCUNE_EXPOSITION)
                self.assertEqual(client.get("/topologie").json()["problemes"], [])
                rep = client.post("/incidents", json={"type": "fuite_echangeur", "equipement": "PAST01",
                                                      "debut_estime": iso(900), "detection": iso(800)})
                self.assertEqual(rep.status_code, 422)
            finally:
                historien.series, historien.ecrire_exposition, api.FICHIER_INCIDENTS = anciens


if __name__ == "__main__":
    unittest.main()
