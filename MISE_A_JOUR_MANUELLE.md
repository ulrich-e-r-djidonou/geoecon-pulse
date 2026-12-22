# Mise à jour manuelle : ce qui reste à faire à la main

Tout ce qui peut être lu à une source publique sans clé d'API l'est
automatiquement, trois fois par jour. Ce document couvre le reste.

Il n'y a plus de série mensuelle à saisir. Restent des **prévisions
annuelles**, révisées quelques fois par an par leurs émetteurs, et des blocs
d'**analyse**, qui relèvent du jugement. `data/indicators.json` ne se modifie
plus à la main : il est réécrit trois fois par jour.

Quand un indicateur daté dépasse 100 jours d'âge, qu'un écart suspect
apparaît entre deux sources indépendantes, ou qu'un flux RSS ne répond plus
depuis six passages, le workflow **ouvre une issue** intitulée
« Anomalies à vérifier » sur le dépôt plutôt que d'échouer : une croix rouge
permanente dans l'onglet Actions d'un dépôt public dessert le projet alors
que rien n'est cassé. L'issue est réécrite à chaque passage et se referme
d'elle-même une fois les trois familles d'anomalies revenues à zéro.

**Rythme conseillé : une passe par trimestre** pour les prévisions, et une
revue de l'analyse quand un choc majeur change la donne. Une ligne de
chronologie nourrit quatre endroits du site : la
relecture, l'étude d'événement, la page de la zone et la chronologie.

---

## Ce qui est automatique

| Indicateur | Régions | Source | Fréquence réelle |
|---|---|---|---|
| Taux de chômage | CA, US | Statistique Canada (WDS), BLS | mensuelle |
| Variation de l'emploi | CA, US | Statistique Canada (WDS), BLS | mensuelle |
| Inflation IPC | CA | Banque du Canada (Valet) | mensuelle |
| Inflation IPC | US | BLS, OCDE en repli | mensuelle |
| Inflation IPC | CN, IN | OCDE (entrepôt SDMX) | mensuelle |
| Taux directeur | CA, US | Banque du Canada (Valet), Fed de New York | à chaque décision |
| Taux directeur | CN, IN | Banque des règlements internationaux (WS_CBPOL) | quotidienne |
| Taux de change | CA, CN, IN | Frankfurter / BCE | quotidienne |
| Indices boursiers | toutes | Yahoo Finance | quotidienne |
| Passages dans 28 détroits et canaux | monde | PortWatch (FMI) | quotidienne, publiée par lots |
| Risque géopolitique | monde | Caldara et Iacoviello | quotidienne, publiée le lundi |
| Inflation mensuelle depuis janvier 2025 | CA, US, CN, IN | Valet, BLS, OCDE | mensuelle |
| Réaction de huit marchés à chaque événement | monde | calculée depuis Yahoo Finance | 21 h 30 UTC |
| Archive de trois manchettes par langue | toutes | choisies dans la revue du jour | 3 fois par jour |
| Actualités FR et EN | toutes | flux d'éditeurs + Google News filtré | 3 fois par jour |
| Résumés et sentiment | toutes | calculés depuis les indicateurs ci-dessus | 3 fois par jour |
| Cours du Brent, du huard et de la roupie cités dans l'analyse provinciale et les interconnexions | CA, IN | substitués à chaque passage | 3 fois par jour |
| Contrôle de cohérence (seconde source ou borne de plausibilité) | toutes | OCDE, BRI, Yahoo Finance | 3 fois par jour |
| Santé des flux RSS (échecs consécutifs) | toutes | interne au pipeline | 3 fois par jour |

L'inflation et les taux directeurs de la Chine et de l'Inde étaient saisis à
la main jusqu'au 8 août 2026. Ils dérivaient : l'IPC indien affiché datait de
janvier et annonçait 2,7 % quand la série de l'OCDE donnait 4,76 % pour juin.

---

## Ce qui reste manuel : `data/previsions.json`

Une fiche par prévision : `value`, `period`, `source`, `url` et, s'il y a eu
révision, `precedent` avec l'ancienne valeur et son édition (`2026-07`). Le
site affiche les deux. **Changer la valeur, la source et l'adresse ensemble.**

| Zone | Source | Dernière relecture | Rythme habituel |
|---|---|---|---|
| CA | [Rapport sur la politique monétaire](https://www.bankofcanada.ca/publications/mpr/) | 28 octobre 2026 : 1,0 % | janvier, avril, juillet, octobre |
| US | [Summary of Economic Projections](https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm) | 9 décembre 2026 : 2,9 % (T4 sur T4) | mars, juin, septembre, décembre |
| CN | [FMI, Perspectives de l'économie mondiale](https://www.imf.org/en/Publications/WEO) | octobre 2026 : 4,5 % | janvier, avril, juillet, octobre |
| IN | [Banque de réserve de l'Inde](https://www.rbi.org.in/) | décembre 2026 : 7,5 % (exercice clos en mars 2027) | tous les deux mois |
| Monde | FMI, même publication | octobre 2026 : 3,1 % et 4,7 % d'inflation | janvier, avril, juillet, octobre |

Garder le libellé `2026F` (ou `2026-27F`) pour une prévision : elle remplace
alors la précédente, et le contrôle de fraîcheur l'ignore. En janvier, passer
à `2027F`.

**Une valeur datée** (« Déc. 2026 ») peut aussi être posée ici quand la source
automatique tarde. Elle s'efface d'elle-même dès que celle-ci la rattrape.
Exemple : la BRI publiait encore 5,50 % pour l'Inde dix-sept jours après la
hausse à 6 %.

Le FMI refuse la lecture automatique de ses pages (erreur 403), et son
entrepôt SDMX ne publie que le millésime d'octobre 2025. Ses chiffres sont
donc relevés dans la presse qui cite le communiqué, avec l'adresse consultée.

---

## Contenu d'analyse

Ces blocs relèvent du jugement. Ils vivent dans leurs propres fichiers pour
qu'une mise à jour automatique ne puisse pas les écraser.

### `data/chronologie.json`

Une ligne par événement. **Rien qui ne soit daté et attribuable** : le site
publie la source à côté du titre, et le test refuse une ligne sans elle.

```json
{
  "date": "2026-12-09",
  "title": { "fr": "…", "en": "…" },
  "regions": ["CA", "US"],
  "theme": "monetary",
  "source": "https://…",
  "majeur": true,
  "court": { "fr": "la hausse simultanée des taux", "en": "the joint rate hikes" }
}
```

- `theme` : `trade`, `monetary`, `energy`, `tech` ou `geopolitics`.
- `majeur` : l'événement entre dans le tableau par défaut de l'étude. Garder
  une dizaine de lignes au plus. `court` devient alors obligatoire : c'est le
  nom de l'événement au milieu d'une phrase.
- `"etude": false` : à mettre quand l'événement décrit lui-même un cours
  (« le Brent dépasse 100 $ »). Sinon l'étude mesurerait un mouvement par
  lui-même.

La date est celle de l'annonce, pas celle de l'article. Les réactions des
marchés sont calculées au passage de 21 h 30 UTC, et une case reste vide tant
que cinq séances ne se sont pas écoulées.

### `data/lectures.json`

- `ormuz` : les mesures d'Ormuz qui ne viennent pas de PortWatch, chacune en
  part de la normale, avec sa source et sa date. **À relire chaque mois tant
  que la crise dure** : ce sont les seuls chiffres du site qui vieillissent
  sans que rien ne le signale.
- `exemple` : un jour où deux méthodes donnent deux comptes.
- `reperes` : les traits verticaux des courbes mensuelles (mer Rouge,
  sécheresse à Panama, guerre en Iran), un par détroit et par mois.

### `data/analyse_provinciale.json`

La matrice d'impact provincial et son texte. Le corps de l'analyse est
structurel (parts de PIB, parts d'exportation) et ne bouge pas souvent. Les
notes vont de -2 à +2, et `sources` liste ce qui les appuie. Les
chiffres conjoncturels sont des marqueurs `{{brent}}`, `{{brentEn}}`,
`{{cad}}` et `{{cadEn}}`, substitués à chaque passage par les valeurs du jour.

**Ne pas écrire de cours ni de taux en dur dans ce fichier.** Une version
antérieure annonçait « Brent à 90 $ » et « 1,38 CAD/USD » plusieurs mois après
que ces deux chiffres soient devenus faux. Si un nouveau chiffre vivant doit
apparaître dans le texte, ajouter un marqueur et l'alimenter dans
`poser_contenu_editorial()`.

### `data/interconnexions.json`

Les canaux de transmission entre régions, recopiés dans
`regions.interconnections` de `data/indicators.json` à chaque passage. Chaque
lien porte un champ `source`, publié sur le site, et
peut citer les mêmes marqueurs `{{brent}}`/`{{cad}}`/`{{inr}}` que la matrice
provinciale. À revoir quand un choc majeur change la structure des liens, pas
à date fixe : une version antérieure décrivait encore le détroit d'Ormuz comme
fermé sans interruption, plusieurs mois après sa réouverture puis sa
refermeture.

---

## L'image de partage

`assets/partage.png` s'affiche quand quelqu'un partage le site. Elle porte un
fait daté. La refaire quand il change :

```bash
pip install playwright && playwright install chromium
python scripts/image_partage.py          # Ormuz, ou un autre : suez, kertch…
```

---

## Vérifier avant de committer

```bash
python scripts/test_news_filter.py     # le filtre ne laisse pas repasser de hors-sujet
python scripts/test_pouls.py           # calculs, et contenu daté, bilingue et sourcé
python scripts/test_echappement_html.py  # aucune donnée ne devient du HTML
python scripts/pouls.py                # détroits, marchés, étude d'événement
python scripts/update_data.py          # recharge tout et recalcule les résumés
python scripts/rapport_rejets.py       # ce que le filtre a écarté, et pourquoi
```

Un code de sortie 2 signifie « données publiées, mais quelque chose demande
une vérification humaine » (champ manuel périmé, écart suspect entre deux
sources, ou flux RSS en panne : voir `data/coherence.json` et
`data/sante_flux.json`). Un code 1 signifie que le script a réellement échoué.
