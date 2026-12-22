#!/usr/bin/env python3
"""
Non-régression du pouls : dates de séance, étude d'événement, archive des
manchettes, prévisions saisies à la main. Aucun accès réseau.

    python scripts/test_pouls.py
"""

import json
import random
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
sys.path.insert(0, str(Path(__file__).resolve().parent))

import archives  # noqa: E402
import pouls  # noqa: E402
from update_data import jour_de_seance, lire_cotation, source_en  # noqa: E402

BASE = Path(__file__).resolve().parent.parent


def seances(n, debut=date(2025, 1, 6)):
    """n jours ouvrables consécutifs."""
    jours, j = [], debut
    while len(jours) < n:
        if j.weekday() < 5:
            jours.append(j)
        j += timedelta(days=1)
    return jours


def cours_calmes(n, graine=1):
    """Marche aléatoire de 1 % par séance, reproductible."""
    alea, valeur, serie = random.Random(graine), 100.0, []
    for j in seances(n):
        serie.append((j, valeur))
        valeur *= 1 + alea.gauss(0, 0.01)
    return serie


def test_date_de_seance():
    """Yahoo date le Brent à minuit, heure de New York : 4 h UTC l'été, 5 h
    l'hiver. Avec un décalage fixe de cinq heures, le pic du 31 mars 2026
    tombait le 30."""
    def charge(*instants):
        return {"chart": {"result": [{
            "meta": {"exchangeTimezoneName": "America/New_York"},
            "timestamp": [int(i.timestamp()) for i in instants],
            "indicators": {"quote": [{"close": [100.0] * len(instants)}]}}]}}
    ete = datetime(2026, 3, 31, 4, tzinfo=timezone.utc)
    hiver = datetime(2026, 12, 15, 5, tzinfo=timezone.utc)
    lus = pouls.lire_cours(charge(ete, hiver), datetime(2026, 12, 21, tzinfo=timezone.utc))
    assert [j for j, _ in lus] == [date(2026, 3, 31), date(2026, 12, 15)]


def test_seance_en_cours_exclue():
    """À 21 h 30 UTC, New York a fermé (21 h) mais le marché des changes non."""
    vendredi = datetime(2026, 12, 18, 14, 30, tzinfo=timezone.utc)
    lundi = datetime(2026, 12, 21, 14, 30, tzinfo=timezone.utc)

    def lire(heure_de_fin):
        charge = {"chart": {"result": [{
            "meta": {"exchangeTimezoneName": "America/New_York",
                     "currentTradingPeriod": {"regular": {"end": int(
                         lundi.replace(hour=heure_de_fin, minute=0).timestamp())}}},
            "timestamp": [int(vendredi.timestamp()), int(lundi.timestamp())],
            "indicators": {"quote": [{"close": [1.0, 2.0]}]}}]}}
        return pouls.lire_cours(charge, lundi.replace(hour=21, minute=30))

    assert len(lire(21)) == 2
    assert len(lire(23)) == 1


def test_cloture_videe_le_soir():
    """Le 22 décembre 2026 à 19 h 53 UTC, la barre du jour du Sensex était vide
    alors que la fiche donnait encore sa clôture, 82 756,25."""
    lundi = datetime(2026, 12, 21, 3, 45, tzinfo=timezone.utc)
    mardi = lundi + timedelta(days=1)

    def lire(genre="INDEX", instant=mardi.replace(hour=10, minute=12),
             fin=mardi.replace(hour=10, minute=0) + timedelta(days=1),
             maintenant=mardi.replace(hour=19, minute=53)):
        return pouls.lire_cours({"chart": {"result": [{
            "meta": {"exchangeTimezoneName": "Asia/Kolkata", "instrumentType": genre,
                     "regularMarketPrice": 82756.25,
                     "regularMarketTime": int(instant.timestamp()),
                     "currentTradingPeriod": {"regular": {"end": int(fin.timestamp())}}},
            "timestamp": [int(lundi.timestamp()), int(mardi.timestamp())],
            "indicators": {"quote": [{"close": [83277.82, None]}]}}]}}, maintenant)

    veille = (date(2026, 12, 21), 83277.82)
    assert lire() == [veille, (date(2026, 12, 22), 82756.25)]
    # Contrat à terme : le dernier échange n'est pas le règlement.
    assert lire(genre="FUTURE") == [veille]
    # Un cours d'un autre jour ne remplit pas la barre vide.
    assert lire(instant=mardi + timedelta(days=1)) == [veille]
    # Séance encore ouverte : son cours n'est pas une clôture.
    assert lire(instant=mardi.replace(hour=6), fin=mardi.replace(hour=10, minute=0),
                maintenant=mardi.replace(hour=6, minute=5)) == [veille]


def cotation(fuseau, cours, instant, clotures, base_yahoo=None):
    """Réponse Yahoo réduite à ce que lit lire_cotation."""
    return lire_cotation({"chart": {"result": [{
        "meta": {"exchangeTimezoneName": fuseau, "regularMarketPrice": cours,
                 "regularMarketTime": int(instant.timestamp()),
                 "chartPreviousClose": base_yahoo},
        "timestamp": [int(i.timestamp()) for i, _ in clotures],
        "indicators": {"quote": [{"close": [c for _, c in clotures]}]}}]}})


def test_variation_sur_une_seance():
    """Le 22 décembre 2026, Yahoo donnait pour base au Sensex la clôture du 18 :
    -1,07 % publié, -0,63 % en réalité."""
    ouverture = [datetime(2026, 12, j, 3, 45, tzinfo=timezone.utc) for j in (18, 21, 22)]
    lue = cotation("Asia/Kolkata", 82756.25, datetime(2026, 12, 22, 10, 12, tzinfo=timezone.utc),
                   list(zip(ouverture, (83654.4, 83277.82, 82756.25))), base_yahoo=83654.4)
    assert lue == {"value": 82756, "change": -0.63, "trend": "down", "seance": "2026-12-22"}, lue


def test_date_de_cotation():
    """À 12 h 38 UTC le 22 décembre, Toronto n'a pas ouvert : cours du 21."""
    ouverture = [datetime(2026, 12, j, 14, 30, tzinfo=timezone.utc) for j in (18, 21)]
    lue = cotation("America/Toronto", 34956.56, datetime(2026, 12, 21, 21, 20, tzinfo=timezone.utc),
                   list(zip(ouverture, (34779.3, 34956.56))))
    assert (lue["change"], lue["seance"]) == (0.51, "2026-12-21"), lue
    assert jour_de_seance(lue["seance"]) == ("21 décembre", "December 21")
    assert jour_de_seance("2026-12-01") == ("1er décembre", "December 1")


def test_cloture_absente():
    """Yahoo a laissé vide la séance du Sensex du 1er janvier 2024 : la
    variation du 2 manque, elle ne se calcule pas depuis le 29 décembre."""
    ouverture = [datetime(2023, 12, 29, 3, 45, tzinfo=timezone.utc),
                 datetime(2024, 1, 1, 3, 45, tzinfo=timezone.utc),
                 datetime(2024, 1, 2, 3, 45, tzinfo=timezone.utc)]
    lue = cotation("Asia/Kolkata", 71892.48, datetime(2024, 1, 2, 10, 0, tzinfo=timezone.utc),
                   list(zip(ouverture, (72240.26, None, 71892.48))))
    assert (lue["change"], lue["trend"]) == (None, "stable"), lue


def test_mouvement_mesure():
    """+10 % à la séance de l'événement, puis plus rien."""
    serie = cours_calmes(300)
    base = serie[270][1]
    serie = serie[:271] + [(j, base * 1.10) for j, _ in serie[271:]]
    r = pouls.etudier(serie, serie[271][0])
    assert r["v"] == 10.0 and r["p"] == 100
    assert r["chemin"][pouls.AVANT - 1] == 0.0      # clôture de la veille
    assert r["chemin"][pouls.AVANT] == 10.0         # séance de l'événement
    assert len(r["chemin"]) == pouls.AVANT + pouls.APRES + 1
    assert len(r["bas"]) == len(r["haut"]) == pouls.APRES + 1


def test_fin_de_semaine():
    """Un événement du samedi se lit à partir du lundi."""
    serie = cours_calmes(300)
    lundi = next(j for j, _ in serie[270:] if j.weekday() == 0)
    assert pouls.etudier(serie, lundi - timedelta(days=2))["seance"] == lundi.isoformat()


def test_fenetre_incomplete():
    serie = cours_calmes(300)
    assert pouls.etudier(serie, serie[-3][0]) is None     # trois séances au lieu de cinq
    assert pouls.etudier(serie, serie[-5][0]) is not None
    assert pouls.etudier(serie, serie[100][0]) is None    # passé trop court
    chemin = pouls.etudier(serie, serie[-5][0])["chemin"]
    assert chemin[-1] is None and chemin[pouls.AVANT + 4] is not None


def test_centile_sans_arrondi_vers_le_haut():
    """Le site écrit « plus que 95 % des mouvements » : il faut que ce soit vrai."""
    ordinaires = [i / 1000 for i in range(1000)]
    assert pouls.centile(0.9465, ordinaires) == 94        # 94,7 % sont plus petits
    assert pouls.centile(-0.9495, ordinaires) == 95       # 95,0 %, à la baisse
    assert pouls.centile(0.9985, ordinaires) == 99        # un seul l'égale ou le dépasse
    assert pouls.centile(2, ordinaires) == 100


def test_calibrage():
    """Sur des cours sans événement, environ 5 % des mouvements dépassent le
    95e centile. C'est ce que le site annonce comme part du hasard."""
    depasse = total = 0
    for graine in range(40):
        serie = cours_calmes(420, graine)
        for i in range(260, 410, 10):
            total += 1
            depasse += pouls.etudier(serie, serie[i][0])["p"] >= pouls.SEUIL
    assert 0.02 < depasse / total < 0.09, depasse / total


def test_voisins_et_exclus():
    serie = cours_calmes(320)
    jour = [serie[i][0].isoformat() for i in (280, 282, 300)]
    chrono = [{"date": d, "title": {}, "theme": "trade", "regions": []} for d in jour]
    chrono.append(dict(chrono[2], etude=False))
    evenements, bilan = pouls.composer_evenements(chrono, {"x": serie})
    reactions = {e["id"]: e["reactions"] for e in evenements}
    assert reactions[jour[0]]["x"]["voisins"] == [jour[1]]
    assert reactions[jour[2]]["x"]["voisins"] == []
    assert reactions[jour[2] + "-2"] == {}
    assert bilan["cases"] == 3


def tranche(*lignes, **plus):
    """Réponse de PortWatch, telle que le service la rend."""
    return {"features": [{"attributes": {"portid": p, "date": j, "n_total": n}}
                         for p, j, n in lignes], **plus}


# Reçu le 22 décembre 2026 avec un code HTTP 200.
QUOTA = {"error": {"code": 429, "details": [],
                   "message": "Unable to perform query. Too many requests."}}


def rejouer(*reponses, patience=60):
    """recuperer_passages au 1er juin 2022, donc en deux tranches, face à des
    réponses écrites d'avance."""
    attente, demandes = list(reponses), []

    def get(url, params, **_):
        demandes.append(params["where"].split("'")[1])
        charge = attente.pop(0)
        return SimpleNamespace(json=lambda: charge)

    vrai, pouls.requests.get = pouls.requests.get, get
    try:
        return pouls.recuperer_passages(date(2022, 6, 1), patience, pause=0), demandes
    finally:
        pouls.requests.get = vrai


def test_passages_repris_apres_un_refus():
    """Le refus de quota arrive avec un code 200 : le lire comme un succès
    viderait la carte."""
    lus, demandes = rejouer(
        QUOTA, tranche(("chokepoint6", "2021-12-31", 90)),
        QUOTA, tranche(("chokepoint6", "2022-01-01", 4), ("chokepoint6", "2022-01-02", None)))
    assert lus == {"chokepoint6": {date(2021, 12, 31): 90, date(2022, 1, 1): 4}}, lus
    assert demandes == ["2019-01-01"] * 2 + ["2022-01-01"] * 2, demandes


def test_passages_incomplets_refuses():
    """Une tranche refusée ou coupée fait garder l'ancienne série entière."""
    bonne = tranche(("chokepoint6", "2021-12-31", 90))
    coupee = tranche(("chokepoint6", "2022-01-01", 4), exceededTransferLimit=True)
    for mauvaise in (QUOTA, coupee, {}, {"features": [{"attributes": {}}]}):
        assert rejouer(bonne, mauvaise, patience=-1)[0] == {}, mauvaise


def test_lecture_plus_courte_ecartee():
    jours = {date(2026, 12, 13): 1, date(2026, 12, 20): 3}
    tous = {d["pw"]: jours for d in pouls.DETROITS}
    assert pouls.dernier_jour(tous, "2026-12-13") == date(2026, 12, 20)
    assert pouls.dernier_jour(tous, "") == date(2026, 12, 20)
    assert pouls.dernier_jour(tous, "2026-12-27") is None
    assert pouls.dernier_jour(dict(list(tous.items())[1:]), "") is None
    assert pouls.dernier_jour({}, "") is None


def test_moyennes_mensuelles():
    serie = {date(2019, 1, 1) + timedelta(days=n): 10 if n < 31 else 20 for n in range(70)}
    assert pouls.moyennes_mensuelles(serie, date(2019, 3, 10)) == [10.0, 20.0]


def test_indice_de_saison():
    """Un creux d'hiver habituel ne passe pas pour un choc."""
    debut, fin = pouls.REFERENCE
    serie = {j: 20 if j.month in (12, 1, 2) else 40
             for j in pouls.jours_entre(debut - timedelta(days=30), fin + timedelta(days=30))}
    assert pouls.indice_saison(serie, 40, date(2026, 1, 15)) == 0.5
    assert pouls.indice_saison(serie, 40, date(2026, 7, 15)) == 1.0
    assert pouls.indice_saison(serie, 40, date(2026, 12, 31)) == 0.5


def test_inflation_sur_douze_mois():
    """Un mois non publié laisse un trou, un an plus tard aussi."""
    indices = {(a, m): 100.0 * 1.02 ** (a - 2024) for a in (2024, 2025, 2026)
               for m in range(1, 13) if (a, m) != (2025, 10)}
    taux = pouls.glissement(indices)
    assert taux[2025, 3] == 2.0
    assert (2025, 10) not in taux and (2026, 10) not in taux
    serie = pouls.ranger_mois(taux, (2025, 9))
    assert serie[:3] == [2.0, None, 2.0] and len(serie) == 16
    assert pouls.ranger_mois({}, (2025, 1)) == []


def test_inflation_gardee():
    """En janvier, la fenêtre de trois ans du BLS avance : les mois de 2025
    perdent leur base et doivent rester. Une source muette garde sa série."""
    ancienne = {"debut": "2025-01", "zones": [
        {"zone": "US", "source": "s", "url": "u", "mois": [3.0, 2.8, None, 2.3]},
        {"zone": "CN", "source": "s", "url": "u", "mois": [0.5]}]}

    def muette():
        raise OSError

    sources = pouls.INFLATIONS
    pouls.INFLATIONS = [
        ("US", "s", "u", lambda: {(2025, 4): 2.4, (2025, 5): 2.6}),
        ("CN", "s", "u", muette), ("IN", "s", "u", muette)]
    try:
        zones = {z["zone"]: z["mois"] for z in pouls.composer_inflation(ancienne)["zones"]}
    finally:
        pouls.INFLATIONS = sources
    assert zones == {"US": [3.0, 2.8, None, 2.4, 2.6], "CN": [0.5]}, zones


def test_sources_en_anglais():
    for fr, en in [
            ("Banque du Canada (RPM octobre 2026)", "Bank of Canada (MPR October 2026)"),
            ("RBI (décision du 4 décembre 2026)", "RBI (decision of December 4, 2026)"),
            ("BRI (RBI, taux de prise en pension)", "BIS (RBI, repo rate)"),
            ("Federal Reserve (NY Fed)", "Federal Reserve (NY Fed)")]:
        assert source_en(fr) == en, source_en(fr)


def test_choix_des_manchettes():
    def h(titre, source, publie="2026-09-08T10:00:00+00:00"):
        return {"title": {"fr": titre, "en": titre}, "url": "https://exemple.org/a",
                "source": source, "publishedAt": publie}
    data = {"regions": {"WORLD": {"headlines": [
        h("Canada imposes counter-tariffs on $20 billion of US goods", "Reuters"),
        h("Canada imposes counter-tariffs worth $20 billion on US goods", "CNBC"),
        h("Oil prices jump as tankers avoid the Strait of Hormuz", "Reuters"),
        h("Félix Auger-Aliassime se retire de l'Omnium Banque Nationale", "Le Devoir"),
        h("Le Canada riposte avec des contre-tarifs sur l'acier américain", "La Presse")]}}}
    entree = archives.archiver(data, "2026-09-08", {})
    # Une dépêche sur deux des contre-tarifs, un seul titre par éditeur.
    assert sorted(t[1] for t in entree["en"]) == ["CNBC", "Reuters"], entree["en"]
    assert [t[1] for t in entree["fr"]] == ["La Presse"]
    assert archives.lien_direct("https://news.google.com/rss/articles/xyz") == ""
    assert archives.lien_direct("javascript:alert(1)") == ""


def test_contenu_editorial():
    """Chaque ligne écrite à la main est datée, bilingue et sourcée."""
    def lire(nom):
        return json.loads((BASE / "data" / nom).read_text(encoding="utf-8"))
    for e in lire("chronologie.json")["evenements"]:
        date.fromisoformat(e["date"])
        assert e["title"]["fr"] and e["title"]["en"], e["date"]
        assert e["source"].startswith("https://"), e["date"]
        assert e["theme"] in {"trade", "monetary", "energy", "tech", "geopolitics"}
        assert set(e["regions"]) <= {"CA", "US", "CN", "IN", "WORLD"}
        assert not e.get("majeur") or (e["court"]["fr"] and e["court"]["en"]), e["date"]
    for lien in lire("interconnexions.json")["interconnections"]:
        assert lien["source"].startswith("https://"), lien["title"]["fr"]
    connus = {d["id"] for d in pouls.DETROITS}
    for repere in lire("lectures.json")["reperes"]:
        assert set(repere["detroits"]) <= connus, repere
        assert repere["source"].startswith("https://"), repere
    for region, fiches in lire("previsions.json")["regions"].items():
        for cle, f in fiches.items():
            assert f["url"].startswith("https://"), (region, cle)


def main():
    tests = [(n, f) for n, f in globals().items() if n.startswith("test_")]
    echecs = 0
    for nom, fonction in tests:
        try:
            fonction()
            print(f"  ok    {nom}")
        except AssertionError as e:
            echecs += 1
            print(f"  ECHEC {nom} {e}")
    print(f"{len(tests)} tests, {echecs or 'aucun'} échec(s)")
    return 1 if echecs else 0


if __name__ == "__main__":
    sys.exit(main())
