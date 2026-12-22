// La carte des passages. Le cercle est le trafic normal, le disque celui de
// la dernière semaine : l'écart se voit avant de se lire.

import {
  borner, ecrire, el, etat, passages, pourcent, reduit, svg, t, tr,
} from './outils.js';
import { avecBulle } from './graphes.js';
import { choisirDetroit, ecart, lireDetroit } from './detroits.js';
import { HAUTEUR, LARGEUR, TERRE, projeter } from './terre.js';

const boiteDe = (ouest, sud, est, nord) => {
  const [x1, y1] = projeter(ouest, nord), [x2, y2] = projeter(est, sud);
  return { x: x1, y: y1, l: x2 - x1, h: y2 - y1 };
};
const CADRES = {
  monde: { x: 0, y: 0, l: LARGEUR, h: HAUTEUR },
  ouest: boiteDe(-13, 8, 66, 58),
  asie: boiteDe(94, -13, 146, 46),
};
const MAX_NORMALE = 241;

export function carte(detroits, signal) {
  const trafic = svg('g', {});
  const dessin = svg('svg', { class: 'mappemonde', role: 'group', 'aria-label': `${t('carte_nom')}. ${t('carte_aide')}` },
    svg('path', { class: 'terre', d: TERRE, 'aria-hidden': 'true' }), trafic);
  const cadre = el('div', { class: 'carte-cadre' }, dessin);

  let vue = null;        // viewBox courante
  let nomCadre = null;
  let animation = 0;
  let minuterie = 0;
  let visible = false;

  const points = detroits.map((d) => {
    const lu = lireDetroit(d);
    const [x, y] = projeter(d.lon, d.lat);
    const p = { d, lu, x, y };
    p.disque = svg('circle', { class: 'disque' });
    p.anneau = svg('circle', { class: 'anneau' });
    p.cible = svg('circle', { class: 'cible' });
    p.onde = svg('circle', { class: 'onde', opacity: 0 });
    p.nom = svg('text', { class: 'nom-point' }, tr(d.nom));
    p.g = svg('g', {
      class: `point ${lu.palier}`, role: 'button', tabindex: -1,
      'aria-label': t('point_aria', tr(d.nom), passages(lu.semaine), pourcent(lu.part * 100)),
      sur: { click: () => choisirDetroit(d.id) },
    }, p.onde, p.disque, p.anneau, p.nom, p.cible);
    avecBulle(p.g, () => [
      el('strong', {}, tr(d.nom)),
      el('span', {}, t('bulle_point', passages(lu.semaine), passages(d.normale), pourcent(lu.part * 100))),
      lu.saisonnier && el('span', {}, t('bulle_saison')),
    ]);
    return p;
  });
  // Les grands d'abord, pour que les petits restent atteignables dessus.
  points.sort((a, b) => b.d.normale - a.d.normale).forEach((p) => trafic.append(p.g));
  const parLongitude = points.toSorted((a, b) => a.x - b.x);

  dessin.addEventListener('keydown', (e) => {
    const i = parLongitude.findIndex((p) => p.g === document.activeElement);
    if (i < 0) return;
    const pas = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (pas) {
      e.preventDefault();
      const suivant = parLongitude[(i + pas + parLongitude.length) % parLongitude.length];
      parLongitude[i].g.setAttribute('tabindex', -1);
      suivant.g.setAttribute('tabindex', 0);
      suivant.g.focus();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      choisirDetroit(parLongitude[i].d.id);
    }
  });

  // --- cadrage

  function cible(nom) {
    const c = CADRES[nom];
    const rapport = cadre.clientWidth / cadre.clientHeight;
    const l = Math.max(c.l, c.h * rapport), h = l / rapport;
    return { x: c.x + (c.l - l) / 2, y: c.y + (c.h - h) / 2, l, h };
  }

  function poser(v) {
    vue = v;
    dessin.setAttribute('viewBox', `${v.x} ${v.y} ${v.l} ${v.h}`);
    const k = v.l / cadre.clientWidth;
    const large = cadre.clientWidth >= 760;
    const zoom = LARGEUR / v.l;
    const maximum = (large ? 21 : 13) * borner(Math.sqrt(zoom), 1, 1.5);
    const rayon = (n) => Math.sqrt(n / MAX_NORMALE) * maximum;
    for (const p of points) {
      p.g.setAttribute('transform', `translate(${p.x} ${p.y}) scale(${k})`);
      p.r = Math.max(rayon(p.d.normale), 2.5);
      p.anneau.setAttribute('r', p.r);
      p.disque.setAttribute('r', Math.max(rayon(p.lu.semaine), 1.5));
      p.cible.setAttribute('r', Math.max(p.r + 3, 13));
      p.rMax = Math.max(p.r, rayon(p.lu.semaine));
    }
    nommer(k);
  }

  function nommer(k) {
    const l = cadre.clientWidth, h = cadre.clientHeight;
    const ecran = (p) => [(p.x - vue.x) / k, (p.y - vue.y) / k];
    const dedans = points.filter((p) => {
      const [x, y] = ecran(p);
      return x > 0 && x < l && y > 0 && y < h;
    });
    const boites = dedans.map((p) => {
      const [x, y] = ecran(p);
      return { p, x1: x - p.rMax, x2: x + p.rMax, y1: y - p.rMax, y2: y + p.rMax };
    });
    const rang = (p) => (p.d.id === etat.detroit ? 0 : p.lu.palier !== 'normal' ? 1 : 2);
    points.forEach((p) => p.nom.setAttribute('visibility', 'hidden'));
    dedans.toSorted((a, b) => rang(a) - rang(b) || b.d.normale - a.d.normale).forEach((p) => {
      const [x, y] = ecran(p);
      const large = tr(p.d.nom).length * 6.7 + 4;
      const g = p.rMax + 5;
      const places = [
        ['start', g, 4.5, x + g, y - 8], ['end', -g, 4.5, x - g - large, y - 8],
        ['middle', 0, -g - 2, x - large / 2, y - g - 16], ['middle', 0, g + 11, x - large / 2, y + g - 1],
      ];
      const libre = places.find(([, , , bx, by]) => bx > 2 && bx + large < l - 2 && by > 0 && by + 16 < h
        && !boites.some((b) => b.p !== p && bx < b.x2 && bx + large > b.x1 && by < b.y2 && by + 16 > b.y1));
      const [ancre, dx, dy, bx, by] = libre ?? places[0];
      if (!libre && p.d.id !== etat.detroit) return;
      p.nom.setAttribute('visibility', 'visible');
      p.nom.setAttribute('text-anchor', ancre);
      p.nom.setAttribute('x', dx);
      p.nom.setAttribute('y', dy);
      boites.push({ p: null, x1: bx, x2: bx + large, y1: by, y2: by + 16 });
    });
  }

  function cadrer(nom, anime = true) {
    nomCadre = nom;
    boutons.querySelectorAll('button').forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.cadre === nom)));
    if (!cadre.clientWidth) return;
    const depart = vue, fin = cible(nom);
    cancelAnimationFrame(animation);
    if (!depart || !anime || reduit()) { poser(fin); return; }
    const debut = performance.now();
    const avancer = (instant) => {
      const part = borner((instant - debut) / 320, 0, 1);
      const e = 1 - (1 - part) ** 3;
      poser(Object.fromEntries(['x', 'y', 'l', 'h'].map((c) => [c, depart[c] + (fin[c] - depart[c]) * e])));
      if (part < 1) animation = requestAnimationFrame(avancer);
    };
    animation = requestAnimationFrame(avancer);
  }

  const boutons = el('div', { class: 'segments', role: 'group', 'aria-label': t('cadre_nom') },
    Object.keys(CADRES).map((nom) => el('button', {
      type: 'button', 'data-cadre': nom, 'aria-pressed': 'false', sur: { click: () => cadrer(nom) },
    }, t(`cadre_${nom}`))));

  // --- sélection et battement

  const selection = () => points.find((p) => p.d.id === etat.detroit);

  function marquer() {
    for (const p of points) {
      const choisi = p.d.id === etat.detroit;
      p.g.classList.toggle('choisi', choisi);
      p.g.setAttribute('aria-pressed', String(choisi));
      p.g.setAttribute('tabindex', choisi ? 0 : -1);
    }
    const p = selection();
    if (vue && p) {
      const dehors = p.x < vue.x || p.x > vue.x + vue.l || p.y < vue.y || p.y > vue.y + vue.h;
      if (dehors) cadrer('monde');
      else nommer(vue.l / cadre.clientWidth);
    }
    battre();
  }

  // L'onde part à chaque navire. Au-delà de deux par seconde, une sur deux.
  function battre() {
    clearTimeout(minuterie);
    const p = selection();
    if (!visible || !p || reduit() || p.lu.semaine <= 0) return;
    let periode = 60000 / p.lu.semaine;
    while (periode < 500) periode *= 2;
    const pulser = () => {
      p.onde.animate([
        { r: `${p.r}px`, opacity: 0.8 }, { r: `${p.r + 22}px`, opacity: 0 },
      ], { duration: 900, easing: 'cubic-bezier(.2,.7,.3,1)' });
      minuterie = setTimeout(pulser, periode);
    };
    minuterie = setTimeout(pulser, Math.min(periode, 900));
  }

  const vues = new IntersectionObserver(([e]) => { visible = e.isIntersecting; battre(); });
  vues.observe(cadre);
  const taille = new ResizeObserver(() => {
    const defaut = cadre.clientWidth < 640 ? 'ouest' : 'monde';
    cadrer(nomCadre ?? defaut, false);
  });
  taille.observe(cadre);
  document.addEventListener('detroit', marquer, { signal });
  signal.addEventListener('abort', () => {
    vues.disconnect(); taille.disconnect(); clearTimeout(minuterie); cancelAnimationFrame(animation);
  }, { once: true });
  marquer();

  // --- légende et tableau

  const legende = el('ul', { class: 'legende' },
    el('li', {}, svg('svg', { viewBox: '0 0 20 20', class: 'cle' }, svg('circle', { class: 'anneau', cx: 10, cy: 10, r: 8 })), t('legende_cercle')),
    el('li', {}, svg('svg', { viewBox: '0 0 20 20', class: 'cle normal' }, svg('circle', { class: 'disque', cx: 10, cy: 10, r: 8 })), t('legende_disque')),
    ['tres-bas', 'bas', 'normal', 'haut', 'tres-haut'].map((p) => el('li', {},
      el('span', { class: `pastille ${p}` }), t(`palier_${p.replace('-', '_')}`))));

  return { boutons, noeud: el('div', { class: 'carte' }, cadre, legende), tableau: tableau(detroits, signal) };
}

function tableau(detroits, signal) {
  const colonnes = [
    ['col_passage', (d) => tr(d.nom)],
    ['col_semaine', (d) => lireDetroit(d).semaine],
    ['col_normale', (d) => d.normale],
    ['col_part', (d) => lireDetroit(d).part],
  ];
  let tri = 3, sens = 1;
  const corps = el('tbody');
  const entetes = colonnes.map(([cle], i) => el('th', { scope: 'col', class: i ? 'nombre' : null },
    el('button', { type: 'button', class: 'tri', sur: { click: () => {
      sens = tri === i ? -sens : 1;
      tri = i;
      remplir();
    } } }, t(cle))));

  function remplir() {
    entetes.forEach((e, i) => e.setAttribute('aria-sort',
      i !== tri ? 'none' : sens > 0 ? 'ascending' : 'descending'));
    const lire = colonnes[tri][1];
    const ordre = detroits.toSorted((a, b) => sens * (tri === 0
      ? lire(a).localeCompare(lire(b), etat.langue) : lire(a) - lire(b)));
    corps.replaceChildren(...ordre.map((d) => {
      const lu = lireDetroit(d);
      return el('tr', { class: d.id === etat.detroit ? 'choisi' : null },
        el('th', { scope: 'row' }, el('button', { type: 'button', class: 'lien', sur: { click: () => choisirDetroit(d.id) } }, tr(d.nom))),
        el('td', { class: 'nombre' }, passages(lu.semaine)),
        el('td', { class: 'nombre' }, passages(d.normale)),
        el('td', { class: 'nombre' }, el('span', { class: `pastille ${lu.palier}` }), pourcent(lu.part * 100)));
    }));
  }
  remplir();
  document.addEventListener('detroit', remplir, { signal });
  return el('details', { class: 'donnees' }, el('summary', {}, t('tableau_passages', detroits.length)),
    el('div', { class: 'defilant', tabindex: 0 }, el('table', {}, el('thead', {}, el('tr', {}, entetes)), corps)));
}

export function bilanCarte(detroits) {
  const bas = detroits.filter((d) => ecart(d) < 0).length;
  const haut = detroits.filter((d) => ecart(d) > 0).length;
  const suez = detroits.find((d) => d.id === 'suez');
  const cap = detroits.find((d) => d.id === 'bonne-esperance');
  const paragraphes = [t('carte_intro', detroits.length, bas, haut)];
  if (suez && cap && ecart(suez) < 0 && ecart(cap) > 0) {
    paragraphes.push(t('carte_report', passages(lireDetroit(cap).semaine), passages(cap.normale)));
  }
  const noeud = el('p', { class: 'intro' });
  ecrire(noeud, paragraphes.join(' '));
  return noeud;
}
