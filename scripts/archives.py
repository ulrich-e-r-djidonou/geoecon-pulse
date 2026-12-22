#!/usr/bin/env python3
"""
GeoEcon Pulse — Archive des manchettes, trois par jour et par langue.

La relecture de l'année s'arrête sur une date ; elle montre alors ce que la
presse disait ce jour-là. indicators.json est réécrit trois fois par jour et ne
garde rien : sans archive, il faudrait fouiller l'historique Git à la main.

    update_data.py appelle archiver() à chaque passage ;
    python scripts/archives.py --historique  reconstruit tout depuis Git
    (nécessite l'historique complet, que le checkout de GitHub Actions n'a pas).

Le choix des trois titres est mécanique : score du filtre, fraîcheur,
diversité des éditeurs. Personne ne choisit la manchette qui arrange.

Les titres français sont rares avant le 8 août 2026, date où le site a commencé
à lire la presse francophone. Les jours où il n'y en a pas, le site montre
l'anglais et le dit, plutôt que de traduire un titre de presse.
"""

import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from news_filter import evaluer, marquer_coupe, normaliser  # noqa: E402

BASE_DIR = Path(__file__).resolve().parent.parent
ARCHIVES_FILE = BASE_DIR / "data" / "archives.json"

PAR_JOUR = 3
MEMOIRE = 5   # jours pendant lesquels un titre déjà retenu ne revient pas

# Un titre mondial ou géopolitique situe mieux une journée qu'un titre local.
BONUS_ZONE = {"WORLD": 2, "US": 1, "CN": 1}
BONUS_THEME = {"geopolitics": 2, "energy": 2, "trade": 1}

MOTS_VIDES = {
    "les", "des", "une", "dans", "pour", "avec", "sur", "que", "qui", "the",
    "and", "for", "with", "from", "that", "this", "after", "over", "says",
}


def mots(titre):
    return {m for m in normaliser(titre).replace("’", " ").replace("'", " ").split()
            if len(m) > 3 and m not in MOTS_VIDES}


def proches(a, b):
    a, b = mots(a), mots(b)
    return bool(a and b) and len(a & b) / min(len(a), len(b)) > 0.45


def lien_direct(url):
    """Les liens Google News sont des redirections de plusieurs centaines de
    caractères : ils alourdissent l'archive et finissent par expirer."""
    if not url or not url.startswith("http") or "news.google.com" in url:
        return ""
    return url


def choisir(candidats, jour, recents):
    """Trois titres, d'éditeurs et de sujets différents."""
    notes = []
    for c in candidats:
        verdict = evaluer(c["titre"])
        if not verdict["accepte"]:
            continue
        note = (min(verdict["score"], 9) + BONUS_ZONE.get(c["zone"], 0)
                + BONUS_THEME.get(verdict["theme"], 0)
                + (3 if (c.get("publie") or "")[:10] == jour else 0))
        notes.append((note, verdict["theme"], c))
    notes.sort(key=lambda n: (-n[0], n[2]["titre"]))

    retenus, sources = [], set()
    for _, theme, c in notes:
        if len(retenus) == PAR_JOUR:
            break
        if c["source"] in sources or c["titre"] in recents:
            continue
        if any(proches(c["titre"], r[0]) for r in retenus):
            continue
        sources.add(c["source"])
        retenus.append([c["titre"], c["source"], theme, lien_direct(c["url"])])
    return retenus


# Libellés d'éditeur laissés par d'anciennes versions du pipeline.
EDITEURS = {"Ici": "Radio-Canada", "Radio-Canada Économie": "Radio-Canada",
            "BBC World": "BBC", "BBC Business": "BBC",
            "SCMP": "South China Morning Post", "Globe and Mail": "The Globe and Mail"}

MOTS_FRANCAIS = {"le", "la", "les", "des", "du", "de", "une", "un", "et", "au",
                 "aux", "avec", "pour", "dans", "sur", "dit", "est", "son", "ses"}


def semble_francais(titre):
    """Avant août 2026, Radio-Canada figurait parmi les flux anglais."""
    return len(MOTS_FRANCAIS & set(titre.lower().split())) >= 2


def candidats_du_jour(data, langue):
    """Titres d'une langue, quel que soit le flux par lequel ils sont entrés."""
    vus = set()
    for champ in ("headlines", "headlinesFr"):
        for zone, contenu in data["regions"].items():
            for h in contenu.get(champ) or []:
                titre = h["title"]
                titre = titre["en"] if isinstance(titre, dict) else titre
                if titre in vus or semble_francais(titre) != (langue == "fr"):
                    continue
                vus.add(titre)
                source = h.get("source", "")
                yield {"zone": zone, "url": h.get("url", ""),
                       "titre": marquer_coupe(titre, source),
                       "source": EDITEURS.get(source, source),
                       "publie": h.get("publishedAt")}


def ecrire(jours):
    """Une ligne par jour : le diff quotidien tient en une ligne."""
    lignes = [json.dumps(j, ensure_ascii=False) + ":"
              + json.dumps(jours[j], ensure_ascii=False, separators=(",", ":"))
              for j in sorted(jours)]
    ARCHIVES_FILE.write_text('{"jours":{\n' + ",\n".join(lignes) + "\n}}\n",
                             encoding="utf-8")


def lire():
    try:
        return json.loads(ARCHIVES_FILE.read_text(encoding="utf-8"))["jours"]
    except (OSError, ValueError, KeyError):
        return {}


def archiver(data, jour, jours=None):
    """Pose l'entrée d'un jour. Le dernier passage de la journée l'emporte."""
    a_ecrire = jours is None
    jours = lire() if a_ecrire else jours
    veille = [j for j in sorted(jours) if j < jour][-MEMOIRE:]
    entree = {}
    for langue in ("en", "fr"):
        recents = {t[0] for j in veille for t in jours[j].get(langue, [])}
        titres = choisir(candidats_du_jour(data, langue), jour, recents)
        if titres:
            entree[langue] = titres
    if entree:
        jours[jour] = entree
    if a_ecrire:
        ecrire(jours)
    return entree


def historique():
    """Rejoue chaque version de indicators.json, la dernière de chaque jour."""
    def git(*args):
        return subprocess.run(["git", "-C", str(BASE_DIR), *args], check=True,
                              capture_output=True).stdout.decode("utf-8")

    derniers = {}
    for ligne in git("log", "--format=%H %cs", "--", "data/indicators.json").splitlines():
        sha, jour = ligne.split()
        derniers.setdefault(jour, sha)
    jours = {}
    for jour in sorted(derniers):
        try:
            data = json.loads(git("show", f"{derniers[jour]}:data/indicators.json"))
        except (subprocess.CalledProcessError, ValueError):
            continue
        archiver(data, jour, jours)
    ecrire(jours)
    print(f"{len(jours)} jours archivés, {ARCHIVES_FILE.stat().st_size // 1024} Ko")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    if "--historique" in sys.argv:
        historique()
    else:
        print(__doc__)
