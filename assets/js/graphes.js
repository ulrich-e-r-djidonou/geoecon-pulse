// Courbes, axes et bulle d'aide, en SVG. Chaque graphique se redessine à la
// largeur réelle de son conteneur, pour que le texte garde sa taille, et
// s'accompagne d'un tableau des mêmes valeurs.

import { el, svg, ecrire, t, borner, intitule } from './outils.js';

// ------------------------------------------------------------- la bulle

const boite = el('div', { class: 'bulle', hidden: true, 'aria-hidden': 'true' });
document.body.append(boite);

const bulle = {
  montrer(x, y, ...contenu) {
    boite.replaceChildren(...contenu.filter(Boolean).map((c) => (c instanceof Node ? c : el('span', {}, c))));
    boite.hidden = false;
    const { offsetWidth: l, offsetHeight: h } = boite;
    const gauche = borner(x + 14 + l > innerWidth ? x - l - 14 : x + 14, 8, innerWidth - l - 8);
    const haut = y - h - 12 < 8 ? y + 18 : y - h - 12;
    boite.style.setProperty('transform', `translate(${Math.round(gauche)}px, ${Math.round(haut)}px)`);
  },
  cacher() { boite.hidden = true; },
};
addEventListener('scroll', bulle.cacher, { passive: true });
addEventListener('keydown', (e) => { if (e.key === 'Escape') bulle.cacher(); });

// Attache une bulle à un élément, au survol comme au clavier.
export function avecBulle(noeud, contenu) {
  const montrer = () => {
    const r = noeud.getBoundingClientRect();
    bulle.montrer(r.left + r.width / 2, r.top, ...[contenu()].flat());
  };
  noeud.addEventListener('pointerenter', montrer);
  noeud.addEventListener('focus', montrer);
  noeud.addEventListener('pointerleave', bulle.cacher);
  noeud.addEventListener('blur', bulle.cacher);
  return noeud;
}

// ------------------------------------------------------------- échelles

function graduations(min, max, combien = 4) {
  if (min === max) { min -= 1; max += 1; }
  const brut = (max - min) / combien;
  const ordre = 10 ** Math.floor(Math.log10(brut));
  const pas = [1, 2, 2.5, 5, 10].map((p) => p * ordre).find((p) => p >= brut);
  const valeurs = [];
  for (let v = Math.ceil(min / pas - 1e-9) * pas; v <= max + pas * 1e-6; v += pas) {
    valeurs.push(Number(v.toPrecision(12)));
  }
  return valeurs;
}

export const etendue = (series) => {
  let min = Infinity, max = -Infinity;
  for (const serie of series) {
    for (const v of serie) {
      if (v == null) continue;
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  return [min, max];
};

// Étiquettes d'un axe : toutes, sinon une sur deux, une sur trois. Le pas
// reste constant, un mois sauté au hasard se lirait comme une donnée absente.
export function espacer(reperes, x) {
  const large = (texte) => texte.length * 6.8 + 10;
  for (let pas = 1; pas < reperes.length; pas++) {
    const gardes = reperes.filter((_, k) => k % pas === 0);
    if (gardes.every(([i, texte], k) => !k
      || x(i) - x(gardes[k - 1][0]) >= Math.max(large(texte), large(gardes[k - 1][1])))) return gardes;
  }
  return reperes.slice(0, 1);
}

// Tracé d'une série. Un trou au milieu coupe la ligne, sauf si `relier`.
export function chemin(valeurs, x, y, relier = false) {
  let d = '', leve = true;
  valeurs.forEach((v, i) => {
    if (v == null) { if (!relier) leve = true; return; }
    d += `${leve ? 'M' : 'L'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
    leve = false;
  });
  return d;
}

// -------------------------------------------------------- tableau jumeau

export function tableauDonnees(entetes, lignes, resume) {
  return el('details', { class: 'donnees' },
    el('summary', {}, resume ?? t('voir_donnees')),
    el('div', { class: 'defilant', tabindex: 0 },
      el('table', {},
        el('thead', {}, el('tr', {}, entetes.map((e, i) =>
          el('th', { scope: 'col', class: i ? 'nombre' : null }, e)))),
        el('tbody', {}, lignes.map((ligne) => el('tr', {}, ligne.map((c, i) =>
          (i ? el('td', { class: 'nombre' }, c) : el('th', { scope: 'row' }, c)))))))));
}

// -------------------------------------------------------------- courbe

/* Une série dans le temps.
   valeurs        nombres ou null
   etiquette(i)   date complète, pour la bulle et le tableau
   reperesX       [[indice, texte]] sous l'axe
   temps          chaque repère ouvre une période : son texte part du trait
   domaine        [min, max] imposé, pour comparer plusieurs graphiques
   format(v)      valeur écrite
   zero           l'axe part de zéro
   reference      { valeur, texte }
   marques        [{ i, texte }]
   bande          { bas, haut } autour de zéro, mêmes indices que valeurs
   vertical       indice d'un trait vertical
   aria, colonnes, hauteur, relier, classe */
export function courbe(o, signal) {
  const hauteur = o.hauteur ?? 240;
  const cadre = el('div', {
    class: `graphe ${o.classe ?? ''}`, style: { 'min-height': `${hauteur}px` },
    tabindex: 0, role: 'group', 'aria-label': `${o.aria}. ${t('lire_fleches')}`,
  });
  const annonce = el('p', { class: 'hors-ecran', 'aria-live': 'polite' });
  const dernier = o.valeurs.findLastIndex((v) => v != null);
  let viseur, point, x, y, choisi = null;

  function viser(i, clientY) {
    choisi = i;
    if (i == null || o.valeurs[i] == null) {
      viseur?.setAttribute('visibility', 'hidden');
      point?.setAttribute('visibility', 'hidden');
      bulle.cacher();
      return;
    }
    viseur.setAttribute('visibility', 'visible');
    viseur.setAttribute('x1', x(i));
    viseur.setAttribute('x2', x(i));
    point.setAttribute('visibility', 'visible');
    point.setAttribute('cx', x(i));
    point.setAttribute('cy', y(o.valeurs[i]));
    const r = cadre.getBoundingClientRect();
    bulle.montrer(r.left + x(i), clientY ?? r.top + y(o.valeurs[i]),
      el('strong', {}, o.format(o.valeurs[i])), el('span', {}, o.etiquette(i)));
  }

  function proche(clientX) {
    const cible = clientX - cadre.getBoundingClientRect().left;
    let meilleur = null, ecart = Infinity;
    o.valeurs.forEach((v, i) => {
      if (v == null) return;
      const d = Math.abs(x(i) - cible);
      if (d < ecart) { ecart = d; meilleur = i; }
    });
    return meilleur;
  }

  function dessiner() {
    const largeur = cadre.clientWidth;
    if (!largeur) return;
    let [min, max] = etendue([o.valeurs, o.bande?.bas ?? [], o.bande?.haut ?? [], o.reference ? [o.reference.valeur] : []]);
    if (o.zero) min = Math.min(0, min);
    const ecart = (max - min) || 1;
    if (!o.zero) min -= ecart * 0.06;
    max += ecart * 0.08;
    if (o.domaine) [min, max] = o.domaine;
    const grille = graduations(min, max, hauteur < 200 ? 3 : 4);
    const gauche = 10 + Math.max(...grille.map((v) => o.format(v, true).length)) * 7;
    const droite = largeur - 14, haut = o.marques?.length ? 26 : 10, bas = hauteur - 26;
    x = (i) => gauche + (i / Math.max(1, o.valeurs.length - 1)) * (droite - gauche);
    y = (v) => bas - ((v - min) / (max - min)) * (bas - haut);

    const s = svg('svg', { width: largeur, height: hauteur, 'aria-hidden': 'true' });
    for (const v of grille) {
      s.append(
        svg('line', { class: v === 0 ? 'axe' : 'grille', x1: gauche, x2: droite, y1: y(v), y2: y(v) }),
        svg('text', { class: 'gradue', x: gauche - 8, y: y(v) + 4, 'text-anchor': 'end' }, o.format(v, true)));
    }
    for (const [i, texte] of espacer(o.reperesX, x)) {
      if (!o.temps) {
        s.append(svg('text', { class: 'gradue', x: x(i), y: hauteur - 7, 'text-anchor': 'middle' }, texte));
      } else if (x(i) + texte.length * 6.5 < largeur) {
        s.append(
          svg('line', { class: 'axe', x1: x(i), x2: x(i), y1: bas, y2: bas + 6 }),
          svg('text', { class: 'gradue', x: x(i), y: hauteur - 7 }, texte));
      }
    }
    if (o.bande) {
      const indices = o.valeurs.map((_, i) => i).filter((i) => o.bande.bas[i] != null);
      const aller = indices.map((i) => `${x(i).toFixed(1)} ${y(o.bande.haut[i]).toFixed(1)}`);
      const retour = indices.toReversed().map((i) => `${x(i).toFixed(1)} ${y(o.bande.bas[i]).toFixed(1)}`);
      s.append(svg('path', { class: 'bande-ordinaire', d: `M${[...aller, ...retour].join('L')}Z` }));
    }
    if (o.vertical != null) {
      s.append(svg('line', { class: 'repere', x1: x(o.vertical), x2: x(o.vertical), y1: haut, y2: bas }));
    }
    if (o.reference) {
      const yr = y(o.reference.valeur);
      s.append(
        svg('line', { class: 'reference', x1: gauche, x2: droite, y1: yr, y2: yr }),
        svg('text', { class: 'note-graphe', x: gauche + 4, y: yr - 6 }, o.reference.texte));
    }
    for (const m of o.marques ?? []) {
      const fin2 = x(m.i) > (gauche + droite) / 2;
      s.append(
        svg('line', { class: 'repere', x1: x(m.i), x2: x(m.i), y1: 18, y2: bas }),
        svg('text', { class: 'note-graphe', x: x(m.i), y: 12, 'text-anchor': fin2 ? 'end' : 'start' }, m.texte));
    }
    s.append(svg('path', { class: 'courbe', d: chemin(o.valeurs, x, y, o.relier) }));
    s.append(svg('circle', { class: 'bout', cx: x(dernier), cy: y(o.valeurs[dernier]), r: 4 }));
    viseur = svg('line', { class: 'viseur', y1: haut, y2: bas, visibility: 'hidden' });
    point = svg('circle', { class: 'bout', r: 5, visibility: 'hidden' });
    s.append(viseur, point);
    cadre.replaceChildren(s, annonce);
  }

  cadre.addEventListener('pointermove', (e) => { if (x) viser(proche(e.clientX), e.clientY); });
  cadre.addEventListener('pointerleave', () => viser(null));
  cadre.addEventListener('blur', () => viser(null));
  cadre.addEventListener('keydown', (e) => {
    const pas = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!pas || !x) return;
    e.preventDefault();
    let i = choisi == null ? dernier : choisi + pas;
    while (i >= 0 && i < o.valeurs.length && o.valeurs[i] == null) i += pas;
    if (i < 0 || i >= o.valeurs.length) return;
    viser(i);
    ecrire(annonce, intitule(o.etiquette(i), o.format(o.valeurs[i])));
  });
  const taille = new ResizeObserver(() => { bulle.cacher(); dessiner(); });
  taille.observe(cadre);
  signal.addEventListener('abort', () => taille.disconnect(), { once: true });

  const lignes = o.valeurs.map((v, i) => [o.etiquette(i), v])
    .filter(([, v]) => v != null).reverse().map(([d, v]) => [d, o.format(v)]);
  return [cadre, o.colonnes && tableauDonnees(o.colonnes, lignes)];
}
