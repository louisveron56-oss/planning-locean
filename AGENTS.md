# Prism — règles pour toute modification (Claude, ChatGPT, humains)

Prism est l'outil interne de pilotage de Maison L'Océan (puis COCO, L'Escale). Utilisateurs non techniciens : chaque écran doit se lire sans explication. Langue : français.

## Git
- Branche de référence : `v3-evenements-locaux`. Jamais de push direct sur `main` ni sur `v3-evenements-locaux`.
- Une fonctionnalité = une branche + une pull request vers `v3-evenements-locaux`, testée sur l'aperçu Netlify, validée par Louis avant fusion.
- Récupérer la dernière version de `v3-evenements-locaux` avant de commencer.
- Ne jamais supprimer de fichier ni de fonctionnalité sans accord écrit de Louis. Les fichiers anciens vont dans `archive/` d'abord.

## Visuel : un seul endroit
- **Jetons** (couleurs, polices) : uniquement dans `prism-refonte.css` (section « Jetons »), clair et sombre. Changer la DA = changer ces jetons.
- **Composants** : uniquement dans `prism-ui.css` (classes `.p-*` : page, pilules, cartes, carte héros, tableaux, barres, états).
- **Dans un module (JS ou HTML)** : aucune couleur écrite en dur (`#…`, `rgb()`), aucun `style="…"`, aucun bloc `<style>` ou CSS injecté. Utiliser les classes `.p-*`. Seule exception : une largeur ou une hauteur calculée (`el.style.width = x + '%'`).
- Besoin d'un composant qui n'existe pas : l'ajouter dans `prism-ui.css`, pas dans le module.
- Contrôle : `node scripts/audit-styles.mjs` ne doit jamais augmenter.

## Direction artistique « Ambre maîtrisé » (clair) / « Soirée à L'Océan » (sombre)
Référence visuelle : maquettes « Couleurs vives » › V1e (https://claude.ai/artifact/C3KqjNwa1ccJMAB9fX3h1d). Esprit back-office de caisse : lecture rapide, épuré, petits graphiques.
- Clair : fond blanc chaud, cartes blanches, accent ambre doré profond, couleurs de graphiques ambre / sarcelle / framboise sourde (`--so-chart-1..3`). Sombre : brun nuit, accent or, carte principale dorée.
- Titres et gros chiffres en Merriweather, texte en Inter. Pas de police fantaisie.
- Cartes arrondies à 14 px, boutons et filtres à 8-10 px, sans ombre ni dégradé, sans fluo.
- Une carte principale (noire en clair, dorée en sombre) pour le chiffre clé de chaque page ; chiffres clés avec pastille de couleur (`.p-chip`) et étiquette ▲ ▼ (`.p-badge.p-up` / `.p-down`).
- Pas de sur-titre ni de phrase de description en tête de page. Signature « Prism » avec le logo en bas de chaque page.

## Données et métier
- Ne jamais inventer de chiffre : donnée manquante = « à brancher » ou « — ».
- Ratio matière = achats HT (alimentation + boissons) / CA HT. Alimentation ↔ CA solide (TVA 10 % denrées), boissons ↔ CA liquide (TVA 10 % boissons + 20 %).
- Comparaisons N-1 à jours égaux. Un mois dont les factures ne sont pas toutes dans Pennylane reste « à confirmer ».
- Lecture seule par défaut : aucun script ne modifie le Google Sheet sans demande explicite de Louis.
- Paie et données personnelles : jamais exposées publiquement, accès réservé aux comptes autorisés.

## Établissements
- Prism est la page socle ; L'Océan, COCO, L'Escale, Groupe sont des onglets (`window.PrismSite`, évènement `prism-site-change`). Un module multi-établissements lit `PrismSite.get()`.

Plan de rangement en cours : `docs/ARCHITECTURE.md`.
