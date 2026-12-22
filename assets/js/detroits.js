// Lecture d'un passage : sa dernière semaine, sa part de la normale, la
// phrase qui le résume.

import {
  enIso, enJours, etat, moyenne7, passages, t, tr, dateLongue, dateJour,
} from './outils.js';

const palier = (part) => (part < 0.5 ? 'tres-bas' : part < 0.85 ? 'bas'
  : part <= 1.15 ? 'normal' : part <= 1.5 ? 'haut' : 'tres-haut');

export function lireDetroit(d) {
  const semaine = moyenne7(d.jours, d.jours.length - 1) ?? 0;
  const part = semaine / d.normale;
  // Un écart que la saison explique n'en est pas un : Tsugaru se vide un peu
  // chaque hiver, Béring ne se franchit guère qu'en été.
  const corrige = d.saison ? part / d.saison : part;
  const brut = palier(part);
  const saisonnier = brut !== 'normal' && palier(corrige) === 'normal';
  return { semaine, part, saisonnier, palier: saisonnier ? 'normal' : brut };
}

export const ecart = (d) => {
  const { palier: p } = lireDetroit(d);
  return p === 'normal' ? 0 : p.endsWith('bas') ? -1 : 1;
};

export function phrase(d) {
  const { semaine, part, saisonnier, palier: p } = lireDetroit(d);
  const sujet = tr(d.sujet);
  const n = semaine < 1.5 ? 1 : Math.round(semaine);
  const N = Math.round(d.normale) || passages(d.normale);
  if (saisonnier) return t('phrase_saison', sujet, passages(semaine));
  if (p === 'normal') return semaine < 1.5 ? t('phrase_un', sujet) : t('phrase_normal', sujet, n);
  if (p.endsWith('haut')) return t('phrase_vif', sujet, n, N);
  if (part >= 0.25) return t('phrase_lent', sujet, n, N);
  if (semaine === 0) return t('phrase_vide', sujet, N);
  if (semaine < 0.75) return t('phrase_rare', sujet, Math.round(1 / semaine), N);
  return t('phrase_arret', sujet, n, N);
}

// « du 7 au 13 décembre 2026 », « du 28 novembre au 4 décembre 2026 »,
// « December 7 to 13, 2026 ».
export function semaineDe(finIso) {
  const debut = enIso(enJours(finIso) - 6);
  const memeMois = debut.slice(0, 7) === finIso.slice(0, 7);
  if (etat.langue === 'en') {
    return t('semaine', dateJour(debut), memeMois ? `${Number(finIso.slice(8))}, ${finIso.slice(0, 4)}` : dateLongue(finIso));
  }
  const jour = Number(debut.slice(8));
  const a = memeMois ? (jour === 1 ? '1er' : String(jour)) : dateJour(debut);
  return t('semaine', a, dateLongue(finIso));
}

export function choisirDetroit(id) {
  if (etat.detroit === id) return;
  etat.detroit = id;
  document.dispatchEvent(new CustomEvent('detroit'));
}
