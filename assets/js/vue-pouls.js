// La vue d'ouverture : le tracé, la carte, l'histoire, la relecture, l'étude.

import {
  charger, dateJour, ecrire, el, etat, icone, lien,
  liste, moisAnnee, passages, pourcent, t, tr,
  intitule,
} from './outils.js';
import { bilanCarte, carte } from './carte.js';
import { choisirDetroit, ecart, lireDetroit, phrase, semaineDe } from './detroits.js';
import { Bande, bip, ouvrirSon } from './ecg.js';
import { etude } from './etude.js';
import { courbe } from './graphes.js';
import { relecture } from './relecture.js';

export async function vuePouls(signal) {
  const [pouls, evenements, lectures] = await Promise.all(
    ['pouls', 'evenements', 'lectures'].map(charger));
  if (!pouls.detroits.some((d) => d.id === etat.detroit)) etat.detroit = 'ormuz';
  const choisi = () => pouls.detroits.find((d) => d.id === etat.detroit);

  const bloc = relecture(pouls, evenements, signal);
  const rejouer = (iso) => {
    bloc.allerAu(iso);
    bloc.scrollIntoView({ block: 'start' });
  };
  const vue = el('div', { class: 'vue vue-pouls' },
    ouverture(pouls, choisi, signal),
    sectionCarte(pouls, signal),
    sectionHistoire(pouls, lectures, choisi, signal),
    bloc,
    etude(evenements, { signal, rejouer }),
    sectionMethode());
  vue.pret = () => { if (etat.jour) bloc.scrollIntoView({ block: 'start' }); };
  return vue;
}

// ----------------------------------------------------------- ouverture

function ouverture(pouls, choisi, signal) {
  const semaine = semaineDe(pouls.fin);
  const titre = el('h1');
  const choix = el('select', { id: 'choix-detroit', sur: { change: () => choisirDetroit(choix.value) } });
  const tries = pouls.detroits.toSorted((a, b) => tr(a.nom).localeCompare(tr(b.nom), etat.langue));
  for (const [cle, garde] of [['groupe_ecart', (d) => ecart(d) !== 0], ['groupe_autres', (d) => ecart(d) === 0]]) {
    choix.append(el('optgroup', { label: t(cle) }, tries.filter(garde).map((d) =>
      el('option', { value: d.id }, t('option', tr(d.nom), pourcent(lireDetroit(d).part * 100))))));
  }

  const normale = bandeHero(t('bande_normale'), t('periode_reference'), t('ecouter_normal'), signal);
  const actuelle = bandeHero(t('bande_actuelle'), semaine, t('ecouter_actuel'), signal);
  const bandes = [normale, actuelle];
  for (const b of bandes) {
    b.bouton.addEventListener('click', () => {
      const allumer = !b.sonore;
      for (const autre of bandes) autre.sonner(autre === b && allumer);
    });
  }

  function remplir() {
    const d = choisi();
    ecrire(titre, phrase(d));
    choix.value = d.id;
    normale.regler(d.normale);
    actuelle.regler(lireDetroit(d).semaine);
  }
  remplir();
  document.addEventListener('detroit', remplir, { signal });

  return el('section', { class: 'ouverture' },
    el('div', { class: 'titre-ouverture' },
      titre,
      el('p', { class: 'accroche' }, t('accroche')),
      el('p', { class: 'choix' },
        el('label', { for: 'choix-detroit' }, t('choisir_detroit')), choix)),
    el('div', { class: 'bandes' }, normale.noeud, actuelle.noeud),
    el('p', { class: 'legende-papier discret' }, `${t('precision', semaine)} ${t('regle_papier')}`));
}

function bandeHero(nom, periode, texteSon, signal) {
  const toile = el('canvas', { class: 'papier-toile', role: 'img' });
  const mesure = el('strong');
  const attente = el('span', { class: 'attente', 'aria-hidden': 'true' });
  const b = {
    sonore: false,
    bouton: el('button', { type: 'button', class: 'bouton', 'aria-pressed': 'false', 'aria-label': texteSon },
      icone('muet'), el('span', {}, t('ecouter'))),
  };
  const bande = new Bande(toile, { rythme: 0, signal, surBattement: () => { if (b.sonore) bip(); } });
  b.sonner = (oui) => {
    if (oui) ouvrirSon();
    b.sonore = oui;
    b.bouton.setAttribute('aria-pressed', String(oui));
    b.bouton.replaceChildren(icone(oui ? 'son' : 'muet'), el('span', {}, t(oui ? 'couper' : 'ecouter')));
  };
  b.regler = (n) => {
    bande.rythme = n;
    bande.amorcer();
    bande.dessiner();
    ecrire(mesure, passages(n));
    toile.setAttribute('aria-label', t('trace_aria', passages(n)));
    compter();
  };
  // Un rythme très lent laisse le papier vide : le dire évite de croire à
  // une panne.
  function compter() {
    const lent = bande.rythme > 0 && bande.rythme < 12;
    ecrire(attente, lent && bande.duree ? t('prochain', Math.max(1, Math.ceil(bande.attente))) : '');
  }
  const horloge = setInterval(compter, 1000);
  signal.addEventListener('abort', () => clearInterval(horloge), { once: true });

  b.noeud = el('div', { class: 'bande' },
    el('p', { class: 'bande-nom' }, el('strong', {}, nom), ' ', el('span', {}, periode)),
    el('div', { class: 'papier' }, toile, attente),
    el('div', { class: 'bande-mesure' }, el('p', {}, mesure, ' ', el('span', {}, t('navires_jour'))), b.bouton));
  return b;
}

// --------------------------------------------------------------- carte

function sectionCarte(pouls, signal) {
  const c = carte(pouls.detroits, signal);
  return el('section', { class: 'bloc', id: 'carte' },
    el('div', { class: 'tete' }, el('div', {}, el('h2', {}, t('carte_titre')), bilanCarte(pouls.detroits)), c.boutons),
    c.noeud, c.tableau);
}

// ------------------------------------------- histoire et lectures

function sectionHistoire(pouls, lectures, choisi, signal) {
  const noeud = el('section', { class: 'bloc histoire', id: 'histoire' });
  let fin = null;

  function remplir() {
    fin?.abort();
    fin = new AbortController();
    const d = choisi();
    const [annee0, mois0] = pouls.moisDebut.split('-').map(Number);
    const iso = (i) => `${annee0 + Math.floor((mois0 - 1 + i) / 12)}-${String(((mois0 - 1 + i) % 12) + 1).padStart(2, '0')}-01`;
    const reperes = lectures.reperes.filter((r) => r.detroits.includes(d.id));
    const annees = d.mois.map((_, i) => [i, iso(i)]).filter(([, j]) => j.endsWith('-01-01')).map(([i, j]) => [i, j.slice(0, 4)]);

    const graphe = el('div', {},
      el('h2', {}, t('historique_titre', tr(d.nom))),
      el('p', { class: 'intro' }, t('historique_note'), reperes.length ? ' ' : null,
        reperes.map((r) => lien(r.source, intitule(tr(r.titre), tr(r.editeur)), 'renvoi'))),
      courbe({
        valeurs: d.mois, zero: true, hauteur: 280, relier: true,
        format: (v, axe) => (axe ? passages(v).replace(/[.,]0$/, '') : passages(v)),
        etiquette: (i) => moisAnnee(iso(i)), reperesX: annees, temps: true,
        reference: { valeur: d.normale, texte: t('historique_normale', passages(d.normale)) },
        marques: reperes.map((r) => ({ i: d.mois.findIndex((_, i) => iso(i).startsWith(r.mois)), texte: tr(r.titre) })).filter((m) => m.i >= 0),
        aria: t('historique_aria', tr(d.nom)),
        colonnes: [t('col_mois'), t('navires_jour')],
      }, fin.signal));
    noeud.replaceChildren(graphe, ...(d.id === 'ormuz' ? [blocLectures(pouls, lectures, d)] : []));
    noeud.classList.toggle('double', d.id === 'ormuz');
  }
  remplir();
  document.addEventListener('detroit', remplir, { signal });
  signal.addEventListener('abort', () => fin.abort(), { once: true });
  return noeud;
}

function blocLectures(pouls, lectures, d) {
  const lu = lireDetroit(d);
  const semaine = semaineDe(pouls.fin);
  const rangs = [
    { part: Math.round(lu.part * 100), titre: t('lecture_ais'), note: t('lecture_ais_note', passages(lu.semaine), semaine) },
    ...lectures.ormuz.map((l) => ({ part: l.part, titre: tr(l.titre), note: tr(l.note), source: l.source, editeur: tr(l.editeur) })),
  ].sort((a, b) => a.part - b.part);
  const e = lectures.exemple;
  return el('div', { class: 'lectures' },
    el('h2', {}, t('lectures_titre', liste(rangs.map((r) => pourcent(r.part)), t('ou')))),
    el('p', { class: 'intro' }, t('lectures_intro')),
    el('ul', { class: 'echelle' }, rangs.map((r) => el('li', {},
      el('div', { class: 'jauge', 'aria-hidden': 'true' }, el('span', { style: { width: `${r.part}%` } })),
      el('strong', {}, pourcent(r.part)),
      el('div', {}, el('p', {}, r.titre), el('p', { class: 'discret' }, r.note, ' ',
        r.source && lien(r.source, r.editeur, 'renvoi')))))),
    el('p', { class: 'discret' }, t('lectures_exemple', dateJour(e.date), e.ais, e.radar, e.eteints), ' ',
      lien(e.source, e.editeur, 'renvoi')));
}

// ------------------------------------------------------------- méthode

function sectionMethode() {
  return el('section', { class: 'bloc methode' },
    el('h2', {}, t('methode_titre')),
    el('div', { class: 'colonnes' }, t('methode_textes').map((p) => el('p', {}, p))),
    el('p', {},
      ['https://portwatch.imf.org/', 'https://www.matteoiacoviello.com/gpr.htm', 'https://finance.yahoo.com/']
        .map((url, k) => [lien(url, t('methode_sources')[k], 'renvoi'), ' ']),
      el('a', { href: t('page_methode'), class: 'renvoi' }, t('methode_lien'))));
}
