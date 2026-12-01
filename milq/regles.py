"""
Moteur de règles de la laiterie.

Il reçoit les mesures de l'usine et décide, pour chaque équipement :
    OK       -> tout est normal
    ALERTE   -> à surveiller (valeur hors plage normale, dérive)
    ANOMALIE -> problème réel à traiter (sécurité, qualité, panne)

Chaque alarme contient un message en français clair : c'est ce texte que
le chatbot utilisera pour répondre. Elle porte aussi un "code" stable, utilisé
pour l'historique des événements et l'ouverture d'un incident (module exposition). Le chatbot n'invente donc jamais un
diagnostic : il s'appuie sur ces règles.
"""

from exposition import evaluer_conditions

NIVEAUX = {"OK": 0, "ALERTE": 1, "ANOMALIE": 2}

# Seuils de référence
TEMP_PASTEURISATION_MIN = 72.0     # °C, pasteurisation HTST (72 °C / 15 s)
VIBRATION_ZONE_C = 2.8             # mm/s, ISO 10816-3 : à surveiller
VIBRATION_ZONE_D = 4.5             # mm/s, ISO 10816-3 : risque de dommage
TEMP_CUVE_MAX = 6.0                # °C, lait cru stocké à l'usine
TEMP_SOUDE_MIN = 70.0              # °C, phase soude du CIP
DELAI_CHAUFFE_SOUDE = 15           # s, temps laissé au CIP pour atteindre sa température
SURPRESSION_MIN = 6.9              # kPa (1 psi), régénération : lait pasteurisé > lait cru (FDA PMO)
TEMPS_MANOEUVRE_MAX = 20           # s, au-delà la vanne n'a pas atteint sa position
DUREE_TRANSITION = 120             # s après un démarrage ou un changement de mode

# Équipements de la ligne de production : leurs plages normales ne valent qu'en production stable
EQUIPEMENTS_LIGNE = {"PAST01", "P01", "P02", "V20"}

# Capteurs déjà traités par une règle spécifique (pas de règle "plage normale" en double)
CAPTEURS_SPECIFIQUES = {"TT_sortie", "Vibration", "Temperature"}


def _alarme(equipement, niveau, message, code):
    return {"equipement": equipement, "niveau": niveau, "message": message, "code": code}


def evaluer(config, mesures, secondes_dans_phase_cip=0):
    """
    config  : contenu de usine.yaml
    mesures : {(equipement, capteur): valeur}
    Renvoie la liste des alarmes actives.
    """
    alarmes = []
    m = mesures
    mode = m.get(("LIGNE", "Mode"), "production")
    production_stable = mode == "production" and (m.get(("LIGNE", "Duree_mode")) or 0) > DUREE_TRANSITION

    # --- Règle 1 : vannes (position réelle = position demandée) ---
    for equip in config["equipements"]:
        if (equip, "Consigne") in m and (equip, "Position") in m:
            consigne, position = m[(equip, "Consigne")], m[(equip, "Position")]
            if consigne != position:
                alarmes.append(_alarme(
                    equip, "ANOMALIE",
                    f"La vanne {equip} ne confirme pas sa position : consigne '{consigne}', "
                    f"position réelle '{position}'. Vérifier l'actionneur, l'air comprimé "
                    f"et le capteur de position.", "vanne_position"))

    # --- Règle 2 : pasteurisateur (en production stable : au démarrage, la dérivation est normale) ---
    temp = m.get(("PAST01", "TT_sortie"))
    if production_stable and temp is not None and temp < TEMP_PASTEURISATION_MIN:
        alarmes.append(_alarme(
            "PAST01", "ANOMALIE",
            f"Température de sortie {temp} °C, sous le minimum de pasteurisation "
            f"({TEMP_PASTEURISATION_MIN} °C). Le lait n'est pas pasteurisé correctement.",
            "sous_pasteurisation"))
    if production_stable and m.get(("PAST01", "FDV_position")) == "divert":
        alarmes.append(_alarme(
            "PAST01", "ANOMALIE",
            "La vanne de dérivation (FDV) est en position 'divert' : le lait est renvoyé "
            "en amont au lieu de partir vers les cuves.", "fdv_divert"))

    # --- Règle 3 : vibration des pompes en marche (ISO 10816-3) ---
    for equip in config["equipements"]:
        vib = m.get((equip, "Vibration"))
        if vib is None or m.get((equip, "Etat")) != "marche":
            continue
        if vib > VIBRATION_ZONE_D:
            alarmes.append(_alarme(
                equip, "ANOMALIE",
                f"Vibration {vib} mm/s, au-dessus de {VIBRATION_ZONE_D} mm/s (zone D ISO 10816-3). "
                f"Risque de dommage : vérifier une cavitation, l'alignement et les roulements.",
                "vibration_zone_D"))
        elif vib > VIBRATION_ZONE_C:
            alarmes.append(_alarme(
                equip, "ALERTE",
                f"Vibration {vib} mm/s, au-dessus de {VIBRATION_ZONE_C} mm/s (zone C ISO 10816-3). "
                f"À surveiller.", "vibration_zone_C"))

    # --- Règle 4 : température des cuves ---
    for equip in ("T01", "T02"):
        t = m.get((equip, "Temperature"))
        if t is not None and t > TEMP_CUVE_MAX:
            alarmes.append(_alarme(
                equip, "ALERTE",
                f"Température du lait {t} °C, au-dessus de {TEMP_CUVE_MAX} °C. "
                f"Vérifier le groupe froid et l'agitateur.", "temperature_cuve"))

    # --- Règle 5 : CIP, phase soude trop froide ---
    if (m.get(("CIP01", "Phase")) == "soude"
            and secondes_dans_phase_cip > DELAI_CHAUFFE_SOUDE
            and m.get(("CIP01", "Temperature"), 99) < TEMP_SOUDE_MIN):
        alarmes.append(_alarme(
            "CIP01", "ANOMALIE",
            f"Phase soude à {m[('CIP01', 'Temperature')]} °C, sous {TEMP_SOUDE_MIN} °C : "
            f"le nettoyage n'est pas efficace. Vérifier le chauffage du CIP.", "cip_soude_froide"))

    # --- Règle 6 : régénération, le lait pasteurisé doit rester en surpression sur le lait cru ---
    dp = m.get(("PAST01", "dP_regeneration"))
    if production_stable and dp is not None and dp < SURPRESSION_MIN:
        alarmes.append(_alarme(
            "PAST01", "ANOMALIE",
            f"Surpression de régénération {dp} kPa, sous le minimum de {SURPRESSION_MIN} kPa : le lait "
            f"pasteurisé n'est plus à plus haute pression que le lait cru. En cas de fuite à travers une "
            f"plaque, du lait cru pourrait contaminer le lait pasteurisé.", "surpression_regeneration"))

    # --- Règle 7 : vanne V20, une manœuvre qui n'atteint pas sa position (vanne bloquée) ---
    if mode in ("production", "cip"):
        for capteur, sens in (("Temps_ouverture", "ouverture"), ("Temps_fermeture", "fermeture")):
            t = m.get(("V20", capteur))
            if t is not None and t >= TEMPS_MANOEUVRE_MAX:
                alarmes.append(_alarme(
                    "V20", "ANOMALIE",
                    f"La vanne V20 n'a pas atteint sa position lors de la dernière {sens} (plus de "
                    f"{TEMPS_MANOEUVRE_MAX} s) : position {m.get(('V20', 'Position'))} %, commande "
                    f"{m.get(('V20', 'Commande'))} %. La vanne ne suit plus sa commande.",
                    f"vanne_manoeuvre:{capteur}"))

    # --- Règle 8 : toute autre valeur hors de sa plage normale (usine.yaml) ---
    #     En nettoyage CIP, à l'arrêt ou pendant une transition, la ligne n'est pas à son point de production.
    for equip, infos in config["equipements"].items():
        if equip in EQUIPEMENTS_LIGNE and not production_stable:
            continue
        for capteur, reglage in infos["capteurs"].items():
            if capteur in CAPTEURS_SPECIFIQUES or "min" not in reglage:
                continue
            v = m.get((equip, capteur))
            if v is None:
                continue
            if not (reglage["min"] <= v <= reglage["max"]):
                alarmes.append(_alarme(
                    equip, "ALERTE",
                    f"{capteur} = {v} {reglage.get('unite', '')}, hors de la plage normale "
                    f"({reglage['min']} – {reglage['max']} {reglage.get('unite', '')}).", f"hors_plage:{capteur}"))

    # --- Règle 9 : voie de transfert ouverte vers le produit (topologie de usine.yaml) ---
    # Exemple : pression côté lait cru > côté pasteurisé dans la régénération, vanne CIP/produit
    # ouverte pendant un nettoyage, by-pass ouvert. Une seule mesure manquante = pas d'alarme ici
    # (le module d'exposition traite alors la voie comme "indéterminée").
    valeurs = {f"{e}.{c}": v for (e, c), v in m.items()}
    for liaison in config.get("topologie", {}).get("liaisons", []):
        if evaluer_conditions(liaison["conditions"], valeurs) is True:
            alarmes.append(_alarme(
                liaison["equipement"], "ANOMALIE",
                f"Voie de contamination possible ouverte : {liaison['danger']} "
                f"({' ; '.join(liaison['conditions'])}). Ce n'est pas la preuve d'une contamination : "
                f"ouvrir un incident pour identifier les lots potentiellement exposés.",
                f"liaison:{liaison['id']}"))

    return alarmes


def statut_equipement(equipement, alarmes):
    """Le statut d'un équipement = le niveau de sa pire alarme."""
    niveau = "OK"
    for a in alarmes:
        if a["equipement"] == equipement and NIVEAUX[a["niveau"]] > NIVEAUX[niveau]:
            niveau = a["niveau"]
    return niveau
