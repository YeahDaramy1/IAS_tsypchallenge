"""
Évaluation de l'exposition des lots après un incident de procédé.

Question traitée : « Après cet incident, quels lots ont pu recevoir du produit
exposé, et quel volume ? »

Méthode DÉTERMINISTE, fondée sur le procédé (pas de classifieur) :
  1. TOPOLOGIE : graphe orienté de l'usine (usine.yaml, section "topologie") :
     circuits lait cru, lait pasteurisé et CIP, sens de l'écoulement, conditions
     de passage (vannes, pompes) et débitmètre de chaque conduite.
  2. VOIE PHYSIQUE : une anomalie n'est pas une contamination. Pour chaque seconde
     de l'intervalle d'exposition, on vérifie que la voie de transfert décrite dans
     la topologie ("liaisons") était physiquement ouverte (position de vanne, pompe
     en marche, phase CIP active, sens du différentiel de pression...).
     Résultat par seconde : ouverte / fermée / indéterminée (mesure manquante).
  3. VOLUME : V = ∫ Q(t) dt du débit MESURÉ au point d'entrée, uniquement pendant
     que la voie est ouverte et que le produit s'écoule.
  4. TRANSPORT : écoulement piston dans les conduites (le produit avance quand le
     débit mesuré le fait avancer : un arrêt de ligne retarde l'arrivée), mélange
     parfait dans les cuves (bilan matière avec le niveau mesuré).
  5. ATTRIBUTION : un lot n'est concerné que si du produit exposé arrive réellement
     au point où il est enregistré pendant sa fenêtre. Le seul recouvrement des
     horaires ne suffit jamais.

Statuts : « potentiellement exposé », « à vérifier », « aucune exposition identifiée ».
Le module ne déclare JAMAIS un lot contaminé ou conforme : seules des analyses et
la décision du responsable qualité le peuvent.

Les capteurs physico-chimiques (débit, pression, position) établissent une voie
de transfert possible ; ils n'établissent pas la sécurité microbiologique.
"""
import math
import re
from datetime import datetime, timezone
from functools import lru_cache

import numpy as np

POTENTIELLEMENT_EXPOSE = "potentiellement exposé"
A_VERIFIER = "à vérifier"
AUCUNE_EXPOSITION = "aucune exposition identifiée"

TYPES_INCIDENT = {
    "fuite_echangeur": "Fuite interne d'échangeur entre lait cru et lait pasteurisé",
    "defaillance_vanne_cip": "Défaillance d'une vanne produit / CIP",
    "vanne_non_fermee": "Vanne qui ne se ferme pas",
    "connexion_non_prevue": "Connexion non prévue entre circuits",
    "autre": "Autre défaut (vanne bloquée, capteur, équipement)",
}

AVERTISSEMENT = (
    "Évaluation d'exposition fondée sur la topologie et les mesures du procédé. Elle ne "
    "permet de conclure ni qu'un lot est contaminé, ni qu'il est conforme : les capteurs "
    "physico-chimiques n'établissent pas la sécurité microbiologique. La libération ou le "
    "blocage d'un lot relève d'analyses de laboratoire et du responsable qualité."
)

HYPOTHESES = [
    "Écoulement piston dans les conduites : le produit avance du volume mesuré par le "
    "débitmètre associé à la conduite (volume interne de conduite déclaré dans usine.yaml).",
    "Mélange parfait et instantané dans les cuves ; le volume de la cuve est lu sur son "
    "niveau (capacité × niveau), jamais en dessous du talon déclaré.",
    "Tout le produit qui traverse le point d'entrée pendant que la voie est ouverte est "
    "compté comme exposé : la quantité de fluide étranger transférée n'est pas mesurable "
    "et n'est pas estimée.",
    "Un produit immobile au point d'entrée pendant que la voie est ouverte (ligne à "
    "l'arrêt) est compté comme « à vérifier », dans la limite du volume retenu déclaré.",
    "Chaque litre exposé n'est compté qu'une fois (plafonné au débit traversant chaque "
    "point) : les volumes des lots ne se recouvrent pas, sauf la colonne « présent en cuve » "
    "qui décrit un mélange et n'est pas additionnée.",
]

PARAMETRES_DEFAUT = {
    "tolerance_donnees_s": 5,
    "seuil_volume_L": 1.0,
    "horizon_aval_s": 7200,
    "tolerance_bilan_L": 60,
    "tolerance_bilan_relative": 0.005,
    "pas_s": 1,
}


# ---------------------------------------------------------------------------
# Conditions ("V21.Position != fermee", "PAST01.P_cru - PAST01.P_pasteurise > 0 ± 0.05")
# ---------------------------------------------------------------------------
_RE_CONDITION = re.compile(
    r"^\s*(\w+\.\w+)(?:\s*-\s*(\w+\.\w+))?\s*(==|!=|>=|<=|>|<)\s*([^\s±]+)(?:\s*±\s*([\d.]+))?\s*$")


@lru_cache(maxsize=None)
def analyser_condition(texte):
    m = _RE_CONDITION.match(texte)
    if not m:
        raise ValueError(f"Condition illisible : {texte!r}")
    a, b, op, valeur, incertitude = m.groups()
    return {"a": a, "b": b, "op": op, "valeur": valeur, "incertitude": float(incertitude or 0)}


def capteurs_condition(texte):
    c = analyser_condition(texte)
    return [x for x in (c["a"], c["b"]) if x]


def _nombre(x):
    if isinstance(x, bool) or x is None:
        return None
    try:
        v = float(x)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(v) else v


def evaluer_condition(texte, valeurs):
    """
    Évalue une condition sur un instantané {"EQUIP.Capteur": valeur}.
    Renvoie True, False ou None (indéterminé : mesure manquante, ou écart dans
    l'incertitude de mesure).
    """
    c = analyser_condition(texte)
    va = valeurs.get(c["a"])
    if va is None:
        return None
    if c["b"]:
        vb = valeurs.get(c["b"])
        na, nb = _nombre(va), _nombre(vb)
        if na is None or nb is None:
            return None
        va = na - nb
    op, cible, u = c["op"], c["valeur"], c["incertitude"]
    nv, nc = _nombre(va), _nombre(cible)
    if op in ("==", "!="):
        egal = (abs(nv - nc) <= u) if (nv is not None and nc is not None) else (str(va) == cible)
        return egal if op == "==" else not egal
    if nv is None or nc is None:
        return None
    if op in (">", ">="):
        if nv > nc + u or (op == ">=" and u == 0 and nv == nc):
            return True
        if nv < nc - u or (op == ">" and u == 0 and nv == nc):
            return False
        return None
    if nv < nc - u or (op == "<=" and u == 0 and nv == nc):
        return True
    if nv > nc + u or (op == "<" and u == 0 and nv == nc):
        return False
    return None


def evaluer_conditions(conditions, valeurs):
    """Toutes les conditions : False si une est fausse, None si une est inconnue, sinon True."""
    resultats = [evaluer_condition(c, valeurs) for c in conditions]
    if any(r is False for r in resultats):
        return False
    if any(r is None for r in resultats):
        return None
    return True


# ---------------------------------------------------------------------------
# Topologie
# ---------------------------------------------------------------------------
class Topologie:
    def __init__(self, topo):
        if isinstance(topo, Topologie):
            topo = topo.brut
        self.brut = topo or {}
        self.noeuds = dict(self.brut.get("noeuds") or {})
        self.aretes = [dict(a, index=i) for i, a in enumerate(self.brut.get("aretes") or [])]
        self.liaisons = list(self.brut.get("liaisons") or [])
        self.lots = list(self.brut.get("lots") or [])
        self.debit_nul = float(self.brut.get("debit_nul_Lh", 100))
        self.sortantes = {n: [] for n in self.noeuds}
        self.entrantes = {n: [] for n in self.noeuds}
        for a in self.aretes:
            self.sortantes.setdefault(a["de"], []).append(a)
            self.entrantes.setdefault(a["vers"], []).append(a)

    def problemes(self):
        """Incohérences de la topologie (noeud inconnu, condition illisible...)."""
        p = []
        for a in self.aretes:
            for cote in ("de", "vers"):
                if a[cote] not in self.noeuds:
                    p.append(f"Arête {a['de']} → {a['vers']} : noeud inconnu {a[cote]}.")
            for c in a.get("conditions") or []:
                try:
                    analyser_condition(c)
                except ValueError as e:
                    p.append(str(e))
        for l in self.liaisons:
            if l.get("vers") not in self.noeuds:
                p.append(f"Liaison {l.get('id')} : point d'entrée inconnu {l.get('vers')}.")
        for spec in self.lots:
            if spec.get("point") not in self.noeuds:
                p.append(f"Lots {spec.get('capteur')} : point inconnu {spec.get('point')}.")
        return p

    def equipements(self):
        noms = set(self.noeuds)
        noms.update(n["equipement"] for n in self.noeuds.values() if n.get("equipement"))
        return noms

    def liaisons_de(self, equipement, type_incident=None):
        """Voies de transfert associées à un équipement (filtrées par type si possible)."""
        noeuds_eq = {n for n, d in self.noeuds.items() if n == equipement or d.get("equipement") == equipement}
        candidates = [l for l in self.liaisons
                      if l.get("equipement") == equipement or l.get("de") in noeuds_eq
                      or l.get("vers") in noeuds_eq]
        if type_incident and type_incident != "autre":
            filtrees = [l for l in candidates if type_incident in (l.get("types") or [])]
            if filtrees:
                return filtrees, True
        return candidates, not type_incident or type_incident == "autre" or not candidates

    def aval(self, departs):
        """
        Sous-graphe en aval des points de départ, sans les retours en arrière (cycles).
        Renvoie (ordre topologique des noeuds, arêtes conservées).
        """
        etat, ordre, gardees = {}, [], []

        def visiter(n):
            etat[n] = "en_cours"
            for a in self.sortantes.get(n, []):
                v = a["vers"]
                if etat.get(v) == "en_cours":
                    continue                    # retour en arrière (ex. FDV → T01) : ignoré
                gardees.append(a)
                if v not in etat:
                    visiter(v)
            etat[n] = "fini"
            ordre.append(n)

        for d in departs:
            if d not in etat:
                visiter(d)
        ordre.reverse()
        return ordre, gardees

    def chemin(self, de, vers, aretes=None):
        """Plus court chemin (liste de noeuds) de `de` à `vers`, ou None."""
        aretes = aretes if aretes is not None else self.aretes
        suivants = {}
        for a in aretes:
            suivants.setdefault(a["de"], []).append(a["vers"])
        precedent, file = {de: None}, [de]
        while file:
            n = file.pop(0)
            if n == vers:
                break
            for v in suivants.get(n, []):
                if v not in precedent:
                    precedent[v] = n
                    file.append(v)
        if vers not in precedent:
            return None
        chemin, n = [], vers
        while n is not None:
            chemin.append(n)
            n = precedent[n]
        return chemin[::-1]


# ---------------------------------------------------------------------------
# Mesures ré-échantillonnées sur une grille régulière (1 s)
# ---------------------------------------------------------------------------
class Grille:
    """Valeur d'un capteur à chaque pas : dernière mesure si elle a moins de `tolerance` s."""

    def __init__(self, t0, t1, pas, mesures, tolerance):
        self.t = np.arange(t0, t1, pas, dtype=float)
        self.pas = pas
        self.mesures = mesures
        self.tolerance = tolerance
        self._brut, self._num, self._cond = {}, {}, {}

    def brut(self, capteur):
        if capteur not in self._brut:
            points = sorted(self.mesures.get(capteur) or [], key=lambda p: p[0])
            valeurs = np.full(len(self.t), None, dtype=object)
            if points:
                temps = np.array([p[0] for p in points], dtype=float)
                idx = np.searchsorted(temps, self.t, side="right") - 1
                ok = (idx >= 0) & (self.t - temps[np.clip(idx, 0, None)] <= self.tolerance)
                for k in np.nonzero(ok)[0]:
                    valeurs[k] = points[idx[k]][1]
            self._brut[capteur] = valeurs
        return self._brut[capteur]

    def numerique(self, capteur):
        if capteur not in self._num:
            self._num[capteur] = np.array([_nombre(v) if v is not None else None for v in self.brut(capteur)],
                                          dtype=float)
        return self._num[capteur]

    def manquant(self, capteur):
        return np.array([v is None for v in self.brut(capteur)])

    def condition(self, texte):
        """Tableau 1 (vraie) / 0 (fausse) / nan (indéterminée)."""
        if texte not in self._cond:
            capteurs = capteurs_condition(texte)
            series = [self.brut(c) for c in capteurs]
            r = np.empty(len(self.t))
            for k in range(len(self.t)):
                res = evaluer_condition(texte, {c: s[k] for c, s in zip(capteurs, series)})
                r[k] = np.nan if res is None else float(res)
            self._cond[texte] = r
        return self._cond[texte]

    def conditions(self, textes):
        if not textes:
            return np.ones(len(self.t))
        pile = np.vstack([self.condition(c) for c in textes])
        fausse = (pile == 0).any(axis=0)
        inconnue = np.isnan(pile).any(axis=0)
        return np.where(fausse, 0.0, np.where(inconnue, np.nan, 1.0))


def iso(t):
    if t is None:
        return None
    return datetime.fromtimestamp(float(t), tz=timezone.utc).astimezone().isoformat(timespec="seconds")


def _duree(s):
    s = int(round(s))
    if s >= 3600:
        return f"{s // 3600} h {s % 3600 // 60:02d} min"
    return f"{s // 60} min {s % 60:02d} s" if s >= 60 else f"{s} s"


def _intervalle(t0, t1):
    return {"debut": iso(t0), "fin": iso(t1), "debut_s": t0, "fin_s": t1,
            "duree_s": round(t1 - t0, 1), "duree": _duree(t1 - t0)}


# ---------------------------------------------------------------------------
# Historique des lots, chronologie d'un incident
# ---------------------------------------------------------------------------
def lots_depuis_mesures(process_topology, process_measurements, tolerance_s=5):
    """
    Reconstitue l'historique des lots à partir des capteurs de lot déclarés dans la
    topologie (ex. T02.Lot) : une suite de valeurs identiques non vides = un lot.
    """
    topo = Topologie(process_topology)
    lots = []
    for spec in topo.lots:
        points = sorted(process_measurements.get(spec["capteur"]) or [], key=lambda p: p[0])
        if not points:
            continue
        t_debut_donnees, t_fin_donnees = points[0][0], points[-1][0]
        courant = None
        for t, v in points:
            v = (v or "").strip() if isinstance(v, str) else v
            if courant and v == courant["id"] and t - courant["_dernier"] <= tolerance_s:
                courant["_dernier"] = t
                continue
            if courant and v == courant["id"]:
                # même lot après un trou de données : on garde un seul lot, en le signalant
                courant["trous_de_donnees"] = True
                courant["_dernier"] = t
                continue
            if courant:
                lots.append(courant)
                courant = None
            if v:
                courant = {"id": v, "capteur": spec["capteur"], "point": spec["point"],
                           "type": spec.get("type", "lot"), "debut": t, "_dernier": t,
                           "debut_connu": t - t_debut_donnees > tolerance_s, "trous_de_donnees": False}
        if courant:
            lots.append(courant)
        for lot in lots:
            if lot["capteur"] == spec["capteur"] and "fin" not in lot:
                lot["fin"] = lot.pop("_dernier") + 1
                lot["fin_connue"] = t_fin_donnees - (lot["fin"] - 1) > tolerance_s
    return lots


def estimer_chronologie(process_topology, process_measurements, liaison_id, detection,
                        tolerance_s=5):
    """
    Estime, à partir des mesures, quand la voie de transfert s'est ouverte et refermée
    autour de l'instant de détection.
      debut_estime      : début de la dernière période continue où la voie était ouverte ;
      debut_au_plus_tot : plus tôt si la voie était indéterminée juste avant (mesures
                          manquantes), ou début des données si elle était déjà ouverte ;
      isolation         : première fermeture de la voie après la détection (None sinon).
    """
    topo = Topologie(process_topology)
    liaison = next((l for l in topo.liaisons if l.get("id") == liaison_id), None)
    if liaison is None:
        raise ValueError(f"Liaison inconnue : {liaison_id}")
    temps = [p[0] for c in liaison["conditions"] for cap in capteurs_condition(c)
             for p in process_measurements.get(cap) or []]
    if not temps:
        return {"debut_estime": detection, "debut_au_plus_tot": detection, "isolation": None,
                "remarques": ["Aucune mesure des conditions de la voie : début non estimable."]}
    g = Grille(min(temps), max(temps) + 1, 1, process_measurements, tolerance_s)
    P = g.conditions(liaison["conditions"])
    k_det = int(np.clip(np.searchsorted(g.t, detection), 0, len(g.t) - 1))
    remarques = []
    k = k_det
    while k > 0 and P[k - 1] == 1:
        k -= 1
    debut_estime = g.t[k] if P[k_det] == 1 or k < k_det else detection
    k2 = k
    while k2 > 0 and np.isnan(P[k2 - 1]):
        k2 -= 1
    debut_tot = g.t[k2]
    if k2 == 0 and (P[0] != 0):
        remarques.append("La voie était déjà ouverte ou indéterminée au début des données "
                         "disponibles : le début réel peut être antérieur.")
    if k2 < k:
        remarques.append(f"Voie indéterminée avant le {iso(debut_estime)} (mesure manquante ou "
                         f"écart dans l'incertitude de mesure) : début au plus tôt reculé au {iso(debut_tot)}.")
    isolation = None
    for j in range(k_det, len(g.t)):
        if P[j] == 0:
            isolation = float(g.t[j])
            break
    return {"debut_estime": float(debut_estime), "debut_au_plus_tot": float(debut_tot),
            "isolation": isolation, "remarques": remarques}


# ---------------------------------------------------------------------------
# Propagation du produit exposé dans le graphe
# ---------------------------------------------------------------------------
def _debit_arete(g, topo, a):
    """Débit (L/h) d'une conduite : 0 si une condition est fausse, nan si inconnu."""
    cond = g.conditions(a.get("conditions") or [])
    if a.get("debit"):
        q = g.numerique(a["debit"]).copy()
        q[q < topo.debit_nul] = 0.0
    else:
        q = np.full(len(g.t), np.nan)
    return np.where(q == 0, 0.0, np.where(cond == 0, 0.0, np.where(np.isnan(cond), np.nan, q)))


def _somme(series, n):
    if not series:
        return np.zeros(n)
    return np.sum(np.vstack(series), axis=0)          # nan si une composante est inconnue


def _transporter(volumes, debit, volume_L, pas):
    """
    Écoulement piston : chaque volume entré au pas i sort au pas j où le volume écoulé
    depuis i atteint le volume de la conduite. Renvoie (arrivées, sortie_inconnue_des, reste).
      sortie_inconnue_des : premier pas à partir duquel l'arrivée est inconnue (débit manquant)
      reste : volume encore dans la conduite à la fin de l'horizon
    """
    n = len(volumes)
    arrivees = np.zeros(n)
    manque = np.isnan(debit)
    q = np.where(manque, 0.0, debit) / 3600.0 * pas
    W = np.concatenate([[0.0], np.cumsum(q)])
    M = np.concatenate([[0], np.cumsum(manque)])
    idx = np.nonzero(volumes > 0)[0]
    inconnu_des, reste = None, 0.0
    if len(idx):
        cible = W[idx + 1] + volume_L
        j = np.maximum(np.searchsorted(W, cible - 1e-9, side="left") - 1, idx)
        arrive = cible <= W[-1] + 1e-9
        j = np.minimum(j, n - 1)
        sans_trou = (M[j + 1] - M[idx]) == 0
        ok = arrive & sans_trou
        np.add.at(arrivees, j[ok], volumes[idx[ok]])
        perdus = ~sans_trou
        if perdus.any():
            inconnu_des = int(idx[perdus].min())
        reste = float(volumes[idx[~arrive & sans_trou]].sum())
    return arrivees, inconnu_des, reste


def _delai_drapeaux(drapeaux, debit, volume_L, pas):
    """Propage un drapeau « exposition non quantifiable » le long d'une conduite."""
    n = len(drapeaux)
    sortie = np.zeros(n, dtype=bool)
    idx = np.nonzero(drapeaux)[0]
    if not len(idx):
        return sortie
    marque = np.zeros(n)
    marque[idx] = 1.0
    arr, inconnu_des, _ = _transporter(marque, debit, volume_L, pas)
    sortie |= arr > 0
    if inconnu_des is not None:
        sortie[inconnu_des:] = True
    return sortie


def _propager(topo, g, debits, injections, params, notes):
    """
    injections : {noeud: {"conf": L/pas, "indet": L/pas, "nq": bool/pas}}
    Renvoie les arrivées de produit exposé à chaque noeud, l'inventaire des cuves
    et le devenir des volumes.
    """
    n, pas = len(g.t), g.pas
    ordre, gardees = topo.aval(list(injections))
    ids_gardees = {a["index"] for a in gardees}
    entrant = {x: {"conf": np.zeros(n), "indet": np.zeros(n), "nq": np.zeros(n, dtype=bool)} for x in ordre}
    for x, inj in injections.items():
        for k in ("conf", "indet"):
            entrant[x][k] = entrant[x][k] + inj[k]
        entrant[x]["nq"] = entrant[x]["nq"] | inj["nq"]
    inventaire, devenir = {}, {"terminaux": {}, "en_conduite_L": 0.0, "non_localise_L": 0.0,
                                "en_cuve_L": {}}
    transporte = {}

    for x in ordre:
        E = entrant[x]
        sorties = [a for a in topo.sortantes.get(x, []) if a["index"] in ids_gardees]
        q_sorties = [debits[a["index"]] for a in topo.sortantes.get(x, [])]
        q_tot = _somme(q_sorties, n) if q_sorties else np.zeros(n)
        noeud = topo.noeuds.get(x, {})

        if noeud.get("type") == "cuve":
            sortie, inv = _melanger(g, noeud, x, E, q_tot, pas, notes)
            inventaire[x] = inv
            devenir["en_cuve_L"][x] = round(float(inv["conf"][-1] + inv["indet"][-1]), 1) if n else 0.0
        else:
            # Plafond : le volume exposé qui sort d'un point ne dépasse pas le volume qui le
            # traverse (un litre n'est exposé qu'une fois). L'excédent dû à la discrétisation
            # (arrivées groupées sur un même pas) est reporté au pas suivant : rien n'est perdu.
            if q_sorties:
                debit_vol = np.where(np.isnan(q_tot), np.inf, q_tot / 3600.0 * pas)
                conf, indet = _plafonner(E["conf"], E["indet"], debit_vol)
                devenir["en_conduite_L"] += float(E["conf"].sum() - conf.sum() + E["indet"].sum() - indet.sum())
            else:
                conf, indet = E["conf"], E["indet"]
            sortie = {"conf": conf, "indet": indet, "nq": E["nq"].copy()}

        if not sorties:
            devenir["terminaux"][x] = round(float(sortie["conf"].sum() + sortie["indet"].sum()), 1)
            continue

        connu = ~np.isnan(q_tot) & (q_tot > 0)
        bloque = ((sortie["conf"] + sortie["indet"]) > 0) & ~connu
        if bloque.any():
            # produit exposé arrivé à un noeud dont la sortie est inconnue ou arrêtée
            devenir["non_localise_L"] += float((sortie["conf"] + sortie["indet"])[bloque].sum())
            sortie["nq"] = sortie["nq"] | bloque
            notes.add(f"Débit de sortie inconnu ou nul en {x} alors que du produit exposé y arrivait.")
        for a in sorties:
            qa = debits[a["index"]]
            frac = np.where(connu, np.nan_to_num(qa) / np.where(connu, q_tot, 1), 0.0)
            for canal in ("conf", "indet"):
                v = sortie[canal] * frac
                arr, inconnu_des, reste = _transporter(v, qa, float(a.get("volume_L", 0)), pas)
                entrant[a["vers"]][canal] = entrant[a["vers"]][canal] + arr
                devenir["en_conduite_L"] += reste
                transporte[a["index"]] = transporte.get(a["index"], 0.0) + float(arr.sum())
                if inconnu_des is not None:
                    entrant[a["vers"]]["nq"][inconnu_des:] = True
                    notes.add(f"Débit manquant sur {a['de']} → {a['vers']} : arrivée du produit exposé inconnue.")
                    devenir["non_localise_L"] += float(v[inconnu_des:].sum() - arr[inconnu_des:].sum())
            peut_passer = np.isnan(qa) | (qa > 0) | ~connu
            entrant[a["vers"]]["nq"] |= _delai_drapeaux(sortie["nq"] & peut_passer, qa,
                                                        float(a.get("volume_L", 0)), pas)
    devenir["en_conduite_L"] = round(devenir["en_conduite_L"], 1)
    devenir["non_localise_L"] = round(max(devenir["non_localise_L"], 0.0), 1)
    return {"entrant": entrant, "inventaire": inventaire, "devenir": devenir,
            "transporte": transporte, "ordre": ordre, "gardees": gardees}


def _plafonner(conf, indet, capacite):
    sc, si = np.zeros(len(conf)), np.zeros(len(conf))
    rc = ri = 0.0
    for k in range(len(conf)):
        rc += conf[k]
        ri += indet[k]
        if rc == 0 and ri == 0:
            continue
        sc[k] = min(rc, capacite[k])
        si[k] = min(ri, max(capacite[k] - sc[k], 0.0))
        rc -= sc[k]
        ri -= si[k]
    return sc, si


def _melanger(g, noeud, nom, E, q_out, pas, notes):
    """Cuve à mélange parfait : la sortie emporte la fraction exposée du contenu."""
    n = len(g.t)
    cap = float(noeud.get("capacite_L") or 0)
    talon = float(noeud.get("talon_L") or 0)
    if noeud.get("niveau") and cap > 0:
        V = g.numerique(noeud["niveau"]) / 100.0 * cap
    else:
        V = np.full(n, np.nan)
        notes.add(f"Volume de {nom} inconnu (capacité ou capteur de niveau non déclaré) : "
                  f"mélange non calculable.")
    V = np.where(np.isnan(V), np.nan, np.maximum(V, talon))
    sortie = {"conf": np.zeros(n), "indet": np.zeros(n), "nq": np.zeros(n, dtype=bool)}
    inv = {"conf": np.zeros(n), "indet": np.zeros(n), "nq": np.zeros(n, dtype=bool)}
    ic = ii = 0.0
    nq = False
    signale = False
    for k in range(n):
        ic += E["conf"][k]
        ii += E["indet"][k]
        nq = nq or bool(E["nq"][k])
        if np.isnan(V[k]) or np.isnan(q_out[k]):
            if ic > 0 or ii > 0 or nq:
                sortie["nq"][k] = True
                if not signale:
                    notes.add(f"Niveau ou débit de sortie de {nom} manquant : la part exposée "
                              f"du produit soutiré n'est pas calculable pendant ces périodes.")
                    signale = True
        else:
            f = min(1.0, q_out[k] / 3600.0 * pas / V[k]) if V[k] > 0 else 1.0
            oc, oi = ic * f, ii * f
            ic -= oc
            ii -= oi
            sortie["conf"][k], sortie["indet"][k] = oc, oi
            sortie["nq"][k] = nq and q_out[k] > 0
        inv["conf"][k], inv["indet"][k], inv["nq"][k] = ic, ii, nq
    return sortie, inv


def _injections(topo, g, liaisons, fenetre, debits, params, notes):
    """Volume exposé au point d'entrée de chaque voie, pas par pas."""
    n = len(g.t)
    dedans = (g.t >= fenetre[0]) & (g.t <= fenetre[1])
    injections, etats = {}, {}
    for l in liaisons:
        x = l["vers"]
        P = np.where(dedans, g.conditions(l["conditions"]), 0.0)
        q_sorties = [debits[a["index"]] for a in topo.sortantes.get(x, [])]
        Q = _somme(q_sorties, n)
        vol = Q / 3600.0 * g.pas
        connu = ~np.isnan(Q)
        ouverte, inconnue = P == 1, np.isnan(P)
        conf = np.where(ouverte & connu, vol, 0.0)
        indet = np.where(inconnue & connu, vol, 0.0)
        nq = (ouverte | inconnue) & ~connu
        stagnant = (ouverte | inconnue) & connu & (Q == 0)

        # Produit immobile au point d'entrée pendant que la voie est ouverte : à la reprise,
        # les premiers litres (volume retenu déclaré) sont comptés « à vérifier ».
        retenu = topo.noeuds.get(x, {}).get("volume_retenu_L")
        en_attente, restant = False, 0.0
        for k in range(n):
            if stagnant[k]:
                en_attente = True
                continue
            if en_attente and connu[k] and Q[k] > 0:
                if retenu is None:
                    nq[k] = True
                    notes.add(f"Produit immobile en {x} pendant que la voie était ouverte ; volume "
                              f"retenu non déclaré : volume chassé à la reprise non calculable.")
                    en_attente = False
                    continue
                restant, en_attente = float(retenu), False
            if restant > 0 and connu[k] and Q[k] > 0:
                chasse = min(restant, vol[k])
                indet[k] = max(indet[k], chasse - conf[k])
                restant -= chasse

        inj = injections.setdefault(x, {"conf": np.zeros(n), "indet": np.zeros(n),
                                        "nq": np.zeros(n, dtype=bool)})
        inj["conf"] = np.maximum(inj["conf"], conf)            # deux voies au même point :
        inj["indet"] = np.maximum(inj["indet"], indet)         # le même litre n'est compté qu'une fois
        inj["nq"] = inj["nq"] | nq
        etats[l["id"]] = {"P": P, "Q": Q, "stagnant": stagnant, "dedans": dedans}
    for inj in injections.values():
        inj["indet"] = np.maximum(inj["indet"] - inj["conf"], 0.0)
    return injections, etats


# ---------------------------------------------------------------------------
# Fonction principale
# ---------------------------------------------------------------------------
def normaliser_incident(incident):
    inc = dict(incident)
    if not inc.get("equipement"):
        raise ValueError("L'incident doit indiquer un équipement.")
    inc.setdefault("type", "autre")
    if inc["type"] not in TYPES_INCIDENT:
        raise ValueError(f"Type d'incident inconnu : {inc['type']}. Types : {', '.join(TYPES_INCIDENT)}")
    if inc.get("debut_estime") is None:
        if inc.get("detection") is None:
            raise ValueError("Indiquer au moins le début estimé ou l'heure de détection.")
        inc["debut_estime"] = inc["detection"]
        inc["_debut_par_defaut"] = True
    if inc.get("debut_au_plus_tot") is None:
        inc["debut_au_plus_tot"] = inc["debut_estime"]
    ordre = [("debut_au_plus_tot", inc["debut_au_plus_tot"]), ("debut_estime", inc["debut_estime"]),
             ("detection", inc.get("detection")), ("isolation", inc.get("isolation"))]
    connus = [(k, v) for k, v in ordre if v is not None]
    for (k1, v1), (k2, v2) in zip(connus, connus[1:]):
        if v1 > v2:
            raise ValueError(f"Chronologie incohérente : {k1} est postérieur à {k2}.")
    return inc


def estimate_affected_batches(incident, process_topology, batch_history, process_measurements,
                              parametres=None):
    """
    Évalue l'exposition de chaque lot après un incident.

    incident : {"type", "equipement", "debut_estime", "debut_au_plus_tot" (facultatif),
                "detection", "isolation" (None = non isolé)} — horodatages en secondes (epoch)
    process_topology : section "topologie" de usine.yaml (dict) ou Topologie
    batch_history : liste de lots {"id", "point", "debut", "fin", "type"} (voir lots_depuis_mesures)
    process_measurements : {"EQUIP.Capteur": [(horodatage_s, valeur), ...]} (InfluxDB ou simulateur)
    """
    p = dict(PARAMETRES_DEFAUT, **(parametres or {}))
    inc = normaliser_incident(incident)
    topo = Topologie(process_topology)
    seuil = float(p["seuil_volume_L"])
    hypotheses = list(HYPOTHESES)
    manquants_globaux, incertitudes = [], []
    if inc.get("_debut_par_defaut"):
        incertitudes.append("Début de l'incident non estimé : l'heure de détection est utilisée, "
                            "l'exposition réelle peut avoir commencé plus tôt.")

    resultat = {
        "incident": {k: v for k, v in inc.items() if not k.startswith("_")},
        "chronologie": {
            "debut_au_plus_tot": iso(inc["debut_au_plus_tot"]), "debut_estime": iso(inc["debut_estime"]),
            "detection": iso(inc.get("detection")), "isolation": iso(inc.get("isolation")),
        },
        "avertissement": AVERTISSEMENT,
        "methode": "Traçage déterministe sur la topologie du procédé (pas de modèle appris).",
        "hypotheses": hypotheses,
    }

    tous_temps = [pt[0] for serie in process_measurements.values() for pt in serie[-1:]]
    fin_donnees = max(tous_temps) + 1 if tous_temps else None
    debut_donnees = min((serie[0][0] for serie in process_measurements.values() if serie), default=None)

    def tous_les_lots(statut, explication, manquants=None, incert=None):
        return [_lot_sans_calcul(b, statut, explication, inc, manquants or [], incert or [])
                for b in batch_history]

    # 1) L'équipement est-il décrit ? Existe-t-il une voie de transfert ?
    if inc["equipement"] not in topo.equipements():
        msg = (f"L'équipement {inc['equipement']} n'est pas décrit dans la topologie du procédé : "
               f"impossible d'établir ou d'exclure une voie de transfert vers le produit.")
        resultat.update(liaisons=[], lots=tous_les_lots(A_VERIFIER, msg, [f"Topologie de {inc['equipement']}"]),
                        informations_manquantes=[f"Description de {inc['equipement']} dans usine.yaml "
                                                 f"(noeud, conduites, voie de transfert)."],
                        incertitudes=incertitudes + [msg])
        return _finaliser(resultat)
    liaisons, type_ok = topo.liaisons_de(inc["equipement"], inc["type"])
    if not type_ok:
        incertitudes.append(f"Le type « {inc['type']} » n'est associé à aucune voie de "
                            f"{inc['equipement']} : toutes ses voies sont évaluées.")
    if not liaisons:
        noeud = topo.noeuds.get(inc["equipement"], {})
        msg = (f"Aucune voie physique ne relie {inc['equipement']} (circuit "
               f"{noeud.get('circuit', 'inconnu')}) à un autre fluide dans la topologie : un défaut "
               f"de cet équipement peut arrêter ou dévier l'écoulement, mais ne met pas le produit en "
               f"contact avec du lait cru ou une solution CIP. Le recouvrement des horaires ne suffit pas "
               f"à exposer un lot. Si une telle voie existe sur le terrain, elle doit être ajoutée à usine.yaml.")
        resultat.update(liaisons=[], lots=tous_les_lots(AUCUNE_EXPOSITION, msg),
                        informations_manquantes=[], incertitudes=incertitudes)
        return _finaliser(resultat)
    if fin_donnees is None:
        resultat.update(liaisons=[], lots=tous_les_lots(A_VERIFIER, "Aucune mesure du procédé disponible.",
                                                          ["Mesures du procédé"]),
                        informations_manquantes=["Mesures du procédé sur l'intervalle de l'incident."],
                        incertitudes=incertitudes)
        return _finaliser(resultat)

    fin_exposition = inc.get("isolation")
    if fin_exposition is None:
        fin_exposition = fin_donnees - 1
        incertitudes.append("Incident non isolé : l'exposition est évaluée jusqu'à la dernière mesure "
                            f"({iso(fin_exposition)}). Évaluation provisoire.")
    t0 = math.floor(inc["debut_au_plus_tot"])
    t1 = min(fin_exposition + p["horizon_aval_s"], fin_donnees)
    if t1 <= t0:
        resultat.update(liaisons=[], lots=tous_les_lots(A_VERIFIER, "Pas de mesure après le début de l'incident.",
                                                          ["Mesures après le début de l'incident"]),
                        informations_manquantes=["Mesures du procédé après le début de l'incident."],
                        incertitudes=incertitudes)
        return _finaliser(resultat)
    if debut_donnees is not None and debut_donnees > inc["debut_au_plus_tot"] + p["tolerance_donnees_s"]:
        incertitudes.append(f"Les mesures commencent le {iso(debut_donnees)}, après le début possible de "
                            f"l'incident : la période antérieure est indéterminée.")
    g = Grille(t0, t1, p["pas_s"], process_measurements, p["tolerance_donnees_s"])
    debits = {a["index"]: _debit_arete(g, topo, a) for a in topo.aretes}

    # 2) Deux scénarios si le début est incertain : probable et au plus tôt (prudent)
    scenarios = {"probable": inc["debut_estime"]}
    if inc["debut_au_plus_tot"] < inc["debut_estime"]:
        scenarios["prudent"] = inc["debut_au_plus_tot"]
    calculs = {}
    for nom, debut in scenarios.items():
        notes = set()
        inj, etats = _injections(topo, g, liaisons, (debut, fin_exposition), debits, p, notes)
        prop = _propager(topo, g, debits, inj, p, notes)
        calculs[nom] = {"inj": inj, "etats": etats, "prop": prop, "notes": notes}
    principal = calculs["probable"]

    # 3) Résumé des voies (état pendant l'intervalle d'exposition)
    resume_liaisons, manquants_capteurs = [], set()
    for l in liaisons:
        e = principal["etats"][l["id"]]
        dans = e["dedans"]
        P = e["P"][dans]
        ouverte_s = float((P == 1).sum() * g.pas)
        inconnue_s = float(np.isnan(P).sum() * g.pas)
        details = []
        for c in l["conditions"]:
            cc = g.condition(c)[dans]
            details.append({"condition": c, "vraie_s": float((cc == 1).sum() * g.pas),
                            "fausse_s": float((cc == 0).sum() * g.pas),
                            "indeterminee_s": float(np.isnan(cc).sum() * g.pas)})
            for cap in capteurs_condition(c):
                if g.manquant(cap)[dans].any():
                    manquants_capteurs.add(cap)
        t_ouv = g.t[dans][(P == 1) | np.isnan(P)]
        vol_conf = float(principal["inj"][l["vers"]]["conf"].sum())
        vol_ind = float(principal["inj"][l["vers"]]["indet"].sum())
        resume_liaisons.append({
            "id": l["id"], "danger": l.get("danger", ""), "point_entree": l["vers"],
            "etat": "ouverte" if ouverte_s > 0 else ("indéterminée" if inconnue_s > 0 else "fermée"),
            "duree_ouverte_s": ouverte_s, "duree_indeterminee_s": inconnue_s,
            "intervalle_possible": _intervalle(float(t_ouv[0]), float(t_ouv[-1]) + g.pas) if len(t_ouv) else None,
            "conditions": details,
            "volume_expose_entree_L": round(vol_conf, 1), "volume_indetermine_entree_L": round(vol_ind, 1),
            "volume_calculable": not bool(principal["inj"][l["vers"]]["nq"].any()),
        })

    # 4) Informations manquantes sur le chemin aval
    for a in principal["prop"]["gardees"]:
        if not a.get("debit"):
            manquants_globaux.append(f"Débit non mesuré sur la conduite {a['de']} → {a['vers']}.")
        caps = ([a["debit"]] if a.get("debit") else []) + \
               [cap for c in a.get("conditions") or [] for cap in capteurs_condition(c)]
        for cap in caps:
            if g.manquant(cap).any():
                manquants_capteurs.add(cap)
    for x in principal["prop"]["ordre"]:
        nv = topo.noeuds.get(x, {}).get("niveau")
        if nv and g.manquant(nv).any():
            manquants_capteurs.add(nv)
    for cap in sorted(manquants_capteurs):
        part = 100.0 * g.manquant(cap).mean()
        manquants_globaux.append(f"Mesures manquantes : {cap} ({part:.0f} % de la période analysée).")
    for c in calculs.values():
        incertitudes.extend(sorted(c["notes"]))
    bilans = _bilans_cuves(topo, g, debits, principal["prop"]["ordre"], p)
    for b in bilans:
        if b["etat"] == "incohérent":
            incertitudes.append(b["message"])

    # 5) Attribution aux lots
    lots = [_evaluer_lot(b, topo, g, calculs, liaisons, inc, seuil) for b in batch_history]
    entrees = principal["inj"]
    resultat.update({
        "liaisons": resume_liaisons,
        "volume_expose_source": {
            "confirme_L": round(float(sum(v["conf"].sum() for v in entrees.values())), 1),
            "indetermine_L": round(float(sum(v["indet"].sum() for v in entrees.values())), 1),
            "calculable": not any(v["nq"].any() for v in entrees.values()),
            "methode": "V = ∫ Q(t) dt du débit mesuré au point d'entrée, pas de 1 s, seulement pendant "
                       "que la voie est ouverte et que le produit s'écoule (Q en L/h, V en L).",
        },
        "devenir_du_produit_expose": principal["prop"]["devenir"],
        "bilans_cuves": bilans,
        "periode_analysee": _intervalle(float(g.t[0]), float(g.t[-1]) + g.pas),
        "lots": lots,
        "informations_manquantes": list(dict.fromkeys(manquants_globaux)),
        "incertitudes": list(dict.fromkeys(incertitudes)),
    })
    return _finaliser(resultat)


def _finaliser(resultat):
    lots = resultat.get("lots", [])
    resultat["resume"] = {s: sum(1 for l in lots if l["statut"] == s)
                          for s in (POTENTIELLEMENT_EXPOSE, A_VERIFIER, AUCUNE_EXPOSITION)}
    ordre = {POTENTIELLEMENT_EXPOSE: 0, A_VERIFIER: 1, AUCUNE_EXPOSITION: 2}
    lots.sort(key=lambda l: (ordre[l["statut"]], l.get("debut_lot_s") or 0))
    return resultat


def _lot_sans_calcul(b, statut, explication, inc, manquants, incert):
    return {"lot": b["id"], "type": b.get("type", "lot"), "point": b.get("point"), "statut": statut,
            "equipement": inc["equipement"], "debut_lot": iso(b.get("debut")), "fin_lot": iso(b.get("fin")),
            "debut_lot_s": b.get("debut"), "fin_lot_s": b.get("fin"),
            "intervalle_exposition": None, "chemin": [], "volume_expose_L": None,
            "volume_indetermine_L": None, "volume_calculable": statut == AUCUNE_EXPOSITION,
            "explication": explication, "informations_manquantes": manquants, "incertitudes": incert}


def _quantites_lot(calcul, point, k0, k1, est_cuve):
    E = calcul["prop"]["entrant"].get(point)
    if E is None:
        return None
    q = {"conf": float(E["conf"][k0:k1].sum()), "indet": float(E["indet"][k0:k1].sum()),
         "nq": bool(E["nq"][k0:k1].any()), "presence": 0.0, "presence_indet": 0.0, "presence_nq": False}
    actifs = np.nonzero((E["conf"][k0:k1] + E["indet"][k0:k1]) > 0)[0]
    q["premier"], q["dernier"] = (int(actifs[0]) + k0, int(actifs[-1]) + k0) if len(actifs) else (None, None)
    inv = calcul["prop"]["inventaire"].get(point) if est_cuve else None
    if inv is not None and k1 > k0:
        q["presence"] = float(inv["conf"][k0:k1].max())
        q["presence_indet"] = float(inv["indet"][k0:k1].max())
        q["presence_nq"] = bool(inv["nq"][k0:k1].any())
        presents = np.nonzero(inv["conf"][k0:k1] + inv["indet"][k0:k1] > 0)[0]
        if len(presents) and q["premier"] is None:
            q["premier"], q["dernier"] = int(presents[0]) + k0, int(presents[-1]) + k0
    return q


def _evaluer_lot(b, topo, g, calculs, liaisons, inc, seuil):
    point = b.get("point")
    base = _lot_sans_calcul(b, AUCUNE_EXPOSITION, "", inc, [], [])
    if point not in topo.noeuds:
        base.update(statut=A_VERIFIER, volume_calculable=False,
                    explication=f"Le point d'enregistrement du lot ({point}) n'est pas décrit dans la topologie.",
                    informations_manquantes=[f"Noeud {point} dans usine.yaml"])
        return base
    principal = calculs["probable"]
    ordre, gardees = principal["prop"]["ordre"], principal["prop"]["gardees"]
    entrees = [l["vers"] for l in liaisons]
    noms_voies = ", ".join(f"« {l.get('danger', l['id'])} »" for l in liaisons)
    if point not in ordre:
        base["explication"] = (f"Le lot est enregistré en {point}, qui n'est pas en aval du point d'entrée "
                               f"({', '.join(entrees)}) : le lot n'a pas transité par la zone affectée.")
        return base
    chemin = next((c for c in (topo.chemin(e, point, gardees) for e in entrees) if c), [])
    base["chemin"] = chemin
    debut, fin = b.get("debut"), b.get("fin")
    k0 = int(np.clip(np.searchsorted(g.t, debut), 0, len(g.t))) if debut is not None else 0
    k1 = int(np.clip(np.searchsorted(g.t, fin), 0, len(g.t))) if fin is not None else len(g.t)
    est_cuve = topo.noeuds[point].get("type") == "cuve"
    q = _quantites_lot(principal, point, k0, k1, est_cuve)
    qp = _quantites_lot(calculs["prudent"], point, k0, k1, est_cuve) if "prudent" in calculs else None

    manquants, incert = [], []
    if not b.get("debut_connu", True):
        incert.append("Le début du lot est antérieur aux données disponibles.")
    if b.get("fin_connue") is False:
        incert.append("Lot encore en cours à la fin des données : évaluation provisoire.")
    if b.get("trous_de_donnees"):
        manquants.append("Identifiant de lot manquant pendant une partie du lot.")
    if k1 <= k0:
        avant = fin is not None and fin <= g.t[0]
        base["explication"] = ("Le lot s'est terminé avant le début possible de l'incident : aucun produit "
                               "exposé ne pouvait l'atteindre." if avant else
                               "Le lot a commencé après la fin de la période suivie (isolement + transport "
                               "et mélange en aval) : aucun produit exposé calculé ne pouvait l'atteindre.")
        base["incertitudes"] = incert
        return base

    conf, indet = q["conf"], q["indet"]
    presence = q["presence"]
    exp_txt = []
    if q["premier"] is not None:
        base["intervalle_exposition"] = _intervalle(float(g.t[q["premier"]]), float(g.t[q["dernier"]]) + g.pas)
    base["volume_expose_L"] = None if q["nq"] else round(conf, 1)
    base["volume_expose_minimum_L"] = round(conf, 1)
    base["volume_indetermine_L"] = round(indet, 1)
    base["volume_calculable"] = not q["nq"]
    if est_cuve:
        base["volume_present_en_cuve_L"] = round(presence, 1)

    if conf >= seuil:
        statut = POTENTIELLEMENT_EXPOSE
        exp_txt.append(f"{conf:.1f} L de produit ayant traversé le point d'entrée pendant que la voie {noms_voies} "
                       f"était ouverte sont arrivés en {point} pendant ce lot (chemin : {' → '.join(chemin)}).")
    elif est_cuve and presence >= seuil:
        statut = POTENTIELLEMENT_EXPOSE
        exp_txt.append(f"Pendant ce lot, {point} contenait encore jusqu'à {presence:.1f} L de produit exposé "
                       f"arrivé auparavant : mélange avec le lot précédent (hypothèse de mélange parfait).")
    else:
        statut = AUCUNE_EXPOSITION
    if 0 < conf < seuil and statut != POTENTIELLEMENT_EXPOSE:
        statut = A_VERIFIER
        exp_txt.append(f"Contribution résiduelle de {conf:.2f} L, sous le seuil de {seuil} L "
                       f"(dilution dans une cuve en mélange parfait).")
    if indet > 0 or (est_cuve and q["presence_indet"] > 0):
        if statut == AUCUNE_EXPOSITION:
            statut = A_VERIFIER
        exp_txt.append(f"{max(indet, q['presence_indet']):.1f} L supplémentaires dont l'exposition est "
                       f"indéterminée (état de la voie inconnu, ou produit immobile au point d'entrée "
                       f"pendant un arrêt de ligne).")
    if q["nq"] or q["presence_nq"]:
        if statut == AUCUNE_EXPOSITION:
            statut = A_VERIFIER
        exp_txt.append("Une partie de l'exposition n'est pas quantifiable (débit, niveau ou état d'équipement "
                       "manquant) : le volume indiqué est un minimum.")
        manquants.extend(sorted(calculs["probable"]["notes"]))
    if statut == AUCUNE_EXPOSITION and qp is not None and (qp["conf"] + qp["indet"] + qp["presence"] > 0 or qp["nq"]):
        statut = A_VERIFIER
        vol_p = qp["conf"] + qp["indet"]
        exp_txt.append(f"Exposé seulement si l'incident a commencé dès le début au plus tôt "
                       f"({iso(inc['debut_au_plus_tot'])}) : jusqu'à {vol_p:.1f} L dans ce scénario prudent.")
        base["volume_scenario_prudent_L"] = round(vol_p, 1)
    if statut == AUCUNE_EXPOSITION:
        voies = [l for l in liaisons if (calculs["probable"]["etats"][l["id"]]["P"]
                                          [calculs["probable"]["etats"][l["id"]]["dedans"]] != 0).any()]
        if not voies:
            fausses = []
            for l in liaisons:
                e = calculs["probable"]["etats"][l["id"]]
                for c in l["conditions"]:
                    if (g.condition(c)[e["dedans"]] == 0).all():
                        fausses.append(c)
            exp_txt.append("La voie de transfert est restée fermée pendant tout l'intervalle de l'incident"
                           + (f" (toujours faux : {', '.join(fausses)})" if fausses else "")
                           + ". Le recouvrement des horaires ne suffit pas à exposer un lot.")
        else:
            exp_txt.append(f"Aucun produit exposé n'a atteint {point} pendant la fenêtre du lot : le lot a "
                           f"transité avant l'arrivée du produit exposé, après son passage, ou alors que la "
                           f"ligne ne débitait pas pendant l'ouverture de la voie.")
    base["statut"] = statut
    base["explication"] = " ".join(exp_txt)
    base["informations_manquantes"] = list(dict.fromkeys(manquants))
    base["incertitudes"] = incert
    return base


def _bilans_cuves(topo, g, debits, ordre, p):
    """Vérifie dV(niveau) ≈ ∫(Q entrant − Q sortant) dt pour les cuves du chemin aval."""
    bilans = []
    for x in ordre:
        n = topo.noeuds.get(x, {})
        if n.get("type") != "cuve" or not n.get("niveau") or not n.get("capacite_L"):
            continue
        V = g.numerique(n["niveau"]) / 100.0 * float(n["capacite_L"])
        q_in = _somme([debits[a["index"]] for a in topo.entrantes.get(x, [])], len(g.t))
        q_out = _somme([debits[a["index"]] for a in topo.sortantes.get(x, [])], len(g.t))
        if np.isnan(V).any() or np.isnan(q_in).any() or np.isnan(q_out).any() or len(g.t) < 2:
            bilans.append({"cuve": x, "etat": "non vérifiable",
                           "message": f"Bilan matière de {x} non vérifiable (niveau ou débit manquant)."})
            continue
        m = min(30, len(V) // 4 or 1)      # niveau moyenné sur 30 s : le bruit du capteur s'annule
        dv = float(V[-m:].mean() - V[:m].mean())
        flux = float(((q_in - q_out) / 3600.0 * g.pas)[m // 2:len(V) - m // 2 - 1].sum())
        ecart = dv - flux
        tol = p["tolerance_bilan_L"] + p["tolerance_bilan_relative"] * float((q_in / 3600.0 * g.pas).sum())
        etat = "cohérent" if abs(ecart) <= tol else "incohérent"
        msg = (f"Bilan matière de {x} : variation du niveau {dv:+.0f} L, débits mesurés {flux:+.0f} L, "
               f"écart {ecart:+.0f} L (tolérance ± {tol:.0f} L).")
        if etat == "incohérent":
            msg += (" Un débit non mesuré (by-pass, fuite) ou un capteur défaillant est possible : "
                    "les volumes calculés en aval sont à confirmer.")
        bilans.append({"cuve": x, "etat": etat, "variation_niveau_L": round(dv, 1),
                       "flux_mesures_L": round(flux, 1), "ecart_L": round(ecart, 1), "message": msg})
    return bilans
