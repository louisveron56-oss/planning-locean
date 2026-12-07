/* Prism — Ventes › Top articles (page à part, distincte du classement des serveurs).
   Données : /.netlify/functions/servers-articles (onglet Articles_Serveurs, Z détaillés depuis le 04/12/2026).
   Lecture seule. Aucune couleur ni style ici : uniquement les composants .p-* de prism-ui.css. */
(function () {
'use strict';
if (window.__prismTopArticles) return; window.__prismTopArticles = true;

const PAGE = 'top-articles';
const PERIODS = [['jour', 'Jour'], ['7j', '7 jours'], ['mois', 'Mois'], ['tout', 'Tout']];
const S = { period: '7j', date: '', sort: 'ca', famille: '', data: null, key: '', loading: false, error: '', dispo: null };
const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const eur = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const pct = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
let root = null;

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
function shift(iso, n) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
const fr = iso => iso ? iso.split('-').reverse().join('/') : '—';
function range() {
 if (!S.date) return { from: '', to: '' };
 if (S.period === 'jour') return { from: S.date, to: S.date };
 if (S.period === '7j') return { from: shift(S.date, -6), to: S.date };
 if (S.period === 'mois') return { from: S.date.slice(0, 8) + '01', to: S.date };
 return { from: '', to: S.date };
}

async function load() {
 const r = range(), key = r.from + '|' + r.to;
 if (S.loading || (S.data && S.key === key)) return;
 S.loading = true; S.error = ''; S.key = key; render();
 try {
  const user = window.netlifyIdentity?.currentUser();
  if (!user) throw Error('Connexion nécessaire.');
  const token = await user.jwt();
  const res = await fetch('/.netlify/functions/servers-articles?from=' + r.from + '&to=' + r.to, { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', signal: AbortSignal.timeout(28000) });
  const body = await res.json();
  if (!res.ok) throw Error(body.error || 'Ventes par article indisponibles.');
  S.dispo = body.disponible || S.dispo;
  if (!S.date && S.dispo?.au) { S.date = S.dispo.au; S.loading = false; S.data = null; load(); return; }
  if (S.key === key) S.data = body;
 } catch (e) { S.data = null; S.error = e.message || 'Ventes par article indisponibles.'; }
 S.loading = false; render();
}
function set(patch) { Object.assign(S, patch); S.data = null; render(); load(); }

function pill(text, on, click) { const b = el('button', 'p-pill', text); b.type = 'button'; b.setAttribute('aria-pressed', String(!!on)); b.onclick = click; return b; }

function render() {
 if (!root) return;
 root.replaceChildren();
 const page = el('div', 'p-page');
 const head = el('div', 'p-page-head');
 head.append(el('h1', 'p-title', 'Top articles'));
 page.append(head);

 const bar = el('div', 'p-toolbar');
 const periods = el('div', 'p-pills');
 PERIODS.forEach(([v, t]) => periods.append(pill(t, S.period === v, () => set({ period: v }))));
 const nav = el('div', 'p-pills');
 const prev = el('button', 'p-btn', '‹'); prev.type = 'button'; prev.setAttribute('aria-label', 'Jour précédent'); prev.onclick = () => S.date && set({ date: shift(S.date, -1) });
 const date = el('input', 'p-input'); date.type = 'date'; date.value = S.date; date.setAttribute('aria-label', 'Jour de fin de période'); date.onchange = () => date.value && set({ date: date.value });
 const next = el('button', 'p-btn', '›'); next.type = 'button'; next.setAttribute('aria-label', 'Jour suivant'); next.onclick = () => S.date && set({ date: shift(S.date, 1) });
 nav.append(prev, date, next);
 bar.append(periods, nav);
 page.append(bar);

 const r = range();
 const fresh = S.data && S.key === r.from + '|' + r.to;
 if (!fresh) {
  const box = el('div', 'p-empty', S.loading ? 'Chargement des ventes par article…' : S.error || 'Ventes par article non chargées.');
  if (S.error) { const b = el('button', 'p-btn', 'Réessayer'); b.type = 'button'; b.onclick = () => { S.data = null; load(); }; box.append(' ', b); }
  page.append(box); root.append(page); return;
 }
 const all = S.data.articles || [];
 if (!all.length) {
  page.append(el('div', 'p-empty', 'Aucune vente par article sur cette période. Le détail existe à partir du Z du 04/12/2026' + (S.dispo?.du ? ' (données du ' + fr(S.dispo.du) + ' au ' + fr(S.dispo.au) + ').' : '.')));
  root.append(page); return;
 }
 const familles = [...new Set(all.map(a => a.famille))].sort((a, b) => a.localeCompare(b, 'fr'));
 const list = all.filter(a => !S.famille || a.famille === S.famille).slice().sort((a, b) => S.sort === 'q' ? b.quantite - a.quantite : b.ca_ttc - a.ca_ttc);
 const total = all.reduce((t, a) => t + a.ca_ttc, 0);
 const byQ = all.slice().sort((a, b) => b.quantite - a.quantite)[0];

 const hero = el('section', 'p-hero');
 const k = el('div', 'p-kpi');
 k.append(el('span', 'p-kpi-label', 'CA articles TTC · ' + (S.period === 'jour' ? fr(S.date) : 'du ' + fr(S.data.from) + ' au ' + fr(S.data.to))), el('strong', 'p-kpi-value', eur.format(total)));
 const meta = el('div', 'p-hero-meta');
 [[all[0].article, 'n° 1 en CA · ' + eur.format(all[0].ca_ttc)], [byQ.article, 'n° 1 en quantité · ' + nf.format(byQ.quantite)], [nf.format(S.data.jours), 'jour(s) avec ventes']].forEach(([v, t]) => { const m = el('span'); m.append(el('b', '', v), el('small', '', t)); meta.append(m); });
 hero.append(k, meta);
 page.append(hero);

 const tools = el('div', 'p-toolbar');
 const sort = el('div', 'p-pills');
 sort.append(pill('Par CA', S.sort === 'ca', () => { S.sort = 'ca'; render(); }), pill('Par quantité', S.sort === 'q', () => { S.sort = 'q'; render(); }));
 const sel = el('select', 'p-select'); sel.setAttribute('aria-label', 'Famille');
 [['', 'Toutes les familles'], ...familles.map(f => [f, f])].forEach(([v, t]) => { const o = el('option', '', t); o.value = v; sel.append(o); });
 sel.value = S.famille; sel.onchange = () => { S.famille = sel.value; render(); };
 tools.append(sort, sel);
 page.append(tools);

 const wrap = el('div', 'p-table-wrap'), table = el('table', 'p-table');
 const hr = table.createTHead().insertRow();
 [['#', ''], ['Article', ''], ['Famille', ''], ['Quantité', 'p-num'], ['Part du CA', ''], ['CA TTC', 'p-num']].forEach(([h, c]) => { const th = el('th', c, h); th.scope = 'col'; hr.append(th); });
 const body = table.createTBody();
 const max = Math.max(1, ...list.map(a => S.sort === 'q' ? a.quantite : a.ca_ttc));
 list.slice(0, 30).forEach((a, i) => {
  const tr = body.insertRow();
  const barCell = el('td'), b = el('span', 'p-bar'), f = el('span');
  f.style.width = Math.max(2, (S.sort === 'q' ? a.quantite : a.ca_ttc) / max * 100) + '%'; b.append(f); barCell.append(b);
  tr.append(el('td', 'p-muted', String(i + 1)), el('td', '', a.article), el('td', 'p-muted', a.famille), el('td', 'p-num', nf.format(a.quantite)), barCell, el('td', 'p-num', eur.format(a.ca_ttc) + ' · ' + (total ? pct.format(a.ca_ttc / total * 100) + ' %' : '')));
 });
 wrap.append(table);
 page.append(wrap);
 page.append(el('p', 'p-muted', 'Source : Z détaillés de caisse (CA TTC par article). Le classement des serveurs est dans Ventes › Serveurs.'));
 root.append(page);
}

function mount() {
 if (document.getElementById('module-' + PAGE)) return;
 const sec = el('section', 'module-page no-print'); sec.id = 'module-' + PAGE; sec.dataset.module = PAGE;
 root = el('div', 'module-shell');
 sec.append(root);
 const after = document.getElementById('module-sales');
 if (after) after.insertAdjacentElement('afterend', sec); else document.body.append(sec);
 new MutationObserver(() => { if (sec.classList.contains('open')) load(); }).observe(sec, { attributes: true, attributeFilter: ['class'] });
 render();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
