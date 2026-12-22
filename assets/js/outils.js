// État partagé, construction du DOM, nombres et dates.

import { T } from './textes.js';

const racine = document.documentElement;

export const etat = {
  langue: racine.lang === 'en' ? 'en' : 'fr',
  vue: 'pouls',
  zone: null,
  detroit: 'ormuz',
  jour: null,          // jour demandé dans l'adresse, AAAA-MM-JJ
  theme: 'all',        // thème des manchettes
};

export const t = (cle, ...valeurs) => {
  const texte = T[etat.langue][cle];
  return typeof texte === 'function' ? texte(...valeurs) : texte ?? cle;
};
// Un nombre en toutes lettres jusqu'à douze, pour les titres.
export const enLettres = (n) => {
  const mot = t('nombres')[n] ?? String(n);
  return mot[0].toUpperCase() + mot.slice(1);
};
export const liste = (mots, mot = t('et')) => (mots.length < 2 ? mots.join('')
  : `${mots.slice(0, -1).join(', ')} ${mot} ${mots.at(-1)}`);
// Champ bilingue des données : { fr, en }.
export const tr = (champ) =>
  (champ && typeof champ === 'object' ? champ[etat.langue] ?? champ.fr : champ) ?? '';

// « Source : FMI » en français, « Source: IMF » en anglais.
export const intitule = (nom, suite = '') => `${nom}${etat.langue === 'fr' ? ' ' : ''}: ${suite}`;
export const nomSource = (x) => (etat.langue === 'en' && x.sourceEn) || x.source;

export const reduit = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function memoriser(cle, valeur) {
  try { localStorage.setItem(cle, valeur); } catch { /* navigation privée */ }
}

// ---------------------------------------------------------------- DOM
//
// Les manchettes viennent de flux tiers. Toute la page se construit donc par
// el() et svg() : un texte n'est jamais lu comme du HTML, et une adresse passe
// par lienSur(). scripts/test_echappement_html.py refuse tout autre chemin.

function lienSur(url) {
  try {
    const u = new URL(url, location.href);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch { return null; }
}

// Le français met une espace insécable devant : ; ? ! % $ et dans « ».
const typo = (texte) => (etat.langue !== 'fr' ? texte : texte
  .replace(/ ([:;?!%$»])/g, '\u00a0$1')
  .replace(/« /g, '«\u00a0')
  .replace(/(\d) (\d{3})(?!\d)/g, '$1\u00a0$2'));

function remplir(noeud, attributs, enfants) {
  for (const [cle, valeur] of Object.entries(attributs ?? {})) {
    if (valeur == null || valeur === false) continue;
    if (cle === 'sur') {
      for (const [type, action] of Object.entries(valeur)) noeud.addEventListener(type, action);
    } else if (cle === 'href') {
      const lien = lienSur(valeur);
      if (lien) noeud.setAttribute('href', lien);
      if (lien && !lien.startsWith(location.origin)) {
        noeud.setAttribute('target', '_blank');
        noeud.setAttribute('rel', 'noopener noreferrer');
      }
    } else if (cle === 'style') {
      for (const [prop, v] of Object.entries(valeur)) noeud.style.setProperty(prop, v);
    } else if (/^(on|src|xlink|action|formaction)/.test(cle)) {
      throw new Error('attribut refusé : ' + cle);
    } else {
      noeud.setAttribute(cle, valeur === true ? '' : valeur);
    }
  }
  for (const enfant of enfants.flat(Infinity)) {
    if (enfant == null || enfant === false) continue;
    noeud.append(enfant instanceof Node ? enfant : typo(String(enfant)));
  }
  return noeud;
}

export const el = (nom, attributs, ...enfants) =>
  remplir(document.createElement(nom), attributs, enfants);
export const svg = (nom, attributs, ...enfants) =>
  remplir(document.createElementNS('http://www.w3.org/2000/svg', nom), attributs, enfants);

export const ecrire = (noeud, texte) => {
  const propre = typo(String(texte));
  if (noeud.textContent !== propre) noeud.textContent = propre;
};

export const lien = (url, texte, classe) =>
  (lienSur(url) ? el('a', { href: url, class: classe }, texte) : el('span', { class: classe }, texte));

// ------------------------------------------------------------- icônes
// Tracés dessinés pour le site, trait de 1,75 sur une grille de 20.
const ICONES = {
  lecture: 'M6 4.2v11.6L15.6 10z',
  pause: 'M7 4.5v11M13 4.5v11',
  son: 'M3.5 8v4h2.8L10 15.2V4.8L6.3 8zM12.8 7.6a3.4 3.4 0 0 1 0 4.8M15 5.4a6.5 6.5 0 0 1 0 9.2',
  muet: 'M3.5 8v4h2.8L10 15.2V4.8L6.3 8zM13 8l4 4M17 8l-4 4',
  papier: 'M4.5 3.5h11v13h-11zM7 10h1.6l1.2-3.4 1.6 6 1-2.6H14',
  moniteur: 'M3 4h14v9.5H3zM7.5 16.5h5M10 13.5v3M5.5 9h2l1-2.4 1.6 4.4 1-2h3.4',
  chevron: 'M6 8l4 4 4-4',
  fleche: 'M4 10h11M11 6l4 4-4 4',
  retour: 'M15.5 10a5.5 5.5 0 1 1-1.8-4.1M14 3v3.2h-3.2',
  lien: 'M8.4 11.6a3 3 0 0 0 4.2 0l2.6-2.6a3 3 0 0 0-4.2-4.2l-.9.9M11.6 8.4a3 3 0 0 0-4.2 0L4.8 11a3 3 0 0 0 4.2 4.2l.9-.9',
  coche: 'M4.5 10.5l3.6 3.6 7.4-8',
};
export const icone = (nom) => svg('svg', {
  viewBox: '0 0 20 20', class: 'icone', 'aria-hidden': 'true', focusable: 'false',
}, svg('path', { d: ICONES[nom] }));

// ------------------------------------------------------------ nombres

const region = () => (etat.langue === 'fr' ? 'fr-CA' : 'en-CA');
const formats = new Map();
function format(options) {
  const cle = region() + JSON.stringify(options);
  if (!formats.has(cle)) formats.set(cle, new Intl.NumberFormat(region(), options));
  return formats.get(cle);
}

export const nombre = (x, decimales = 0) => (x == null ? '–' : format({
  minimumFractionDigits: decimales, maximumFractionDigits: decimales,
}).format(x));
// Passages par jour : une décimale tant qu'elle compte.
export const passages = (x) => nombre(x, x < 10 ? 1 : 0);
export const pourcent = (x, decimales = 0) =>
  nombre(x, decimales) + (etat.langue === 'fr' ? '\u00a0%' : '%');
// Le signe se lit sur la valeur arrondie : « −0,0 » n'existe pas.
const signer = (x, decimales, ecrit) => {
  const arrondi = Number(x.toFixed(decimales));
  return (arrondi > 0 ? '+' : arrondi < 0 ? '−' : '') + ecrit(Math.abs(arrondi), decimales);
};
export const avecSigne = (x, decimales = 1) => signer(x, decimales, nombre);
export const signe = (x, decimales = 1) => signer(x, decimales, pourcent);

// -------------------------------------------------------------- dates
// Tout est compté en jours UTC : une date de donnée n'a pas de fuseau.

const JOUR = 86400000;
export const enJours = (iso) => Date.parse(iso + 'T00:00:00Z') / JOUR;
export const enIso = (jours) => new Date(jours * JOUR).toISOString().slice(0, 10);

const datesFormats = new Map();
function formatDate(iso, options) {
  const cle = region() + JSON.stringify(options);
  if (!datesFormats.has(cle)) {
    datesFormats.set(cle, new Intl.DateTimeFormat(region(), { timeZone: 'UTC', ...options }));
  }
  const texte = datesFormats.get(cle).format(new Date(iso + 'T00:00:00Z'));
  return etat.langue === 'fr' ? texte.replace(/^1 /, '1er ') : texte;
}
export const dateLongue = (iso) => formatDate(iso, { day: 'numeric', month: 'long', year: 'numeric' });
export const dateCourte = (iso) => formatDate(iso, { day: 'numeric', month: 'short' });
export const dateJour = (iso) => formatDate(iso, { day: 'numeric', month: 'long' });
export const moisAnnee = (iso) => formatDate(iso, { month: 'long', year: 'numeric' });
// Sous un axe, janvier porte le nom de l'année.
export const moisCourt = (iso) => (iso.slice(5, 7) === '01' ? iso.slice(0, 4) : formatDate(iso, { month: 'short' }));

export function titreChronologie(evenements) {
  const dates = evenements.map((e) => e.date).sort();
  const annee = dates[0].slice(0, 4);
  return dates.at(-1).startsWith(annee)
    ? t('chronologie_annee', annee, dates.length)
    : t('chronologie_depuis', moisAnnee(dates[0]), dates.length);
}

const relatif = new Map();
export function ilYA(instant) {
  const ecart = Date.now() - Date.parse(instant);
  if (Number.isNaN(ecart)) return '';
  if (!relatif.has(region())) {
    relatif.set(region(), new Intl.RelativeTimeFormat(region(), { numeric: 'auto', style: 'long' }));
  }
  const heures = Math.max(0, Math.round(ecart / 3600000));
  return heures < 24 ? relatif.get(region()).format(-heures, 'hour')
    : relatif.get(region()).format(-Math.round(heures / 24), 'day');
}

// ----------------------------------------------------------- données

const fichiers = new Map();
export function charger(nom) {
  if (!fichiers.has(nom)) {
    const promesse = fetch(`data/${nom}.json`, { cache: 'no-cache' }).then((r) => {
      if (!r.ok) throw new Error(`${nom}.json : HTTP ${r.status}`);
      return r.json();
    });
    promesse.catch(() => fichiers.delete(nom));   // un nouvel essai reste possible
    fichiers.set(nom, promesse);
  }
  return fichiers.get(nom);
}

// Moyenne sur sept jours se terminant à l'indice i, trous ignorés.
export function moyenne7(serie, i) {
  let somme = 0, n = 0;
  for (let k = Math.max(0, i - 6); k <= i; k++) {
    if (serie[k] != null) { somme += serie[k]; n++; }
  }
  return n ? somme / n : null;
}

export const borner = (x, min, max) => Math.min(max, Math.max(min, x));
