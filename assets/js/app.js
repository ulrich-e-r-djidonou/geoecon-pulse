// Adresses, langue, thème, et passage d'une vue à l'autre.
//
//   #/pouls?detroit=suez&jour=2026-04-08
//   #/zones, #/zones/ca, #/provinces, #/interconnexions

import { dateLongue, charger, ecrire, el, etat, icone, memoriser, t } from './outils.js';
import { vuePouls } from './vue-pouls.js';
import { vueZones, ZONES } from './vue-zones.js';
import { vueProvinces } from './vue-provinces.js';
import { vueLiens } from './vue-liens.js';

const VUES = {
  pouls: [vuePouls, 'nav_pouls'],
  zones: [vueZones, 'nav_zones'],
  provinces: [vueProvinces, 'nav_provinces'],
  interconnexions: [vueLiens, 'nav_liens'],
};
const racine = document.documentElement;
const contenu = document.getElementById('contenu');
const entete = document.getElementById('entete');
const pied = document.getElementById('pied');
let fin = new AbortController();
let rendu = 0;

// ----------------------------------------------------------- adresses

function lireAdresse() {
  const [chemin, requete = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const [vue, detail] = chemin.split('/');
  const p = new URLSearchParams(requete);
  etat.vue = Object.hasOwn(VUES, vue) ? vue : 'pouls';
  const zone = (detail ?? '').toUpperCase();
  etat.zone = etat.vue === 'zones' && ZONES.includes(zone) ? zone : null;
  if (/^[a-z-]{3,20}$/.test(p.get('detroit') ?? '')) etat.detroit = p.get('detroit');
  etat.jour = /^\d{4}-\d{2}-\d{2}$/.test(p.get('jour') ?? '') ? p.get('jour') : null;
}

// L'adresse suit le passage et le jour choisis, sans encombrer l'historique.
function ecrireAdresse() {
  if (etat.vue !== 'pouls') return;
  const p = new URLSearchParams();
  if (etat.detroit !== 'ormuz') p.set('detroit', etat.detroit);
  if (etat.jour) p.set('jour', etat.jour);
  const requete = p.toString();
  history.replaceState(null, '', `${location.pathname}${location.search}#/pouls${requete ? `?${requete}` : ''}`);
}
document.addEventListener('detroit', ecrireAdresse);
document.addEventListener('adresse', ecrireAdresse);

// ------------------------------------------------------ en-tête, pied

function habiller() {
  document.title = etat.vue === 'pouls' ? t('titre_page') : `${t(VUES[etat.vue][1])}, GeoEcon Pulse`;
  document.getElementById('evitement').textContent = t('evitement');
  const sombre = racine.dataset.theme === 'moniteur';
  entete.replaceChildren(
    el('a', { class: 'marque', href: '#/pouls' }, 'GeoEcon ', el('span', {}, 'Pulse')),
    el('nav', { 'aria-label': t('nav_nom') }, Object.entries(VUES).map(([cle, [, nom]]) =>
      el('a', { href: `#/${cle}`, 'aria-current': cle === etat.vue ? 'page' : null }, t(nom)))),
    el('div', { class: 'reglages' },
      el('button', { type: 'button', class: 'bouton', lang: etat.langue === 'fr' ? 'en' : 'fr', sur: { click: changerLangue } }, t('langue_autre')),
      el('button', { type: 'button', class: 'bouton', 'aria-label': t(sombre ? 'theme_papier' : 'theme_moniteur'), sur: { click: changerTheme } },
        icone(sombre ? 'papier' : 'moniteur'))));
  const maj = el('span');
  pied.replaceChildren(
    el('p', {}, t('signature')),
    el('p', {}, maj),
    el('p', {},
      el('a', { href: t('page_methode') }, t('methodologie')), ' ',
      el('a', { href: 'https://github.com/ulrich-e-r-djidonou/geoecon-pulse' }, 'GitHub'), ' ',
      el('a', { href: 'https://www.linkedin.com/in/ulrich-djidonou/' }, 'LinkedIn'), ' ',
      el('a', { href: 'https://djidonou.com/' }, 'djidonou.com')));
  charger('indicators').then((d) => ecrire(maj, t('maj', dateLongue(d.lastUpdated)))).catch(() => {});
}

function changerLangue() {
  etat.langue = etat.langue === 'fr' ? 'en' : 'fr';
  racine.lang = etat.langue;
  memoriser('langue', etat.langue);
  // Un ?lang= dans l'adresse l'emporte au rechargement : il suit le choix.
  const adresse = new URL(location.href);
  if (adresse.searchParams.has('lang')) {
    adresse.searchParams.set('lang', etat.langue);
    history.replaceState(null, '', adresse);
  }
  const y = scrollY;
  afficher().then(() => scrollTo(0, y));
}

function changerTheme() {
  const theme = racine.dataset.theme === 'moniteur' ? 'papier' : 'moniteur';
  racine.dataset.theme = theme;
  memoriser('theme', theme);
  habiller();
  entete.querySelector('.reglages button:last-child').focus();
  document.dispatchEvent(new CustomEvent('theme'));
}

// --------------------------------------------------------------- rendu

async function afficher() {
  const tour = ++rendu;
  fin.abort();
  fin = new AbortController();
  const { signal } = fin;
  habiller();
  const lent = setTimeout(() => {
    if (tour === rendu) contenu.replaceChildren(el('p', { class: 'vue message', role: 'status' }, t('chargement')));
  }, 400);
  try {
    const vue = await VUES[etat.vue][0](signal);
    if (tour !== rendu) return;
    contenu.replaceChildren(vue);
    vue.pret?.();
  } catch (erreur) {
    if (tour !== rendu) return;
    console.error(erreur);
    contenu.replaceChildren(el('div', { class: 'vue message', role: 'alert' },
      el('h1', {}, t('erreur')), el('p', {}, t('erreur_detail')),
      el('button', { type: 'button', class: 'bouton principal', sur: { click: afficher } }, t('reessayer'))));
  } finally {
    clearTimeout(lent);
  }
}

// Le lien d'évitement déplace le focus sans toucher à l'adresse, qui porte la vue.
document.getElementById('evitement').addEventListener('click', (e) => {
  e.preventDefault();
  contenu.focus();
});

addEventListener('hashchange', () => {
  lireAdresse();
  afficher().then(() => {
    if (!etat.jour) scrollTo(0, 0);
    contenu.focus({ preventScroll: true });
  });
});

lireAdresse();
afficher();
