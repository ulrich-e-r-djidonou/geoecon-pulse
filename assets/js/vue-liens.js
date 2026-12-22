// Les liens entre zones, puis la chronologie de l'année.

import {
  borner, charger, dateLongue, el, enLettres, etat, lien, svg, t, tr,
} from './outils.js';
import { inhabituel, variation } from './etude.js';
import { ZONES } from './vue-zones.js';

const PLACES = { CA: [250, 84], US: [150, 250], WORLD: [440, 330], CN: [730, 250], IN: [630, 84] };
const THEMES = ['trade', 'monetary', 'energy', 'tech', 'geopolitics'];

export async function vueLiens() {
  const [donnees, etudes] = await Promise.all(['indicators', 'evenements'].map(charger));
  const liens = donnees.interconnections;
  return el('div', { class: 'vue' },
    el('section', { class: 'bloc premier' },
      el('h1', {}, t('liens_titre', enLettres(liens.length))),
      el('p', { class: 'intro' }, t('liens_intro')),
      reseau(liens)),
    chronologie(etudes));
}

function reseau(liens) {
  let choisi = 0;
  const fiche = el('article', { class: 'fiche-lien', 'aria-live': 'polite' });
  const nomZone = (z) => t('zones')[z];

  // Plusieurs liens peuvent unir les mêmes zones : chacun prend sa courbure.
  const compte = {};
  const traces = liens.map((l, k) => {
    const paire = [l.from, l.to].sort().join();
    const rang = compte[paire] = (compte[paire] ?? 0) + 1;
    const [x1, y1] = PLACES[l.from], [x2, y2] = PLACES[l.to];
    const longueur = Math.hypot(x2 - x1, y2 - y1);
    const nx = -(y2 - y1) / longueur, ny = (x2 - x1) / longueur;
    const courbure = (rang % 2 ? 1 : -1) * (26 + 22 * Math.floor((rang - 1) / 2)) * (l.from < l.to ? 1 : -1);
    const cx = (x1 + x2) / 2 + nx * courbure * 2, cy = (y1 + y2) / 2 + ny * courbure * 2;
    // S'arrêter au bord des deux pastilles.
    const bord = (px, py) => {
      const d = Math.hypot(cx - px, cy - py);
      return [px + (cx - px) / d * 51, py + (cy - py) / d * 51];
    };
    const [ax, ay] = bord(x1, y1), [bx, by] = bord(x2, y2);
    const angle = Math.atan2(by - cy, bx - cx) * 180 / Math.PI;
    const d = `M${ax} ${ay}Q${cx} ${cy} ${bx} ${by}`;
    return svg('g', {
      class: `fil ${l.type} ${l.impact}`, role: 'button', tabindex: 0,
      'aria-label': t('lien_aria', nomZone(l.from), nomZone(l.to), tr(l.title)),
      sur: {
        click: () => montrer(k),
        keydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); montrer(k); } },
      },
    }, svg('path', { class: 'prise', d }), svg('path', { class: 'trait', d }),
      svg('path', { class: 'pointe', d: 'M-9 -5L0 0L-9 5Z', transform: `translate(${bx} ${by}) rotate(${angle})` }));
  });
  const noeuds = ZONES.map((z) => svg('g', { class: 'noeud', transform: `translate(${PLACES[z].join(' ')})` },
    svg('circle', { r: 46 }), svg('text', { 'text-anchor': 'middle', y: 5 }, nomZone(z))));

  const listeLiens = el('ol', { class: 'liste-liens' }, liens.map((l, k) => el('li', {},
    el('button', { type: 'button', sur: { click: () => montrer(k) } },
      el('small', {}, t('vers', nomZone(l.from), nomZone(l.to))), ' ', tr(l.title)))));

  function montrer(k) {
    choisi = borner(k, 0, liens.length - 1);
    const l = liens[choisi];
    traces.forEach((g, i) => {
      g.classList.toggle('choisi', i === choisi);
      g.setAttribute('aria-pressed', String(i === choisi));
    });
    listeLiens.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === choisi)));
    fiche.replaceChildren(
      el('h2', {}, tr(l.title)),
      el('p', { class: 'discret' }, `${nomZone(l.from)}, ${nomZone(l.to)}. ${t('themes')[l.type]}. ${t(`impact_${l.impact}`)}.`),
      el('p', {}, tr(l.description)),
      l.source ? el('p', {}, lien(l.source, t('source'), 'renvoi')) : '');
  }
  montrer(0);
  return el('div', { class: 'reseau' },
    svg('svg', { viewBox: '96 30 692 354', role: 'group', 'aria-label': t('reseau_nom') }, traces, noeuds),
    fiche, listeLiens);
}

function chronologie(etudes) {
  const { evenements, marches, fenetre } = etudes;
  const choix = { theme: 'all', zone: 'all' };
  const listeEvenements = el('ol', { class: 'chronologie' });

  const menu = (cle, nom, options) => {
    const id = `filtre-${cle}`;
    return el('p', { class: 'choix' }, el('label', { for: id }, nom),
      el('select', { id, sur: { change: (e) => { choix[cle] = e.target.value; remplir(); } } },
        options.map(([valeur, texte]) => el('option', { value: valeur }, texte))));
  };

  function remplir() {
    const retenus = evenements.filter((e) => (choix.theme === 'all' || e.theme === choix.theme)
      && (choix.zone === 'all' || e.regions.includes(choix.zone))).toReversed();
    listeEvenements.replaceChildren(...(retenus.length ? retenus.map(ligne)
      : [el('li', { class: 'discret' }, t('aucune'))]));
  }

  function ligne(e) {
    const forts = marches.map((m) => [m, e.reactions[m.id]])
      .filter(([, r]) => r && inhabituel(r, fenetre.seuil))
      .sort((a, b) => b[1].p - a[1].p);
    return el('li', { class: e.majeur ? 'majeur' : null },
      el('time', { datetime: e.date }, dateLongue(e.date)),
      el('div', {},
        el('p', {}, tr(e.titre)),
        el('p', { class: 'discret' },
          `${t('themes')[e.theme]}, ${e.regions.map((z) => t('zones')[z]).join(', ')}. `,
          lien(e.source, t('source'), 'renvoi'), ' ',
          el('a', { class: 'renvoi', href: `#/pouls?jour=${e.date}` }, t('rejouer'))),
        forts.length ? el('ul', { class: 'mouvements' }, forts.map(([m, r]) =>
          el('li', { class: r.v < 0 ? 'baisse' : 'hausse' }, `${tr(m.nom)} `, el('strong', {}, variation(r.v))))) : null));
  }
  remplir();
  return el('section', { class: 'bloc', id: 'chronologie' },
    el('h2', {}, t('chronologie_titre', evenements.length)),
    el('p', { class: 'intro' }, t('chronologie_intro')),
    el('div', { class: 'outils' },
      menu('theme', t('filtre_theme'), [['all', t('themes').all], ...THEMES.map((x) => [x, t('themes')[x]])]),
      menu('zone', t('filtre_zone'), [['all', t('toutes')], ...ZONES.map((z) => [z, t('zones')[z]])])),
    listeEvenements);
}
