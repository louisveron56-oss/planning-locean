/* Prism — établissements en onglets.
   Prism est la page socle : choisir L'Océan, COCO (puis L'Escale, Groupe) change seulement
   le contenu des pages, avec la même navigation et le même graphisme.
   - Choix mémorisé sur l'appareil (aucune page « par défaut » imposée).
   - L'Océan : pages d'origine inchangées.
   - Autre établissement : chaque page affiche ses données, ou « à brancher ».
   Aucune donnée inventée. Couleurs : variables Sable & Or uniquement. */
(function () {
'use strict';
if (window.PrismSite) return;
const KEY = 'prism-site-v1';
const SITES = { ocean: "L'Océan", escale: "L'Escale", coco: 'COCO', groupe: 'Groupe' };
let site = 'ocean', page = 'dashboard', view = 'global', sub = {};
try { const s = localStorage.getItem(KEY); if (SITES[s]) site = s; } catch (_) {}

// ===== Données COCO (reprises de l'ancien espace COCO) =====
const products=[["PARISIEN",1.1658,5.5,0],["COMPLET",1.8975,7,0],["CÉSAR",2.2514333333,8.5,0],["BRISKET",2.496,11,0],["RACLETTE",2.1875,9.5,0],["CONFIT",2.4941,10,0],["VÉGÉTARIEN",1.6149,8,0],["BUFFALO",3.08065,10.5,0],["GRANDE FRITE",0.248,4,1],["PETITE FRITE",0.186,3,1],["FRITES&SAUCE",0.619,5.5,1],["POULET RÔTI",8.3625,23,1],["FRINGALE",1.0129333333,7,1],["CANAILLE",0.567,5.5,1],["MOUSSE CHOCOLAT",0.6364,3.5,2],["RIZ AU LAIT",0.67,3.5,2],["GAUFFRE NATURE",0.52,3.5,2],["GAUFFRE NUTELLA",0.6692,4,2],["BRIOCHE PERDUE",0.8775,3.5,2],["CHOCOLAT CHAUD",1.7253,5,3],["CHOCOBREIZH",1.77,6.5,3],["MATCHA LATTE",1.054,5,3],["VANILLA MATCHA LATTE",1.0408,5.5,3],["ICED STRABERRY MATCHA",1.0418,6.5,3],["PERRIER",0.6,2.5,3],["COCA-COLA",1,3.5,3],["COCA-COLA ZERO",null,null,3],["ICE TEA",0.92,3.5,3],["CRISTALINE",0.16,2,3]],invoices=[["25/05","23086351",523.08,576.02,56,356.4],["31/05","23086515",712.8,752,112,712.8],["31/05","23086523",2080.06,2194.46,327,2080.06],["31/05","23086521",267.3,282,42,267.3],["19/06","23086632",2333.71,2479.46,348,2213.71],["25/06","23086750",712.8,752,112,712.8],["30/06","23086934",1069.2,1128.01,168,1069.2],["09/07","23086986",1930.54,2036.72,287,1826.55],["13/07","23087129",504.94,532.71,63,400.95],["20/07","23087264",1667.91,1759.65,239,1515.45],["31/07","23087410",2406.31,2538.66,345.5,2198.33],["06/08","23087505",846.45,893,133,846.45],["10/08","23087603",3222.49,3399.73,490,3118.5],["17/08","23087619",2491.01,2628.02,350,2227.5],["18/08","23087627",1544.49,1629.44,210,1336.5],["20/09","23088045",2116.59,2232.99,301,1915.65]];
const cats = ['Sandwichs', 'Boîtes & sides', 'Desserts', 'Boissons'];
const eur = v => v == null || !Number.isFinite(v) ? '—' : v.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
const fmt = v => v.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
const sum = (rows, i) => rows.reduce((a, x) => a + x[i], 0);

// Page Prism -> pages COCO (onglets internes). Absent = à brancher.
const COCO_PAGES = {
 dashboard: ['Accueil'],
 sales: ['Ventes articles'], articles: ['Ventes articles'],
 costs: ['Analyse des marges'], foodcost: ['Analyse des marges'],
 reports: ['Seuil de rentabilité'],
 suppliers: ['Matières premières'],
 'supplier-directory': ['Fournisseurs', 'Négociations'],
 'purchase-invoices': ['Factures', 'Historique achats', 'Audit factures'],
 menu: ['Fiches techniques'],
 menuengineering: ['Catalogue articles', 'Simulations tarifaires'],
 payroll: ['Masse salariale'],
};
const PENDING = {
 'Fiches techniques': 'Compositions, dosages et liens ingrédients à importer.',
 'Matières premières': 'Référentiel ingrédients et unités à importer.',
 'Ventes articles': 'Ventes KSD de COCO à connecter.',
 'Audit factures': 'Lignes de factures et historique des prix nécessaires.',
 'Négociations': 'Prix nets et volumes par référence à connecter.',
 'Simulations tarifaires': 'Recettes et ventes nécessaires aux simulations.',
 'Masse salariale': 'Données de paie COCO à connecter.',
 'Seuil de rentabilité': 'Charges fixes, variables et ventes à renseigner.',
 'Historique achats': 'Historique par référence et lignes de facture à intégrer.',
};

function el(tag, cls, text, parent) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; if (parent) parent.append(e); return e; }
function note(host, text) { el('p', 'ps-note', text, host); }
function cards(host, items) { const g = el('div', 'ps-grid', undefined, host); items.forEach(([a, b], i) => { const c = el('div', 'ps-card' + (i === 0 ? ' ps-hero' : ''), undefined, g); el('span', '', a, c); el('strong', '', b, c); }); }
function table(host, heads, rows) {
 const w = el('div', 'ps-scroll', undefined, host), t = el('table', 'ps-table', undefined, w);
 const h = t.createTHead().insertRow(); heads.forEach(x => el('th', '', x, h));
 const b = t.createTBody(); rows.forEach(r => { const tr = b.insertRow(); r.forEach(x => { tr.insertCell().textContent = x; }); });
}
function renderCoco(host, p) {
 const inv = view === 'winter' ? [] : invoices, pro = view === 'summer' ? [] : products;
 if (p === 'Accueil') {
  cards(host, [['Achats JAMPI HT', inv.length ? eur(sum(inv, 2)) : '—'], ['CA HT', 'à brancher'], ['Litres achetés', inv.length ? fmt(sum(inv, 4)) + ' L' : '—'], ['Marge brute réelle', 'à brancher'], ['Ratio matière réel', 'à brancher'], ['Masse salariale', 'à brancher']]);
  note(host, 'Achats JAMPI : mai à septembre 2026. Ventes KSD, stocks et charges non intégrés.');
 } else if (p === 'Factures') {
  note(host, 'JAMPI · factures BENALO L’ESCALE · affectation COCO à confirmer. Montants facturés, paiements non vérifiés.');
  if (inv.length) table(host, ['Date 2026', 'Facture', 'HT', 'TTC', 'Litres', 'Glaces HT'], inv.map(x => [x[0], x[1], eur(x[2]), eur(x[3]), fmt(x[4]), eur(x[5])]));
  else note(host, 'Aucune facture affectée à ce périmètre.');
 } else if (p === 'Fournisseurs') {
  if (inv.length) cards(host, [['JAMPI · achats HT', eur(sum(inv, 2))], ['Factures', String(inv.length)], ['Glaces HT / litre', eur(sum(inv, 5) / sum(inv, 4))]]);
  else note(host, 'Aucun fournisseur affecté à ce périmètre.');
 } else if (p === 'Catalogue articles' || p === 'Analyse des marges') {
  note(host, 'Coûts de référence du classeur, TVA de calcul 10 %, affectation saisonnière provisoire. Marges théoriques hors charges.');
  const input = el('input', 'ps-search', undefined, host); input.type = 'search'; input.placeholder = 'Rechercher un article';
  const out = el('div', '', undefined, host);
  const draw = () => { out.replaceChildren(); table(out, ['Article', 'Famille', 'Coût HT', 'PV TTC', 'Marge HT', 'Taux matière'], pro.filter(x => x[0].toLowerCase().includes(input.value.toLowerCase())).map(x => [x[0], cats[x[3]], eur(x[1]), eur(x[2]), eur(x[1] == null || x[2] == null ? null : x[2] / 1.1 - x[1]), x[1] == null || x[2] == null ? '—' : fmt(100 * x[1] / (x[2] / 1.1)) + ' %'])); };
  input.oninput = draw; draw();
 } else {
  el('div', 'ps-pending', PENDING[p] || 'Données à connecter.', host);
 }
}

// ===== Rendu dans la page Prism en cours =====
function hostFor(p) {
 if (p === 'planning') return document.getElementById('planningPage');
 if (p === 'team') return document.getElementById('teamPage');
 const m = document.getElementById('module-' + p);
 return m ? (m.querySelector('.module-shell') || m) : null;
}
function navLabel(p) {
 const b = document.querySelector('.app-nav-item[data-page="' + p + '"]');
 return b ? b.textContent.replace(/^\S+\s*/, '').trim() || b.textContent.trim() : '';
}
function pill(text, on, click, parent) { const b = el('button', 'ps-pill' + (on ? ' is-on' : ''), text, parent); b.type = 'button'; b.setAttribute('aria-pressed', String(on)); b.onclick = click; return b; }
function render() {
 document.body.dataset.site = site;
 document.querySelectorAll('.prism-site-panel').forEach(n => n.remove());
 syncSwitch();
 if (site === 'ocean') return;
 const host = hostFor(page);
 if (!host) return;
 const panel = el('section', 'prism-site-panel');
 const head = el('div', 'ps-head', undefined, panel);
 el('h2', '', navLabel(page) || 'Prism', head);
 const pages = site === 'coco' ? COCO_PAGES[page] : null;
 if (site === 'coco' && pages) {
  const seasons = el('div', 'ps-pills', undefined, head);
  [['global', 'Toute l’année'], ['summer', 'Été'], ['winter', 'Hiver']].forEach(([v, t]) => pill(t, view === v, () => { view = v; render(); }, seasons));
 }
 if (pages && pages.length > 1) {
  const tabs = el('div', 'ps-pills ps-subtabs', undefined, panel);
  const cur = sub[page] || pages[0];
  pages.forEach(p => pill(p, p === cur, () => { sub[page] = p; render(); }, tabs));
 }
 const body = el('div', 'ps-body', undefined, panel);
 if (pages) renderCoco(body, sub[page] || pages[0]);
 else el('div', 'ps-pending', SITES[site] + ' · cette page est à brancher.', body);
 host.prepend(panel);
}

// ===== Sélecteur d'établissement : de simples onglets =====
function keyOf(text) { const t = String(text || '').trim().toLowerCase(); return t.startsWith('coco') ? 'coco' : t.includes('escale') ? 'escale' : t.includes('groupe') ? 'groupe' : t.includes('oc') ? 'ocean' : ''; }
function syncSwitch() {
 document.querySelectorAll('.prism-establishments button, .prism-site-option').forEach(b => {
  const k = keyOf(b.textContent);
  if (!k) return;
  b.setAttribute('aria-pressed', String(k === site));
  if (k === 'coco' && b.disabled) { b.disabled = false; b.querySelector('em')?.remove(); }
  b.removeAttribute('onclick');
  if (!b.dataset.siteReady) {
   b.dataset.siteReady = '1';
   b.addEventListener('click', e => { if (b.disabled) return; if (b.classList.contains('prism-site-option')) return; e.stopImmediatePropagation(); setSite(k); });
  }
 });
 const name = document.querySelector('#prism-site-switch .prism-site-name');
 if (name && name.textContent !== SITES[site]) name.textContent = SITES[site];
}
function setSite(k) {
 if (!SITES[k] || k === site) { render(); return; }
 site = k;
 try { localStorage.setItem(KEY, k); } catch (_) {}
 render();
 window.dispatchEvent(new CustomEvent('prism-site-change', { detail: { site: k } }));
}
window.PrismSite = { get: () => site, set: setSite, label: () => SITES[site] };
window.openPrismCoco = () => setSite('coco'); // compatibilité

function wrapNavigation() {
 if (typeof window.navigateApp !== 'function' || window.navigateApp.__site) return typeof window.navigateApp === 'function';
 const orig = window.navigateApp;
 const wrapped = function (p) { const r = orig.apply(this, arguments); page = p; render(); return r; };
 wrapped.__site = true;
 window.navigateApp = wrapped;
 return true;
}
function start() {
 if (!wrapNavigation()) { setTimeout(start, 100); return; }
 const open = document.querySelector('.module-page.open');
 if (open) page = open.id.replace(/^module-/, '');
 render();
 let t = null;
 new MutationObserver(() => { if (!t) t = setTimeout(() => { t = null; syncSwitch(); }, 60); }).observe(document.body, { childList: true, subtree: true });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(start, 0)); else start();

const css = document.createElement('style');
css.textContent = `
body[data-site]:not([data-site="ocean"]) .module-shell > :not(.prism-site-panel),
body[data-site]:not([data-site="ocean"]) #planningPage > :not(.prism-site-panel),
body[data-site]:not([data-site="ocean"]) #teamPage > :not(.prism-site-panel),
body[data-site]:not([data-site="ocean"]) .module-page > :not(.prism-site-panel):not(.module-shell){display:none!important}
.prism-site-panel{color:var(--text);font-family:Inter,system-ui,sans-serif;max-width:1180px}
.ps-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin:2px 0 16px}
.ps-head h2{font-family:Merriweather,Georgia,serif;font-weight:600;font-size:30px;margin:0;color:var(--text)}
.ps-pills{display:flex;flex-wrap:wrap;gap:6px;padding:4px;border:1px solid var(--border);border-radius:999px;background:var(--card);width:max-content;max-width:100%}
.ps-subtabs{margin-bottom:16px}
.ps-pill{font:inherit;font-size:13px;font-weight:500;border:0;border-radius:999px;padding:8px 15px;background:transparent;color:var(--text-2);cursor:pointer}
.ps-pill.is-on{background:var(--so-btn);color:var(--so-on-btn)}
.ps-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-bottom:14px}
.ps-card{background:var(--card);border:1px solid var(--border);border-radius:24px;padding:18px 20px;display:flex;flex-direction:column;gap:8px}
.ps-card span{font-size:13px;color:var(--text-2)}
.ps-card strong{font-family:Merriweather,Georgia,serif;font-weight:600;font-size:26px;color:var(--text)}
.ps-card.ps-hero{background:var(--so-hero);border-color:transparent;grid-column:1/-1}
.ps-card.ps-hero span{color:var(--so-on-hero2)}
.ps-card.ps-hero strong{color:var(--so-on-hero);font-size:42px}
.ps-note{font-size:13px;line-height:1.6;color:var(--text-2);margin:0 0 14px}
.ps-pending{background:var(--card);border:1px dashed var(--border-strong,var(--border));border-radius:24px;padding:28px;color:var(--text-2);font-size:14px}
.ps-search{font:inherit;font-size:13px;width:100%;height:40px;padding:0 16px;border:1px solid var(--border);border-radius:999px;background:var(--card);color:var(--text);margin-bottom:12px;box-sizing:border-box}
.ps-scroll{overflow:auto;border:1px solid var(--border);border-radius:24px;background:var(--card);margin-bottom:14px}
.ps-table{width:100%;border-collapse:collapse;font-size:13px;color:var(--text)}
.ps-table th{font-weight:500;color:var(--text-2);background:var(--card-hover,var(--card));text-align:left}
.ps-table td,.ps-table th{padding:11px 14px;border-bottom:1px solid var(--border);white-space:nowrap}
.ps-table tr:last-child td{border-bottom:0}
@media(max-width:560px){.ps-head h2{font-size:25px}.ps-card.ps-hero strong{font-size:34px}}
`;
document.head.append(css);
})();
