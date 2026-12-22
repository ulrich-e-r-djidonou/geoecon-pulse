// L'étude d'événement : chaque variation est montrée à côté de ce que le
// marché fait d'habitude, et le nombre d'écarts à côté de ce que le hasard
// donnerait.

import {
  avecSigne, dateCourte, dateJour, dateLongue, el, enLettres, lien, liste, signe, t, tr,
} from './outils.js';
import { courbe } from './graphes.js';

const COURTS = { cad: 'CAD', inr: 'INR', cny: 'CNY', spx: 'S&P', tsx: 'TSX', sse: 'SSE' };

export const inhabituel = (r, seuil) => r.p >= seuil;
export const variation = (v) => signe(v, 1);

export function etude(donnees, { signal, rejouer }) {
  const { evenements, marches, bilan, fenetre } = donnees;
  const { avant, seuil } = fenetre;
  let tous = false;
  let ouvert = null;       // { evenement, marche }
  let finDetail = null;

  const majeurs = evenements.filter((e) => e.majeur && Object.keys(e.reactions).length);
  const muets = majeurs.filter((e) => !Object.values(e.reactions).some((r) => inhabituel(r, seuil)));

  const corps = el('tbody', { role: 'rowgroup' });
  const table = el('table', { class: 'matrice', role: 'table', 'aria-label': t('etude_table') },
    el('thead', { role: 'rowgroup' }, el('tr', { role: 'row' },
      el('th', { scope: 'col', role: 'columnheader' }, t('col_evenement')),
      marches.map((m) => el('th', { scope: 'col', role: 'columnheader' },
        el('span', { class: 'long' }, tr(m.nom)),
        el('span', { class: 'court', 'aria-hidden': 'true' }, COURTS[m.id] ?? tr(m.nom)))))),
    corps);

  const ligneDe = (e) => {
    const cases = Object.keys(e.reactions).length
      ? marches.map((m) => {
        const r = e.reactions[m.id];
        if (!r) return el('td', { role: 'cell' });
        const fort = inhabituel(r, seuil);
        const actif = ouvert?.evenement === e && ouvert.marche === m;
        return el('td', { role: 'cell' }, el('button', {
          type: 'button',
          class: `case ${fort ? (r.v < 0 ? 'fort baisse' : 'fort hausse') : ''} ${r.voisins.length ? 'partagee' : ''}`,
          'aria-expanded': String(actif),
          'aria-label': t('case_aria', tr(m.nom), variation(r.v), r.p),
          sur: { click: () => basculer(e, m) },
        }, avecSigne(r.v, 1)));
      })
      : [el('td', { role: 'cell', colspan: marches.length, class: 'vide' },
        t(e.etude === false ? 'etude_exclu' : 'etude_attente'))];
    return el('tr', { role: 'row', class: e.majeur ? 'majeur' : null },
      el('th', { scope: 'row', role: 'rowheader' },
        el('time', { datetime: e.date }, dateCourte(e.date)), ' ', tr(e.titre), ' ',
        lien(e.source, t('source'), 'renvoi')),
      cases);
  };

  function detail({ evenement: e, marche: m }) {
    finDetail?.abort();
    finDetail = new AbortController();
    signal.addEventListener('abort', () => finDetail.abort(), { once: true });
    const r = e.reactions[m.id];
    // Séance 0 : la dernière clôture avant l'événement.
    const decalage = (i) => i - avant + 1;
    const vides = Array(avant - 1).fill(null);
    const texteSeance = (i) => {
      const k = decalage(i);
      return `${k > 0 ? '+' : k < 0 ? '−' : ''}${Math.abs(k)}`;
    };
    const voisins = r.voisins.map((id) => evenements.find((x) => x.id === id)).filter(Boolean);
    return el('tr', { class: 'detail', role: 'row' }, el('td', { colspan: marches.length + 1, role: 'cell' },
      el('div', { class: 'detail-corps' },
        el('div', {},
          courbe({
            valeurs: r.chemin, hauteur: 220, relier: true,
            bande: { bas: [...vides, 0, ...r.bas], haut: [...vides, 0, ...r.haut] },
            vertical: avant - 1,
            format: (v, axe) => (axe ? signe(v, Math.abs(v) < 1 && v !== 0 ? 1 : 0) : variation(v)),
            etiquette: (i) => `${texteSeance(i)}, ${t('etude_axe')}`,
            reperesX: [-5, 0, 5, 10].map((k) => [k + avant - 1, texteSeance(k + avant - 1)]),
            aria: t('etude_detail_titre', tr(m.nom), dateLongue(e.date)),
          }, finDetail.signal),
          el('p', { class: 'axe-nom' }, t('etude_axe'))),
        el('div', { class: 'detail-texte' },
          el('h3', {}, t('etude_detail_titre', tr(m.nom), dateLongue(e.date))),
          el('p', {}, t('etude_detail', variation(r.v), r.p)),
          el('p', { class: 'discret' }, t('etude_bande')),
          voisins.length ? el('p', { class: 'discret' }, t('etude_voisins',
            liste(voisins.map((v) => `${tr(v.titre)} (${dateCourte(v.date)})`)))) : null,
          el('button', { type: 'button', class: 'lien', sur: { click: () => rejouer(e.date) } }, t('etude_rejouer'))))));
  }

  function basculer(e, m) {
    ouvert = ouvert?.evenement === e && ouvert.marche === m ? null : { evenement: e, marche: m };
    const indice = [...corps.querySelectorAll('button.case')].indexOf(document.activeElement);
    remplir();
    if (indice >= 0) corps.querySelectorAll('button.case')[indice]?.focus({ preventScroll: true });
  }

  function remplir() {
    const visibles = tous ? evenements : evenements.filter((e) => e.majeur);
    if (ouvert && !visibles.includes(ouvert.evenement)) ouvert = null;
    corps.replaceChildren(...visibles.flatMap((e) => (
      ouvert?.evenement === e ? [ligneDe(e), detail(ouvert)] : [ligneDe(e)])));
    choix.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(Boolean(i) === tous)));
  }

  const choix = el('div', { class: 'segments', role: 'group', 'aria-label': t('etude_choix') },
    [t('etude_majeurs'), t('etude_tous', evenements.length)].map((texte, i) => el('button', {
      type: 'button', sur: { click: () => { tous = Boolean(i); remplir(); } },
    }, texte)));

  const premier = majeurs.find((e) => e.reactions.brent && inhabituel(e.reactions.brent, seuil));
  if (premier) ouvert = { evenement: premier, marche: marches.find((m) => m.id === 'brent') };
  remplir();

  return el('section', { class: 'bloc', id: 'etude' },
    el('h2', {}, t('etude_titre')),
    el('p', { class: 'intro' }, t('etude_phrase', bilan.cases, bilan.inhabituelles, Math.round(bilan.attendues)),
      muets.length ? ` ${t('etude_muets', enLettres(muets.length), t('nombres')[majeurs.length] ?? majeurs.length,
        liste(muets.map((e) => tr(e.court) || t('ce_jour', dateJour(e.date)))), muets.length === 1)}` : null),
    el('div', { class: 'outils' }, choix,
      el('ul', { class: 'legende' },
        el('li', {}, el('span', { class: 'echantillon fort hausse' }, '+'), t('etude_hausse')),
        el('li', {}, el('span', { class: 'echantillon fort baisse' }, '−'), t('etude_baisse')),
        el('li', {}, el('span', { class: 'echantillon partagee' }), t('etude_partagee')))),
    table,
    el('p', { class: 'discret large' }, t('etude_regle'), ' ', t('etude_prudence')));
}
