/* AXIOM — couche de mouvement isolée (v13)
   Aucune fonction existante n'est remplacée : uniquement un espace de noms
   et deux classes d'état sur <html>. */
(function () {
  'use strict';
  window.AxiomMotion = { version: '13' };
  try {
    document.documentElement.classList.add('axiom-v13');
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        document.documentElement.classList.add('fonts-ready');
      }).catch(function () {});
    }
  } catch (e) { /* silencieux : ne jamais casser le terminal */ }
})();
