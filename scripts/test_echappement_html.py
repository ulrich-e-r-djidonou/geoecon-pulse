#!/usr/bin/env python3
"""
Aucune donnée ne peut devenir du HTML ni du code.

Les manchettes viennent de flux RSS tiers, dont news.google.com, où le titre
est écrit par l'éditeur qui publie. Avant septembre 2026, ils entraient dans
innerHTML : un titre contenant <img src=x onerror=...> s'exécutait sur
djidonou.com, même origine que tout le reste du site.

Depuis décembre 2026, le site ne compose plus de HTML. Tout passe par el() et
svg() (assets/js/outils.js), qui n'écrivent que du texte, et par lienSur(),
qui n'accepte que http et https. Une politique de sécurité (CSP) sans
'unsafe-inline' double cette protection. Ce test refuse ce qui rouvrirait la
brèche, et vérifie au passage que les deux langues ont les mêmes textes.

    python scripts/test_echappement_html.py
"""

import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")

RACINE = Path(__file__).resolve().parent.parent
PAGES = ["index.html", "methodologie.html", "methodology.html"]
MODULES = RACINE / "assets" / "js"
CONSTRUCTEUR = "outils.js"      # seul fichier qui touche aux attributs sensibles

# Ce qui lit une chaîne comme du HTML, du code ou une adresse à ouvrir.
INTERDITS = [
    (r"\b(?:inner|outer)HTML\b", "lit une chaîne comme du HTML"),
    (r"\binsertAdjacentHTML\b", "lit une chaîne comme du HTML"),
    (r"\bsetHTML(?:Unsafe)?\b", "lit une chaîne comme du HTML"),
    (r"\bdocument\s*\.\s*write", "lit une chaîne comme du HTML"),
    (r"\b(?:DOMParser|createContextualFragment|srcdoc)\b", "lit une chaîne comme du HTML"),
    (r"\beval\s*\(|\bFunction\s*\(", "exécute une chaîne"),
    (r"\bset(?:Timeout|Interval)\s*\(\s*['\"`]", "exécute une chaîne"),
    (r"\bimport\s*\(", "charge un module à une adresse calculée"),
    (r"javascript:", "adresse exécutable"),
    (r"\bwindow\s*\.\s*open\b|\blocation\s*\.\s*(?:assign|replace)\b", "ouvre une adresse"),
    (r"\blocation(?:\s*\.\s*href)?\s*=(?!=)", "ouvre une adresse"),
    (r"\b(?:el|svg)\(\s*['\"`](?:script|style|link|meta|base|iframe|object|embed|form"
     r"|template|foreignObject|use|image|animate|set)['\"`]", "crée une balise active"),
]
# Permis dans outils.js seulement, où lienSur() contrôle les adresses.
RESERVES = [
    (r"\bcreateElement(?:NS)?\b", "crée une balise sans passer par el()"),
    (r"\.setAttribute(?:NS)?\(\s*(?!['\"])", "attribut dont le nom est calculé"),
    (r"\.setAttribute(?:NS)?\(\s*['\"](?:on\w+|href|src|srcset|xlink:href|style|action|formaction)['\"]",
     "attribut sensible posé sans contrôle"),
    (r"\.(?:href|src|srcset|action|formAction)\s*=(?!=)", "adresse posée sans contrôle"),
]


def fautes_js(source, nom):
    """[(ligne, extrait, raison)] ; les lignes de commentaire ne comptent pas."""
    regles = INTERDITS + ([] if nom == CONSTRUCTEUR else RESERVES)
    return [(n, ligne.strip()[:90], raison)
            for n, ligne in enumerate(source.splitlines(), 1)
            if not ligne.lstrip().startswith(("//", "*", "/*"))
            for motif, raison in regles if re.search(motif, ligne)]


class Page(HTMLParser):
    """Relève la politique de sécurité et ce qui n'a rien à faire dans la page."""

    def __init__(self):
        super().__init__()
        self.politique, self.fautes, self.charge = None, [], False
        self.description = None      # bloc JSON-LD en cours : des données, jamais exécutées

    def handle_starttag(self, balise, attributs):
        a, ou = dict(attributs), f"ligne {self.getpos()[0]}, <{balise}>"
        if balise == "meta" and (a.get("http-equiv") or "").lower() == "content-security-policy":
            if self.charge:
                self.fautes.append(f"{ou} : la politique arrive après un script ou un style")
            self.politique = {m[0]: m[1:] for m in
                              (d.split() for d in a["content"].split(";")) if m}
        if balise == "script" and a == {"type": "application/ld+json"}:
            self.description = ""
            return
        if balise in ("script", "style") or a.get("rel") == "stylesheet":
            self.charge = True
        if balise == "style" or (balise == "script" and not a.get("src")):
            self.fautes.append(f"{ou} : code écrit dans la page")
        if balise in ("iframe", "object", "embed", "base", "form"):
            self.fautes.append(f"{ou} : balise refusée")
        for nom, valeur in attributs:
            if nom.startswith("on") or nom == "style":
                self.fautes.append(f"{ou} : attribut {nom}")
            if (valeur or "").strip().lower().startswith(("javascript:", "data:text")):
                self.fautes.append(f"{ou} : adresse exécutable")
        ressource = a.get("src") or (a.get("href") if balise == "link" and a.get("rel")
                                     not in ("canonical", "alternate") else None)
        if ressource and re.match(r"(?:[a-z]+:)?//", ressource):
            self.fautes.append(f"{ou} : ressource venue d'un autre site")

    def handle_data(self, texte):
        if self.description is not None:
            self.description += texte

    def handle_endtag(self, balise):
        if balise == "script" and self.description is not None:
            try:
                json.loads(self.description)
            except ValueError:
                self.fautes.append(f"ligne {self.getpos()[0]} : bloc JSON-LD illisible")
            self.description = None


def fautes_page(source):
    page = Page()
    page.feed(source)
    if page.politique is None:
        return page.fautes + ["aucune politique de sécurité"]
    p = page.politique
    for directive, attendu in [("default-src", "'none'"), ("script-src", "'self'"),
                               ("style-src", "'self'"), ("base-uri", "'none'"),
                               ("form-action", "'none'")]:
        if p.get(directive) != [attendu]:
            page.fautes.append(f"{directive} vaut {p.get(directive)}, attendu {attendu}")
    for directive, valeurs in p.items():
        trop = [v for v in valeurs if v not in ("'self'", "'none'")
                and not (directive == "img-src" and v == "data:")]
        if trop:
            page.fautes.append(f"{directive} accepte {' '.join(trop)}")
    return page.fautes


def cles_de_texte(source):
    """{langue: clés}, lues à leur retrait de quatre espaces dans textes.js."""
    return {langue: set(re.findall(r"^    (\w+):", bloc, re.M))
            for langue, bloc in re.findall(r"^  (fr|en): \{\n(.*?)^  \},", source, re.M | re.S)}


def verifier_le_test():
    """Un contrôle qui ne sait pas échouer ne protège de rien."""
    for piege in ["boite.innerHTML = h.titre", "eval(h.titre)", "a.href = h.url",
                  "a.setAttribute('href', h.url)", "a.setAttribute(nom, h.url)",
                  "el('iframe', { src: h.url })", "location.href = h.url",
                  "document.createElement('script')", "setTimeout('x()', 5)"]:
        assert fautes_js(piege, "vue.js"), f"piège non détecté : {piege}"
    bonne = (RACINE / "index.html").read_text(encoding="utf-8")
    for avant, apres in [("script-src 'self'", "script-src 'self' 'unsafe-inline'"),
                         ("connect-src 'self'", "connect-src *"),
                         ("default-src 'none'; ", ""),
                         ("<body>", "<body><img src=x onerror=alert(1)>"),
                         ("<body>", "<body><script>alert(1)</script>"),
                         ("<body>", '<body><script type="module">alert(1)</script>'),
                         ("<body>", '<body><script type="application/ld+json">alert(1)</script>'),
                         ("<body>", '<body><script src="https://exemple.org/x.js"></script>')]:
        assert avant in bonne and fautes_page(bonne.replace(avant, apres, 1)), \
            f"piège non détecté : {apres}"


def main():
    verifier_le_test()
    fautes = []
    modules = sorted(MODULES.glob("*.js"))
    for f in modules:
        for ligne, extrait, raison in fautes_js(f.read_text(encoding="utf-8"), f.name):
            fautes.append(f"{f.name}:{ligne} {raison} : {extrait}")
    for nom in PAGES:
        fautes += [f"{nom} : {x}" for x in fautes_page((RACINE / nom).read_text(encoding="utf-8"))]
    feuille = (RACINE / "assets" / "pulse.css").read_text(encoding="utf-8")
    if re.search(r"@import|url\(\s*['\"]?(?:[a-z]+:)?//", feuille):
        fautes.append("pulse.css : ressource venue d'un autre site")
    constructeur = (MODULES / CONSTRUCTEUR).read_text(encoding="utf-8")
    if "u.protocol === 'https:' || u.protocol === 'http:'" not in constructeur:
        fautes.append("outils.js : lienSur() n'impose plus http ou https")

    cles = cles_de_texte((MODULES / "textes.js").read_text(encoding="utf-8"))
    assert len(cles.get("fr", ())) > 100, "textes.js n'est plus lu correctement"
    for cle in sorted(cles["fr"] ^ cles["en"]):
        fautes.append(f"textes.js : « {cle} » n'existe que dans une langue")

    print(f"{len(modules)} modules, {len(PAGES)} pages, {len(cles['fr'])} textes par langue.")
    if fautes:
        print(f"\nECHEC : {len(fautes)} point(s) à corriger.")
        for faute in fautes:
            print("  " + faute)
        return 1
    print("Aucune donnée ne peut devenir du HTML ni du code.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
