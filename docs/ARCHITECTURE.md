# Prism — architecture et plan de rangement

État au 07/12/2026 (branche `v3-evenements-locaux`). Sauvegarde complète avant ménage : branche `sauvegarde-avant-menage-2026-12-07` (ne pas modifier).

## 1. Ce qui est chargé, et dans quel ordre

`index.html` (5 456 lignes) contient la structure de toutes les pages, un gros bloc de styles et de scripts intégrés, puis charge :

**En tête de page** : `prism-compact-headers.css`, Netlify Identity, `prism-fetch-cache.js`, `prism-premium-dark.css`, `prism-unified-catalog.css`, `prism-fiches-techniques.css`, `prism-refonte.js` (qui charge lui-même `prism-refonte.css` et `prism-accueil.js`), `prism-topbar.css`, `prism-ventes-articles.css`, `prism-topbar.js` (qui charge `prism-sidebar-rail.js`), `prism-ventes-articles.js`, `prism-ui.css`.

**En fin de page** : `sales-dashboard.js`, `pointage-hour-cumulative.js`, `products-suppliers-navigation.js`, `purchase-workflows.js`, `purchases-catalog.js`, `purchases-documents.js`, `purchase-sheets-dashboard.js`, `prism-unified-catalog.js`, `prism-purchase-history.js`, `prism-purchase-analysis.css/.js`, `prism-purchase-audit.js`, `inventory-module.js`, `prism-data-quality-phase1.js`, `prism-fiscal-periods.js`, `rh-ratio-dashboard.js`, `materials-ratio-dashboard.js`, `prism-seuil-2025.js`, `prism-charges-comptables-2025.js`, `prism-audit-fy2025.js`, `prism-unified-dashboard.js`, `remunerations-admin-demo.js`, `recipe-simulator.js`, `prism-supplier-agreements.js`, `prism-purchase-architecture.js`, `prism-fiches-livrets.css`, `prism-recipe-archive.js`, `prism-menu-engineering-sales.js`, `prism-performance-serveurs.js`, `prism-etablissements.js`.

### Chargements cachés (à rendre visibles)
`sales-dashboard.js` charge à son tour 16 fichiers : `sales-insights.js`, `sales-performance.js`, `sales-weather-goals.js`, `sales-navigation.js`, `sales-calendar.js`, `sales-events.js`, `products-suppliers-navigation.js`, `purchases-catalog.js`, `inventory-module.js`, `purchases-documents.js`, `purchase-workflows.js`, `supplier-history.js`, `invoice-export.js`, `prism-home-dashboard.js`, `mobile-experience.js`, `prism-theme.js`.

⚠️ **Chargés deux fois** (par `index.html` et par `sales-dashboard.js`) : `products-suppliers-navigation.js`, `purchases-catalog.js`, `inventory-module.js`, `purchases-documents.js`, `purchase-workflows.js`.

### Fonctions serveur (`netlify/functions`)
Lecture Google Sheets via Apps Script (`lib/sheet-cache.mjs`, cache 10 min) : `sales`, `sales-details`, `servers-articles`, `rh-monthly`, `materials-monthly`, `purchase-*`, `supplier-profiles`, `technical-*`, `inventory*`, `events`, `storage`, `sheets-health`. Paie : `private-payroll` (jamais mise en cache partagé).

## 2. Fichiers qui semblent inutilisés (à confirmer par Louis avant toute suppression)
| Fichier | Constat |
|---|---|
| `planning_locean666.html` | référencé nulle part |
| `test-deploiement.txt` | référencé nulle part |
| `planning_locean.html` | ancienne version ; seule référence : `_redirects` (`/ → planning_locean.html`), règle sans effet car `index.html` existe. À archiver avec la règle. |
| `remunerations-admin-demo.js` | « démo » chargée en production : à vérifier |

Proposition : les déplacer dans `archive/` (pas de suppression), puis supprimer après un mois sans problème.

## 3. Visuel : d'où vient le désordre
- Couleurs et styles écrits dans chaque module, puis « repeints » après coup par `prism-refonte.js` (observateur qui convertit les couleurs à la volée) et `prism-theme.js` / `prism-premium-dark.css` (ancien mode sombre).
- Trois couches de thème se superposent : `prism-premium-dark.css`, `prism-theme.js`, `prism-refonte.css/.js`.

Cible :
1. **Jetons** : `prism-refonte.css` (section Jetons) — seul endroit des couleurs.
2. **Composants** : `prism-ui.css` (classes `.p-*`).
3. **Modules** : plus aucune couleur ni style, uniquement les classes `.p-*`.
4. Quand tout est migré : retrait du convertisseur de `prism-refonte.js`, de `prism-theme.js` et de `prism-premium-dark.css`.

### Audit (`node scripts/audit-styles.mjs --md`)
| Fichier | Couleurs en dur | Styles posés | Lignes |
|---|---:|---:|---:|
| `index.html` | 292 | 104 | 5456 |
| `planning_locean.html` | 260 | 102 | 5140 |
| `planning_locean666.html` | 125 | 41 | 982 |
| `prism-theme.js` | 141 | 0 | 72 |
| `purchases-catalog.js` | 110 | 3 | 333 |
| `purchases-documents.js` | 57 | 5 | 371 |
| `prism-refonte.js` | 57 | 0 | 522 |
| `supplier-history.js` | 51 | 0 | 165 |
| `prism-premium-dark.css` | 38 | 0 | 379 |
| `sales-dashboard.js` | 32 | 5 | 157 |
| `sales-weather-goals.js` | 35 | 1 | 111 |
| `inventory-module.js` | 32 | 3 | 248 |
| `rh-ratio-dashboard.js` | 31 | 1 | 191 |
| `mobile-experience.js` | 31 | 0 | 62 |
| `prism-purchase-history.js` | 25 | 4 | 169 |
| `prism-data-quality-phase1.js` | 27 | 0 | 163 |
| `prism-unified-dashboard.js` | 27 | 0 | 177 |
| `prism-purchase-analysis.js` | 1 | 23 | 621 |
| `sales-insights.js` | 20 | 3 | 171 |
| `materials-ratio-dashboard.js` | 21 | 1 | 91 |
| `prism-purchase-audit.js` | 11 | 11 | 59 |
| `sales-calendar.js` | 22 | 0 | 105 |
| `prism-audit-fy2025.js` | 9 | 10 | 36 |
| `prism-charges-comptables-2025.js` | 18 | 1 | 59 |
| `prism-menu-engineering-sales.js` | 18 | 1 | 115 |
| `prism-supplier-agreements.js` | 18 | 0 | 64 |
| `pointage-hour-cumulative.js` | 15 | 2 | 93 |
| `prism-seuil-2025.js` | 16 | 1 | 52 |
| `prism-home-dashboard.js` | 16 | 0 | 47 |
| `prism-purchase-architecture.js` | 15 | 0 | 126 |
| `purchase-sheets-dashboard.js` | 14 | 0 | 280 |
| `sales-navigation.js` | 14 | 0 | 94 |
| `sales-performance.js` | 13 | 1 | 90 |
| `invoice-export.js` | 13 | 0 | 102 |
| `sales-events.js` | 11 | 0 | 103 |
| `remunerations-admin-demo.js` | 2 | 7 | 36 |
| `prism-accueil.js` | 1 | 4 | 299 |
| `prism-functional-navigation.js` | 5 | 0 | 72 |
| `prism-unified-catalog.css` | 5 | 0 | 145 |
| `prism-performance-serveurs.js` | 0 | 2 | 359 |
| `prism-recipe-archive.js` | 0 | 1 | 332 |
| `prism-ventes-articles.js` | 0 | 1 | 653 |

Total : 1649 couleurs en dur, 338 styles posés, 42 fichiers à migrer.


## 4. Rangement cible des dossiers (proposition, rien n'est encore déplacé)
```
index.html                 structure des pages uniquement
styles/                    jetons, composants, coque (menu, barre haute)
core/                      navigation, établissements, cache, périodes fiscales, connexion
modules/ventes/            ventes, ventes par article, performance équipe, calendrier, météo
modules/achats/            produits, fournisseurs, factures, bons de livraison, analyse, audit
modules/stocks/            inventaires
modules/rh/                planning, pointage, collaborateurs, masse salariale
modules/recettes/          fiches techniques, menu engineering, simulateur
modules/pilotage/          tableau de bord, rapports, seuil, charges, qualité des données
netlify/functions/         inchangé
archive/                   anciens fichiers, avant suppression
```

## 5. Ordre des travaux (une PR à chaque fois, testée sur l'aperçu)
1. **Fondations** (cette PR) : sauvegarde, `AGENTS.md`, `prism-ui.css`, audit. Aucun changement visible.
2. **Archive** : fichiers morts dans `archive/` (après accord), suppression des doubles chargements.
3. **Coque** : styles intégrés d'`index.html` sortis dans `styles/`, chargements cachés déclarés dans `index.html`.
4. **Migration par domaine** : ventes → achats → tableau de bord/pilotage → RH → recettes → stocks. Chaque PR range les fichiers du domaine et remplace leurs styles par `.p-*`.
5. **Nettoyage final** : retrait des anciennes couches de thème, audit à zéro.

Règle pendant le chantier : pas de calcul ni de donnée modifiés, seulement l'habillage et le rangement.
