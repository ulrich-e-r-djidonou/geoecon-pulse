// Chargé avant le rendu, hors module, pour que la page ne clignote pas.
(function () {
  var racine = document.documentElement;
  var theme = null, langue = null;
  try {
    theme = localStorage.getItem('theme');
    langue = localStorage.getItem('langue');
  } catch (e) { /* stockage refusé : on garde les valeurs par défaut */ }
  if (theme !== 'papier' && theme !== 'moniteur') {
    theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'moniteur' : 'papier';
  }
  var demandee = new URLSearchParams(location.search).get('lang');
  if (demandee === 'fr' || demandee === 'en') langue = demandee;
  racine.dataset.theme = theme;
  // Les pages de méthode existent dans une seule langue chacune.
  if (!racine.hasAttribute('data-langue-fixe')) racine.lang = langue === 'en' ? 'en' : 'fr';
})();
