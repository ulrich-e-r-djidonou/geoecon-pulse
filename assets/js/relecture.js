// La relecture : une seule date commande toutes les séries, le tracé
// cardiaque du passage choisi et les titres de la presse.

import {
  borner, charger, dateCourte, dateJour, dateLongue, ecrire, el, enIso, enJours, etat, icone,
  lien, moisCourt, moyenne7, nombre, passages, svg, t, tr,
} from './outils.js';
import { chemin, espacer, etendue } from './graphes.js';
import { Bande, bip, ouvrirSon } from './ecg.js';

const TOUJOURS = ['ormuz', 'suez', 'bonne-esperance'];
const COURS = ['cad', 'inr', 'spx', 'tsx'];
const VITESSE = 8.4;        // jours par seconde : l'année tient en une minute
const ARRET = 2.4;          // secondes passées sur un grand événement
const FAMILLES = { brent: 'petrole', cad: 'change', inr: 'change', spx: 'bourse', tsx: 'bourse' };

export function relecture(pouls, etude, signal) {
  const debut = enJours(pouls.debut);
  const n = Math.max(pouls.gpr.length - 6, ...pouls.marches.map((m) => m.valeurs.length));
  const jour = (i) => enIso(debut + i);
  const evenements = etude.evenements
    .map((e) => ({ ...e, i: enJours(e.date) - debut }))
    .filter((e) => e.i >= 0 && e.i < n);
  const arrets = new Set(evenements.filter((e) => e.majeur).map((e) => e.i));
  const demande = etat.jour ? enJours(etat.jour) - debut : n - 1;

  let position = borner(Number.isFinite(demande) ? demande : n - 1, 0, n - 1);
  let affiche = -1;         // dernier jour entier écrit à l'écran
  let enLecture = false, attente = 0, image = 0, dernier = 0, sonore = false;
  let archives = null, pressePour = null;

  // --- séries

  const marche = (id) => pouls.marches.find((m) => m.id === id);
  const lisser = (serie) => Array.from({ length: n }, (_, i) =>
    (i + 6 < serie.length ? moyenne7(serie, i + 6) : null));

  function series() {
    const choisis = [etat.detroit, ...TOUJOURS.filter((id) => id !== etat.detroit)].slice(0, 3);
    return [
      ...choisis.map((id) => pouls.detroits.find((d) => d.id === id)).filter(Boolean).map((d) => ({
        nom: tr(d.nom), unite: t('unite_navires'), famille: 'detroit', zero: true,
        reference: d.normale, format: passages, valeurs: lisser(d.jours),
      })),
      ...['brent'].map(marche).filter(Boolean).map(deMarche),
      { nom: t('risque'), unite: t('risque_unite'), famille: 'risque', zero: true,
        reference: 100, format: (v) => nombre(v), valeurs: lisser(pouls.gpr) },
      ...COURS.map(marche).filter(Boolean).map(deMarche),
    ];
  }
  const deMarche = (m) => ({
    nom: tr(m.nom), unite: tr(m.unite), famille: FAMILLES[m.id],
    format: (v) => nombre(v, m.decimales), valeurs: Array.from({ length: n }, (_, i) => m.valeurs[i] ?? null),
  });

  // --- commandes

  const bouton = (nom, texte, action, classe = '') => el('button', {
    type: 'button', class: `bouton ${classe}`, sur: { click: action },
  }, icone(nom), texte && el('span', {}, texte));

  const jouer = bouton('lecture', t('lire'), basculer, 'principal');
  const son = el('button', { type: 'button', class: 'bouton muet', 'aria-pressed': 'false', 'aria-label': t('son_relecture'), sur: { click: () => {
    sonore = !sonore;
    if (sonore) ouvrirSon();
    son.setAttribute('aria-pressed', String(sonore));
    son.replaceChildren(icone(sonore ? 'son' : 'muet'));
  } } }, icone('muet'));
  const date = el('p', { class: 'date-relue' });
  const curseur = el('input', {
    type: 'range', min: 0, max: n - 1, step: 1, 'aria-label': t('date_relue'),
    sur: {
      input: () => { arreter(); poser(Number(curseur.value)); },
      change: noterJour,
    },
  });
  const reglette = svg('svg', { class: 'reglette', 'aria-hidden': 'true' });
  const toile = el('canvas', { class: 'papier-toile', role: 'img', 'aria-hidden': 'true' });
  const nomBande = el('span', { class: 'nom-bande' });
  const bande = new Bande(toile, {
    rythme: 0, signal, toujoursEtroite: true, surBattement: () => { if (sonore) bip(); },
  });

  // --- journal

  const evenement = el('div', { class: 'journal-evenement' });
  const presse = el('div', { class: 'journal-presse' });
  const journal = el('div', { class: 'journal' }, evenement, presse);

  function ecrireEvenement(i) {
    const passe = evenements.filter((e) => e.i <= i);
    const dernierJour = passe.at(-1)?.i;
    if (dernierJour === undefined) {
      evenement.replaceChildren(el('h3', {}, t('avant_evenements')));
      return;
    }
    const duJour = passe.filter((e) => e.i === dernierJour);
    evenement.replaceChildren(
      el('h3', {}, dernierJour === i ? t('evenement_jour') : `${t('dernier_evenement')}, ${dateLongue(jour(dernierJour))}`),
      ...duJour.map((e) => el('p', { class: e.majeur ? 'majeur' : null }, tr(e.titre), ' ', lien(e.source, t('source'), 'renvoi'))));
  }

  function ecrirePresse(i) {
    const cle = jour(i);
    if (!archives || pressePour === cle + etat.langue) return;
    pressePour = cle + etat.langue;
    const premier = Object.keys(archives)[0];
    const trouve = [cle, jour(i - 1)].find((c) => archives[c]);
    const jourPresse = trouve && archives[trouve];
    const titres = jourPresse?.[etat.langue] ?? jourPresse?.en;
    const repli = etat.langue === 'fr' && titres && !jourPresse.fr;
    const contenu = !titres ? [el('p', { class: 'discret' }, cle < premier ? t('presse_avant') : t('presse_vide'))] : [
      el('ul', { lang: repli ? 'en' : null }, titres.map(([titre, source, , url]) =>
        el('li', {}, lien(url, titre), ' ', el('span', { class: 'discret' }, source)))),
      repli && el('p', { class: 'discret' }, t('presse_repli')),
    ];
    presse.replaceChildren(
      el('h3', {}, `${t('presse_titre')}, ${dateLongue(trouve ?? cle)}`), ...contenu.filter(Boolean));
  }

  // --- pistes

  const etiquettes = el('div', { class: 'etiquettes' });
  const trace = el('div', { class: 'traces' });
  const mois = svg('svg', { class: 'mois', 'aria-hidden': 'true' });
  let lignes = [], cache = null, fil = null, largeur = 0, hauteurPiste = 0, hauteurSvg = 0;
  const x = (i) => (i / (n - 1)) * largeur;

  function monter() {
    lignes = series();
    etiquettes.replaceChildren(...lignes.map((l) => {
      l.valeur = el('strong', {});
      l.note = el('small', {}, l.unite);
      return el('div', { class: `etiquette ${l.famille}` }, el('span', {}, l.nom), l.valeur, l.note);
    }));
    ecrire(nomBande, lignes[0].nom);
    dessiner();
    affiche = -1;
    poser(position);
  }

  function dessiner() {
    largeur = trace.clientWidth;
    hauteurPiste = etiquettes.firstElementChild?.offsetHeight ?? 0;
    if (!largeur || !hauteurPiste) return;
    hauteurSvg = hauteurPiste * lignes.length;
    const dessin = svg('svg', { width: largeur, height: hauteurSvg, role: 'img', 'aria-label': t('relecture_aria') });
    cache = svg('rect', { x: -6, y: 0, height: hauteurSvg, width: 0 });
    dessin.append(svg('clipPath', { id: 'passe' }, cache));

    // Un trait par mois, commun à toutes les pistes.
    mois.replaceChildren();
    mois.setAttribute('width', largeur);
    reglette.setAttribute('width', largeur);
    const premiers = Array.from({ length: n }, (_, i) => [i, jour(i)])
      .filter(([, iso]) => iso.endsWith('-01')).map(([i, iso]) => [i, moisCourt(iso)]);
    for (const [i] of premiers.filter(([k]) => k > 0)) {
      dessin.append(svg('line', { class: 'grille', x1: x(i), x2: x(i), y1: 0, y2: hauteurSvg }));
    }
    for (const [i, texte] of espacer(premiers, x)) {
      if (x(i) + texte.length * 6.5 > largeur) continue;
      mois.append(svg('text', { class: 'gradue', x: x(i), y: 12 }, texte));
    }
    reglette.replaceChildren(...evenements.map((e) => svg('line', {
      class: e.majeur ? 'majeur' : null, x1: x(e.i), x2: x(e.i), y1: e.majeur ? 0 : 5, y2: 12,
    })));

    lignes.forEach((l, k) => {
      const haut = k * hauteurPiste + 9, bas = (k + 1) * hauteurPiste - 9;
      let [min, max] = etendue([l.valeurs, l.reference ? [l.reference] : []]);
      if (l.zero) min = 0;
      l.y = (v) => bas - ((v - min) / ((max - min) || 1)) * (bas - haut);
      const d = chemin(l.valeurs, x, l.y, true);
      l.bout = svg('circle', { class: 'bout', r: 3.5 });
      dessin.append(svg('g', { class: `piste ${l.famille}` },
        k > 0 && svg('line', { class: 'separateur', x1: 0, x2: largeur, y1: k * hauteurPiste, y2: k * hauteurPiste }),
        l.reference && svg('line', { class: 'reference', x1: 0, x2: largeur, y1: l.y(l.reference), y2: l.y(l.reference) }),
        svg('path', { class: 'avenir', d }),
        svg('path', { class: 'courbe', d, 'clip-path': 'url(#passe)' }),
        l.bout));
    });
    fil = svg('line', { class: 'viseur', y1: 0, y2: hauteurSvg });
    dessin.append(fil);
    trace.replaceChildren(dessin);
  }

  // --- la date commande tout

  function poser(p) {
    position = borner(p, 0, n - 1);
    if (!cache) return;
    const px = x(position);
    cache.setAttribute('width', px + 6);
    fil.setAttribute('x1', px);
    fil.setAttribute('x2', px);
    const i = Math.floor(position + 1e-6);
    if (i === affiche) return;
    affiche = i;
    curseur.value = i;
    curseur.setAttribute('aria-valuetext', dateLongue(jour(i)));
    ecrire(date, dateLongue(jour(i)));
    for (const l of lignes) {
      let k = i;
      while (k > 0 && l.valeurs[k] == null) k--;
      if (l.valeurs[k] == null) k = l.valeurs.findIndex((v) => v != null);
      const v = l.valeurs[k];
      ecrire(l.valeur, l.format(v));
      // Au-delà d'une fin de semaine, la dernière valeur connue porte sa date.
      ecrire(l.note, i - k > 4 ? t('releve', dateCourte(jour(k))) : l.unite);
      l.bout.setAttribute('cx', x(k));
      l.bout.setAttribute('cy', l.y(v));
    }
    const v = lignes[0].valeurs;
    let k = i;
    while (k > 0 && v[k] == null) k--;
    bande.regler(v[k] ?? 0);
    ecrireEvenement(i);
    if (!enLecture || attente > 0) ecrirePresse(i);
  }

  function noterJour() {
    ecrirePresse(affiche);
    etat.jour = affiche === n - 1 ? null : jour(affiche);
    document.dispatchEvent(new CustomEvent('adresse'));
  }

  function lireImage(instant) {
    const dt = Math.min(0.1, (instant - dernier) / 1000);
    dernier = instant;
    if (attente > 0) {
      attente -= dt;
    } else {
      const avant = Math.floor(position + 1e-6);
      const apres = Math.min(n - 1, position + dt * VITESSE);
      let arret = null;
      for (let i = avant + 1; i <= Math.floor(apres); i++) if (arrets.has(i)) { arret = i; break; }
      if (arret !== null) attente = ARRET;
      poser(arret ?? apres);
      if (position >= n - 1) { arreter(); noterJour(); return; }
    }
    image = requestAnimationFrame(lireImage);
  }

  function basculer() {
    if (enLecture) { arreter(); noterJour(); return; }
    if (position >= n - 1) poser(0);
    enLecture = true;
    attente = 0;
    dernier = performance.now();
    image = requestAnimationFrame(lireImage);
    peindreBouton();
  }

  function arreter() {
    if (!enLecture) return;
    enLecture = false;
    cancelAnimationFrame(image);
    peindreBouton();
  }

  function peindreBouton() {
    const texte = enLecture ? t('pause') : position > 0 && position < n - 1 ? t('reprendre') : t('lire');
    jouer.replaceChildren(icone(enLecture ? 'pause' : 'lecture'), el('span', {}, texte));
  }

  function sauter(sens) {
    arreter();
    const ici = affiche;
    const cible = sens > 0 ? evenements.find((e) => e.i > ici) : evenements.findLast((e) => e.i < ici);
    if (!cible) return;
    poser(cible.i);
    peindreBouton();
    noterJour();
  }

  function pointer(e) {
    if (e.type === 'pointerdown') trace.setPointerCapture(e.pointerId);
    else if (!trace.hasPointerCapture(e.pointerId)) return;
    arreter();
    const r = trace.getBoundingClientRect();
    poser(Math.round(((e.clientX - r.left) / r.width) * (n - 1)));
    peindreBouton();
  }
  trace.addEventListener('pointerdown', pointer);
  trace.addEventListener('pointermove', pointer);
  trace.addEventListener('pointerup', () => noterJour());

  // --- assemblage

  const bloc = el('div', { class: 'poste' },
    el('div', { class: 'commandes' },
      el('div', { class: 'boutons' },
        el('button', { type: 'button', class: 'bouton retour', 'aria-label': t('precedent'), sur: { click: () => sauter(-1) } }, icone('fleche')),
        jouer,
        el('button', { type: 'button', class: 'bouton', 'aria-label': t('suivant'), sur: { click: () => sauter(1) } }, icone('fleche'))),
      el('div', { class: 'mini-bande' }, nomBande, el('div', { class: 'papier' }, toile), son),
      date,
      el('div', { class: 'curseur' }, reglette, curseur, mois)),
    journal,
    el('div', { class: 'pistes' }, etiquettes, trace));

  const taille = new ResizeObserver(() => { dessiner(); affiche = -1; poser(position); });
  taille.observe(trace);
  document.addEventListener('detroit', monter, { signal });

  // L'archive pèse plus que tout le reste : elle attend qu'on s'approche.
  const approche = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    approche.disconnect();
    charger('archives').then((a) => {
      archives = a.jours;
      if (!signal.aborted) ecrirePresse(Math.max(0, affiche));
    }).catch(() => presse.replaceChildren(el('p', { class: 'discret' }, t('erreur'))));
  }, { rootMargin: '600px' });
  approche.observe(bloc);

  signal.addEventListener('abort', () => {
    cancelAnimationFrame(image); taille.disconnect(); approche.disconnect();
  }, { once: true });

  monter();
  peindreBouton();

  const fin = jour(n - 1);
  const depart = pouls.debut.slice(0, 4) === fin.slice(0, 4) ? dateJour(pouls.debut) : dateLongue(pouls.debut);
  const section = el('section', { class: 'bloc', id: 'relecture' },
    el('h2', {}, t('relecture_titre')),
    el('p', { class: 'intro' }, t('relecture_intro', depart, dateLongue(fin))),
    bloc);
  section.allerAu = (iso) => {
    const i = enJours(iso) - debut;
    if (i < 0 || i >= n) return;
    arreter();
    poser(i);
    peindreBouton();
    noterJour();
  };
  return section;
}
