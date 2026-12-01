"""
Simulateur physique de la laiterie virtuelle.

Ce fichier ne connaît rien à OPC UA : il calcule seulement, seconde après
seconde, l'état "réel" de l'usine (températures, vibrations, vannes...)
en fonction des pannes actives. Le serveur OPC UA se contente ensuite
d'afficher ces valeurs.
"""
import random

# Cycle CIP : (nom de la phase, durée en secondes, température cible °C, conductivité cible mS/cm)
# Durées raccourcies pour la démo (dans une vraie usine : plusieurs minutes par phase)
PHASES_CIP = [
    ("prerincage", 20, 45.0, 0.5),
    ("soude", 40, 75.0, 60.0),
    ("rincage", 20, 40.0, 0.5),
    ("acide", 30, 65.0, 40.0),
    ("desinfection", 20, 92.0, 0.5),
    ("attente", 60, 20.0, 0.5),
]

# Pannes que l'on peut déclencher, avec leur explication
PANNES_CONNUES = {
    "vanne_bloquee_V12": "V12 reste fermée alors que la consigne demande 'ouverte'",
    "cavitation_P01": "La pompe P01 cavite : vibration élevée, courant instable, débit en baisse",
    "refroidissement_PAST01": "La température de sortie du pasteurisateur descend sous 72 °C",
    "cuve_chaude_T01": "Le groupe froid de la cuve T01 est en panne : le lait se réchauffe",
    "cip_soude_froide": "Pendant la phase soude, la température du CIP reste sous 70 °C",
    "derive_lente_P01": "Usure progressive de P01 : vibration et courant montent lentement, "
                        "sans dépasser les seuils (détectable seulement par le modèle statistique)",
    "fuite_echangeur_PAST01": "Fuite interne de la régénération de PAST01, avec pression côté "
                              "lait pasteurisé tombée sous la pression côté lait cru",
    "vanne_V20_non_fermee": "La vanne double siège CIP/produit V20 reste ouverte alors que "
                            "la consigne demande 'fermee'",
    "ouverture_V13": "Ouverture intempestive du by-pass V13 : connexion non prévue entre "
                     "lait cru et lait pasteurisé",
}

# Lots : en fonctionnement continu, un nouveau lot démarre toutes les DUREE_LOT secondes
DUREE_LOT = 600
DUREE_LOT_CONDITIONNEMENT = 600
DEBIT_BYPASS_V13 = 1500       # L/h passant par V13 ouverte (non mesuré : aucun débitmètre)


def _lot_planifie(programme, seconde, prefixe, duree_defaut):
    """
    Lot actif à la seconde donnée.
    programme : None (lots continus de duree_defaut s) ou liste de (duree_s, id_lot ou None).
    None = pas de production pendant ce créneau. Après la fin de la liste : pas de production.
    """
    if programme is None:
        return f"{prefixe}{seconde // duree_defaut + 1:04d}"
    debut = 0
    for duree, lot in programme:
        if seconde < debut + duree:
            return lot
        debut += duree
    return None

DUREE_DERIVE = 180   # secondes pour que la dérive lente atteigne son maximum


class Usine:
    def __init__(self, config, programme=None, programme_conditionnement=None):
        # Réglages de chaque capteur, lus depuis usine.yaml
        self.reglages = {}
        # État "réel" de l'usine, sans bruit de mesure
        self.etat = {}
        for nom_equip, equip in config["equipements"].items():
            for nom_capteur, reglage in equip["capteurs"].items():
                cle = (nom_equip, nom_capteur)
                self.reglages[cle] = reglage
                self.etat[cle] = reglage["valeur"]

        # Le CIP démarre en "attente"
        self.phase_cip = len(PHASES_CIP) - 1
        self.temps_dans_phase = 0
        self.secondes_derive = 0

        # Planning des lots (None = lots continus) et horloge de la simulation
        self.programme = programme
        self.programme_conditionnement = programme_conditionnement
        self.seconde = 0
        self.vannes = [nom for nom, eq in config["equipements"].items() if "Consigne" in eq["capteurs"]]
        t02 = config.get("topologie", {}).get("noeuds", {}).get("T02", {})
        self.capacite_T02 = t02.get("capacite_L", 10000)

    def _approcher(self, cle, cible, vitesse):
        """La valeur se rapproche de sa cible petit à petit (comme une vraie température)."""
        actuelle = self.etat[cle]
        self.etat[cle] = actuelle + (cible - actuelle) * vitesse

    def _avancer_cip(self):
        self.temps_dans_phase += 1
        duree = PHASES_CIP[self.phase_cip][1]
        if self.temps_dans_phase >= duree:
            self.phase_cip = (self.phase_cip + 1) % len(PHASES_CIP)
            self.temps_dans_phase = 0

    def pas(self, pannes):
        """Fait avancer la simulation d'une seconde. `pannes` = ensemble des pannes actives."""
        e = self.etat
        lot = _lot_planifie(self.programme, self.seconde, "L", DUREE_LOT)
        production = lot is not None
        self.seconde += 1

        # --- Pompe P01 (alimente le pasteurisateur) ---
        # Dérive lente : progresse de 0 à 1 en DUREE_DERIVE secondes, puis reste au maximum
        self.secondes_derive = self.secondes_derive + 1 if "derive_lente_P01" in pannes else 0
        usure = min(self.secondes_derive / DUREE_DERIVE, 1.0)

        if not production:
            # Pas de lot planifié : la ligne de pasteurisation est arrêtée
            self._approcher(("P01", "Vibration"), 0.0, 0.5)
            self._approcher(("P01", "Courant"), 0.0, 0.5)
            debit_cible = 0
        elif "cavitation_P01" in pannes:
            self._approcher(("P01", "Vibration"), 6.5, 0.2)
            e[("P01", "Courant")] = 10.0 + random.uniform(-1.5, 1.5)   # courant qui oscille
            debit_cible = 9000
        else:
            # Usure : vibration 1,5 -> 2,4 mm/s et courant 12 -> 13 A (sous les seuils de 2,8 et 14)
            self._approcher(("P01", "Vibration"), 1.5 + 0.9 * usure, 0.2)
            self._approcher(("P01", "Courant"), 12.0 + 1.0 * usure, 0.3)
            debit_cible = 12000 - 900 * usure                          # reste au-dessus de 10 000

        # --- Pasteurisateur PAST01 ---
        temp_cible = 70.5 if "refroidissement_PAST01" in pannes else 72.8
        self._approcher(("PAST01", "TT_sortie"), temp_cible, 0.1)
        self._approcher(("PAST01", "Debit"), debit_cible, 0.2)
        if not production and e[("PAST01", "Debit")] < 50:
            e[("PAST01", "Debit")] = 0.0
        e[("P01", "Etat")] = "marche" if production else "arret"
        e[("P02", "Etat")] = "marche" if production else "arret"
        if not production:
            self._approcher(("P02", "Vibration"), 0.0, 0.5)
            self._approcher(("P02", "Courant"), 0.0, 0.5)
        else:
            self._approcher(("P02", "Vibration"), 1.4, 0.3)
            self._approcher(("P02", "Courant"), 11.5, 0.3)
        # Pressions de la régénération : le côté pasteurisé doit rester plus haut que le côté cru
        p_past = 2.6 if "fuite_echangeur_PAST01" in pannes else 3.6
        self._approcher(("PAST01", "P_cru"), 3.0 if production else 0.2, 0.3)
        self._approcher(("PAST01", "P_pasteurise"), p_past if production else 0.2, 0.3)
        # Règle de sécurité réelle : sous 72 °C, la vanne FDV renvoie le lait en arrière
        e[("PAST01", "FDV_position")] = "forward" if e[("PAST01", "TT_sortie")] >= 72.0 else "divert"

        # --- Vannes : la position suit la consigne, sauf si la vanne est bloquée ---
        for vanne in self.vannes:
            e[(vanne, "Position")] = e[(vanne, "Consigne")]
        if "vanne_bloquee_V12" in pannes:
            e[("V12", "Position")] = "fermee"
        if "vanne_V20_non_fermee" in pannes and ("V20", "Position") in e:
            e[("V20", "Position")] = "ouverte"
        if "ouverture_V13" in pannes and ("V13", "Position") in e:
            e[("V13", "Position")] = "ouverte"

        # --- Cuve T02 et conditionneuse : bilan matière ---
        if ("T02", "Lot") in e:
            e[("T02", "Lot")] = lot or ""
            q_in = e[("PAST01", "Debit")] if e[("PAST01", "FDV_position")] == "forward" else 0.0
            if production and e.get(("V13", "Position")) == "ouverte":
                q_in += DEBIT_BYPASS_V13
            niveau = e[("T02", "Niveau")]
            if e[("V12", "Position")] == "ouverte" and niveau > 5:
                # Régulation de niveau : la conditionneuse soutire plus quand la cuve est haute
                q_out = min(max(12000 + 3000 * (niveau - 40) / 10, 0.0), 15000.0)
            else:
                q_out = 0.0
            e[("COND01", "Etat")] = "marche" if q_out > 0 else "arret"
            e[("COND01", "Debit")] = q_out
            e[("COND01", "Lot")] = _lot_planifie(self.programme_conditionnement, self.seconde - 1,
                                                 "C", DUREE_LOT_CONDITIONNEMENT) or ""
            e[("T02", "Niveau")] = min(max(niveau + (q_in - q_out) / 3600 / self.capacite_T02 * 100,
                                           0.0), 100.0)

        # --- Cuves ---
        temp_t01 = 12.0 if "cuve_chaude_T01" in pannes else 4.0
        self._approcher(("T01", "Temperature"), temp_t01, 0.01)   # lent : une cuve a beaucoup d'inertie
        self._approcher(("T02", "Temperature"), 4.5, 0.01)

        # --- CIP + pompe P03 ---
        self._avancer_cip()
        nom_phase, _, temp_cip, cond_cip = PHASES_CIP[self.phase_cip]
        if nom_phase == "soude" and "cip_soude_froide" in pannes:
            temp_cip = 62.0
        e[("CIP01", "Phase")] = nom_phase
        self._approcher(("CIP01", "Temperature"), temp_cip, 0.15)
        self._approcher(("CIP01", "Conductivite"), cond_cip, 0.3)

        if nom_phase == "attente":
            e[("P03", "Etat")] = "arret"
            self._approcher(("P03", "Vibration"), 0.0, 0.5)
            self._approcher(("P03", "Courant"), 0.0, 0.5)
        else:
            e[("P03", "Etat")] = "marche"
            self._approcher(("P03", "Vibration"), 1.6, 0.3)
            self._approcher(("P03", "Courant"), 9.0, 0.3)

    def mesures(self):
        """Ce que les capteurs affichent : l'état réel + un petit bruit de mesure."""
        resultat = {}
        for cle, valeur in self.etat.items():
            if isinstance(valeur, (int, float)):
                bruit = self.reglages[cle].get("bruit", 0)
                mesure = valeur + random.gauss(0, bruit) if valeur != 0 else 0.0
                resultat[cle] = round(float(max(mesure, 0.0)), 2)
            else:
                resultat[cle] = valeur
        return resultat


def simuler_historique(config, secondes, pannes=None, programme=None, programme_conditionnement=None,
                       debut=0.0):
    """
    Fait tourner l'usine hors ligne et renvoie l'historique des mesures, au même format que
    celui relu dans InfluxDB : {"EQUIP.Capteur": [(horodatage_s, valeur), ...]}.
    pannes : fonction seconde -> ensemble des pannes actives (ou None).
    Utilisé par les tests du module d'exposition des lots.
    """
    usine = Usine(config, programme, programme_conditionnement)
    historique = {}
    for s in range(secondes):
        usine.pas(pannes(s) if pannes else set())
        for (equip, capteur), valeur in usine.mesures().items():
            historique.setdefault(f"{equip}.{capteur}", []).append((debut + s, valeur))
    return historique
