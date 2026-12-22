#!/usr/bin/env python3
"""
L'image affichée quand le site est partagé (assets/partage.png, 1200 x 630).

Elle reprend le tracé du site et les chiffres de data/pouls.json. L'image est
figée : elle porte donc ses dates. La refaire quand le fait du moment change :

    pip install playwright && playwright install chromium
    python scripts/image_partage.py [passage]        # ormuz par défaut
"""

import functools
import http.server
import json
import sys
import threading
from datetime import date, timedelta
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = Path(__file__).resolve().parent.parent
MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août",
        "septembre", "octobre", "novembre", "décembre"]

PAGE = """<!DOCTYPE html>
<html lang="fr" data-theme="moniteur"><head><meta charset="utf-8">
<link rel="stylesheet" href="assets/pulse.css">
<style>
  body { margin: 0; width: 1200px; height: 630px; overflow: hidden; padding: 42px 0 0 60px; box-sizing: border-box; }
  h1 { margin: 0; max-width: 1080px; font-size: 58px; line-height: 1.06; }
  .ligne { display: grid; grid-template-columns: 240px 1fr; align-items: center; margin-top: 14px; }
  h1 + .ligne { margin-top: 28px; }
  .ligne p { margin: 0; font-size: 24px; line-height: 1.25; color: var(--encre-2); }
  .ligne strong { display: block; font: 700 84px/1 var(--titre); letter-spacing: -.03em; color: var(--encre); }
  .ligne canvas { --c: 25px; --rangs: 5; width: 900px; height: 126px; }
  footer { display: flex; justify-content: space-between; margin: 24px 60px 0 0; font-size: 23px; color: var(--encre-2); }
  footer b { color: var(--encre); }
</style></head><body>
<h1></h1>
<div class="ligne"><p><strong id="n0"></strong>en temps normal</p><canvas class="papier-toile"></canvas></div>
<div class="ligne"><p><strong id="n1"></strong><span id="mois"></span></p><canvas class="papier-toile"></canvas></div>
<footer><b>GeoEcon Pulse</b><span id="pied"></span></footer>
<script type="module">
  import { Bande } from './assets/js/ecg.js';
  const d = DONNEES;
  document.querySelector('h1').textContent = d.titre;
  document.getElementById('pied').textContent = d.pied;
  document.getElementById('mois').textContent = d.mois;
  document.querySelectorAll('canvas').forEach((toile, k) => {
    document.getElementById('n' + k).textContent = d.textes[k];
    new Bande(toile, { rythme: d.rythmes[k], signal: new AbortController().signal });
  });
</script></body></html>"""


def donnees(passage):
    pouls = json.loads((BASE / "data" / "pouls.json").read_text(encoding="utf-8"))
    d = next(x for x in pouls["detroits"] if x["id"] == passage)
    connus = [v for v in d["jours"][-7:] if v is not None]
    semaine = sum(connus) / len(connus)
    fin = date.fromisoformat(pouls["fin"])
    debut = fin - timedelta(days=6)
    jour = {1: "1er"}
    depart = jour.get(debut.day, str(debut.day))
    if debut.month != fin.month:
        depart += " " + MOIS[debut.month - 1]
    return {
        "titre": f"{d['sujet']['fr']} ne laisse plus voir que {semaine:.0f} navires par jour, "
                 f"contre {d['normale']:.0f} en temps normal.",
        "rythmes": [d["normale"], semaine],
        "textes": [f"{d['normale']:.0f}", f"{semaine:.0f}"],
        "mois": f"en {MOIS[fin.month - 1]} {fin.year}",
        "pied": f"Semaine du {depart} au {jour.get(fin.day, fin.day)} {MOIS[fin.month - 1]} "
                f"{fin.year}. Source\u00a0: PortWatch, FMI",
    }


class Muet(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      ".js": "text/javascript", ".woff2": "font/woff2"}

    def log_message(self, *_):
        pass


def main():
    d = donnees(sys.argv[1] if len(sys.argv) > 1 else "ormuz")
    serveur = http.server.ThreadingHTTPServer(
        ("127.0.0.1", 0), functools.partial(Muet, directory=str(BASE)))
    threading.Thread(target=serveur.serve_forever, daemon=True).start()
    adresse = f"http://127.0.0.1:{serveur.server_port}/partage.html"
    with sync_playwright() as p:
        navigateur = p.chromium.launch()
        page = navigateur.new_page(viewport={"width": 1200, "height": 630},
                                   reduced_motion="reduce")
        page.route("**/partage.html", lambda r: r.fulfill(
            content_type="text/html; charset=utf-8",
            body=PAGE.replace("DONNEES", json.dumps(d, ensure_ascii=False))))
        page.goto(adresse, wait_until="networkidle")
        page.evaluate("document.fonts.ready")
        page.screenshot(path=str(BASE / "assets" / "partage.png"))
        navigateur.close()
    serveur.shutdown()
    print(d["titre"])


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
