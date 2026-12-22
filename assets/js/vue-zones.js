// Les cinq zones : l'inflation avant et après le choc, un tableau qui les
// compare, puis une page par zone.

import {
  charger, dateCourte, dateLongue, el, enIso, enJours, etat, ilYA, lien, liste, moisAnnee,
  moisCourt, nombre, pourcent, signe, t, titreChronologie, tr,
  intitule, nomSource,
} from './outils.js';
import { courbe, etendue, tableauDonnees } from './graphes.js';

export const ZONES = ['CA', 'US', 'CN', 'IN', 'WORLD'];
const THEMES = ['all', 'trade', 'monetary', 'energy', 'tech', 'geopolitics'];
// Les cours du fichier du pouls qui racontent chaque zone.
const COURS = { CA: ['cad', 'tsx'], US: ['spx'], CN: ['cny', 'sse'], IN: ['inr', 'sensex'], WORLD: ['brent'] };

const AVANT_CHOC = '2026-02';     // dernier mois avant la fermeture d'Ormuz

const nomIndice = (indice) => (etat.langue === 'en' ? indice.name.replace('(FNB)', '(ETF)') : indice.name);
const decimalesDe = (v) => Math.min(3, (String(v).split('.')[1] ?? '').length);
// Sans clôture de la veille, la variation manque : elle ne vaut pas zéro.
const variationDuJour = (indice) => (indice.change == null ? null : signe(indice.change, 2));
const taux = (ind) => (ind?.value == null ? '–' : pourcent(ind.value, Math.max(1, decimalesDe(ind.value))));

// « 2026F », « 2026-27F », « 2026 cible », « Nov. 2026 », « 2026-12-21 ».
function periode(ind) {
  const brut = (etat.langue === 'en' && ind.periodEn) || ind.period || '';
  const prevue = brut.match(/^(?:FY)?(\d{2,4}(?:-\d{2})?)F$/);
  if (prevue) return t('prevision', prevue[1].length === 2 ? `20${prevue[1]}` : prevue[1]);
  const cible = brut.match(/^(\d{4}) (?:cible|target)$/);
  if (cible) return t('cible', cible[1]);
  if (/^\d{4}-\d{2}-\d{2}$/.test(brut)) return dateLongue(brut);
  return etat.langue === 'fr' ? brut.toLowerCase() : brut;
}

const reel = (z) => {
  const { rate, inflation } = z.indicators;
  return rate?.value == null || inflation?.value == null ? null : rate.value - inflation.value;
};

export async function vueZones(signal) {
  const [donnees, pouls, evenements] = await Promise.all(
    ['indicators', 'pouls', 'evenements'].map(charger));
  if (etat.zone && ZONES.includes(etat.zone)) {
    return pageZone(etat.zone, donnees.regions[etat.zone], pouls, evenements, signal);
  }
  return comparaison(donnees, pouls.inflation, signal);
}

// ---------------------------------------------------------- inflation

const moisDe = (inflation, k) => {
  const [annee, mois] = inflation.debut.split('-').map(Number);
  return new Date(Date.UTC(annee, mois - 1 + k, 1)).toISOString().slice(0, 10);
};

function serieInflation(z, inflation) {
  const mois = z.mois.map((_, k) => moisDe(inflation, k));
  const choc = mois.findIndex((j) => j.startsWith(AVANT_CHOC)) + 1;
  return {
    valeurs: z.mois, relier: true, temps: true, zero: true,
    format: (v, axe) => pourcent(v, axe && Number.isInteger(v) ? 0 : 1),
    etiquette: (k) => moisAnnee(mois[k]),
    reperesX: mois.map((j, k) => [k, j]).filter(([, j]) => j.endsWith('-01-01')).map(([k, j]) => [k, j.slice(0, 4)]),
    marques: choc > 0 ? [{ i: choc, texte: t('ormuz_ferme') }] : [],
    aria: `${t('inflation_annee')}, ${t('zones')[z.zone]}`,
  };
}

function blocInflation(inflation, signal) {
  if (!inflation?.zones?.length) return null;
  const base = inflation.zones[0].mois.findIndex((_, k) => moisDe(inflation, k).startsWith(AVANT_CHOC));
  const rangs = inflation.zones.map((z) => {
    const dernier = z.mois.findLast((v) => v != null);
    return { z, dernier, avant: z.mois[base], ecart: Number((dernier - z.mois[base]).toFixed(1)) };
  }).sort((a, b) => b.ecart - a.ecart);
  const [min, max] = etendue(inflation.zones.map((z) => z.mois));
  const domaine = [Math.min(0, Math.floor(min)), Math.ceil(max + 0.5)];

  // « 2,1 points en Inde, 1,3 aux États-Unis » : l'unité ne se répète pas.
  const dire = (groupe) => liste(groupe.map((r, k) => {
    const v = Math.abs(r.ecart);
    return `${k ? nombre(v, 1) : t('points', nombre(v, 1), v)} ${t('dans')[r.z.zone]}`;
  }));
  const longueur = Math.max(...inflation.zones.map((z) => z.mois.length));
  const lignes = Array.from({ length: longueur }, (_, k) => [moisAnnee(moisDe(inflation, k)),
    ...rangs.map((r) => (r.z.mois[k] == null ? '–' : pourcent(r.z.mois[k], 1)))]).reverse();
  const sources = [...new Map(inflation.zones.map((z) => [nomSource(z), z.url]))];

  return [
    el('p', { class: 'intro grande' }, t('inflation_phrase', moisAnnee(moisDe(inflation, base)),
      dire(rangs.filter((r) => r.ecart > 0)), dire(rangs.filter((r) => r.ecart < 0).reverse()))),
    el('div', { class: 'panneaux' }, rangs.map(({ z, dernier, avant }) => el('article', {},
      el('h2', {}, el('a', { href: `#/zones/${z.zone.toLowerCase()}` }, t('zones')[z.zone])),
      el('p', {}, el('strong', {}, pourcent(dernier, 1)), ' ',
        el('span', { class: 'discret' }, t('inflation_avant', pourcent(avant, 1), moisAnnee(moisDe(inflation, base))))),
      courbe({ ...serieInflation(z, inflation), hauteur: 200, domaine }, signal)[0]))),
    el('p', { class: 'discret' }, intitule(`${t('inflation_annee')}. ${t('sources')}`),
      sources.map(([nom, url], k) => [k ? ', ' : null, lien(url, nom)])),
    tableauDonnees([t('col_mois'), ...rangs.map((r) => t('zones')[r.z.zone])], lignes, t('inflation_tableau')),
  ];
}

// --------------------------------------------------------- comparaison

function comparaison(donnees, inflation, signal) {
  const zones = ZONES.map((cle) => [cle, donnees.regions[cle]]);
  const cellule = (ind, valeur) => el('td', { class: 'nombre' },
    valeur, ind?.value != null && el('small', {}, periode(ind)));
  return el('div', { class: 'vue' },
    el('section', { class: 'bloc premier' },
      el('h1', {}, t('zones_titre')),
      blocInflation(inflation, signal)),
    el('section', { class: 'bloc' },
      el('h2', {}, t('releves_titre')),
      el('p', { class: 'intro' }, t('zones_intro')),
      el('div', { class: 'defilant', tabindex: 0 },
        el('table', { class: 'comparaison' },
          el('thead', {}, el('tr', {},
            ['zone_col', 'pib', 'inflation', 'taux', 'taux_reel', 'chomage', 'change', 'bourse'].map((c, i) =>
              el('th', { scope: 'col', class: i ? 'nombre' : null }, t(c))))),
          el('tbody', {}, zones.map(([cle, z]) => {
            const i = z.indicators, r = reel(z);
            return el('tr', {},
              el('th', { scope: 'row' }, el('a', { href: `#/zones/${cle.toLowerCase()}` }, t('zones')[cle])),
              cellule(i.gdp, taux(i.gdp)),
              cellule(i.inflation, taux(i.inflation)),
              cellule(i.rate, taux(i.rate)),
              el('td', { class: 'nombre' }, r == null ? '–' : signe(r, 1)),
              cellule(i.unemployment, taux(i.unemployment)),
              cellule(i.exchange, i.exchange?.value == null ? '–' : nombre(i.exchange.value, decimalesDe(i.exchange.value))),
              el('td', { class: 'nombre' }, i.stockIndex?.value == null ? '–' : [nombre(i.stockIndex.value),
                el('small', {}, [nomIndice(i.stockIndex), variationDuJour(i.stockIndex)].filter(Boolean).join(', ')),
                el('small', {}, periode(i.stockIndex))]));
          }))))));
}

// ------------------------------------------------------ page d'une zone

function pageZone(cle, z, pouls, evenements, signal) {
  const i = z.indicators;
  const choix = el('nav', { class: 'segments', 'aria-label': t('choix_zone') }, ZONES.map((c) =>
    el('a', { href: `#/zones/${c.toLowerCase()}`, 'aria-current': c === cle ? 'page' : null }, t('zones')[c])));

  const lignes = [
    ['pib', i.gdp], ['inflation', i.inflation], ['taux', i.rate], ['chomage', i.unemployment],
  ].filter(([, ind]) => ind?.value != null).map(([nom, ind]) => mesure(t(nom), taux(ind), ind));
  const r = reel(z);
  if (r != null) {
    lignes.splice(3, 0, el('div', {}, el('dt', {}, t('taux_reel')), el('dd', {}, el('strong', {}, signe(r, 1)), el('small', {}, t('taux_reel_note')))));
  }
  if (i.exchange?.value != null) {
    lignes.push(mesure(t('change'), `${nombre(i.exchange.value, decimalesDe(i.exchange.value))}`, i.exchange,
      i.exchange.unit.split('/')[0]));
  }
  if (i.stockIndex?.value != null) {
    lignes.push(mesure(nomIndice(i.stockIndex), nombre(i.stockIndex.value), i.stockIndex, variationDuJour(i.stockIndex)));
  }

  const prix = pouls.inflation?.zones.find((x) => x.zone === cle);
  return el('div', { class: 'vue' },
    el('section', { class: 'bloc premier' },
      el('p', {}, el('a', { href: '#/zones', class: 'renvoi' }, t('toutes_zones'))),
      choix,
      el('h1', {}, t('zones')[cle]),
      el('p', { class: 'intro grande' }, tr(z.summary)),
      el('p', { class: 'discret' }, intitule(t('climat'), `${tr(z.sentiment.label).toLowerCase()}. ${majuscule(tr(z.sentiment.reason))}.`))),
    el('section', { class: 'bloc' }, el('h2', {}, t('indicateurs')), el('dl', { class: 'mesures' }, lignes)),
    el('section', { class: 'bloc paires' },
      prix && el('div', {}, el('h2', {}, t('inflation_annee')),
        el('p', { class: 'discret' }, lien(prix.url, nomSource(prix))),
        ...courbe({ ...serieInflation(prix, pouls.inflation), hauteur: 220, colonnes: [t('col_mois'), t('inflation')] }, signal)),
      COURS[cle].map((id) => pouls.marches.find((m) => m.id === id)).filter(Boolean).map((m) =>
        el('div', {}, el('h2', {}, t('marche_annee', tr(m.nom))),
          el('p', { class: 'discret' }, majuscule(tr(m.unite))), ...courbe(serieQuotidienne(m, pouls), signal)))),
    manchettes(z),
    evenementsDe(cle, evenements));
}

const majuscule = (texte) => texte.charAt(0).toUpperCase() + texte.slice(1);

function mesure(nom, valeur, ind, suite) {
  const avant = ind.precedent;
  return el('div', {},
    el('dt', {}, nom),
    el('dd', {}, el('strong', {}, valeur), suite && el('span', {}, ` ${suite}`),
      el('small', {}, periode(ind)),
      avant && avant.value !== ind.value && el('small', {}, t('revision', pourcent(avant.value, 1), editionDe(avant.edition))),
      ind.source && el('small', {}, ind.url ? lien(ind.url, nomSource(ind), 'renvoi') : nomSource(ind))));
}

// « 2026-07 » se lit « de juillet 2026 » ou « July 2026 ».
function editionDe(cle) {
  const texte = new Intl.DateTimeFormat(etat.langue === 'fr' ? 'fr-CA' : 'en-CA',
    { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${cle}-01T00:00:00Z`));
  return etat.langue === 'fr' ? (/^[ao]/.test(texte) ? `d'${texte}` : `de ${texte}`) : texte;
}

function serieQuotidienne(m, pouls) {
  const debut = enJours(pouls.debut);
  const iso = (k) => enIso(debut + k);
  return {
    valeurs: m.valeurs, hauteur: 220, relier: true, temps: true,
    format: (v, axe) => nombre(v, axe && Number.isInteger(v) ? 0 : axe ? Math.min(2, m.decimales) : m.decimales),
    etiquette: (k) => dateLongue(iso(k)),
    reperesX: m.valeurs.map((_, k) => [k, iso(k)]).filter(([, j]) => j.endsWith('-01')).map(([k, j]) => [k, moisCourt(j)]),
    aria: `${tr(m.nom)}, ${tr(m.unite)}`, colonnes: [t('date_relue'), tr(m.unite)],
  };
}

function manchettes(z) {
  const propres = etat.langue === 'fr' && z.headlinesFr?.length ? z.headlinesFr : z.headlines ?? [];
  const repli = etat.langue === 'fr' && !z.headlinesFr?.length;
  const presents = THEMES.filter((th) => th === 'all' || propres.some((h) => h.theme === th));
  const liste = el('ul', { class: 'manchettes', lang: repli ? 'en' : null });
  const boutons = presents.map((th) => el('button', { type: 'button', sur: { click: () => { etat.theme = th; remplir(); } } }, t('themes')[th]));

  function remplir() {
    const actif = presents.includes(etat.theme) ? etat.theme : 'all';
    boutons.forEach((b, k) => b.setAttribute('aria-pressed', String(presents[k] === actif)));
    liste.replaceChildren(...propres.filter((h) => actif === 'all' || h.theme === actif).map((h) =>
      el('li', {}, lien(h.url, tr(h.title)), el('small', {}, `${h.source}, ${ilYA(h.publishedAt)}. ${t('themes')[h.theme] ?? ''}`))));
  }
  remplir();
  return el('section', { class: 'bloc' },
    el('div', { class: 'tete' }, el('h2', {}, t('manchettes')),
      presents.length > 2 && el('div', { class: 'segments', role: 'group', 'aria-label': t('manchettes_themes') }, boutons)),
    repli && el('p', { class: 'discret' }, t('manchettes_repli')),
    liste);
}

function evenementsDe(cle, { evenements }) {
  const siens = evenements.filter((e) => e.regions.includes(cle)).slice(-5).reverse();
  if (!siens.length) return null;
  return el('section', { class: 'bloc' }, el('h2', {}, t('zone_evenements')),
    el('ul', { class: 'manchettes' }, siens.map((e) => el('li', {},
      el('time', { datetime: e.date }, dateCourte(e.date)), ' ', tr(e.titre), ' ', lien(e.source, t('source'), 'renvoi')))),
    el('p', {}, el('a', { href: '#/interconnexions', class: 'renvoi' }, titreChronologie(evenements))));
}
