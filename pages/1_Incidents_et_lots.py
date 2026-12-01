"""
Page « Incidents et lots exposés » de l'interface de la laiterie (Streamlit).

Ouverte automatiquement par `streamlit run app.py` (dossier pages/).
L'opérateur ouvre un incident (depuis une alarme enregistrée ou par déclaration),
puis consulte les lots potentiellement exposés, les volumes et le raisonnement.
Toutes les données viennent de l'API (uvicorn api:app), qui relit InfluxDB.
"""
import os
from datetime import datetime, timedelta

import httpx
import streamlit as st

URL_API = os.getenv("LAITERIE_API", "http://127.0.0.1:8000")
ICONES = {"potentiellement exposé": "🔴", "à vérifier": "🟠", "aucune exposition identifiée": "⚪"}

st.set_page_config(page_title="Incidents et lots", page_icon="🧪", layout="wide")
st.title("🧪 Incidents et lots potentiellement exposés")
st.caption("Traçage déterministe sur la topologie du procédé (usine.yaml) et l'historique InfluxDB.")
st.warning("Ce module ne conclut jamais qu'un lot est contaminé ou conforme. Les capteurs du procédé "
           "établissent une voie de transfert possible, pas la sécurité microbiologique : la décision "
           "sur un lot relève des analyses de laboratoire et du responsable qualité.")


def api(methode, chemin, **kwargs):
    try:
        r = httpx.request(methode, URL_API + chemin, timeout=60, **kwargs)
    except httpx.HTTPError:
        st.error("API injoignable. Lancer : uvicorn api:app")
        st.stop()
    if r.status_code >= 400:
        try:
            detail = r.json().get("detail")
        except ValueError:
            detail = r.text
        st.error(f"Erreur {r.status_code} : {detail}")
        return None
    return r.json()


def heure(iso):
    return datetime.fromisoformat(iso).strftime("%d/%m %H:%M:%S") if iso else "—"


def volume(v, calculable=True):
    if v is None:
        return "non calculable"
    return f"{v:.1f} L" + ("" if calculable else " (minimum)")


topologie = api("GET", "/topologie") or {}
types = topologie.get("types_incident", {})

col_gauche, col_droite = st.columns([1, 3])

# --- Colonne de gauche : ouvrir un incident ---
with col_gauche:
    st.subheader("Événements récents")
    minutes = st.select_slider("Période", options=[30, 60, 120, 240, 480, 1440], value=120,
                               format_func=lambda m: f"{m // 60} h" if m >= 60 else f"{m} min")
    evenements = api("GET", f"/evenements?minutes={minutes}") or []
    if not evenements:
        st.caption("Aucune alarme enregistrée sur la période.")
    for i, ev in enumerate(evenements[:15]):
        etat = "en cours" if ev["en_cours"] else f"fin {heure(ev['fin_iso'])}"
        with st.container(border=True):
            st.markdown(f"**{ev['equipement']}** · `{ev['code']}`  \n{heure(ev['debut_iso'])} → {etat}")
            st.caption(ev["message"][:180])
            if st.button("Ouvrir un incident", key=f"ev{i}"):
                inc = api("POST", "/incidents/depuis-evenement", json=ev)
                if inc:
                    st.session_state.incident = inc["id"]
                    st.rerun()

    with st.expander("Déclarer un incident manuellement"):
        with st.form("declaration"):
            type_inc = st.selectbox("Type", list(types), format_func=lambda t: types.get(t, t))
            equipement = st.text_input("Équipement", "PAST01")
            maintenant = datetime.now().replace(microsecond=0)
            jour = st.date_input("Date", maintenant.date())
            h_debut = st.time_input("Début estimé", (maintenant - timedelta(minutes=30)).time(), step=60)
            incertain = st.checkbox("Début incertain")
            h_tot = st.time_input("Début au plus tôt", (maintenant - timedelta(minutes=60)).time(), step=60)
            h_detection = st.time_input("Détection", (maintenant - timedelta(minutes=20)).time(), step=60)
            isole = st.checkbox("Incident isolé", value=True)
            h_isolation = st.time_input("Isolement", (maintenant - timedelta(minutes=10)).time(), step=60)
            description = st.text_area("Description", "")
            if st.form_submit_button("Déclarer"):
                d = lambda h: datetime.combine(jour, h).astimezone().isoformat()
                corps = {"type": type_inc, "equipement": equipement, "description": description,
                         "debut_estime": d(h_debut), "detection": d(h_detection),
                         "debut_au_plus_tot": d(h_tot) if incertain else None,
                         "isolation": d(h_isolation) if isole else None}
                inc = api("POST", "/incidents", json=corps)
                if inc:
                    st.session_state.incident = inc["id"]
                    st.rerun()

# --- Colonne de droite : évaluation d'un incident ---
with col_droite:
    incidents = api("GET", "/incidents") or []
    if not incidents:
        st.info("Aucun incident ouvert. Ouvrir un incident depuis un événement ou le déclarer.")
        st.stop()
    ids = [i["id"] for i in incidents]
    choix = st.session_state.get("incident", ids[0])
    choix = st.selectbox("Incident", ids, index=ids.index(choix) if choix in ids else 0,
                         format_func=lambda i: next(f"{x['equipement']} — {types.get(x['type'], x['type'])} "
                                                    f"({i})" for x in incidents if x["id"] == i))
    st.session_state.incident = choix

    with st.spinner("Traçage du produit dans le procédé…"):
        r = api("GET", f"/incidents/{choix}/lots")
    if not r:
        st.stop()

    c = r["chronologie"]
    hms = lambda iso: datetime.fromisoformat(iso).strftime("%H:%M:%S") if iso else "—"
    st.caption(f"Chronologie du {datetime.fromisoformat(c['debut_estime']).strftime('%d/%m/%Y')}")
    a, b, cc, d = st.columns(4)
    a.metric("Début au plus tôt", hms(c["debut_au_plus_tot"]))
    b.metric("Début estimé", hms(c["debut_estime"]))
    cc.metric("Détection", hms(c["detection"]))
    d.metric("Isolement", hms(c["isolation"]) if c["isolation"] else "non isolé")

    for l in r.get("liaisons", []):
        intervalle = l.get("intervalle_possible")
        st.markdown(f"**Voie évaluée :** {l['danger']} — point d'entrée `{l['point_entree']}` — "
                    f"voie **{l['etat']}** ({l['duree_ouverte_s']:.0f} s ouverte, "
                    f"{l['duree_indeterminee_s']:.0f} s indéterminée)"
                    + (f", de {heure(intervalle['debut'])} à {heure(intervalle['fin'])}" if intervalle else ""))
        st.dataframe([{"condition": x["condition"], "vraie (s)": x["vraie_s"], "fausse (s)": x["fausse_s"],
                       "indéterminée (s)": x["indeterminee_s"]} for x in l["conditions"]],
                     hide_index=True, width="stretch")

    vs = r.get("volume_expose_source")
    if vs:
        a, b, cc, d = st.columns(4)
        a.metric("Volume exposé (source)", volume(vs["confirme_L"], vs["calculable"]))
        b.metric("Exposition indéterminée", f"{vs['indetermine_L']:.1f} L")
        resume = r["resume"]
        cc.metric("Potentiellement exposés", resume["potentiellement exposé"])
        d.metric("Lots à vérifier", resume["à vérifier"])
        st.caption(vs["methode"])

    st.subheader("Lots")
    lignes = [{
        "": ICONES[l["statut"]], "lot": l["lot"], "statut": l["statut"], "type": l["type"],
        "exposition au point": (f"{heure(l['intervalle_exposition']['debut'])} → "
                                f"{heure(l['intervalle_exposition']['fin'])} ({l['intervalle_exposition']['duree']})"
                                if l.get("intervalle_exposition") else "—"),
        "volume exposé": volume(l["volume_expose_L"], l["volume_calculable"]) if l["statut"] != "aucune exposition identifiée" or l["volume_expose_L"] else "—",
        "présent en cuve": volume(l["volume_present_en_cuve_L"]) if l.get("volume_present_en_cuve_L") else "—",
        "chemin": " → ".join(l["chemin"]),
    } for l in r["lots"]]
    st.dataframe(lignes, hide_index=True, width="stretch")

    for l in r["lots"]:
        if l["statut"] == "aucune exposition identifiée" and not st.session_state.get("tout"):
            continue
        with st.expander(f"{ICONES[l['statut']]} {l['lot']} — {l['statut']}"):
            st.write(l["explication"])
            st.caption(f"Lot enregistré en {l['point']} du {heure(l['debut_lot'])} au {heure(l['fin_lot'])}.")
            for m in l["informations_manquantes"] + l["incertitudes"]:
                st.markdown(f"- {m}")
    st.checkbox("Afficher aussi le raisonnement des lots sans exposition identifiée", key="tout")

    with st.expander("Devenir du produit exposé, bilans matière, hypothèses"):
        dv = r.get("devenir_du_produit_expose")
        if dv:
            st.json(dv)
        for bilan in r.get("bilans_cuves", []):
            st.markdown(f"- {bilan['message']}")
        st.markdown("**Hypothèses**")
        for h in r["hypotheses"]:
            st.markdown(f"- {h}")
    if r.get("informations_manquantes") or r.get("incertitudes"):
        with st.expander("Informations manquantes et incertitudes", expanded=True):
            for m in r.get("informations_manquantes", []) + r.get("incertitudes", []):
                st.markdown(f"- {m}")
    st.caption(r["avertissement"])
