// Et si : chaque choc se dose, le classement des provinces suit.

import { charger, ecrire, el, lien, liste, nombre, reduit, svg, t, tr, intitule } from './outils.js';

const DOSES = [[0, 'dose_0'], [0.5, 'dose_05'], [1, 'dose_1'], [2, 'dose_2']];
// Une case par province, à peu près où elle se trouve : [colonne, rang].
const CASES = {
  YT: [0, 0], NT: [1, 0], NU: [2, 0],
  BC: [0, 1], AB: [1, 1], SK: [2, 1], MB: [3, 1], ON: [4, 1], QC: [5, 1], NL: [7, 0.5],
  NB: [6, 1.6], PE: [7, 1.6], NS: [7, 2.6],
};

const texteNote = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + nombre(Math.abs(v), Number.isInteger(v) ? 0 : 1);
const niveau = (v) => (v <= -3 ? 'tres-bas' : v < -0.5 ? 'bas' : v <= 0.5 ? 'normal' : v < 3 ? 'haut' : 'tres-haut');

export async function vueProvinces() {
  const { provincialAnalysis: pa } = (await charger('indicators')).regions.CA;
  const provinces = Object.keys(pa.impactMatrix);
  const doses = Object.fromEntries(pa.shocks.map((c) => [c.id, 1]));
  const noms = t('provinces');
  const nomChoc = (c) => t('chocs')[c.id] ?? tr(c.label);

  const note = (p) => pa.shocks.reduce((s, c) => s + doses[c.id] * (pa.impactMatrix[p][c.id] ?? 0), 0);

  // --- commandes
  const boutonsDe = {};
  const dosage = el('div', { class: 'dosage', role: 'group', 'aria-label': t('dosage') },
    pa.shocks.map((c) => {
      boutonsDe[c.id] = DOSES.map(([dose, cle]) => el('button', {
        type: 'button', sur: { click: () => { doses[c.id] = dose; calculer(); } },
      }, t(cle)));
      return el('div', { class: 'choc' },
        el('p', { id: `choc-${c.id}` }, el('strong', {}, nomChoc(c)), ' ', el('span', { class: 'discret' }, tr(c.label))),
        el('div', { class: 'segments', role: 'group', 'aria-labelledby': `choc-${c.id}` }, boutonsDe[c.id]));
    }));
  const remettre = el('button', { type: 'button', class: 'lien', sur: { click: () => {
    for (const c of pa.shocks) doses[c.id] = 1;
    calculer();
  } } }, t('remettre'));

  // --- classement et carte
  const phrase = el('p', { class: 'intro grande', 'aria-live': 'polite' });
  const rangs = provinces.map((p) => {
    const barre = el('span', { class: 'barre' });
    const valeur = el('strong', {});
    return { p, barre, valeur, noeud: el('li', {}, el('span', { class: 'nom' }, capitale(noms[p])), el('span', { class: 'piste-barre' }, barre), valeur) };
  });
  const classement = el('ol', { class: 'classement', 'aria-label': t('classement') });
  const tuiles = Object.entries(CASES).map(([p, [cx, cy]]) => {
    const notee = provinces.includes(p);
    const texte = svg('text', { class: 'tuile-note', x: cx * 62 + 29, y: cy * 62 + 45, 'text-anchor': 'middle' });
    return { p, notee, texte, noeud: svg('g', { class: `tuile ${notee ? '' : 'muette'}` },
      svg('rect', { x: cx * 62, y: cy * 62, width: 58, height: 58, rx: 3 }),
      svg('text', { class: 'tuile-nom', x: cx * 62 + 29, y: cy * 62 + (notee ? 24 : 34), 'text-anchor': 'middle' }, p), notee && texte) };
  });

  function calculer() {
    for (const c of pa.shocks) {
      DOSES.forEach(([dose], k) => boutonsDe[c.id][k].setAttribute('aria-pressed', String(doses[c.id] === dose)));
    }
    const actuel = pa.shocks.every((c) => doses[c.id] === 1);
    remettre.hidden = actuel;
    const notes = new Map(provinces.map((p) => [p, note(p)]));
    const maximum = Math.max(1, ...provinces.map((p) => Math.abs(notes.get(p))));

    // Le classement glisse d'une place à l'autre au lieu de sauter.
    const avant = new Map(rangs.map((r) => [r, r.noeud.isConnected ? r.noeud.offsetTop : null]));
    rangs.sort((a, b) => notes.get(b.p) - notes.get(a.p) || noms[a.p].localeCompare(noms[b.p]));
    classement.replaceChildren(...rangs.map((r) => r.noeud));
    for (const r of rangs) {
      const v = notes.get(r.p);
      ecrire(r.valeur, texteNote(v));
      r.barre.className = `barre ${niveau(v)} ${v < 0 ? 'gauche' : ''}`;
      r.barre.style.setProperty('width', `${(Math.abs(v) / maximum) * 50}%`);
      const ecartY = avant.get(r) == null ? 0 : avant.get(r) - r.noeud.offsetTop;
      if (ecartY && !reduit()) {
        r.noeud.animate([{ transform: `translateY(${ecartY}px)` }, { transform: 'none' }],
          { duration: 260, easing: 'cubic-bezier(.2,.7,.3,1)' });
      }
    }
    for (const u of tuiles.filter((x) => x.notee)) {
      const v = notes.get(u.p);
      u.noeud.setAttribute('class', `tuile ${niveau(v)}`);
      u.texte.textContent = texteNote(v);
    }

    const haut = Math.max(...notes.values()), bas = Math.min(...notes.values());
    const quels = (v) => provinces.filter((p) => notes.get(p) === v).map((p) => noms[p]);
    if (haut === bas) { ecrire(phrase, t('provinces_egalite')); return; }
    const tete = quels(haut), queue = quels(bas);
    ecrire(phrase, t(actuel ? 'provinces_phrase_actuel' : 'provinces_phrase',
      t(haut > 0 ? 'prov_tete' : 'prov_tete_neg', liste(tete), tete.length === 1),
      t(bas < 0 ? 'prov_queue' : 'prov_queue_pos', liste(queue), queue.length === 1)));
  }

  const vue = el('div', { class: 'vue' },
    el('section', { class: 'bloc premier' },
      el('h1', {}, t('provinces_titre')),
      el('p', { class: 'intro' }, t('provinces_intro')),
      el('div', { class: 'simulateur' },
        el('div', {}, dosage, el('p', {}, remettre)),
        el('div', { class: 'resultat' }, phrase, classement,
          svg('svg', { class: 'carte-provinces', viewBox: '-2 -2 496 224', role: 'img', 'aria-label': t('carte_provinces') }, tuiles.map((u) => u.noeud)),
          el('p', { class: 'discret' }, t('provinces_338'))))),
    matrice(pa, provinces, noms, nomChoc),
    el('section', { class: 'bloc' }, el('h2', {}, t('analyse_titre')), pa.groups.map(groupe)));
  calculer();
  return vue;
}

const capitale = (nom) => nom.replace(/^(l'|le |la )/, '').replace(/^./, (c) => c.toUpperCase());

function matrice(pa, provinces, noms, nomChoc) {
  return el('section', { class: 'bloc' }, el('h2', {}, t('matrice_titre')),
    el('div', { class: 'defilant', tabindex: 0 }, el('table', { class: 'notes' },
      el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, t('matrice_choc')),
        provinces.map((p) => el('th', { scope: 'col', class: 'nombre' }, el('abbr', { title: capitale(noms[p]) }, p))))),
      el('tbody', {}, pa.shocks.map((c) => el('tr', {}, el('th', { scope: 'row' }, nomChoc(c)),
        provinces.map((p) => {
          const v = pa.impactMatrix[p][c.id] ?? 0;
          return el('td', { class: `nombre note ${['tres-bas', 'bas', 'normal', 'haut', 'tres-haut'][v + 2]}` }, texteNote(v));
        })))),
      el('tfoot', {}, el('tr', {}, el('th', { scope: 'row' }, t('note_nette')),
        provinces.map((p) => el('td', { class: 'nombre' },
          texteNote(Object.values(pa.impactMatrix[p]).reduce((a, b) => a + b, 0)))))))));
}

function groupe(g) {
  const cote = (cle, textes) => el('div', {}, el('h4', {}, t(cle)), el('ul', {}, textes.map((x) => el('li', {}, x))));
  return el('details', { class: 'groupe' },
    el('summary', {}, el('h3', {}, tr(g.label)), ' ',
      el('span', { class: 'discret' }, `${g.provinces.map((p) => capitale(t('provinces')[p])).join(', ')}. ${tr(g.verdict)}`)),
    el('div', { class: 'groupe-corps' },
      el('div', { class: 'lecture' }, tr(g.analysis).split('\n\n').map((p) => el('p', {}, p)),
        g.sources?.length && el('p', { class: 'discret' }, intitule(t('sources')), g.sources.map((s, k) => [k ? ', ' : null, lien(s.url, s.nom)]))),
      el('div', { class: 'cotes' }, cote('forces', tr(g.strengths)), cote('faiblesses', tr(g.weaknesses)))));
}
