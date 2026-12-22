# GeoEcon Pulse

**Prendre le pouls de l'économie mondiale sur ses vaisseaux.** Un jour y dure une minute et chaque battement est un navire : le détroit d'Ormuz bat à 93 en temps normal, à 4 en décembre 2026.

*Taking the world economy's pulse at its vessels. One day lasts one minute and each beat is a ship. Available in [French](https://djidonou.com/geoecon-pulse/) and [English](https://djidonou.com/geoecon-pulse/?lang=en).*

[![Deux tracés du détroit d'Ormuz : 93 navires par jour en temps normal, 4 en décembre 2026](assets/partage.png)](https://djidonou.com/geoecon-pulse/)

## Ce qu'on y trouve

- **Le pouls** : le trafic de 28 détroits et canaux, chacun comparé à sa normale, avec le son si on le veut. Une relecture de 2026 fait avancer ensemble les détroits, le pétrole, les devises, les bourses et la presse du jour.
- **L'étude d'événement** : pour chacun des événements de l'année, la réaction de huit marchés, classée parmi leurs mouvements ordinaires. Le site affiche aussi la part que le hasard explique.
- **Les zones** : inflation, taux, emploi, change et bourse du Canada, des États-Unis, de la Chine, de l'Inde et du monde, avec une revue de presse filtrée.
- **Les provinces** : chaque choc se dose, et le classement des provinces canadiennes suit.
- **Les interconnexions** : neuf liens entre économies et la chronologie de l'année, chaque ligne avec sa source.
- **[La méthode](https://djidonou.com/geoecon-pulse/methodologie.html)**, limites comprises, aussi en [anglais](https://djidonou.com/geoecon-pulse/methodology.html).

## Données et sources

Trois fois par jour, GitHub Actions relit les sources et réécrit les fichiers de `data/`. Toutes les API sont publiques et sans clé ; aucun jeton n'est stocké dans le dépôt.

| Indicateur | Régions | Source lue automatiquement |
|---|---|---|
| Taux de chômage, variation de l'emploi | Canada, États-Unis | Statistique Canada (Web Data Service), Bureau of Labor Statistics |
| Inflation IPC | Canada | Banque du Canada (API Valet) |
| Inflation IPC | États-Unis, Chine, Inde | BLS, avec l'entrepôt SDMX de l'OCDE en source première pour la Chine et l'Inde et en repli pour les États-Unis |
| Taux directeur | Canada, États-Unis | Banque du Canada (API Valet), Fed de New York |
| Taux directeur | Chine, Inde | Banque des règlements internationaux (jeu WS_CBPOL) |
| Taux de change | Canada, Chine, Inde | Frankfurter / Banque centrale européenne |
| Indices boursiers et sparklines | toutes | Yahoo Finance, OCDE, Valet |
| Passages quotidiens dans 28 détroits et canaux | Monde | PortWatch (FMI), d'après les signaux AIS |
| Risque géopolitique | Monde | Indice quotidien de Caldara et Iacoviello |
| Brent, quatre indices, trois taux de change (clôtures quotidiennes) | toutes | Yahoo Finance |

Les prévisions de croissance et les agrégats mondiaux du FMI, révisés quelques fois par an, sont saisis à la main dans `data/previsions.json`, avec l'adresse de leur source. Le pipeline surveille l'âge de chaque indicateur daté et ouvre une issue au-delà de 100 jours. La procédure est dans [MISE_A_JOUR_MANUELLE.md](MISE_A_JOUR_MANUELLE.md).

### Cadence

Les passages sont calés sur le calendrier des diffuseurs : Statistique Canada et le BLS publient à 8 h 30, heure de l'Est. Le workflow s'exécute à 12 h 50 et 13 h 50 UTC, ce qui couvre l'heure avancée comme l'heure normale, puis à 21 h 30 UTC, après la clôture nord-américaine. Le pouls (`scripts/pouls.py`) n'est recalculé qu'à ce dernier passage.

## Méthode

### Le pouls et l'étude d'événement

La normale d'un passage est sa moyenne de novembre 2022 à octobre 2023, avant les premières attaques en mer Rouge. Un écart n'est signalé que s'il dépasse 15 % à la fois par rapport à cette moyenne et par rapport aux mêmes semaines de l'année de référence : un creux d'hiver habituel ne passe pas pour un choc. L'AIS ne voit pas les navires qui éteignent leur transpondeur, courants à Ormuz ; le site parle de navires visibles et donne à côté deux autres mesures.

L'étude d'événement mesure la variation de chaque marché sur cinq séances et la classe parmi celles de même durée des 250 séances précédentes. Tous les événements de la chronologie y passent, sauf ceux qui décrivent un cours. C'est une description, sans groupe de comparaison ni modèle de marché.

### Sélection des actualités
Le filtre est implémenté dans `scripts/news_filter.py`. Un titre doit franchir quatre étapes :

1. **Veto catégoriel** : sport, faits divers, divertissement et curiosités scientifiques sont écartés quel que soit le reste du titre.
2. **Veto conditionnel** : météo, politique intérieure de procédure et rappels de produits ne passent que si un terme géoéconomique fort les accompagne.
3. **Score de pertinence** : un terme fort suffit (tarif, sanction, taux directeur, chaîne d'approvisionnement, terres rares…), sinon il faut deux termes moyens accompagnés d'une portée macro : un État, une institution ou un agrégat de marché. Un nom de dirigeant ne compte pour rien : c'est un acteur, pas un sujet.
4. **Crédibilité de l'éditeur** : les résultats de requête sont restreints à une liste d'agences, de quotidiens économiques et d'institutions de référence.

Les titres retenus sont ensuite dédupliqués par recouvrement de vocabulaire et plafonnés à trois par éditeur, pour éviter qu'un flux bavard n'occupe une région entière.

Jusqu'à trois des huit places sont réservées aux sources d'analyse (*Financial Times*, *The Economist*, Bloomberg, *WSJ*, *New York Times*, Peterson Institute, *Globe and Mail*, *Le Monde*, *Les Échos*, *La Presse*, *Le Devoir*, Nikkei Asia, SCMP). Sans cette réserve, un classement par pure fraîcheur laissait la dépêche du jour repousser systématiquement l'analyse de la veille.

`scripts/test_news_filter.py` rejoue plus de 130 titres réellement parus, en français comme en anglais, dont ceux qui n'avaient rien à y faire. Le workflow refuse de publier si ce test échoue.

Les faux positifs se voient immédiatement, ils atterrissent en page d'accueil ; les faux négatifs sont invisibles par construction. `scripts/rapport_rejets.py` agrège chaque lundi les titres écartés de la semaine et met en avant ceux qui portaient un vocabulaire économique malgré leur rejet.

Un titre issu d'un flux qui n'est pas l'institution propre à sa zone (une banque centrale parle d'elle-même par construction) doit en plus ne nommer aucune *autre* zone précise ni sujet mondial (Ormuz, l'OPEP, le FMI…) pour y rester rattaché : un article généraliste sur des centres de données au Texas ou sur le détroit d'Ormuz s'était déjà retrouvé sous l'onglet Canada au seul motif que son flux d'origine y était classé. La règle exige la preuve du contraire plutôt que la preuve elle-même, la presse domestique nommant rarement son propre pays.

### Contrôle de cohérence et santé des flux

Chaque indicateur qui a une seconde source publique indépendante est relu deux fois : inflation et taux directeur canadiens et américains contre l'OCDE et la BRI, taux de change contre Yahoo Finance. Un écart au-delà du seuil (0,5 point pour l'inflation, 0,25 pour un taux directeur, 3 % pour un taux de change) est publié dans `data/coherence.json` et signalé dans une issue. Ce qui n'a pas de seconde source (inflation et taux chinois et indiens, chômage, prévisions de croissance) passe par une borne de plausibilité à la place.

`data/sante_flux.json` compte les échecs consécutifs de chaque flux RSS d'un passage à l'autre ; au-delà de six (environ deux jours), le flux est signalé dans la même issue, qui se referme d'elle-même une fois les trois familles d'anomalies (indicateurs périmés, écarts suspects, flux en panne) revenues à zéro.

### Actualités en français

Le mode français ne traduit pas les titres anglais : il lit la presse francophone à la source, avec le même filtre. Faire réécrire par une machine un titre attribué nommément à son éditeur transformerait un contresens de traduction en citation fausse. Quand une zone ne rend pas assez de titres francophones, le lot anglais est servi plutôt qu'une section vide.

### Sentiment et résumés
Ni l'un ni l'autre n'est rédigé d'avance. Le résumé est composé à partir des valeurs du jour, et le sentiment découle de règles explicites : position de l'inflation dans la fourchette cible de la banque centrale concernée, sens de la variation de l'emploi et du chômage, niveau de croissance. Un paragraphe figé reste plausible longtemps après être devenu faux ; un paragraphe calculé ne peut pas contredire le tableau qu'il accompagne.

### Analyses écrites à la main

La chronologie, les liens entre économies et les notes des provinces relèvent du jugement. Ils vivent dans leurs propres fichiers, qu'aucune mise à jour automatique ne réécrit, et leurs sources sont publiées sur le site. Les chiffres du jour qu'ils citent (Brent, dollar canadien, roupie) sont des marqueurs remplacés à chaque passage.

## Technique

- **HTML, CSS et modules JavaScript**, sans dépendance ni étape de construction. Tout est servi par le site : ni CDN, ni police distante, ni traceur.
- **Une politique de sécurité stricte** (`default-src 'none'`, aucun `unsafe-inline`). Les titres de presse viennent de tiers : la page ne compose jamais de HTML à partir d'une donnée, et `scripts/test_echappement_html.py` refuse tout écart.
- **Python** (`requests`, `feedparser`, `xlrd` ; voir `requirements.txt`) pour la collecte.
- **Aucun modèle de langage à l'exécution** : le filtre, les résumés et les phrases du site sont déterministes.
- **Accessibilité** : clavier, tableaux derrière chaque graphique, mouvement réduit respecté, contrastes vérifiés dans les deux thèmes.

```
index.html, assets/              le site : feuille de style, modules, polices, fond de carte
methodologie.html, methodology.html   la méthode, en français et en anglais
data/indicators.json             indicateurs, résumés et manchettes du jour
data/pouls.json                  détroits, marchés, risque, inflation mensuelle
data/evenements.json             réaction des marchés à chaque événement
data/archives.json               trois manchettes par jour et par langue
data/chronologie.json            événements de l'année            (à la main)
data/interconnexions.json        liens entre économies            (à la main)
data/analyse_provinciale.json    notes et analyses des provinces  (à la main)
data/previsions.json             prévisions de croissance         (à la main)
data/lectures.json               autres mesures d'Ormuz, repères  (à la main)
data/rejets.json, coherence.json, sante_flux.json   contrôles du dernier passage
scripts/update_data.py           indicateurs, résumés, contrôles
scripts/pouls.py                 détroits, marchés, étude d'événement
scripts/news_filter.py           filtre de pertinence
scripts/archives.py              choix des manchettes à garder
scripts/image_partage.py         image affichée quand le site est partagé
scripts/fond_de_carte.py         tracé des côtes, à partir de Natural Earth
scripts/test_*.py                filtre, calculs, sécurité de la page
```

## Lancer le site

Les modules et les données demandent un serveur, même local :

```bash
git clone https://github.com/ulrich-e-r-djidonou/geoecon-pulse.git
cd geoecon-pulse
python -m http.server 8000      # puis http://localhost:8000
```

## Auteur

**Ulrich Djidonou**, économiste, spécialisé en inférence causale et apprentissage automatique. [LinkedIn](https://www.linkedin.com/in/ulrich-djidonou/), [GitHub](https://github.com/ulrich-e-r-djidonou).

## Licence

Code sous licence MIT, voir [LICENSE](LICENSE). Polices Radio Canada et Radio Canada Big sous licence OFL (`assets/fonts/`). Côtes : Natural Earth, domaine public.
