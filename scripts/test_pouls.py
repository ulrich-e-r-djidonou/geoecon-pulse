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

if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
sys.path.insert(0, str(Path(__file__).resolve().parent))

import archives  # noqa: E402
import pouls  # noqa: E402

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


def test_moyennes_mensuelles():
    serie = {date(2019, 1, 1) + timedelta(days=n): 10 if n < 31 else 20 for n in range(70)}
    assert pouls.moyennes_mensuelles(serie, date(2019, 3, 10)) == [10.0, 20.0]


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
    for lien in lire("interconnexions.json")["interconnections"]:
        assert lien["source"].startswith("https://"), lien["title"]["fr"]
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
