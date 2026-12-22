// Le tracé cardiaque. Un jour dure une minute, un navire fait un battement :
// n navires par jour se lisent donc à n battements par minute.

import { reduit } from './outils.js';

// Sommets d'un battement : position de 0 à 1, amplitude. La pointe est un
// sommet du tracé et non un échantillon : elle garde sa hauteur à 4 comme à
// 240 battements par minute.
const BATTEMENT = [
  [0, 0], [0.08, 0.02], [0.13, 0.09], [0.17, 0.12], [0.21, 0.09], [0.27, 0.01],
  [0.33, 0], [0.36, -0.1], [0.405, 1], [0.455, -0.26], [0.5, 0], [0.57, 0.02],
  [0.65, 0.13], [0.72, 0.21], [0.78, 0.19], [0.85, 0.07], [0.92, 0.01], [1, 0],
];

const actives = new Set();
let image = 0;
let precedent = 0;

function boucle(instant) {
  // Après un onglet caché, le temps reprend où il s'était arrêté.
  const dt = Math.min(0.1, (instant - precedent) / 1000);
  precedent = instant;
  for (const bande of actives) {
    bande.avancer(dt);
    bande.dessiner();
  }
  image = actives.size ? requestAnimationFrame(boucle) : 0;
}

function activer(bande) {
  actives.add(bande);
  if (!image) {
    precedent = performance.now();
    image = requestAnimationFrame(boucle);
  }
}

export class Bande {
  // Large, la bande montre quinze secondes, soit six heures ; étroite, la
  // moitié. Le quadrillage de la feuille de style suit la même règle.
  constructor(toile, { rythme, signal, surBattement, toujoursEtroite = false }) {
    this.toile = toile;
    this.ctx = toile.getContext('2d');
    this.rythme = rythme;
    this.surBattement = surBattement;
    this.toujoursEtroite = toujoursEtroite;
    this.largeur = 0;

    this.taille = new ResizeObserver(() => this.mesurer());
    this.taille.observe(toile);
    this.vue = new IntersectionObserver(([e]) => {
      this.visible = e.isIntersecting;
      this.basculer();
    });
    this.vue.observe(toile);
    const mouvement = matchMedia('(prefers-reduced-motion: reduce)');
    mouvement.addEventListener('change', () => { this.amorcer(); this.basculer(); }, { signal });
    document.addEventListener('theme', () => { this.lireCouleurs(); this.dessiner(); }, { signal });
    signal.addEventListener('abort', () => this.arreter(), { once: true });
  }

  arreter() {
    actives.delete(this);
    this.taille.disconnect();
    this.vue.disconnect();
  }

  basculer() {
    if (this.visible && this.largeur && !reduit()) activer(this);
    else actives.delete(this);
  }

  mesurer() {
    const { clientWidth: l, clientHeight: h } = this.toile;
    if (!l || !h) return;
    const echelle = Math.min(2, window.devicePixelRatio || 1);
    this.toile.width = Math.round(l * echelle);
    this.toile.height = Math.round(h * echelle);
    this.ctx.setTransform(echelle, 0, 0, echelle, 0, 0);
    const duree = l >= 640 && !this.toujoursEtroite ? 15 : 7.5;
    const refaire = duree !== this.duree;
    this.largeur = l;
    this.hauteur = h;
    this.duree = duree;
    this.lireCouleurs();
    if (refaire) this.amorcer();
    this.dessiner();
    this.basculer();
  }

  lireCouleurs() {
    const style = getComputedStyle(this.toile);
    this.couleur = style.getPropertyValue('--trace').trim() || '#1b2430';
    this.halo = style.getPropertyValue('--halo').trim();
  }

  // Une première page complète, pour que rien n'arrive sur du papier vide.
  amorcer() {
    if (!this.duree) return;
    this.t = 0;
    this.sommets = [];
    this.phase = 0;
    const attendus = this.duree * this.rythme / 60;
    if (attendus >= 0.5) {
      const premier = Math.min(30 / this.rythme, this.duree * 0.4);
      this.phase = 1 - premier * this.rythme / 60;
    } else if (this.rythme > 0) {
      // Trop lent pour cette page : le premier battement tombe peu après.
      this.phase = 1 - (this.duree + 4) * this.rythme / 60;
    }
    const muet = this.surBattement;
    this.surBattement = null;
    for (let k = 0; k < 100; k++) this.avancer(this.duree / 100);
    this.surBattement = muet;
  }

  regler(rythme) {
    this.rythme = rythme;
    if (reduit()) { this.amorcer(); this.dessiner(); }
  }

  get attente() {
    return this.rythme > 0 ? (1 - this.phase) * 60 / this.rythme : Infinity;
  }

  avancer(dt) {
    const frequence = this.rythme / 60;
    this.t += dt;
    this.phase += frequence * dt;
    while (this.phase >= 1) {
      this.phase -= 1;
      this.battre(this.t - this.phase / frequence, Math.min(0.55, 0.9 / frequence));
      this.surBattement?.();
    }
    const limite = this.t - this.duree - 1;
    let vieux = 0;
    while (vieux < this.sommets.length && this.sommets[vieux][0] < limite) vieux++;
    if (vieux > 60) this.sommets.splice(0, vieux);
  }

  battre(quand, duree) {
    const debut = Math.max(quand, this.sommets.at(-1)?.[0] ?? -Infinity);
    for (const [position, amplitude] of BATTEMENT) {
      this.sommets.push([debut + position * duree, amplitude]);
    }
  }

  valeur(t) {
    const s = this.sommets;
    for (let i = s.length - 1; i > 0; i--) {
      if (s[i - 1][0] <= t && t <= s[i][0]) {
        const etendue = s[i][0] - s[i - 1][0];
        return etendue ? s[i - 1][1] + (s[i][1] - s[i - 1][1]) * (t - s[i - 1][0]) / etendue : s[i][1];
      }
    }
    return 0;
  }

  dessiner() {
    if (!this.largeur || !this.sommets) return;
    const { ctx, largeur, hauteur, duree, t } = this;
    ctx.clearRect(0, 0, largeur, hauteur);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (reduit()) {
      this.tracer(0, duree, 0);
      return;
    }
    const balayage = Math.floor(t / duree) * duree;
    this.tracer(t - duree * 0.965, balayage, balayage - duree);
    this.tracer(balayage, t, balayage);
    ctx.fillStyle = this.couleur;
    ctx.beginPath();
    ctx.arc((t - balayage) / duree * largeur, this.y(this.valeur(t)), 3, 0, 2 * Math.PI);
    ctx.fill();
  }

  y(amplitude) {
    return this.hauteur * (0.7 - 0.52 * amplitude);
  }

  tracer(de, a, origine) {
    if (a <= de) return;
    const x = (instant) => (instant - origine) / this.duree * this.largeur;
    const { ctx } = this;
    ctx.beginPath();
    ctx.moveTo(x(de), this.y(this.valeur(de)));
    for (const [instant, amplitude] of this.sommets) {
      if (instant > de && instant < a) ctx.lineTo(x(instant), this.y(amplitude));
    }
    ctx.lineTo(x(a), this.y(this.valeur(a)));
    if (this.halo) {
      ctx.strokeStyle = this.halo;
      ctx.lineWidth = 7;
      ctx.stroke();
    }
    ctx.strokeStyle = this.couleur;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

// --------------------------------------------------------------- le son
// Un bip court et doux par battement, seulement après un clic.

let audio = null;
export function ouvrirSon() {
  audio ??= new (window.AudioContext || window.webkitAudioContext)();
  audio.resume();
}

export function bip(hauteur = 700) {
  if (!audio) return;
  const debut = audio.currentTime;
  const note = audio.createOscillator();
  const volume = audio.createGain();
  note.frequency.value = hauteur;
  volume.gain.setValueAtTime(0.0001, debut);
  volume.gain.exponentialRampToValueAtTime(0.12, debut + 0.006);
  volume.gain.exponentialRampToValueAtTime(0.0001, debut + 0.11);
  note.connect(volume).connect(audio.destination);
  note.start(debut);
  note.stop(debut + 0.12);
}
