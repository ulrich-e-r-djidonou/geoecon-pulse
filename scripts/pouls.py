#!/usr/bin/env python3
"""
GeoEcon Pulse — Le pouls : détroits, marchés, étude d'événement.

Produit deux fichiers consommés par le site :

  data/pouls.json       passages quotidiens dans 28 détroits (FMI PortWatch),
                        cours quotidiens de huit marchés (Yahoo Finance),
                        indice de risque géopolitique (Caldara et Iacoviello)
                        et inflation mensuelle de quatre économies
  data/evenements.json  la chronologie, avec le mouvement de chaque marché
                        dans les cinq séances qui suivent chaque événement et
                        son rang parmi les mouvements ordinaires

Quatre choix de conception méritent d'être expliqués.

1. La normale est une période datée, pas une impression.
   C'est la moyenne du 1er novembre 2022 au 31 octobre 2023, soit les douze
   mois qui précèdent les premières attaques de navires en mer Rouge
   (19 novembre 2023). La même période sert aux 28 détroits. Certains suivent
   les saisons : Béring ne se franchit guère qu'en été, Tsugaru se vide un peu
   chaque hiver. Chaque détroit porte donc un indice, `saison`, et le site
   n'annonce un écart que s'il résiste à cette correction.

2. Un mouvement de marché n'est jamais montré sans son point de comparaison.
   Le Brent bouge de plusieurs points par semaine sans qu'il se passe rien.
   Chaque variation est donc classée parmi toutes celles de même durée
   observées dans les 250 séances qui précèdent l'événement.

3. Tous les événements de la chronologie passent à l'étude, sans tri, sauf
   ceux qui décrivent eux-mêmes un cours (« etude »: false). En choisir
   quelques-uns parce qu'ils « marchent » ferait apparaître un effet partout.

4. Une source en panne ne vide pas le fichier : l'ancienne série est gardée,
   et la date de chaque série reste affichée sur le site.

Aucune clé d'API. Une exécution par jour suffit, après la clôture de New York.
"""

import bisect
import json
import sys
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import requests

sys.path.insert(0, str(Path(__file__).resolve().parent))
import update_data as maj  # noqa: E402  (lecteurs de la Banque du Canada, du BLS et de l'OCDE)

BASE_DIR = Path(__file__).resolve().parent.parent
POULS_FILE = BASE_DIR / "data" / "pouls.json"
EVENEMENTS_FILE = BASE_DIR / "data" / "evenements.json"
CHRONO_FILE = BASE_DIR / "data" / "chronologie.json"

UA = {"User-Agent": "Mozilla/5.0 (compatible; GeoEconPulse/1.0)"}

# Service de requête de PortWatch. L'export complet qui servait jusque-là
# (opendata.arcgis.com/api/v3) a cessé de répondre le 22 décembre 2026 :
# « This API is no longer supported ». Les lignes sont les mêmes, mais tous
# les utilisateurs du service se partagent un quota par minute.
PORTWATCH_URL = ("https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/"
                 "services/Daily_Chokepoints_Data/FeatureServer/0/query")
GPR_URL = "https://www.matteoiacoviello.com/gpr_files/data_gpr_daily_recent.xls"
YAHOO_URL = "https://query1.finance.yahoo.com/v8/finance/chart/{}"

REFERENCE = (date(2022, 11, 1), date(2023, 10, 31))

# La relecture part du 1er janvier 2026, huit semaines avant la fermeture
# d'Ormuz, et s'allonge d'un jour par jour. Deux ans font environ 150 Ko, le
# tiers une fois compressé : à revoir passé ce cap.
DEBUT = date(2026, 1, 1)
MOIS_DEBUT = date(2019, 1, 1)

# Étude d'événement, en séances de bourse.
MESURE = 5        # durée du mouvement mesuré
AVANT = 10        # séances tracées avant l'événement
APRES = 10        # séances tracées après
PLACEBO = 250     # séances antérieures qui servent de point de comparaison
SEUIL = 95        # centile au-delà duquel un mouvement est dit inhabituel


def detroit(cle, pw, fr, en, sujet_fr, sujet_en):
    return {"id": cle, "pw": f"chokepoint{pw}", "nom": {"fr": fr, "en": en},
            "sujet": {"fr": sujet_fr, "en": sujet_en}}


# `sujet` est la forme qui ouvre une phrase, article compris.
DETROITS = [
    detroit("ormuz", 6, "Ormuz", "Hormuz",
            "Le détroit d'Ormuz", "The Strait of Hormuz"),
    detroit("bab-el-mandeb", 4, "Bab el-Mandeb", "Bab el-Mandeb",
            "Le détroit de Bab el-Mandeb", "The Bab el-Mandeb Strait"),
    detroit("suez", 1, "Suez", "Suez",
            "Le canal de Suez", "The Suez Canal"),
    detroit("bonne-esperance", 7, "Bonne-Espérance", "Good Hope",
            "Le cap de Bonne-Espérance", "The Cape of Good Hope"),
    detroit("bosphore", 3, "Bosphore", "Bosporus",
            "Le Bosphore", "The Bosporus"),
    detroit("kertch", 28, "Kertch", "Kerch",
            "Le détroit de Kertch", "The Kerch Strait"),
    detroit("panama", 2, "Panama", "Panama",
            "Le canal de Panama", "The Panama Canal"),
    detroit("malacca", 5, "Malacca", "Malacca",
            "Le détroit de Malacca", "The Strait of Malacca"),
    detroit("taiwan", 11, "Taïwan", "Taiwan",
            "Le détroit de Taïwan", "The Taiwan Strait"),
    detroit("coree", 12, "Corée", "Korea",
            "Le détroit de Corée", "The Korea Strait"),
    detroit("gibraltar", 8, "Gibraltar", "Gibraltar",
            "Le détroit de Gibraltar", "The Strait of Gibraltar"),
    detroit("pas-de-calais", 9, "Pas de Calais", "Dover",
            "Le pas de Calais", "The Strait of Dover"),
    detroit("oresund", 10, "Øresund", "Øresund",
            "L'Øresund", "The Øresund"),
    detroit("bohai", 17, "Bohai", "Bohai",
            "Le détroit de Bohai", "The Bohai Strait"),
    detroit("lucon", 14, "Luçon", "Luzon",
            "Le détroit de Luçon", "The Luzon Strait"),
    detroit("tsugaru", 13, "Tsugaru", "Tsugaru",
            "Le détroit de Tsugaru", "The Tsugaru Strait"),
    detroit("makassar", 20, "Makassar", "Makassar",
            "Le détroit de Makassar", "The Makassar Strait"),
    detroit("mindoro", 27, "Mindoro", "Mindoro",
            "Le détroit de Mindoro", "The Mindoro Strait"),
    detroit("lombok", 15, "Lombok", "Lombok",
            "Le détroit de Lombok", "The Lombok Strait"),
    detroit("sonde", 19, "Sonde", "Sunda",
            "Le détroit de la Sonde", "The Sunda Strait"),
    detroit("ombai", 16, "Ombai", "Ombai",
            "Le détroit d'Ombai", "The Ombai Strait"),
    detroit("balabac", 25, "Balabac", "Balabac",
            "Le détroit de Balabac", "The Balabac Strait"),
    detroit("torres", 18, "Torres", "Torres",
            "Le détroit de Torres", "The Torres Strait"),
    detroit("yucatan", 22, "Yucatán", "Yucatán",
            "Le canal du Yucatán", "The Yucatán Channel"),
    detroit("vent", 23, "Passage du Vent", "Windward",
            "Le passage du Vent", "The Windward Passage"),
    detroit("mona", 24, "Mona", "Mona",
            "Le canal de la Mona", "The Mona Passage"),
    detroit("magellan", 21, "Magellan", "Magellan",
            "Le détroit de Magellan", "The Strait of Magellan"),
    detroit("bering", 26, "Béring", "Bering",
            "Le détroit de Béring", "The Bering Strait"),
]

# Coordonnées du jeu « Chokepoints » de PortWatch. Elles ne bougent pas :
# inutile de les relire à chaque passage.
POSITIONS = {
    "ormuz": (56.86, 26.30), "bab-el-mandeb": (43.35, 12.79),
    "suez": (32.44, 30.59), "bonne-esperance": (20.88, -34.93),
    "bosphore": (29.09, 41.17), "kertch": (36.54, 45.27),
    "panama": (-79.77, 9.12), "malacca": (102.67, 1.52),
    "taiwan": (119.83, 24.72), "coree": (129.21, 34.13),
    "gibraltar": (-5.75, 35.94), "pas-de-calais": (1.51, 51.03),
    "oresund": (12.85, 55.51), "bohai": (120.90, 38.37),
    "lucon": (121.35, 20.49), "tsugaru": (140.35, 41.33),
    "makassar": (119.26, 0.35), "mindoro": (120.40, 12.47),
    "lombok": (115.80, -8.42), "sonde": (105.78, -5.97),
    "ombai": (125.09, -8.40), "balabac": (117.11, 7.41),
    "torres": (142.25, -9.86), "yucatan": (-85.65, 21.82),
    "vent": (-73.70, 19.99), "mona": (-67.71, 18.45),
    "magellan": (-69.59, -52.64), "bering": (-165.55, 65.97),
}


def marche(cle, symbole, fr, en, unite_fr, unite_en, decimales):
    return {"id": cle, "symbole": symbole, "nom": {"fr": fr, "en": en},
            "unite": {"fr": unite_fr, "en": unite_en}, "decimales": decimales}


MARCHES = [
    marche("brent", "BZ=F", "Brent", "Brent",
           "$ US le baril, contrat à terme", "US$ a barrel, futures", 1),
    marche("cad", "CAD=X", "USD/CAD", "USD/CAD",
           "$ CA pour 1 $ US", "C$ per US$1", 3),
    marche("inr", "INR=X", "USD/INR", "USD/INR",
           "roupies pour 1 $ US", "rupees per US$1", 2),
    marche("cny", "CNY=X", "USD/CNY", "USD/CNY",
           "yuans pour 1 $ US", "yuan per US$1", 3),
    marche("spx", "^GSPC", "S&P 500", "S&P 500", "points", "points", 0),
    marche("tsx", "^GSPTSE", "S&P/TSX", "S&P/TSX", "points", "points", 0),
    marche("sensex", "^BSESN", "Sensex", "Sensex", "points", "points", 0),
    marche("sse", "000001.SS", "Shanghai", "Shanghai", "points", "points", 0),
]


# Inflation sur douze mois. Le départ, treize mois avant la fermeture d'Ormuz,
# laisse voir d'où chaque économie partait.
INFLATION_DEBUT = (2025, 1)


def log(message):
    print(f"[{datetime.now():%H:%M:%S}] {message}")


# ============================================================
# COLLECTE
# ============================================================

def obtenir(url, tentatives=5, delai=90, **options):
    """GET avec reprises. Seul un code 200 est un succès."""
    pause = 4
    for essai in range(1, tentatives + 1):
        try:
            r = requests.get(url, headers=UA, timeout=delai, **options)
            if r.status_code == 200:
                return r
            log(f"  HTTP {r.status_code} sur {url[:70]} (essai {essai})")
        except requests.RequestException as e:
            log(f"  {type(e).__name__} sur {url[:70]} (essai {essai})")
        if essai < tentatives:
            time.sleep(pause)
            pause = min(pause * 2, 60)
    return None


def lire_passages(charge):
    """Réponse de PortWatch -> [(identifiant PortWatch, date, navires)].

    Un quota épuisé arrive avec un code HTTP 200 et l'erreur dans le corps.
    Une réponse coupée est refusée aussi : les jours qui manquent
    abaisseraient des moyennes sans que rien ne le signale.
    """
    if "error" in charge:
        raise ValueError(charge["error"].get("message", "refus"))
    if charge.get("exceededTransferLimit"):
        raise ValueError("réponse coupée")
    lignes = [f["attributes"] for f in charge["features"]]
    return [(x["portid"], date.fromisoformat(x["date"]), x["n_total"])
            for x in lignes if x["n_total"] is not None]


def recuperer_passages(aujourdhui, patience=480, pause=20):
    """{identifiant PortWatch: {date: navires}} depuis 2019, ou {} si le
    service refuse plus longtemps que `patience`, en secondes.

    Une réponse plafonne à 32 000 lignes. Trois ans de 28 détroits en font
    30 688 : trois requêtes suffisent, reprises tant que le quota est épuisé.
    """
    limite = time.monotonic() + patience
    voulus = ",".join(f"'{d['pw']}'" for d in DETROITS)
    series = {}
    for annee in range(MOIS_DEBUT.year, aujourdhui.year + 1, 3):
        params = {
            "f": "json", "outFields": "date,portid,n_total",
            "resultType": "standard", "resultRecordCount": 32000,
            "where": f"date >= DATE '{annee}-01-01' AND "
                     f"date < DATE '{annee + 3}-01-01' AND portid IN ({voulus})"}
        while True:
            try:
                r = requests.get(PORTWATCH_URL, headers=UA, timeout=90, params=params)
                lignes = lire_passages(r.json())
                break
            except (requests.RequestException, ValueError, KeyError, TypeError) as e:
                log(f"  {annee}-{annee + 2} : {str(e)[:80] or type(e).__name__}")
            if time.monotonic() + pause > limite:
                return {}
            time.sleep(pause)
        for passage, jour, navires in lignes:
            series.setdefault(passage, {})[jour] = navires
    return series


def dernier_jour(passages, connu):
    """Dernier jour commun à tous les détroits, ou None si la lecture ne vaut
    pas la précédente : détroit absent, ou série qui s'arrête avant `connu`
    parce que PortWatch rechargeait sa table."""
    if len(passages) < len(DETROITS):
        return None
    fin = min(max(s) for s in passages.values())
    return fin if fin.isoformat() >= connu else None


def lire_gpr(contenu):
    """Classeur .xls de Caldara et Iacoviello -> {date: indice du jour}."""
    import xlrd
    feuille = xlrd.open_workbook(file_contents=contenu).sheet_by_index(0)
    entetes = feuille.row_values(0)
    col_jour, col_valeur = entetes.index("DAY"), entetes.index("GPRD")
    serie = {}
    for n in range(1, feuille.nrows):
        ligne = feuille.row_values(n)
        brut = str(ligne[col_jour]).split(".")[0]
        if len(brut) == 8 and ligne[col_valeur] != "":
            jour = date(int(brut[:4]), int(brut[4:6]), int(brut[6:]))
            serie[jour] = float(ligne[col_valeur])
    return serie


def lire_cours(charge, maintenant):
    """Réponse Yahoo -> [(date, clôture)], séance encore ouverte exclue.

    La date se lit dans le fuseau de la place, avec son heure d'été. Un
    décalage fixe décalait d'un jour toutes les séances du Brent entre mars
    et novembre, donc la date de chaque pic.

    Le 22 décembre 2026 à 19 h 53 UTC, Yahoo était passé à la séance du
    lendemain pour Mumbai et Shanghai et avait vidé la clôture du jour, encore
    donnée par `regularMarketPrice`. Elle se reprend là, pour un indice
    seulement : le dernier échange d'un contrat à terme n'est pas son cours de
    règlement.
    """
    resultat = charge["chart"]["result"][0]
    meta = resultat["meta"]
    fuseau = ZoneInfo(meta["exchangeTimezoneName"])
    ouverte = None
    fin = (meta.get("currentTradingPeriod") or {}).get("regular", {}).get("end")
    if fin and maintenant.timestamp() < fin:
        ouverte = datetime.fromtimestamp(fin, fuseau).date()
    derniere = None
    if meta.get("instrumentType") == "INDEX" and meta.get("regularMarketTime"):
        derniere = datetime.fromtimestamp(meta["regularMarketTime"], fuseau).date()
    cours = {}
    for instant, valeur in zip(resultat["timestamp"],
                               resultat["indicators"]["quote"][0]["close"]):
        jour = datetime.fromtimestamp(instant, fuseau).date()
        if valeur is None and jour == derniere:
            valeur = meta.get("regularMarketPrice")
        if valeur is not None and jour != ouverte and jour.weekday() < 5:
            cours[jour] = float(valeur)
    return sorted(cours.items())


def recuperer_cours(symbole, maintenant):
    r = obtenir(YAHOO_URL.format(symbole), tentatives=3, delai=25,
                params={"interval": "1d", "range": "5y"})
    if r is None:
        return []
    try:
        return lire_cours(r.json(), maintenant)
    except (KeyError, IndexError, TypeError, ValueError) as e:
        log(f"  Réponse illisible pour {symbole} : {type(e).__name__}")
        return []


def glissement(indices):
    """{(année, mois): indice} -> {(année, mois): variation sur douze mois}.

    Un mois sans base un an plus tôt reste absent : le BLS n'a pas publié
    d'indice pour octobre 2025.
    """
    return {(a, m): maj.variation_annuelle(v, indices[a - 1, m])
            for (a, m), v in indices.items() if (a - 1, m) in indices}


def inflation_canada():
    return glissement({tuple(map(int, jour.split("-")[:2])): v
                       for jour, v in maj._ipc_canada_series(40).items()})


def inflation_etats_unis():
    return glissement(maj._bls_mensuels(maj.BLS_IPC))


def inflation_ocde(pays):
    _, serie = maj.fetch_inflation_ocde(pays, pays, n=30)
    return {(j.year, j.month): v for j, v in serie or []}


INFLATIONS = [
    ("CA", "Banque du Canada", "https://www.bankofcanada.ca/rates/price-indexes/cpi/",
     inflation_canada),
    ("US", "Bureau of Labor Statistics", "https://www.bls.gov/cpi/",
     inflation_etats_unis),
    ("CN", "OCDE", "https://www.oecd.org/en/data/indicators/inflation-cpi.html",
     lambda: inflation_ocde("CHN")),
    ("IN", "OCDE", "https://www.oecd.org/en/data/indicators/inflation-cpi.html",
     lambda: inflation_ocde("IND")),
]


def ranger_mois(taux, debut):
    """{(année, mois): taux} -> liste mensuelle depuis `debut`, trous à None."""
    utiles = [cle for cle in taux if cle >= debut]
    if not utiles:
        return []
    fin, (annee, mois), valeurs = max(utiles), debut, []
    while (annee, mois) <= fin:
        valeurs.append(taux.get((annee, mois)))
        annee, mois = annee + mois // 12, mois % 12 + 1
    return valeurs


def composer_inflation(ancienne):
    """Une série par zone ; celle de la veille quand une source se tait.

    Les sources ne rendent que leurs dernières années (trois au BLS) : un mois
    déjà connu reste quand il sort de leur fenêtre.
    """
    debut = "{}-{:02d}".format(*INFLATION_DEBUT)
    gardees = {z["zone"]: z for z in ancienne.get("zones", [])
               if ancienne.get("debut") == debut}
    zones = []
    for zone, source, url, lire in INFLATIONS:
        try:
            valeurs = ranger_mois(lire(), INFLATION_DEBUT)
        except Exception as e:  # une source absente ne doit rien interrompre
            log(f"  {zone} : {type(e).__name__}")
            valeurs = []
        if valeurs:
            connus = gardees.get(zone, {}).get("mois", [])
            valeurs = [connus[i] if v is None and i < len(connus) else v
                       for i, v in enumerate(valeurs)]
            zones.append({"zone": zone, "source": source,
                          "sourceEn": maj.source_en(source), "url": url, "mois": valeurs})
            log(f"  {zone} : {len(valeurs)} mois, dernier {valeurs[-1]} %")
        elif zone in gardees:
            zones.append(gardees[zone])
            log(f"  {zone} : indisponible, ancienne série gardée")
    return {"debut": debut, "zones": zones}


# ============================================================
# CALCULS
# ============================================================

def moyenne(valeurs):
    valeurs = list(valeurs)
    return sum(valeurs) / len(valeurs) if valeurs else None


def jours_entre(debut, fin):
    return [debut + timedelta(days=n) for n in range((fin - debut).days + 1)]


def moyennes_mensuelles(serie, fin):
    """Moyenne quotidienne de chaque mois complet depuis 2019."""
    resultat, mois = [], MOIS_DEBUT
    while True:
        suivant = date(mois.year + mois.month // 12, mois.month % 12 + 1, 1)
        if suivant - timedelta(days=1) > fin:
            return resultat
        valeurs = [serie[j] for j in jours_entre(mois, suivant - timedelta(days=1))
                   if j in serie]
        resultat.append(round(moyenne(valeurs), 1) if valeurs else None)
        mois = suivant


def centile(observe, ordinaires):
    """Part des mouvements ordinaires plus petits que celui observé, sans
    égard au sens : une chute de 8 % est aussi rare qu'une hausse de 8 %.

    Arrondi vers le bas : à 94,7 %, un mouvement ne dépasse pas 95 % des
    autres. Arrondir au plus proche abaissait le seuil à 94,5 et ajoutait
    trois mouvements inhabituels au bilan."""
    if len(ordinaires) < 100:
        return None
    return 100 * sum(abs(x) < abs(observe) for x in ordinaires) // len(ordinaires)


def variations(valeurs, duree):
    return [valeurs[i + duree] / valeurs[i] - 1 for i in range(len(valeurs) - duree)]


def quantile(tries, part):
    position = part * (len(tries) - 1)
    bas = int(position)
    haut = min(bas + 1, len(tries) - 1)
    return tries[bas] + (tries[haut] - tries[bas]) * (position - bas)


def etudier(cours, jour):
    """Mouvement d'un marché autour d'un événement.

    La séance 0 est la première qui se tient le jour de l'événement ou après.
    Le point de départ est la clôture de la veille. Le mouvement mesuré couvre
    les séances 0 à 4. Rend None si l'historique est trop court ou si la
    fenêtre n'est pas encore complète.
    """
    dates = [d for d, _ in cours]
    valeurs = [v for _, v in cours]
    zero = bisect.bisect_left(dates, jour)
    base = zero - 1
    if base < PLACEBO or zero + MESURE - 1 >= len(valeurs):
        return None

    passe = valeurs[base - PLACEBO:base + 1]
    observe = valeurs[zero + MESURE - 1] / valeurs[base] - 1

    chemin = []
    for pas in range(-AVANT, APRES + 1):
        indice = zero + pas
        chemin.append(round(100 * (valeurs[indice] / valeurs[base] - 1), 2)
                      if indice < len(valeurs) else None)

    bas, haut = [], []
    for duree in range(1, APRES + 2):
        ordinaires = sorted(variations(passe, duree))
        bas.append(round(100 * quantile(ordinaires, 0.05), 2))
        haut.append(round(100 * quantile(ordinaires, 0.95), 2))

    return {"seance": dates[zero].isoformat(), "rang": zero,
            "v": round(100 * observe, 2),
            "p": centile(observe, variations(passe, MESURE)),
            "chemin": chemin, "bas": bas, "haut": haut}


def identifiant(evenement, deja):
    """Identifiant stable : la date, puis un suffixe si elle se répète."""
    base = evenement["date"]
    n = sum(1 for d in deja if d == base or d.startswith(base + "-"))
    return base if n == 0 else f"{base}-{n + 1}"


def composer_evenements(chronologie, marches):
    """Croise la chronologie et les cours. `marches` : {id: [(date, cours)]}."""
    sortie, pris = [], []
    for brut in sorted(chronologie, key=lambda e: e["date"]):
        cle = identifiant(brut, pris)
        pris.append(cle)
        evenement = {"id": cle, "date": brut["date"], "titre": brut["title"],
                     "theme": brut["theme"], "regions": brut["regions"],
                     "source": brut.get("source"),
                     "majeur": bool(brut.get("majeur")),
                     "etude": brut.get("etude", True), "reactions": {}}
        if "court" in brut:
            evenement["court"] = brut["court"]
        if evenement["etude"]:
            for nom, cours in marches.items():
                reaction = etudier(cours, date.fromisoformat(brut["date"]))
                if reaction:
                    evenement["reactions"][nom] = reaction
        sortie.append(evenement)

    # Deux événements à moins de cinq séances partagent une partie de leur
    # fenêtre : le mouvement mesuré appartient aux deux, et le site le dit.
    for evenement in sortie:
        for nom, reaction in evenement["reactions"].items():
            reaction["voisins"] = [
                autre["id"] for autre in sortie
                if autre is not evenement and nom in autre["reactions"]
                and abs(autre["reactions"][nom]["rang"] - reaction["rang"]) < MESURE]
    for evenement in sortie:
        for reaction in evenement["reactions"].values():
            del reaction["rang"]

    classees = [r for e in sortie for r in e["reactions"].values()
                if r["p"] is not None]
    bilan = {"cases": len(classees),
             "inhabituelles": sum(r["p"] >= SEUIL for r in classees),
             "attendues": round(len(classees) * (100 - SEUIL) / 100, 1)}
    return sortie, bilan


# ============================================================
# ÉCRITURE
# ============================================================

def ecrire(chemin, contenu):
    """Une ligne par clé, une ligne par élément de liste d'objets : les
    fichiers changent chaque jour, un diff Git doit rester lisible."""
    def compact(v):
        return json.dumps(v, ensure_ascii=False, separators=(",", ":"))

    lignes = []
    for cle, valeur in contenu.items():
        if isinstance(valeur, list) and valeur and isinstance(valeur[0], dict):
            corps = ",\n".join("  " + compact(v) for v in valeur)
            lignes.append(f"{compact(cle)}:[\n{corps}\n]")
        else:
            lignes.append(f"{compact(cle)}:{compact(valeur)}")
    chemin.write_text("{\n" + ",\n".join(lignes) + "\n}\n", encoding="utf-8")


def lire_ancien(chemin):
    try:
        return json.loads(chemin.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def indice_saison(serie, normale, fin):
    """Niveau habituel des semaines entourant `fin`, relatif à la normale.

    Mesuré sur 31 jours de l'année de référence, centrés sur la même date.
    """
    annee = REFERENCE[0].year if (fin.month, fin.day) >= (
        REFERENCE[0].month, REFERENCE[0].day) else REFERENCE[1].year
    centre = date(annee, fin.month, min(fin.day, 28))
    autour = moyenne(serie[j] for j in jours_entre(centre - timedelta(days=15),
                                                   centre + timedelta(days=15))
                     if j in serie)
    return round(autour / normale, 2) if autour is not None else 1.0


def composer_detroits(passages, debut, fin):
    detroits = []
    for d in DETROITS:
        serie = passages.get(d["pw"], {})
        normale = moyenne(serie[j] for j in jours_entre(*REFERENCE) if j in serie)
        # Six jours de plus à gauche : la moyenne sur sept jours existe dès
        # le premier jour de la relecture.
        jours = [serie.get(j) for j in jours_entre(debut - timedelta(days=6), fin)]
        if not normale or all(v is None for v in jours):
            log(f"  {d['id']} : série vide, détroit écarté")
            continue
        lon, lat = POSITIONS[d["id"]]
        detroits.append({"id": d["id"], "nom": d["nom"], "sujet": d["sujet"],
                         "lon": lon, "lat": lat, "normale": round(normale, 1),
                         "saison": indice_saison(serie, normale, fin),
                         "jours": jours, "mois": moyennes_mensuelles(serie, fin)})
    return detroits


def main():
    maintenant = datetime.now(timezone.utc)
    aujourdhui = maintenant.date()
    log("GeoEcon Pulse — Le pouls")
    ancien = lire_ancien(POULS_FILE)

    log("Passages dans les détroits (FMI PortWatch)...")
    passages = recuperer_passages(aujourdhui)
    fin = dernier_jour(passages, ancien.get("fin", ""))
    if fin is None:
        if not ancien.get("detroits"):
            log("ERREUR : PortWatch indisponible et aucune série antérieure.")
            return 1
        log("  PortWatch indisponible ou incomplet, anciennes séries gardées.")
        debut, fin = (date.fromisoformat(ancien[c]) for c in ("debut", "fin"))
        detroits = ancien["detroits"]
    else:
        debut = DEBUT
        detroits = composer_detroits(passages, debut, fin)
        log(f"  {len(detroits)} détroits, du {debut} au {fin}")

    log("Indice de risque géopolitique...")
    r = obtenir(GPR_URL, tentatives=3)
    gpr = lire_gpr(r.content) if r else {}
    if gpr:
        etendue = jours_entre(debut - timedelta(days=6), min(max(gpr), aujourdhui))
        serie_gpr = [round(gpr[j], 1) if j in gpr else None for j in etendue]
        log(f"  jusqu'au {max(gpr)}")
    else:
        serie_gpr = ancien.get("gpr", []) if ancien.get("debut") == debut.isoformat() else []
        log("  indisponible, ancienne série gardée")

    log("Inflation...")
    inflation = composer_inflation(ancien.get("inflation", {}))

    log("Marchés (Yahoo Finance)...")
    cours, marches = {}, []
    anciens = {m["id"]: m for m in ancien.get("marches", [])}
    for m in MARCHES:
        serie = recuperer_cours(m["symbole"], maintenant)
        fiche = {c: m[c] for c in ("id", "nom", "unite", "decimales")}
        if serie:
            cours[m["id"]] = serie
            par_jour = dict(serie)
            fiche["valeurs"] = [
                round(par_jour[j], m["decimales"] + 1) if j in par_jour else None
                for j in jours_entre(debut, serie[-1][0])]
            log(f"  {m['nom']['fr']} : {len(serie)} séances, dernière {serie[-1][0]}")
        elif m["id"] in anciens and ancien.get("debut") == debut.isoformat():
            fiche["valeurs"] = anciens[m["id"]]["valeurs"]
            log(f"  {m['nom']['fr']} : indisponible, ancienne série gardée")
        else:
            log(f"  {m['nom']['fr']} : indisponible")
            continue
        marches.append(fiche)
        time.sleep(0.3)

    ecrire(POULS_FILE, {
        "genere": aujourdhui.isoformat(),
        "debut": debut.isoformat(), "fin": fin.isoformat(),
        "reference": [j.isoformat() for j in REFERENCE],
        "moisDebut": MOIS_DEBUT.isoformat()[:7],
        "detroits": detroits, "marches": marches, "gpr": serie_gpr,
        "inflation": inflation})
    log(f"  {POULS_FILE.name} : {POULS_FILE.stat().st_size // 1024} Ko")

    # Un marché manquant fausserait le bilan : mieux vaut garder l'étude de la
    # veille que publier un décompte sur sept marchés au lieu de huit.
    if len(cours) == len(MARCHES):
        chronologie = json.loads(CHRONO_FILE.read_text(encoding="utf-8"))["evenements"]
        evenements, bilan = composer_evenements(chronologie, cours)
        ecrire(EVENEMENTS_FILE, {
            "genere": aujourdhui.isoformat(),
            "fenetre": {"mesure": MESURE, "avant": AVANT, "apres": APRES,
                        "placebo": PLACEBO, "seuil": SEUIL},
            "marches": [{c: m[c] for c in ("id", "nom", "unite", "decimales")}
                        for m in MARCHES],
            "bilan": bilan, "evenements": evenements})
        log(f"  {EVENEMENTS_FILE.name} : {len(evenements)} événements, "
            f"{bilan['inhabituelles']} mouvements inhabituels sur "
            f"{bilan['cases']} ({bilan['attendues']} attendus par hasard)")
    else:
        log("  Marché manquant, étude d'événement inchangée.")
    return 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", line_buffering=True)
    sys.exit(main())
