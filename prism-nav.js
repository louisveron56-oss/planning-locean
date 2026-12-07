/* Prism — navigation à deux niveaux (remplace la barre du haut et l'ancien menu latéral).
   - Barre d'icônes (rubriques) tout à gauche ; chaque rubrique ouvre son menu annexe.
   - Une page n'apparaît qu'à un seul endroit. Les pages inexistantes sont masquées.
   - Téléphone : rubriques en bas de l'écran, menu annexe en plein écran.
   Ne touche à aucun contenu de page : ouvre les pages existantes avec navigateApp().
   Styles : prism-ui.css (section « Coque : navigation »). Aucune couleur ici. */
(function () {
'use strict';
if (window.PrismNav) return;

const I = {
 home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
 ventes: '<path d="M4 19V5M4 19h16M8 15l4-4 3 3 5-6"/>',
 renta: '<path d="M12 3v18M17 7H9.5a3 3 0 0 0 0 6h5a3 3 0 0 1 0 6H6"/>',
 achats: '<path d="M6 6h15l-2 9H8L6 3H3M9 20h.01M18 20h.01"/>',
 carte: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM9 8h6M9 12h6"/>',
 equipe: '<path d="M16 20v-1a4 4 0 0 0-8 0v1M12 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM20 20v-1a3 3 0 0 0-2-2.8"/>',
 reglages: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8M14 4v6M8 14v6"/>',
 theme: '<path d="M21 13a9 9 0 1 1-10-10 7 7 0 0 0 10 10z"/>',
};

// Rubriques et pages. { page, label, tab?: sélecteur d'un onglet interne à cliquer, view?: vue d'un module }
const SECTIONS = [
 { id: 'accueil', label: 'Accueil', icon: 'home', items: [
  { page: 'dashboard', label: 'Tableau de bord' },
 ] },
 { id: 'ventes', label: 'Ventes', icon: 'ventes', items: [
  { page: 'sales', label: "Vue d'ensemble", tab: '#module-sales .sales-subtab[data-subtab="overview"]' },
  { page: 'teamperf', label: 'Top articles', view: { focus: 'articles' } },
  { page: 'teamperf', label: 'Serveurs', view: { focus: 'serveurs' } },
  { page: 'articles', label: "Articles · par année" },
  { page: 'sales', label: 'Encaissements & CB', tab: '#module-sales .sales-subtab[data-subtab="payments"]' },
 ], shortcuts: [
  { page: 'teamperf', label: 'Top articles de la semaine', view: { focus: 'articles', period: '7j' } },
  { page: 'teamperf', label: 'Articles par serveur', view: { focus: 'serveurs', period: '7j' } },
 ] },
 { id: 'renta', label: 'Rentabilité', icon: 'renta', items: [
  { page: 'costs', label: 'Ratio matière' },
  { page: 'foodcost', label: 'Food cost & marges' },
  { page: 'menuengineering', label: 'Menu engineering' },
  { page: 'payroll', label: 'Masse salariale' },
  { page: 'reports', label: 'Seuil & rapports' },
 ] },
 { id: 'achats', label: 'Achats', icon: 'achats', items: [
  { page: 'purchase-invoices', label: 'Factures' },
  { page: 'supplier-directory', label: 'Fournisseurs' },
  { page: 'agreements', label: 'Accords & négociations' },
  { page: 'suppliers', label: 'Produits & prix' },
  { page: 'delivery-notes', label: 'Bons de livraison' },
  { page: 'purchase-history', label: 'Historique des achats' },
  { page: 'purchase-audit', label: 'Audit des achats' },
  { page: 'inventory', label: 'Inventaires' },
  { page: 'stocks', label: 'Stocks' },
 ] },
 { id: 'carte', label: 'Carte', icon: 'carte', items: [
  { page: 'menu', label: 'Fiches techniques & recettes' },
 ] },
 { id: 'equipe', label: 'Équipe', icon: 'equipe', items: [
  { page: 'planning', label: 'Planning' },
  { page: 'pointage', label: 'Pointage' },
  { page: 'team', label: 'Collaborateurs' },
 ] },
 { id: 'reglages', label: 'Réglages', icon: 'reglages', bottom: true, items: [
  { page: 'posimport', label: 'Import caisse' },
  { page: 'settings', label: 'Paramètres' },
  { page: 'improvements', label: 'Améliorations' },
  { page: 'alltools', label: 'Tous les outils · archive' },
  { action: 'logout', label: 'Se déconnecter' },
 ] },
];
const SPECIAL = new Set(['planning', 'team']);
const exists = p => SPECIAL.has(p) || !!document.getElementById('module-' + p);

let page = 'dashboard', section = 'accueil', current = null, openMobile = false;
let rail, annex;

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
function svg(key) { const s = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + I[key] + '</svg>'; const t = document.createElement('template'); t.innerHTML = s; return t.content.firstChild; }
function sectionOf(p) { return SECTIONS.find(s => s.items.some(i => i.page === p)) || null; }
const mobile = () => window.matchMedia('(max-width: 900px)').matches;

function go(item) {
 if (item.action === 'logout') { if (typeof window.logoutIdentity === 'function') window.logoutIdentity(); return; }
 current = item;
 section = (SECTIONS.find(s => s.items.includes(item) || (s.shortcuts || []).includes(item)) || {}).id || section;
 if (typeof window.navigateApp === 'function') window.navigateApp(item.page);
 if (item.tab) setTimeout(() => document.querySelector(item.tab)?.click(), 60);
 if (item.view) window.dispatchEvent(new CustomEvent('prism-nav-view', { detail: Object.assign({ page: item.page }, item.view) }));
 openMobile = false;
 render();
}

function buildRail() {
 rail.replaceChildren();
 const brand = el('div', 'pn-brand');
 const img = el('img'); img.src = './prism-mark.svg'; img.alt = ''; img.width = 30; img.height = 30;
 brand.append(img, el('span', '', 'Prism'));
 rail.append(brand);
 const top = el('div', 'pn-rail-list'), bottom = el('div', 'pn-rail-list pn-rail-bottom');
 for (const s of SECTIONS) {
  const items = s.items.filter(i => i.action || exists(i.page));
  if (!items.length) continue;
  const b = el('button', 'pn-rail-item' + (s.id === section ? ' is-on' : ''));
  b.type = 'button'; b.setAttribute('aria-current', s.id === section ? 'true' : 'false');
  b.append(svg(s.icon), el('span', '', s.label));
  b.onclick = () => {
   if (s.id === section && !mobile()) return;
   section = s.id;
   if (mobile()) { openMobile = !(openMobile && s.id === section && annex.dataset.section === s.id); render(); return; }
   const first = items.find(i => !i.action);
   if (first) go(first); else render();
  };
  (s.bottom ? bottom : top).append(b);
 }
 const theme = el('button', 'pn-rail-item pn-theme');
 theme.type = 'button'; theme.setAttribute('aria-label', 'Mode clair / sombre');
 theme.append(svg('theme'), el('span', '', 'Thème'));
 theme.onclick = () => document.getElementById('prism-theme-toggle')?.click();
 bottom.append(theme);
 rail.append(top, bottom);
}

function buildAnnex() {
 const s = SECTIONS.find(x => x.id === section) || SECTIONS[0];
 annex.dataset.section = s.id;
 annex.replaceChildren();
 annex.setAttribute('aria-label', s.label);
 // Établissement
 if (window.PrismSite) {
  const wrap = el('label', 'pn-site');
  wrap.append(el('span', 'pn-sr', 'Établissement'));
  const sel = el('select', 'p-select pn-site-select');
  [['ocean', "L'Océan"], ['coco', 'COCO'], ['escale', "L'Escale · à brancher"], ['groupe', 'Groupe · à brancher']].forEach(([v, t]) => {
   const o = el('option', '', t); o.value = v; o.disabled = v === 'escale' || v === 'groupe'; sel.append(o);
  });
  sel.value = window.PrismSite.get();
  sel.onchange = () => window.PrismSite.set(sel.value);
  wrap.append(sel);
  annex.append(wrap);
 }
 const head = el('div', 'pn-annex-head');
 head.append(el('h2', 'pn-annex-title', s.label));
 if (mobile()) { const x = el('button', 'p-btn pn-close', 'Fermer'); x.type = 'button'; x.onclick = () => { openMobile = false; render(); }; head.append(x); }
 annex.append(head);
 const list = el('div', 'pn-annex-list');
 for (const it of s.items.filter(i => i.action || exists(i.page))) {
  const on = current ? it === current : it.page === page;
  const b = el('button', 'pn-link' + (on ? ' is-on' : '') + (it.action ? ' pn-link-action' : ''), it.label);
  b.type = 'button'; if (on) b.setAttribute('aria-current', 'page');
  b.onclick = () => go(it);
  list.append(b);
 }
 annex.append(list);
 const sc = (s.shortcuts || []).filter(i => exists(i.page));
 if (sc.length) {
  annex.append(el('span', 'pn-annex-label', 'Raccourcis'));
  const l2 = el('div', 'pn-annex-list');
  sc.forEach(it => { const b = el('button', 'pn-link pn-shortcut', '→ ' + it.label); b.type = 'button'; b.onclick = () => go(it); l2.append(b); });
  annex.append(l2);
 }
}

function render() {
 if (!rail) return;
 document.body.classList.toggle('pn-annex-open', openMobile);
 buildRail();
 buildAnnex();
}

function wrapNavigation() {
 if (typeof window.navigateApp !== 'function') return false;
 if (window.navigateApp.__pn) return true;
 const orig = window.navigateApp;
 const wrapped = function (p) {
  const r = orig.apply(this, arguments);
  if (p !== page) { page = p; if (!current || current.page !== p) current = null; const s = sectionOf(p); if (s) section = s.id; }
  render();
  return r;
 };
 Object.keys(orig).forEach(k => { wrapped[k] = orig[k]; });
 wrapped.__pn = true;
 window.navigateApp = wrapped;
 return true;
}

function mount() {
 if (!document.body || !wrapNavigation()) return false;
 rail = el('nav', 'pn-rail'); rail.id = 'pn-rail'; rail.setAttribute('aria-label', 'Rubriques');
 annex = el('aside', 'pn-annex'); annex.id = 'pn-annex';
 document.body.prepend(rail, annex);
 document.body.classList.add('pn-on');
 const open = document.querySelector('.module-page.open');
 if (open) { page = open.id.replace(/^module-/, ''); const s = sectionOf(page); if (s) section = s.id; }
 render();
 // Les pages Achats sont créées après coup : on réaffiche quand elles arrivent.
 let t = null;
 new MutationObserver(() => { if (!t) t = setTimeout(() => { t = null; buildRail(); buildAnnex(); }, 300); }).observe(document.body, { childList: true });
 window.addEventListener('prism-site-change', () => buildAnnex());
 window.matchMedia('(max-width: 900px)').addEventListener('change', () => { openMobile = false; render(); });
 return true;
}
function start() { if (!mount()) setTimeout(start, 120); }
window.PrismNav = { sections: SECTIONS, go: p => { const it = SECTIONS.flatMap(s => s.items).find(i => i.page === p); if (it) go(it); } };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(start, 0)); else start();
})();
