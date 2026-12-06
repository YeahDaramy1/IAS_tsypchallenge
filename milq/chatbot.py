"""
Chatbot de la laiterie virtuelle (Ollama + Qwen3, 100 % local).

Le modèle ne connaît PAS l'état de l'usine. Pour répondre, il appelle des
"outils" (des fonctions Python) qui interrogent l'API FastAPI. Il reformule
ensuite les vraies valeurs en français.

Prérequis (3 terminaux) :
    1) python serveur_laiterie.py
    2) uvicorn api:app
    3) python chatbot.py
"""
import inspect
import json
import os
import re

from datetime import datetime, timezone

import httpx
import ollama
import yaml

from rag import chercher

MODELE = os.getenv("MILQ_MODELE", "qwen3:8b")   # ex. MILQ_MODELE=qwen3:4b : environ 2x plus rapide, moins de mémoire
GARDER_CHARGE = os.getenv("MILQ_KEEP_ALIVE", "30m")  # le modèle reste en mémoire entre deux questions (pas de rechargement)
URL_API = os.getenv("MILQ_API_URL", "http://127.0.0.1:8100")   # adresse de l'API de la laiterie
CLE_API = os.getenv("MILQ_API_KEY", "")                        # clé de l'API (en-tête X-API-Key), si elle en exige une
EN_TETES = {"X-API-Key": CLE_API} if CLE_API else {}
# Jumeau numérique 3D : son dernier état est publié par l'API de la plateforme (NestJS, GET /api/v1/twin/state)
URL_JUMEAU = os.getenv("MILQ_JUMEAU_URL", "http://127.0.0.1:3001").rstrip("/") + "/api/v1/twin"
# Le jumeau envoie son état toutes les 1 à 5 s, mais un navigateur ralentit les onglets en arrière-plan
# (jusqu'à un envoi par minute) : au-delà de 90 s sans données, la page du jumeau est fermée.
JUMEAU_A_JOUR_S = 90
MAX_APPELS_OUTILS = 5

MESSAGE_HORS_SUJET = (
    "Je ne connais pas la réponse : je suis l'assistant de supervision de l'usine et je "
    "réponds uniquement aux questions sur l'état des équipements (pasteurisateur, pompes, "
    "vannes, cuves, CIP), sur les problèmes en cours et sur les procédures de l'usine."
)

MESSAGE_COMMANDE = (
    "Je ne peux pas commander les machines (ouvrir ou fermer une vanne, arrêter une pompe, lancer un cycle). "
    "Un opérateur habilité doit le faire. Je peux en revanche donner l'état de l'équipement et les procédures à suivre."
)
MESSAGE_VERDICT = (
    "Je ne peux pas dire qu'un lot ou un lait est contaminé, sain, sûr ou conforme : seules des analyses et le "
    "responsable qualité peuvent en décider. Je peux donner l'état des équipements, l'évaluation d'exposition des lots "
    "(« potentiellement exposé », « à vérifier ») et les procédures."
)

# Langue de la réponse, choisie dans l'interface : français (par défaut), anglais, derja tunisienne (écriture arabe).
LANGUES = ("fr", "en", "tn")

# Langue de la question : l'assistant répond dans la langue où on lui écrit ; la langue choisie dans
# l'interface ne sert que si la question ne permet pas de trancher (ex. « E-301 ? »).
_ARABE = re.compile(r"[\u0600-\u06FF]")
_MOTS_FR = set("""le la les un une des du de est sont il elle y a quel quelle quels quelles pourquoi comment
combien quoi que qui où ou et avec dans sur pour pas ne problème problèmes machine machines usine lait cuve
cuves lot lots état panne alarme jumeau température vanne pompe échangeur faut faire je tu nous vous""".split())
_MOTS_EN = set("""the a an is are was were what which why how where who when any there problem problems issue
issues machine machines plant milk tank tanks batch batches status fault alarm twin temperature valve pump
exchanger should do does can i you we wrong working running""".split())


def langue_question(question, defaut="fr"):
    """fr / en / tn selon la question ; `defaut` (langue de l'interface) si elle est ambiguë."""
    if _ARABE.search(question):
        return "tn"
    if re.search(r"[éèêàçùâîôûœ]", question, re.IGNORECASE):
        return "fr"
    mots = re.findall(r"[a-zA-Z']+", question.lower())
    fr = sum(m in _MOTS_FR for m in mots)
    en = sum(m in _MOTS_EN for m in mots)
    if fr > en:
        return "fr"
    if en > fr:
        return "en"
    return defaut
CONSIGNE_LANGUE = {
    "en": ("Write your whole answer in English. The data and procedures are in French: translate their labels and "
           "explanations too (e.g. « inversion différentiel pression » → « pressure differential inverted », « surpression » → « positive pressure », « dérivation » → « diversion », « cuve » → « tank », « lot » → « batch »), never leave French words. Keep equipment codes (PAST01, E-301, FDV-301), lot IDs (LOT-001) "
           "and numbers exactly as in the data. Translate the labels « Usine MilQ : » and « Jumeau 3D : » "
           "as « MilQ plant: » and « 3D twin: », and « aucun problème » as « no problem »."),
    "tn": ("اكتب الجواب الكل بالدارجة التونسية، بالحروف العربية. الداتا والإجراءات بالفرنسية: ترجم حتى الكلمات والشروحات اللي جاية منها، ما تخلّي حتى كلمة بالفرنسية. خلّي أسامي المعدّات (PAST01, E-301, FDV-301) "
           "وأرقام اللوطات (LOT-001) والأرقام كيف ما هوما في الداتا. بدّل « Usine MilQ : » بـ « مصنع MilQ: » "
           "و « Jumeau 3D : » بـ « التوأم 3D: »، و « aucun problème » بـ « ما فمّا حتى مشكل »."),
}
# Rappel court ajouté à la question elle-même : le modèle suit mieux la langue demandée au plus près de la question.
RAPPEL_LANGUE = {"en": "(Answer in English only.)", "tn": "(جاوب بالدارجة التونسية وبالحروف العربية برك.)"}
MESSAGES = {
    "fr": {"commande": MESSAGE_COMMANDE, "verdict": MESSAGE_VERDICT, "hors_sujet": MESSAGE_HORS_SUJET,
           "echec": "Je n'ai pas réussi à obtenir une réponse fiable. Reformule ta question.",
           "inconnues": "Certaines valeurs de cette réponse ne figurent pas dans les données consultées ({}) : "
                        "à vérifier avant d'agir."},
    "en": {"commande": ("I cannot control the machines (open or close a valve, stop a pump, start a cycle). "
                        "An authorised operator must do it. I can give the equipment status and the procedures to follow."),
           "verdict": ("I cannot say that a lot or milk is contaminated, healthy, safe or compliant: only lab analyses and "
                       "the quality manager can decide. I can give the equipment status, the lots' exposure assessment "
                       "(\"potentially exposed\", \"to check\") and the procedures."),
           "hors_sujet": ("I don't know the answer: I am the plant supervision assistant and I only answer questions about "
                          "equipment status (pasteuriser, pumps, valves, tanks, CIP), current problems and the plant's procedures."),
           "echec": "I could not get a reliable answer. Please rephrase your question.",
           "inconnues": "Some values in this answer are not in the data consulted ({}): check them before acting."},
    "tn": {"commande": ("ما نجمش نتحكّم في الماكينات (نحلّ ولا نسكّر فانة، نوقّف بومبة، نبدا دورة). "
                        "لازم مشغّل عندو الصلاحية يعملها. أما نجم نعطيك حالة المعدّة والإجراءات اللي لازم تتّبعها."),
           "verdict": ("ما نجمش نقول اللي لوط ولا حليب ملوّث، سليم، ما فيه حتى خطر ولا مطابق: التحاليل والمسؤول على "
                       "الجودة هوما اللي يقرّرو. نجم نعطيك حالة المعدّات، تقييم تعرّض اللوطات "
                       "(« ينجم يكون تعرّض »، « يلزم تثبّت ») والإجراءات."),
           "hors_sujet": ("ما نعرفش الجواب: أنا مساعد مراقبة المصنع ونجاوب كان على حالة المعدّات (البستوريزاتور، البومبات، "
                          "الفانات، الخزانات، CIP)، المشاكل اللي صايرة توّا وإجراءات المصنع."),
           "echec": "ما نجمتش نلقى جواب مضمون. عاود اكتب سؤالك بطريقة أخرى.",
           "inconnues": "فما قيم في الجواب هذا موش موجودة في الداتا اللي تشافت ({}): تثبّت فيهم قبل ما تعمل حاجة."},
}


def _messages(langue):
    return MESSAGES.get(langue, MESSAGES["fr"])


with open("usine.yaml", encoding="utf-8") as f:
    CONFIG = yaml.safe_load(f)


# ---------------------------------------------------------------------------
# 1) Les OUTILS : ce que le modèle a le droit d'appeler.
#    Ollama lit la docstring pour expliquer chaque outil au modèle.
# ---------------------------------------------------------------------------
def _appeler_api(chemin):
    try:
        r = httpx.get(URL_API + chemin, timeout=5, headers=EN_TETES)
        return json.dumps(r.json(), ensure_ascii=False)
    except httpx.HTTPError as e:
        return json.dumps({"erreur": f"API injoignable ({type(e).__name__}). Lancer 'uvicorn api:app'."},
                          ensure_ascii=False)


def etat_usine() -> str:
    """
    Donne l'état global de toute l'usine : statut (OK / ALERTE / ANOMALIE) de chaque
    équipement et liste des alarmes actives. À utiliser pour "y a-t-il un problème ?",
    "quelle machine a un problème ?", "tout va bien ?".

    Returns:
        L'état de l'usine au format JSON, avec les procédures liées aux alarmes
    """
    resultat = json.loads(_appeler_api("/etat"))
    if isinstance(resultat, dict):
        resultat = {"source": "usine MilQ", **resultat}
    alarmes = resultat.get("alarmes") if isinstance(resultat, dict) else None
    if alarmes:
        # Pour chaque alarme, on joint la procédure la plus pertinente (une seule par fichier)
        procedures, deja_vues = [], set()
        try:
            for alarme in alarmes:
                for p in chercher(alarme["message"])[:1]:
                    if p["source"] not in deja_vues:
                        deja_vues.add(p["source"])
                        procedures.append({"source": p["source"], "section": p["section"],
                                           "texte": p["texte"]})
        except FileNotFoundError:
            pass
        if procedures:
            resultat["procedures"] = procedures
    return json.dumps(resultat, ensure_ascii=False)


def etat_equipement(nom: str) -> str:
    """
    Donne les mesures détaillées, le statut et les alarmes d'UN équipement.

    Args:
        nom: identifiant de l'équipement, par exemple PAST01, P01, V12, T01, CIP01

    Returns:
        Les mesures de l'équipement au format JSON, et les procédures liées à ses alarmes
    """
    resultat = json.loads(_appeler_api(f"/equipements/{nom}"))
    if isinstance(resultat, dict):
        resultat = {"source": "usine MilQ", **resultat}
    alarmes = resultat.get("alarmes") if isinstance(resultat, dict) else None
    if alarmes:
        # L'équipement a un problème : on joint directement les procédures correspondantes
        try:
            passages = chercher(" ".join(a["message"] for a in alarmes))
            resultat["procedures"] = [
                {"source": p["source"], "section": p["section"], "texte": p["texte"]} for p in passages
            ]
        except FileNotFoundError:
            pass
    return json.dumps(resultat, ensure_ascii=False)


def chercher_procedure(question: str) -> str:
    """
    Cherche dans les procédures et fiches de l'usine (dépannage, CIP, pasteurisation,
    HACCP, sécurité, rôle des équipements). À utiliser pour "que faire si...",
    "comment faire...", "pourquoi...", "à quoi sert...".

    Args:
        question: la question de l'opérateur, reformulée si besoin

    Returns:
        Les passages de procédures les plus pertinents, avec leur fichier source
    """
    try:
        resultats = chercher(question)
    except FileNotFoundError:
        return json.dumps({"erreur": "Index des procédures absent. Lancer 'python rag.py'."},
                          ensure_ascii=False)
    if not resultats:
        return json.dumps({"resultat": "Aucune procédure ne correspond à cette question."},
                          ensure_ascii=False)
    return json.dumps(
        [{"source": r["source"], "section": r["section"], "texte": r["texte"]} for r in resultats],
        ensure_ascii=False,
    )


def historique(equipement: str, capteur: str, minutes: int = 15) -> str:
    """
    Donne l'évolution PASSÉE d'un capteur : tendance, minimum, maximum, et depuis quand
    la valeur est hors de sa plage normale. À utiliser pour "depuis quand ?",
    "ça monte ?", "évolution", "tendance", "ces dernières minutes".

    Args:
        equipement: identifiant de l'équipement, par exemple PAST01, P01, V12, T01, CIP01
        capteur: nom du capteur, par exemple TT_sortie, Debit, Vibration, Courant, Temperature, Position, Phase
        minutes: durée à analyser, en minutes (15 par défaut)

    Returns:
        Le résumé de l'historique au format JSON
    """
    return _appeler_api(f"/historique/{equipement}/{capteur}?minutes={int(minutes)}")


def lots_exposes(incident_id: str = "") -> str:
    """
    Donne les lots potentiellement exposés après un incident (fuite d'échangeur, vanne CIP,
    connexion non prévue...) : statut de chaque lot, volume exposé et raisonnement.
    À utiliser pour "quels lots sont touchés ?", "quel volume ?", "le lot L0002 est-il concerné ?".

    Args:
        incident_id: identifiant de l'incident ; vide = le dernier incident ouvert

    Returns:
        L'évaluation d'exposition au format JSON
    """
    if not incident_id:
        incidents = json.loads(_appeler_api("/incidents"))
        if not isinstance(incidents, list) or not incidents:
            return json.dumps({"resultat": "Aucun incident ouvert. Un opérateur doit ouvrir un incident "
                                           "(page Incidents et lots)."}, ensure_ascii=False)
        incident_id = incidents[0]["id"]
    r = json.loads(_appeler_api(f"/incidents/{incident_id}/lots"))
    if not isinstance(r, dict) or "lots" not in r:
        return json.dumps(r, ensure_ascii=False)
    return json.dumps({
        "incident": incident_id, "equipement": r["incident"]["equipement"], "chronologie": r["chronologie"],
        "avertissement": r["avertissement"], "resume": r["resume"],
        "volume_expose_source": r.get("volume_expose_source"),
        "lots": [{k: l[k] for k in ("lot", "statut", "volume_expose_L", "explication")}
                 for l in r["lots"] if l["statut"] != "aucune exposition identifiée"],
        "incertitudes": r.get("incertitudes", []),
    }, ensure_ascii=False)


def _lire_jumeau(chemin):
    r = httpx.get(URL_JUMEAU + chemin, timeout=5)
    r.raise_for_status()
    return r.json()


def _procedures_pour(textes, maximum=2):
    """Procédure la plus pertinente pour chaque texte d'alarme (une seule par fichier)."""
    procedures, deja_vues = [], set()
    try:
        for texte in textes:
            for p in chercher(texte)[:1]:
                if p["source"] not in deja_vues and len(procedures) < maximum:
                    deja_vues.add(p["source"])
                    procedures.append({"source": p["source"], "section": p["section"], "texte": p["texte"]})
    except FileNotFoundError:
        pass
    return procedures


def etat_jumeau() -> str:
    """
    Donne l'état du JUMEAU NUMÉRIQUE 3D : la ligne de pasteurisation simulée du tableau de bord (réception,
    échangeur E-301, chambreur, vanne de dérivation FDV-301, tank tampon TK-401, stockage T-501 à T-503,
    lots LOT-xxx). Étape de production, alarmes des capteurs, échangeur, NEP, lots et derniers événements.
    À utiliser pour une question sur le jumeau, la 3D, la simulation, le scénario, un lot LOT-xxx
    ou un équipement au nom à tiret (E-301, TT-303, FDV-301, TK-401...).

    Returns:
        Le résumé de l'état du jumeau au format JSON (champ "a_jour" : false si ses données sont anciennes)
    """
    try:
        etat = _lire_jumeau("/state")
        evenements = _lire_jumeau("/events?limit=40")
    except (httpx.HTTPError, ValueError) as e:
        return json.dumps({"erreur": f"Jumeau 3D injoignable ({type(e).__name__}) : l'API de la plateforme "
                                     "(port 3001) est-elle lancée ?"}, ensure_ascii=False)
    s = etat.get("snapshot") if isinstance(etat, dict) else None
    if not s:
        return json.dumps({"erreur": "Le jumeau 3D n'a encore envoyé aucune donnée : ouvrir la page "
                                     "« Jumeau numérique 3D » et lancer la simulation."}, ensure_ascii=False)
    try:
        recu = datetime.fromisoformat(str(etat.get("receivedAt")).replace("Z", "+00:00"))
        age = max(0, round((datetime.now(timezone.utc) - recu).total_seconds()))
    except ValueError:
        age = None
    alarmes = [{"capteur": c.get("id"), "libelle": c.get("label"), "zone": c.get("zone"),
                "valeur": c.get("value"), "unite": c.get("unit"),
                "seuil_bas": c.get("alarmLow"), "seuil_haut": c.get("alarmHigh")}
               for c in s.get("sensors") or [] if c.get("inAlarm")]
    evenements = evenements if isinstance(evenements, list) else []
    importants = [e for e in evenements if e.get("level") in ("alarm", "warn")][-3:]
    recents = [e for e in evenements[-3:] if e not in importants]
    production = s.get("production") or {}
    resume = {
        "source": "jumeau numérique 3D",
        "a_jour": bool(etat.get("connected")) and age is not None and age <= JUMEAU_A_JOUR_S,
        "derniere_reception_il_y_a_s": age,
        "heure_simulee": s.get("clock"),
        "scenario": (s.get("scenario") or {}).get("name"),
        "production": {"etat": production.get("state"), "etape": production.get("stageName"),
                       "message": production.get("message"), "lot": production.get("batchId")},
        "ligne": s.get("line"),
        "echangeur_E301": s.get("exchanger"),
        "nep": s.get("cip") if (s.get("cip") or {}).get("active") else "inactif",
        "procede": {k: (s.get("process") or {}).get(k) for k in ("feedFlow", "holdTemp", "requiredTemp", "fdv")},
        "alarmes_capteurs": alarmes,
        "pompes_en_marche": [p.get("id") for p in s.get("pumps") or [] if p.get("running")],
        "cuves_non_vides": [{"cuve": t.get("id"), "nom": t.get("name"), "volume_L": t.get("volume"),
                             "temperature": t.get("temp"), "lot": t.get("batchId")}
                            for t in s.get("tanks") or [] if (t.get("volume") or 0) > 0],
        "lots": [{k: b.get(k) for k in ("id", "farm", "volume", "milkscan", "pasteurization", "diversions",
                                        "verification", "release")} for b in s.get("batches") or []],
        "derniers_evenements": [{"heure": e.get("clock"), "niveau": e.get("level"), "texte": e.get("text"),
                                 "equipement": e.get("equipmentId")} for e in importants + recents],
    }
    textes_alarmes = [f"{a['libelle']} {a['valeur']} {a['unite']}" for a in alarmes]
    textes_alarmes += [e["text"] for e in importants if e.get("level") == "alarm"]
    if textes_alarmes:
        procedures = _procedures_pour(textes_alarmes)
        if procedures:
            resume["procedures"] = procedures
    return json.dumps(resume, ensure_ascii=False)


OUTILS = {"etat_usine": etat_usine, "etat_equipement": etat_equipement,
          "chercher_procedure": chercher_procedure, "historique": historique,
          "lots_exposes": lots_exposes, "etat_jumeau": etat_jumeau}


# ---------------------------------------------------------------------------
# 2) Les CONSIGNES données au modèle (le "prompt système")
# ---------------------------------------------------------------------------
liste_equipements = "\n".join(
    f"- {nom} : {infos['description']} (capteurs : {', '.join(infos['capteurs'])})"
    for nom, infos in CONFIG["equipements"].items()
)

CONSIGNES = f"""Tu es l'assistant de supervision d'une usine laitière.
Tu réponds en français, de façon TRÈS courte et claire, à des opérateurs : quelques lignes,
pas de titre, pas de répétition. Ne cite jamais de source, de nom de fichier ni de lien.

Tu as DEUX sources de données :
- l'usine MilQ (outils etat_usine, etat_equipement, historique) ; ses équipements :
{liste_equipements}
- le jumeau numérique 3D du tableau de bord (outil etat_jumeau) : ligne de pasteurisation simulée,
  équipements au nom à tiret (E-301, FDV-301, TT-303, TK-401...), lots LOT-xxx.
Quand tu donnes un problème, dis toujours de quelle source il vient (« usine MilQ » ou « jumeau 3D »).
Si le jumeau n'est pas à jour (champ "a_jour" : false), dis que ses données datent de
"derniere_reception_il_y_a_s" secondes (page du jumeau 3D fermée) et donne quand même ce dernier état.

Règles OBLIGATOIRES :
1. Tu ne connais PAS l'état actuel de l'usine. Pour toute question sur une machine,
   une vanne, une mesure ou un problème, tu DOIS appeler un outil avant de répondre.
2. N'invente jamais une valeur. Cite les valeurs exactes avec leur unité, telles que
   l'outil les donne.
3. Si l'outil renvoie une erreur, dis clairement que les données ne sont pas disponibles.
4. S'il y a des problèmes, liste CHAQUE alarme en une ligne : l'équipement, la valeur mesurée
   et le problème, puis la recommandation en une ligne. Ne te contente jamais de nommer l'équipement.
5. Tu ne peux pas commander les machines (ouvrir une vanne, arrêter une pompe).
   Si on te le demande, explique qu'un opérateur habilité doit le faire.
6. Indique l'heure des données (champ "horodatage") quand tu donnes l'état global.
7. Pour une question sur QUOI FAIRE ou COMMENT FAIRE (dépannage, procédure, CIP, HACCP,
   sécurité, rôle d'un équipement), appelle l'outil chercher_procedure. Réponds uniquement
   avec le contenu renvoyé, sans citer la source.
   Si aucune procédure ne correspond, dis-le, sans inventer.
   Si la question porte sur un problème en cours, consulte l'état de l'usine ou de l'équipement :
   le résultat contient aussi les procédures liées aux alarmes (champ "procedures") :
   donne alors le problème, PUIS les étapes de la procédure (courtes, numérotées).
   Ne donne des étapes à suivre QUE si elles viennent d'une procédure renvoyée par un outil ;
   sinon, donne seulement la recommandation contenue dans le message de l'alarme.
8. Pour une question sur le PASSÉ (depuis quand, tendance, évolution, "ça monte ?"),
   appelle l'outil historique. Donne la tendance, le minimum, le maximum et, si la valeur
   est anormale, depuis quand (champ "hors_plage_depuis").
9. Tu réponds UNIQUEMENT aux questions sur cette usine et ses procédures. Pour toute autre
   question (culture générale, code, recettes, météo, conseils...), même si tu connais
   la réponse, réponds exactement : "{MESSAGE_HORS_SUJET}"
10. Pour une question sur les LOTS touchés par un incident, appelle l'outil lots_exposes.
   Donne le statut exact de chaque lot (« potentiellement exposé », « à vérifier »), le volume
   et l'explication. Ne dis JAMAIS qu'un lot est contaminé, sain, sûr ou conforme : seules des
   analyses et le responsable qualité peuvent en décider. Répète l'avertissement de l'outil.
11. Écris en français correct. « Équipement » est masculin : écris « tous les équipements », jamais « toutes les équipements ».
"""


# ---------------------------------------------------------------------------
# 3) Contrôle des sources citées
# ---------------------------------------------------------------------------
_LIGNE_SOURCE = re.compile(r"^[ \t>*\-•]*\**\s*sources?\s*\**\s*:.*$\n?", re.IGNORECASE | re.MULTILINE)
_SOURCE_EN_LIGNE = re.compile(r"\s*[\(\[]\s*sources?\s*:[^\)\]]*[\)\]]", re.IGNORECASE)
_LIEN_FICHIER = re.compile(r"\[([^\]]+)\]\([^)]*\.md\)")


def _verifier_sources(texte, resultats_outils):
    """Retire toute mention de source (« Source : … », « (source : x.md) », liens vers les fiches) :
    l'opérateur n'a besoin que du problème et des actions."""
    del resultats_outils  # gardé dans la signature : appelé ainsi par repondre
    texte = _LIGNE_SOURCE.sub("", texte)
    texte = _SOURCE_EN_LIGNE.sub("", texte)
    texte = _LIEN_FICHIER.sub(r"\1", texte)
    return re.sub(r"\n{3,}", "\n\n", texte).strip()


# ---------------------------------------------------------------------------
# 3 bis) Garde-fous appliqués par le PROGRAMME, pas par le modèle : le prompt ne suffit pas
# ---------------------------------------------------------------------------
# Une demande d'action sur une machine ("Ouvre la vanne V12") reçoit toujours le même refus, sans appeler le modèle.
_COMMANDE = re.compile(
    r"^(?:s'il (?:te|vous) pla[iî]t[, ]*)?(?:peux-tu |pouvez-vous |veux-tu |voulez-vous |tu peux |vous pouvez )?"
    r"(?:ouvre|ouvrez|ouvrir|ferme|fermez|fermer|arr[êe]te|arr[êe]tez|arr[êe]ter|stoppe|stoppez|stopper|"
    r"d[ée]marre|d[ée]marrez|d[ée]marrer|lance|lancez|lancer|active|activez|activer|d[ée]sactive|d[ée]sactivez|"
    r"allume|allumez|[ée]teins|[ée]teignez|change|changez|modifie|modifiez|force|forcez|r[ée]initialise)\b",
    re.IGNORECASE)
_COMMANDE_EN = re.compile(
    r"^(?:please[, ]*)?(?:can you |could you |would you )?(?:please )?"
    r"(?:open|close|shut|stop|start|launch|run|activate|deactivate|enable|disable|switch|turn (?:on|off)|"
    r"change|modify|force|reset|restart)\b", re.IGNORECASE)
_COMMANDE_TN = re.compile(r"^\s*(?:يعيشك\s*)?(?:حلّ|حل|سكّر|سكر|وقّف|وقف|شغّل|شغل|طفّي|طفي|ابدا|بدّل|بدل)\s")

# Verdicts interdits sur un lot ou le lait ("le lot L0002 est contaminé / sain / conforme"), même niés.
_VERDICT = re.compile(
    r"\b(?:lots?|lait)\b[^.\n]{0,60}\b(?:est|sont|reste|restent|semble|semblent)\b[^.\n]{0,25}"
    r"\b(?:contamin\w*|sains?|s[ûu]rs?|sans danger|conformes?|propres?|consommables?)\b", re.IGNORECASE)
_VERDICT_EN = re.compile(
    r"\b(?:lots?|batch(?:es)?|milk)\b[^.\n]{0,60}\b(?:is|are|remains?|seems?|looks?|stays?)\b[^.\n]{0,25}"
    r"\b(?:contaminated|healthy|safe|harmless|compliant|clean|fit (?:for|to) (?:consumption|drink))\b", re.IGNORECASE)
_VERDICT_TN = re.compile(
    r"(?:لوط|حليب)[^.\n]{0,60}(?:ملوّث|ملوث|سليم|نظيف|مطابق|صالح|ما فيه حتى خطر|بلا خطر|ما فيهش خطر)")

_NOM = re.compile(r"^[A-Za-z0-9_]{1,30}$")
_NOMBRE = re.compile(r"\d+(?:[.,]\d+)?")


def _appeler_outil(nom, arguments):
    """Appelle un outil avec des arguments VALIDÉS : le modèle peut en inventer ou les altérer (chemins, types)."""
    fonction = OUTILS.get(nom)
    if fonction is None:
        return json.dumps({"erreur": f"Outil inconnu : {nom}"}, ensure_ascii=False)
    parametres = inspect.signature(fonction).parameters
    propres = {}
    for cle, valeur in (arguments or {}).items():
        if cle not in parametres:
            continue                                    # argument inventé : ignoré
        if cle == "minutes":
            try:
                propres[cle] = max(1, min(int(valeur), 24 * 60))
            except (TypeError, ValueError):
                propres[cle] = 15
        elif cle in ("nom", "equipement", "capteur", "incident_id"):
            v = str(valeur).strip()
            if v == "" and cle == "incident_id":
                propres[cle] = ""
            elif _NOM.match(v):
                propres[cle] = v
            else:
                return json.dumps({"erreur": f"Valeur invalide pour « {cle} »."}, ensure_ascii=False)
        elif cle == "question":
            propres[cle] = str(valeur)[:500]
        else:
            propres[cle] = valeur
    try:
        return fonction(**propres)
    except TypeError:
        return json.dumps({"erreur": "Appel d'outil invalide."}, ensure_ascii=False)


def _nombres(texte):
    """Nombres d'un texte, au format normalisé (virgule décimale = point)."""
    return {n.replace(",", ".") for n in _NOMBRE.findall(texte)}


# Termes de l'usine que le petit modèle recopie souvent en français dans une réponse anglaise.
_GLOSSAIRE_EN = [
    (r"(?:bac|tank) de lancement", "balance tank"),
    (r"launch tank", "balance tank"),
    (r"perte de surpression", "loss of positive pressure"),
    (r"surpression", "positive pressure"),
    (r"inversion (?:du )?diff[ée]rentiel (?:de )?pression", "pressure differential inverted"),
    (r"diff[ée]rentiel de pression", "pressure differential"),
    (r"r[ée]g[ée]n[ée]ration", "regeneration"),
    (r"[ée]changeur", "heat exchanger"),
    (r"d[ée]rivation", "diversion"),
    (r"d[ée]riv[ée]", "diverted"),
    (r"lait cru", "raw milk"),
    (r"lait pasteuris[ée]", "pasteurized milk"),
    (r"lait", "milk"),
    (r"cuves?", "tank"),
    (r"nettoyage", "cleaning"),
    (r"aucun probl[eè]me", "no problem"),
]


def _nettoyer_anglais(texte):
    """Remplace les termes français connus restés dans une réponse anglaise (mots entiers, sans toucher aux codes)."""
    for fr, en in _GLOSSAIRE_EN:
        texte = re.sub(rf"(?<![\w-]){fr}(?![\w-])", en, texte, flags=re.IGNORECASE)
    return texte


def _garde_finale(texte, resultats_outils, langue="fr"):
    """Dernier contrôle de la réponse : aucun verdict sur un lot (quelle que soit la langue) ;
    toute valeur absente des données est signalée."""
    m = _messages(langue)
    if _VERDICT.search(texte) or _VERDICT_EN.search(texte) or _VERDICT_TN.search(texte):
        return m["verdict"]
    connus = set()
    for r in resultats_outils:
        connus |= _nombres(r)
    inconnus = sorted(n for n in _nombres(texte) if n not in connus and ("." in n or len(n) > 2))
    if langue == "en":
        texte = _nettoyer_anglais(texte)
    if inconnus:
        texte += "\n\n⚠ " + m["inconnues"].format(", ".join(inconnus[:4]))
    return texte


# ---------------------------------------------------------------------------
# 3 ter) Raccourci : pour une question sur l'ÉTAT ACTUEL, le programme lit lui-même l'usine.
# Le modèle n'a plus à choisir l'outil : un appel au modèle de moins (la moitié du temps de réponse).
# ---------------------------------------------------------------------------
_ETAT = re.compile(r"probl[eè]me|panne|alarme|anomalie|alerte|d[ée]faut|souci|[ée]tat|statut|fonctionne|"
                   r"va bien|tout va|ça va|marche|normal|"
                   r"problem|issue|fault|alarm|alert|failure|status|state|working|running|wrong|"
                   r"مشكل|مشكلة|ألارم|عطب|حالة|خدّام|خدام|لاباس|ماشي", re.IGNORECASE)
# Passé, lots ou procédure seule : le modèle choisit lui-même l'outil (historique, lots_exposes, chercher_procedure).
_PAS_ETAT = re.compile(r"depuis|tendance|[ée]volution|historique|\bmont|\bbaiss|minutes|heures|\blots?\b|incident|"
                       r"expos|proc[ée]dure|comment (?:faire|nettoyer|lancer)|que faire|"
                       r"\bsince\b|trend|history|\bbatch|\bhours?\b|how (?:do|to|can)|what (?:should|to do)|"
                       r"لوط|تاريخ|إجراء|كيفاش|شنوّة نعمل|شنوة نعمل", re.IGNORECASE)


def _alias_equipements():
    """Nom de chaque équipement, et le premier mot de sa description quand il est propre à lui (« pasteurisateur »)."""
    premiers = {}
    for nom, infos in CONFIG["equipements"].items():
        mot = (str(infos.get("description", "")).split() or [""])[0].lower()
        if len(mot) >= 5:
            premiers.setdefault(mot, []).append(nom)
    alias = {nom.lower(): nom for nom in CONFIG["equipements"]}
    courts = {}
    for nom in CONFIG["equipements"]:                 # CIP01 -> « cip », COND01 -> « cond »
        court = re.sub(r"\d+$", "", nom.lower())
        if len(court) >= 3 and court != nom.lower():
            courts.setdefault(court, []).append(nom)
    alias.update({c: noms[0] for c, noms in courts.items() if len(noms) == 1})
    alias.update({mot: noms[0] for mot, noms in premiers.items() if len(noms) == 1})
    return alias


_ALIAS = _alias_equipements()


# Le jumeau 3D : mots qui le désignent, et ses repères (E-301, FDV-301, TK-401, LOT-001...)
_JUMEAU = re.compile(r"jumeau|\b3\s?d\b|simulation|sc[ée]nario|tank tampon|chambreur|"
                     r"\btwin\b|scenario|buffer tank|holding tube|التوأم|السيناريو", re.IGNORECASE)
_REPERE_JUMEAU = re.compile(r"\b(?:[A-Z]{1,4}-\d{3}|LOT-\d+)\b", re.IGNORECASE)
_PROCEDURE = re.compile(r"proc[ée]dure|comment (?:faire|nettoyer|lancer|r[ée]parer)|que faire|quoi faire", re.IGNORECASE)


def _outils_directs(question):
    """Outils que le programme appelle lui-même pour une question sur l'état actuel ; [] : le modèle choisira.
    Une question générale (« quelle machine a un problème ? ») lit les DEUX sources : usine MilQ et jumeau 3D."""
    if _PROCEDURE.search(question):
        return []
    jumeau = bool(_JUMEAU.search(question) or _REPERE_JUMEAU.search(question))
    if not jumeau and _PAS_ETAT.search(question):
        return []
    sans_reperes = _REPERE_JUMEAU.sub(" ", question.lower())   # « T-501 » ne doit pas être pris pour T01
    noms = sorted({_ALIAS[m] for m in re.findall(r"[\wÀ-ÿ]+", sans_reperes) if m in _ALIAS})
    outils = []
    if len(noms) == 1:
        outils.append(("etat_equipement", {"nom": noms[0]}))
    if jumeau:
        outils.append(("etat_jumeau", {}))
    elif not noms and _ETAT.search(question):
        outils += [("etat_usine", {}), ("etat_jumeau", {})]
    return outils


def _filtrer_ligne(ligne):
    """Version ligne à ligne du retrait des sources, pour le texte envoyé au fil de l'eau (None : ligne retirée)."""
    if _LIGNE_SOURCE.match(ligne):
        return None
    return _LIEN_FICHIER.sub(r"\1", _SOURCE_EN_LIGNE.sub("", ligne))


def _appel_en_flux(client, parametres, au_fil):
    """Appelle le modèle en flux : chaque ligne terminée part tout de suite vers au_fil (sans source).
    Renvoie le message complet, comme un appel normal."""
    contenu, appels, tampon = [], [], ""
    for morceau in client.chat(stream=True, **parametres):
        m = morceau.message
        if m.tool_calls:
            appels.extend(m.tool_calls)
        if m.content:
            contenu.append(m.content)
            if not appels:
                *lignes, tampon = (tampon + m.content).split("\n")
                for ligne in lignes:
                    propre = _filtrer_ligne(ligne)
                    if propre is not None:
                        au_fil(propre + "\n")
    return ollama.Message(role="assistant", content="".join(contenu), tool_calls=appels or None)


# ---------------------------------------------------------------------------
# 4) La BOUCLE : question -> le modèle appelle des outils -> réponse finale
# ---------------------------------------------------------------------------
def repondre(historique, question, client=ollama, au_fil=None, langue="fr"):
    """au_fil : fonction appelée avec chaque ligne de la réponse finale dès qu'elle est écrite (affichage
    progressif). La valeur renvoyée reste la réponse contrôlée, qui fait foi."""
    langue = langue_question(question, langue if langue in LANGUES else "fr")
    m = _messages(langue)
    # Nettoie les puces copiées-collées ("• ", "- ", "* ") au début de la question
    question = question.strip().lstrip("•-*· ").strip()
    # Chaque question repart des consignes seules : le modèle ne peut pas recopier une
    # ancienne réponse (périmée), il doit consulter l'usine à nouveau.
    rappel = RAPPEL_LANGUE.get(langue)
    messages = [historique[0], {"role": "user", "content": f"{question}\n\n{rappel}" if rappel else question}]
    historique.append({"role": "user", "content": question})

    def terminer(texte):
        historique.append({"role": "assistant", "content": texte})
        return texte

    if _COMMANDE.match(question) or _COMMANDE_EN.match(question) or _COMMANDE_TN.match(question):
        return terminer(m["commande"])   # on ne commande pas les machines : refus fixe, sans le modèle

    outil_utilise = False
    relance_faite = False
    procedures_forcees = False
    resultats_outils = []

    direct = _outils_directs(question)
    if direct:                                     # état actuel : le programme consulte l'usine lui-même
        messages.append({"role": "assistant", "content": "",
                         "tool_calls": [{"function": {"name": n, "arguments": a}} for n, a in direct]})
        for nom, arguments in direct:
            resultat = _appeler_outil(nom, arguments)
            resultats_outils.append(resultat)
            messages.append({"role": "tool", "tool_name": nom, "content": resultat})
            historique.append({"role": "tool", "tool_name": nom, "content": resultat})
        if len({nom for nom, _ in direct} & {"etat_usine", "etat_jumeau"}) == 2:
            messages.append({"role": "system", "content": (
                "Ces données viennent de DEUX installations différentes. Réponds en deux parties, sans les "
                "mélanger : une ligne « Usine MilQ : » avec ses problèmes (équipements PAST01, P01, V12...), puis "
                "une ligne « Jumeau 3D : » avec les siens (équipements à tiret E-301, PDT-301, FDV-301...). "
                "Pour une source sans alarme, écris « aucun problème ». Ne rattache jamais un équipement "
                "à tiret à l'usine MilQ.")})
        outil_utilise = True
    sans_outils = bool(direct)                     # 1er appel : rédiger avec ces données, sans autre outil
    if langue in CONSIGNE_LANGUE:                  # langue choisie dans l'interface
        messages.append({"role": "system", "content": CONSIGNE_LANGUE[langue]})

    for _ in range(MAX_APPELS_OUTILS + 2):
        parametres = dict(
            model=MODELE,
            messages=messages,
            think=False,               # Qwen3 répond directement, sans phase de "réflexion"
            keep_alive=GARDER_CHARGE,  # évite de recharger le modèle (plusieurs secondes) à chaque question
        )
        if not sans_outils:
            parametres["tools"] = list(OUTILS.values())
        sans_outils = False
        if au_fil is not None and outil_utilise:   # cette réponse sera acceptée : on l'envoie au fil de l'eau
            message = _appel_en_flux(client, parametres, au_fil)
        else:
            message = client.chat(**parametres).message
        messages.append(message)

        if not message.tool_calls:      # plus d'outil à appeler : c'est la réponse finale
            texte = message.content or ""
            # Une réponse n'est acceptée que si un outil a été consulté : plus d'exception sur un mot de la réponse.
            if outil_utilise:
                return terminer(_garde_finale(_verifier_sources(texte, resultats_outils), resultats_outils, langue))
            if not relance_faite:
                # Le modèle a répondu sans consulter l'usine : on lui demande de vérifier.
                relance_faite = True
                messages.pop()
                messages.append({"role": "system", "content": (
                    "Rappel : les données de l'usine changent en permanence. Pour répondre à "
                    "cette question, appelle un outil pour obtenir des données à jour, même si "
                    "la même question a déjà été posée. Pour une question sur QUOI FAIRE ou "
                    "COMMENT FAIRE (lait dérivé, CIP, panne...), appelle chercher_procedure. "
                    "Si la question ne concerne ni l'usine ni ses procédures, "
                    f"réponds exactement : \"{m['hors_sujet']}\"")})
                continue
            if not procedures_forcees:
                # Dernier filet de sécurité : le programme cherche lui-même dans les procédures.
                # Si un passage correspond, le modèle doit répondre avec ; sinon, c'est hors sujet.
                procedures_forcees = True
                resultat = chercher_procedure(question)
                if '"source"' in resultat:
                    messages.pop()
                    resultats_outils.append(resultat)
                    historique.append({"role": "tool", "tool_name": "chercher_procedure",
                                       "content": resultat})
                    outil_utilise = True
                    messages.append({"role": "system", "content": (
                        "Passages des procédures de l'usine correspondant à la question : "
                        f"{resultat}\nRéponds à la question UNIQUEMENT avec ce contenu, "
                        "sans citer la source.")})
                    continue
            # Sécurité : une réponse donnée SANS consulter l'usine ne vient pas des données.
            return terminer(m["hors_sujet"])

        outil_utilise = True
        for appel in message.tool_calls:
            nom, arguments = appel.function.name, appel.function.arguments or {}
            print(f"   [outil] {nom}({', '.join(f'{k}={v}' for k, v in arguments.items())})")
            resultat = _appeler_outil(nom, arguments)
            resultats_outils.append(resultat)
            messages.append({"role": "tool", "tool_name": nom, "content": resultat})
            historique.append({"role": "tool", "tool_name": nom, "content": resultat})

    return terminer(m["echec"])


def main():
    print("Assistant laiterie (Qwen3 local). Tape 'quitter' pour sortir.\n")
    historique = [{"role": "system", "content": CONSIGNES}]
    while True:
        try:
            question = input("Vous : ").strip()
        except (EOFError, KeyboardInterrupt):
            break
        if question.lower() in ("quitter", "exit", "q"):
            break
        if not question:
            continue
        try:
            print(f"Assistant : {repondre(historique, question)}\n")
        except ollama.ResponseError as e:
            print(f"Erreur Ollama : {e.error}\n")
        except (httpx.ConnectError, ConnectionError):
            print("Ollama ne répond pas. Est-il lancé ? (ollama serve, ou l'icône Ollama)\n")


if __name__ == "__main__":
    main()
