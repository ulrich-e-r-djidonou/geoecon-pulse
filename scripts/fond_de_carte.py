#!/usr/bin/env python3
"""
GeoEcon Pulse — Fond de carte, à régénérer seulement si la projection change.

Entrée : ne_110m_land.geojson de Natural Earth (domaine public),
https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_110m_land.geojson

    python scripts/fond_de_carte.py ne_110m_land.geojson

Écrit assets/js/terre.js : le tracé des terres et la projection qui l'a
produit, pour que les détroits se placent avec la même formule. Projection
Equal Earth (Šavrič, Patterson et Jenny, 2018) : les surfaces sont conservées,
donc aucun bassin n'est grossi au détriment d'un autre.
"""

import json
import math
import sys
from pathlib import Path

CENTRE = 11.6            # méridien central : la coupure passe entre l'île
                         # Saint-Laurent et l'Alaska, sans fendre aucune terre
LAT_MIN, LAT_MAX = -57.0, 80.0
LARGEUR = 1000.0
A1, A2, A3, A4 = 1.340264, -0.081106, 0.000893, 0.003796
SURFACE_MIN = 1.2        # en unités carrées : les îlots illisibles sont retirés


def brut(lon, lat):
    lam = math.radians((lon - CENTRE + 540) % 360 - 180)
    t = math.asin(math.sqrt(3) / 2 * math.sin(math.radians(lat)))
    t2 = t * t
    t6 = t2 ** 3
    x = 2 * math.sqrt(3) * lam * math.cos(t) / (
        3 * (9 * A4 * t6 * t2 + 7 * A3 * t6 + 3 * A2 * t2 + A1))
    return x, t * (A4 * t6 * t2 + A3 * t6 + A2 * t2 + A1)


ECHELLE = LARGEUR / (2 * brut(CENTRE + 179.999, 0)[0])
HAUT = brut(CENTRE, LAT_MAX)[1]


def projeter(lon, lat):
    x, y = brut(lon, max(LAT_MIN, min(LAT_MAX, lat)))
    return x * ECHELLE + LARGEUR / 2, (HAUT - y) * ECHELLE


def aire(pts):
    return abs(sum(a[0] * b[1] - b[0] * a[1]
                   for a, b in zip(pts, pts[1:] + pts[:1]))) / 2


def main():
    geo = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    traces = []
    for f in geo["features"]:
        g = f["geometry"]
        polygones = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]
        for polygone in polygones:
            if max(lat for _, lat in polygone[0]) < LAT_MIN:
                continue
            pts = []
            for lon, lat in polygone[0]:
                p = tuple(round(c, 1) for c in projeter(lon, lat))
                if not pts or p != pts[-1]:
                    pts.append(p)
            if len(pts) > 3 and aire(pts) > SURFACE_MIN:
                # Coordonnées relatives : un tiers de moins à télécharger.
                d = f"M{pts[0][0]:g} {pts[0][1]:g}l"
                d += " ".join(f"{b[0] - a[0]:.1f} {b[1] - a[1]:.1f}".replace(".0", "")
                              for a, b in zip(pts, pts[1:]))
                traces.append(d + "z")
    hauteur = round(projeter(CENTRE, LAT_MIN)[1], 1)
    sortie = Path(__file__).resolve().parent.parent / "assets" / "js" / "terre.js"
    sortie.write_text(f"""// Produit par scripts/fond_de_carte.py, ne pas modifier à la main.
// Terres : Natural Earth 1:110m, domaine public. Projection Equal Earth.
export const LARGEUR = {LARGEUR:g};
export const HAUTEUR = {hauteur:g};

export function projeter(lon, lat) {{
  const lam = (((lon - {CENTRE:g} + 540) % 360) - 180) * Math.PI / 180;
  const t = Math.asin(Math.sqrt(3) / 2 * Math.sin(lat * Math.PI / 180));
  const t2 = t * t, t6 = t2 ** 3;
  const x = 2 * Math.sqrt(3) * lam * Math.cos(t)
    / (3 * (9 * {A4} * t6 * t2 + 7 * {A3} * t6 + 3 * {A2} * t2 + {A1}));
  const y = t * ({A4} * t6 * t2 + {A3} * t6 + {A2} * t2 + {A1});
  return [x * {ECHELLE:.4f} + {LARGEUR / 2:g}, ({HAUT:.6f} - y) * {ECHELLE:.4f}];
}}

export const TERRE = "{''.join(traces)}";
""", encoding="utf-8")
    print(f"{len(traces)} tracés, {sortie.stat().st_size // 1024} Ko, hauteur {hauteur}")


if __name__ == "__main__":
    main()
