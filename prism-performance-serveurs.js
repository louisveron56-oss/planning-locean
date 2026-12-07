/* PRISM — ventes journalières KSD et performances annuelles importées localement.
   Aucun nom/CA de salarié n'est intégré au dépôt ; aucune écriture vers les ratios officiels. */
(function(){
'use strict';
if(window.__prismAnnualServers)return;window.__prismAnnualServers=true;
const KEY='prism-kds-annual-servers-v1';
let data=null,year='2026',family='Toutes',search='',metric='ca',includeTechnical=false,selected=null,loaded=false;
let dailyMode=true, dailyRows=null, dailyDate='', dailyLoading=false, dailyError='';
let period='jour', showTech=false, openServer=null;
// Détail des articles par serveur (onglet Articles_Serveurs, via servers-articles).
let artData=null, artKey='', artLoading=false, artError='';
const nf=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:0});
const eur=new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR',maximumFractionDigits:0});
const eur2=new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR',minimumFractionDigits:2,maximumFractionDigits:2});
const pct=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:1});
const money=n=>eur.format(n||0);
const el=(tag,cls,t)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(t!==undefined)n.textContent=t;return n};
const number=v=>{const n=Number(String(v||'').trim().replace(/\s/g,'').replace(',','.'));return Number.isFinite(n)?n:0};
const tech=name=>!name||/^\d+$/.test(name)||/^(DIR\s*\d+|None)$/i.test(name);
function parseCsv(text,filename){
 let rows=text.replace(/^\uFEFF/,'').split(/\r?\n/).map(line=>line.split(';').map(v=>v.trim()));
 const heading=rows[0]?.[0]||'';
 let y=Number(filename.match(/SERVEURS_(20\d\d)/i)?.[1]);
 if(!y){let m=heading.match(/->.*?(20\d\d)/);y=m?Number(m[1]):0}
 if(!(y>=2020&&y<=2100))throw Error('Année introuvable : '+filename);
 let index={};rows.forEach((r,i)=>{if(['CA Vendeurs','Enc./Vendeurs','Nb / couvert(s) / Serv','Retours Art.','CA Articles par vendeur'].includes(r[0]))index[r[0]]=i});
 if(Object.keys(index).length!==5)throw Error('Structure KSD non reconnue : '+filename);
 const annual=[],families=[],covers=new Map();
 for(let i=index['Nb / couvert(s) / Serv']+1;i<index['Retours Art.'];i++){
  const r=rows[i],name=r[0];if(name&&name!=='moyenne couverts')covers.set(name,number(r[1]));
 }
 for(let i=index['CA Vendeurs']+1;i<index['Enc./Vendeurs'];i++){
  const r=rows[i],name=r[0];if(name&&!name.startsWith('Total'))annual.push([y,name,number(r[1]),number(r[2]),covers.has(name)?covers.get(name):null,heading]);
 }
 let pending=[];
 for(let i=index['CA Articles par vendeur']+1;i<rows.length;i++){
  const r=rows[i],m=r[0].match(/^S\.Tot\s*(.*)$/);if(!m)continue;
  const v=m[1].trim(),fam=v.match(/^(\d{2})-(.*)$/);
  if(fam)pending.push([fam[1],fam[2].trim(),number(r[1]),number(r[2])]);
  else{pending.forEach(p=>families.push([y,v,p[0],p[1],p[2],p[3]]));pending=[]}
 }
 return {annual,families,heading};
}
function normalize(v){
 if(!v||!Array.isArray(v.annual)||!Array.isArray(v.families))throw Error('Format annuel KSD non reconnu.');
 return {annual:v.annual.filter(x=>Array.isArray(x)&&Number(x[0])>2000),families:v.families.filter(x=>Array.isArray(x)&&Number(x[0])>2000)};
}
function save(){try{localStorage.setItem(KEY,JSON.stringify(data));return true}catch(e){return false}}
function group(c){const n=Number(c);return n>=2&&n<=14?'Boissons':n>=31&&n<=55?'Nourriture':n===57?'Hôtel':'Autres'}
function aggregate(){
 const a=data.annual.filter(r=>String(r[0])===year);
 return a.filter(r=>includeTechnical||!tech(r[1])).map(r=>{
  const ff=data.families.filter(f=>String(f[0])===year&&f[1]===r[1]);
  const buckets={Boissons:0,Nourriture:0,Hôtel:0,Autres:0};
  ff.forEach(f=>{buckets[group(f[2])]+=Number(f[5])||0});
  return {name:r[1],articles:Number(r[2])||0,ca:Number(r[3])||0,covers:r[4]==null?null:Number(r[4]),families:ff,buckets,source:r[5]};
 });
}
function download(text,filename,mime){
 const blob=new Blob([text],{type:mime||'text/plain;charset=utf-8'}),url=URL.createObjectURL(blob),a=el('a');
 a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),500);
}
function closureDate(value) {
 const text = String(value ?? '').trim();
 const french = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
 if (french) return french[3] + '-' + french[2].padStart(2, '0') + '-' + french[1].padStart(2, '0');
 if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
 const timestamp = new Date(text);
 return Number.isNaN(timestamp.getTime()) ? '' : new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' }).format(timestamp);
}
async function loadDaily() {
 if (dailyLoading || dailyRows) return;
 dailyLoading = true;
 dailyError = '';
 render();
 try {
  const user = window.netlifyIdentity?.currentUser();
  if (!user) throw Error('Connexion nécessaire.');
  const token = await user.jwt();
  const rows = [];
  let total = 1;
  for (let start = 1; start <= total; start += 1000) {
   const response = await fetch('/.netlify/functions/sales-details?sheet=Serveurs&start=' + start, {
    headers: { Authorization: 'Bearer ' + token },
    cache: 'no-store',
    signal: AbortSignal.timeout(25000)
   });
   const page = await response.json();
   if (!response.ok) throw Error(page.error || 'Lecture des ventes par serveur indisponible.');
   rows.push(...page.rows);
   total = Number(page.totalRows) || rows.length;
  }
  const [headers = [], ...records] = rows;
  const unique = new Map();
  for (const record of records) {
   const row = Object.fromEntries(headers.map((header, index) => [header, record[index]]));
   const date = closureDate(row.date);
   if (!date || !row.z || !row.serveur || !/^l['’]océan$/i.test(String(row.etablissement || '').trim())) continue;
   unique.set(JSON.stringify([date, String(row.z), row.serveur]), { ...row, date });
  }
  dailyRows = Array.from(unique.values());
  dailyDate = dailyRows.map(row => row.date).sort().pop() || '';
 } catch (error) {
  dailyError = error.message || 'Lecture des ventes par serveur indisponible.';
 } finally {
  dailyLoading = false;
  render();
  if (dailyRows) loadArticles();
 }
}
// ===== Vue « Ventes » : classement des serveurs sur une période =====
const PERIODS = [['jour', 'Jour'], ['7j', '7 jours'], ['mois', 'Mois'], ['tout', 'Tout']];
const frDate = iso => iso ? iso.split('-').reverse().join('/') : '—';
const longDate = iso => iso ? new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(iso + 'T12:00:00Z')) : '';
function shiftDay(iso, n) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function range() {
 if (!dailyDate) return null;
 if (period === '7j') return { from: shiftDay(dailyDate, -6), to: dailyDate };
 if (period === 'mois') return { from: dailyDate.slice(0, 8) + '01', to: dailyDate };
 if (period === 'tout') return { from: (dailyRows || []).map(r => r.date).sort()[0] || dailyDate, to: dailyDate };
 return { from: dailyDate, to: dailyDate };
}
function servers() {
 const r = range(), map = new Map();
 const days = new Set();
 for (const row of dailyRows || []) {
  if (!r || row.date < r.from || row.date > r.to) continue;
  days.add(row.date);
  const s = map.get(row.serveur) || { name: row.serveur, ca: 0, articles: 0, covers: 0, days: new Set(), tech: tech(row.serveur) };
  s.ca += number(row.ca_ttc); s.articles += number(row.nb_articles); s.covers += Math.max(0, number(row.couverts)); s.days.add(row.date);
  map.set(row.serveur, s);
 }
 return { list: [...map.values()].sort((a, b) => b.ca - a.ca), days };
}
async function loadArticles() {
 const r = range();
 if (!r) return;
 const key = r.from + '|' + r.to;
 if (artLoading || (artData && artKey === key)) return;
 artLoading = true; artError = ''; artKey = key; render();
 try {
  const user = window.netlifyIdentity?.currentUser();
  if (!user) throw Error('Connexion nécessaire.');
  const token = await user.jwt();
  const response = await fetch('/.netlify/functions/servers-articles?from=' + r.from + '&to=' + r.to, {
   headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', signal: AbortSignal.timeout(28000)
  });
  const body = await response.json();
  if (!response.ok) throw Error(body.error || 'Détail des articles indisponible.');
  if (artKey === key) artData = body;
 } catch (error) {
  artData = null;
  artError = error.message || 'Détail des articles indisponible.';
 } finally {
  artLoading = false;
  render();
 }
}
function setPeriod(value) { period = value; openServer = null; artData = null; render(); loadArticles(); }
function setDate(value) { if (!value) return; dailyDate = value; openServer = null; artData = null; render(); loadArticles(); }
function pill(text, active, onclick, extra) {
 const b = el('button', 'pas-pill' + (active ? ' is-on' : '') + (extra ? ' ' + extra : ''), text);
 b.type = 'button'; b.setAttribute('aria-pressed', String(!!active)); b.onclick = onclick;
 return b;
}
function renderServerDetail(card, s) {
 const box = el('div', 'pas-sdetail');
 const r = range(), fresh = artData && r && artKey === r.from + '|' + r.to;
 const d = fresh ? artData.serveurs.find(x => x.serveur === s.name) : null;
 if (!d) {
  box.append(el('p', 'pas-muted', artLoading ? 'Chargement des articles…' : artError ? artError : 'Pas de détail par article sur cette période (disponible à partir du 04/12/2026).'));
  if (artError) box.append(pill('Réessayer', false, () => { artData = null; loadArticles(); }));
  card.append(box);
  return;
 }
 const cols = el('div', 'pas-sdetail-cols');
 const fam = el('div', 'pas-block');
 fam.append(el('h4', '', 'Familles'));
 const famList = d.familles.filter(f => f.ca_ttc > 0).slice(0, 8);
 const max = Math.max(1, ...famList.map(f => f.ca_ttc));
 for (const f of famList) {
  const line = el('div', 'pas-bar-line'), track = el('div', 'pas-bar-track'), fill = el('div', 'pas-bar-fill');
  fill.style.width = (f.ca_ttc / max * 100) + '%'; track.append(fill);
  line.append(el('span', 'pas-bar-name', f.famille), track, el('strong', '', money(f.ca_ttc)));
  fam.append(line);
 }
 const art = el('div', 'pas-block');
 art.append(el('h4', '', 'Articles les plus vendus'));
 const list = el('ol', 'pas-toplist');
 for (const a of d.articles.slice(0, 10)) {
  const li = el('li');
  const left = el('span', 'pas-top-name', a.article);
  left.append(el('small', '', a.famille));
  li.append(left, el('span', 'pas-top-q', '× ' + nf.format(a.quantite)), el('strong', '', money(a.ca_ttc)));
  list.append(li);
 }
 art.append(list);
 cols.append(fam, art);
 box.append(cols);
 card.append(box);
}
function renderDaily(root) {
 if (dailyLoading || !dailyRows) {
  const box = el('div', 'pas-empty');
  box.append(el('p', '', dailyError || (dailyLoading ? 'Chargement des ventes par serveur…' : 'Ventes par serveur non chargées.')));
  if (!dailyLoading) box.append(pill(dailyError ? 'Réessayer' : 'Charger', false, loadDaily));
  root.append(box);
  return;
 }
 // Barre : période + jour
 const bar = el('div', 'pas-toolbar');
 const periods = el('div', 'pas-pills');
 PERIODS.forEach(([v, t]) => periods.append(pill(t, period === v, () => setPeriod(v))));
 const nav = el('div', 'pas-datenav');
 const prev = pill('‹', false, () => setDate(shiftDay(dailyDate, -1)), 'pas-icon'); prev.setAttribute('aria-label', 'Jour précédent');
 const next = pill('›', false, () => setDate(shiftDay(dailyDate, 1)), 'pas-icon'); next.setAttribute('aria-label', 'Jour suivant');
 const input = el('input', 'pas-date'); input.type = 'date'; input.value = dailyDate; input.onchange = () => setDate(input.value);
 nav.append(prev, input, next);
 bar.append(periods, nav);
 root.append(bar);

 const { list, days } = servers();
 const r = range();
 const shown = list.filter(s => showTech || !s.tech);
 const total = list.reduce((t, s) => t + s.ca, 0);
 const covers = list.reduce((t, s) => t + s.covers, 0);
 const articles = list.reduce((t, s) => t + s.articles, 0);

 // Carte héros
 const hero = el('div', 'pas-hero');
 const label = period === 'jour' ? longDate(dailyDate) : 'Du ' + frDate(r.from) + ' au ' + frDate(r.to);
 hero.append(el('span', 'pas-hero-label', 'CA TTC des serveurs · ' + label));
 hero.append(el('strong', 'pas-hero-value', list.length ? money(total) : '—'));
 const meta = el('div', 'pas-hero-meta');
 const top = shown[0];
 [[nf.format(covers), 'couverts'], [covers ? eur2.format(total / covers) : '—', 'par couvert'], [nf.format(articles), 'articles'], [period === 'jour' ? (top ? top.name : '—') : nf.format(days.size) + ' j', period === 'jour' ? 'meilleur CA' : 'avec ventes']]
  .forEach(([v, t]) => { const m = el('span', 'pas-hero-kpi'); m.append(el('b', '', v), el('small', '', t)); meta.append(m); });
 hero.append(meta);
 root.append(hero);

 if (!list.length) {
  root.append(el('div', 'pas-empty', 'Aucune vente par serveur sur cette période. Les données arrivent avec le Z du lendemain matin.'));
  return;
 }

 // Classement
 const head = el('div', 'pas-listhead');
 head.append(el('h3', '', 'Classement'));
 const techCount = list.filter(s => s.tech).length;
 if (techCount) head.append(pill('Comptes techniques (' + techCount + ')', showTech, () => { showTech = !showTech; render(); }));
 root.append(head);
 const max = Math.max(1, ...shown.map(s => s.ca));
 const grid = el('div', 'pas-list');
 shown.forEach((s, i) => {
  const card = el('div', 'pas-server' + (openServer === s.name ? ' is-open' : '') + (s.tech ? ' is-tech' : ''));
  const row = el('button', 'pas-server-row'); row.type = 'button';
  row.setAttribute('aria-expanded', String(openServer === s.name));
  row.onclick = () => { openServer = openServer === s.name ? null : s.name; render(); };
  const rank = el('span', 'pas-rank', String(i + 1));
  const main = el('span', 'pas-server-main');
  main.append(el('span', 'pas-server-name', s.name));
  const track = el('span', 'pas-share'), fill = el('span', 'pas-share-fill');
  fill.style.width = Math.max(2, s.ca / max * 100) + '%'; track.append(fill);
  main.append(track);
  main.append(el('span', 'pas-server-meta', nf.format(s.articles) + ' articles · ' + (s.covers ? nf.format(s.covers) + ' couverts · ' + eur2.format(s.ca / s.covers) + ' / couv.' : 'pas de couvert')));
  const amount = el('span', 'pas-server-amount');
  amount.append(el('strong', '', money(s.ca)), el('small', '', total ? pct.format(s.ca / total * 100) + ' %' : ''));
  row.append(rank, main, amount, el('span', 'pas-chevron', openServer === s.name ? '−' : '+'));
  card.append(row);
  if (openServer === s.name) renderServerDetail(card, s);
  grid.append(card);
 });
 root.append(grid);
 root.append(el('p', 'pas-muted pas-foot', 'CA attribué au compte de caisse KSD (TTC). Couverts saisis par serveur ; le CA / couvert inclut les ventes au bar. Pas encore rapporté aux heures travaillées.'));
}
function render(){
 const root=document.getElementById('pas-root');if(!root)return;root.replaceChildren();
 const title=el('div','pas-title');
 title.append(el('h2','','Performance équipe'));
 const tabs=el('div','pas-pills');
 tabs.append(pill('Ventes par serveur', dailyMode, () => { dailyMode = true; if (!dailyRows) loadDaily(); else render(); }));
 tabs.append(pill('Historique annuel', !dailyMode, () => { dailyMode = false; render(); }));
 title.append(tabs);
 root.append(title);
 if (dailyMode) { renderDaily(root); return; }
 renderAnnual(root);
}
function renderAnnual(root){
 const help=el('div','pas-help'),file=el('input');file.type='file';file.accept='.csv,.json,text/csv,application/json';file.multiple=true;file.id='pas-upload';
 let label=el('label','pas-import','Importer les exports KSD (.csv) ou le fichier consolidé (.json)');label.htmlFor=file.id;
 file.onchange=async()=>{try{
  let annual=data?.annual?.slice()||[],families=data?.families?.slice()||[];
  for(const f of Array.from(file.files||[])){
   let raw=await f.text(),part=f.name.toLowerCase().endsWith('.json')?normalize(JSON.parse(raw)):parseCsv(raw,f.name);
   const yy=[...new Set(part.annual.map(r=>Number(r[0])))];
   annual=annual.filter(r=>!yy.includes(Number(r[0]))).concat(part.annual);
   families=families.filter(r=>!yy.includes(Number(r[0]))).concat(part.families);
  }
  data=normalize({annual,families});save();year=String(Math.max(...data.annual.map(r=>Number(r[0]))));selected=null;render();
 }catch(e){alert('Import non réalisé : '+(e.message||e))}};
 help.append(label,file);
 if(data){
  help.append(el('span','pas-muted','Données conservées sur cet appareil uniquement. Pas encore synchronisées avec Google Sheets.'));
  const clear=el('button','pas-button','Effacer les données locales');clear.onclick=()=>{if(confirm('Effacer les données KSD de cet appareil ?')){localStorage.removeItem(KEY);data=null;render()}};help.append(clear);
  const exportBtn=el('button','pas-button','Exporter la base JSON');exportBtn.onclick=()=>download(JSON.stringify(data),'prism-performances-serveurs.json','application/json');help.append(exportBtn);
 }
 root.append(help);
 if(!data){root.append(el('p','pas-notice','Importe les 3 exports KSD 2024, 2025 et 2026 d’un seul coup, ou le fichier JSON consolidé fourni. Aucun résultat individuel n’est publié dans le code de Prism.'));return}
 const ys=[...new Set(data.annual.map(r=>String(r[0])))].sort(),controls=el('div','pas-controls');
 const yearSelect=el('select');ys.forEach(y=>{let o=el('option','',y);o.value=y;yearSelect.append(o)});if(!ys.includes(year))year=ys[ys.length-1];yearSelect.value=year;yearSelect.onchange=()=>{year=yearSelect.value;selected=null;render()};controls.append(yearSelect);
 const famSelect=el('select');['Toutes','Boissons','Nourriture','Hôtel','Autres'].forEach(f=>{let o=el('option','',f==='Toutes'?'Toutes les familles':f);o.value=f;famSelect.append(o)});famSelect.value=family;famSelect.onchange=()=>{family=famSelect.value;render()};controls.append(famSelect);
 const sort=el('select');[['ca','CA attribué'],['articles','Quantités'],['covers','Couverts'],['name','Nom']].forEach(([v,l])=>{let o=el('option','',l);o.value=v;sort.append(o)});sort.value=metric;sort.onchange=()=>{metric=sort.value;render()};controls.append(sort);
 let input=el('input');input.type='search';input.placeholder='Rechercher un serveur';input.value=search;input.oninput=()=>{search=input.value;render();let q=root.querySelector('input[type=search]');q?.focus();q?.setSelectionRange(q.value.length,q.value.length)};controls.append(input);
 const toggle=el('label','pas-toggle');let ck=el('input');ck.type='checkbox';ck.checked=includeTechnical;ck.onchange=()=>{includeTechnical=ck.checked;render()};toggle.append(ck,el('span','','Afficher les comptes techniques'));controls.append(toggle);
 root.append(controls);
 const all=aggregate(),shown=all.filter(r=>(!search||r.name.toLocaleLowerCase('fr').includes(search.toLocaleLowerCase('fr'))));
 const val=x=>family==='Toutes'?x.ca:x.buckets[family],total=shown.reduce((s,x)=>s+val(x),0),sum=shown.reduce((s,x)=>s+x.articles,0),covers=shown.reduce((s,x)=>s+Math.max(0,x.covers||0),0);
 const stats=el('div','pas-stats');[[shown.length,'Comptes affichés'],[money(total),'CA TTC attribué'+(family==='Toutes'?'':' · '+family)],[nf.format(sum),'Articles (toutes familles)'],[nf.format(covers),'Couverts enregistrés']].forEach(([v,l])=>{let c=el('div','pas-stat');c.append(el('strong','',String(v)),el('small','',l));stats.append(c)});root.append(stats);
 let note=el('p','pas-notice','Source KSD : '+(all[0]?.source||'export annuel')+'. 2026 est une période partielle. Les CA sont attribués aux comptes de caisse (TTC présumé), et non une mesure de performance par heure. Les identifiants distincts (ISMAEL/ISMAÏL, MARTIN/MARTIN F…) ne sont jamais fusionnés automatiquement.');
 root.append(note);
 const sorted=shown.sort((a,b)=>metric==='name'?a.name.localeCompare(b.name,'fr'):(metric==='ca'?val(b)-val(a):metric==='covers'?(b.covers||0)-(a.covers||0):b.articles-a.articles));
 let tblwrap=el('div','pas-scroll'),table=el('table','pas-table'),thead=el('thead'),tr=el('tr');
 ['Serveur KSD','CA attribué','Poids dans la sélection','Articles','Couverts','CA / couvert','Détail'].forEach(h=>tr.append(el('th','',h)));thead.append(tr);table.append(thead);
 let tbody=el('tbody');
 sorted.forEach(r=>{
  const row=el('tr'),cv=r.covers>0?money(r.ca/r.covers):'—';
  [r.name,money(val(r)),total?(pct.format(val(r)/total*100)+' %'):'—',nf.format(r.articles),r.covers==null?'—':nf.format(r.covers),cv].forEach(v=>row.append(el('td','',v)));
  let cell=el('td'),b=el('button','pas-button',selected===r.name?'Masquer':'Explorer');b.onclick=()=>{selected=selected===r.name?null:r.name;render()};cell.append(b);row.append(cell);tbody.append(row);
 });table.append(tbody);tblwrap.append(table);root.append(tblwrap);
 if(selected){let r=shown.find(x=>x.name===selected);if(r){
  let detail=el('div','pas-detail');detail.append(el('h3','',selected+' · familles de ventes '+year));
  let arr=r.families.filter(f=>family==='Toutes'||group(f[2])===family).sort((a,b)=>b[5]-a[5]);
  let max=Math.max(1,...arr.map(f=>f[5]));arr.forEach(f=>{let line=el('div','pas-bar-line'),name=el('span','',f[3]),track=el('div','pas-bar-track'),fill=el('div','pas-bar-fill'),v=el('strong','',money(f[5]));fill.style.width=Math.max(0,f[5]/max*100)+'%';track.append(fill);line.append(name,track,v);detail.append(line)});
  let future=el('p','pas-muted','Les objectifs et paliers seront des simulations distinctes des ventes réelles. Pour des comparaisons équitables, il faudra intégrer les heures réellement travaillées.');detail.append(future);root.append(detail);
 }}
 let csv=el('button','pas-button','Exporter cette sélection en CSV');csv.onclick=()=>{
  let lines=[['annee','compte_ksd','famille_filtre','ca_ttc','quantite_articles','couverts','ca_par_couvert'],...sorted.map(x=>[year,x.name,family,val(x),x.articles,x.covers??'',x.covers>0?x.ca/x.covers:''])];
  download(lines.map(a=>a.map(v=>String(v).includes(';')?'"'+String(v).replace(/"/g,'""')+'"':v).join(';')).join('\n'),'prism-serveurs-'+year+'.csv','text/csv;charset=utf-8');
 };root.append(csv);
}
const CSS = `
#module-teamperf .module-kicker,#module-teamperf .module-title,#module-teamperf .module-lead,#module-teamperf .future-panel-grid,#module-teamperf .module-placeholder{display:none!important}
.pas-root{max-width:1180px;color:var(--text);font-family:Inter,system-ui,sans-serif}
.pas-title{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px;margin:2px 0 18px}
.pas-title h2{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:30px;letter-spacing:-.01em;margin:0;color:var(--text)}
.pas-pills{display:flex;flex-wrap:wrap;gap:6px;padding:4px;border:1px solid var(--border);border-radius:999px;background:var(--card)}
.pas-pill,.pas-button,.pas-import{font:inherit;font-size:13px;font-weight:500;border:0;border-radius:999px;padding:8px 15px;background:transparent;color:var(--text-2);cursor:pointer;line-height:1.2}
.pas-pill:hover,.pas-button:hover{color:var(--text)}
.pas-pill.is-on{background:var(--so-btn);color:var(--so-on-btn)}
.pas-listhead .pas-pill,.pas-empty .pas-pill,.pas-sdetail .pas-pill,.pas-button,.pas-import{border:1px solid var(--border);background:var(--card)}
.pas-listhead .pas-pill.is-on{background:var(--so-gold-soft);color:var(--so-gold-text);border-color:transparent}
.pas-toolbar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px}
.pas-datenav{display:flex;align-items:center;gap:6px}
.pas-datenav .pas-icon{width:38px;height:38px;padding:0;font-size:18px;border:1px solid var(--border);background:var(--card);color:var(--text)}
.pas-date,.pas-controls select,.pas-controls input[type=search]{font:inherit;font-size:13px;height:38px;padding:0 14px;border:1px solid var(--border);border-radius:999px;background:var(--card);color:var(--text)}
.pas-root .pas-date{color:var(--text)!important;-webkit-text-fill-color:var(--text)!important;background:var(--card)!important;border:1px solid var(--border)!important;font-weight:500}
.pas-root .pas-date::-webkit-datetime-edit,.pas-root .pas-date::-webkit-datetime-edit-fields-wrapper{color:var(--text)}
html[data-theme="dark"] .pas-root .pas-date{color-scheme:dark}
html[data-theme="light"] .pas-root .pas-date{color-scheme:light}
.pas-hero{background:var(--so-hero);color:var(--so-on-hero);border-radius:24px;padding:24px 26px;margin-bottom:22px}
.pas-hero-label{display:block;font-size:13px;color:var(--so-on-hero2)}
.pas-hero-label::first-letter{text-transform:uppercase}
.pas-hero-value{display:block;font-family:Fraunces,Georgia,serif;font-weight:600;font-size:46px;line-height:1.1;margin:6px 0 18px;letter-spacing:-.02em}
.pas-hero-meta{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;border-top:1px solid color-mix(in srgb,var(--so-on-hero) 14%,transparent);padding-top:14px}
.pas-hero-kpi b{display:block;font-family:Fraunces,Georgia,serif;font-weight:600;font-size:19px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pas-hero-kpi small{font-size:12px;color:var(--so-on-hero2)}
.pas-listhead{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0 0 10px}
.pas-listhead h3,.pas-block h4,.pas-detail h3{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:19px;margin:0;color:var(--text)}
.pas-list{display:grid;gap:8px}
.pas-server{background:var(--card);border:1px solid var(--border);border-radius:24px;overflow:hidden}
.pas-server.is-tech{opacity:.7}
.pas-server-row{all:unset;box-sizing:border-box;width:100%;display:grid;grid-template-columns:34px minmax(0,1fr) auto 26px;gap:14px;align-items:center;padding:14px 18px;cursor:pointer}
.pas-server-row:focus-visible{outline:2px solid var(--accent);outline-offset:-2px;border-radius:24px}
.pas-rank{width:30px;height:30px;border-radius:999px;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:600;background:var(--so-panel2);color:var(--text-2)}
.pas-server:first-child .pas-rank{background:var(--so-gold-soft);color:var(--so-gold-text)}
.pas-server-main{display:grid;gap:6px;min-width:0}
.pas-server-name{font-weight:600;font-size:15px;color:var(--text)}
.pas-share{height:6px;border-radius:999px;background:var(--so-panel2);overflow:hidden}
.pas-share-fill{display:block;height:100%;border-radius:999px;background:var(--accent)}
.pas-server-meta{font-size:12px;color:var(--text-2)}
.pas-server-amount{text-align:right}
.pas-server-amount strong{display:block;font-family:Fraunces,Georgia,serif;font-weight:600;font-size:21px;color:var(--text);white-space:nowrap}
.pas-server-amount small{font-size:12px;color:var(--text-2)}
.pas-chevron{font-size:20px;color:var(--text-3);text-align:center}
.pas-sdetail{border-top:1px solid var(--border);padding:16px 18px 18px;background:var(--so-panel2)}
.pas-sdetail-cols{display:grid;grid-template-columns:1fr 1fr;gap:22px}
.pas-block h4{font-size:15px;margin-bottom:10px}
.pas-bar-line{display:grid;grid-template-columns:minmax(90px,150px) 1fr 86px;gap:10px;align-items:center;font-size:12px;margin:7px 0;color:var(--text-2)}
.pas-bar-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pas-bar-track{height:8px;background:var(--border);border-radius:999px;overflow:hidden}
.pas-bar-fill{height:100%;background:var(--accent);border-radius:999px}
.pas-bar-line strong{text-align:right;color:var(--text);font-weight:600}
.pas-toplist{list-style:none;margin:0;padding:0;counter-reset:t}
.pas-toplist li{display:grid;grid-template-columns:minmax(0,1fr) auto 80px;gap:10px;align-items:center;padding:7px 0;border-bottom:1px solid var(--border);font-size:13px}
.pas-toplist li:last-child{border-bottom:0}
.pas-top-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--text)}
.pas-top-name small{display:block;font-size:11px;color:var(--text-3)}
.pas-top-q{color:var(--text-2);font-size:12px}
.pas-toplist strong{text-align:right;font-weight:600}
.pas-empty{background:var(--card);border:1px solid var(--border);border-radius:24px;padding:22px;color:var(--text-2);font-size:14px;display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between}
.pas-empty p{margin:0}
.pas-muted{font-size:12px;color:var(--text-2);margin:0}
.pas-foot{margin-top:14px}
/* Historique annuel */
.pas-help,.pas-controls{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 14px}
.pas-help input[type=file]{position:absolute;left:-9999px}
.pas-import{background:var(--so-btn);color:var(--so-on-btn);border-color:transparent}
.pas-controls input[type=search]{flex:1;min-width:160px}
.pas-toggle{font-size:12px;display:flex;gap:7px;align-items:center;color:var(--text-2)}
.pas-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:14px}
.pas-stat{border:1px solid var(--border);padding:16px 18px;background:var(--card);border-radius:24px;display:flex;flex-direction:column;gap:4px}
.pas-stat strong{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:22px;color:var(--text)}
.pas-stat small{font-size:12px;color:var(--text-2)}
.pas-notice{margin:0 0 14px;padding:12px 16px;background:var(--so-gold-soft);color:var(--so-gold-text);border-radius:18px;font-size:12px;line-height:1.6}
.pas-scroll{overflow:auto;border:1px solid var(--border);border-radius:24px;background:var(--card)}
.pas-table{width:100%;border-collapse:collapse;font-size:13px;color:var(--text)}
.pas-table th{font-weight:500;color:var(--text-2);background:var(--so-panel2)}
.pas-table td,.pas-table th{text-align:left;padding:11px 14px;border-bottom:1px solid var(--border);white-space:nowrap}
.pas-table tr:last-child td{border-bottom:0}
.pas-detail{border:1px solid var(--border);border-radius:24px;margin:14px 0;padding:18px;background:var(--card)}
.pas-detail h3{margin-bottom:10px}
/* Idées à développer, repliées */
.pas-roadmap{margin-top:22px;border:1px solid var(--border);border-radius:24px;background:var(--card);padding:0 18px}
.pas-roadmap>summary{cursor:pointer;list-style:none;padding:15px 0;font-size:14px;font-weight:500;color:var(--text-2)}
.pas-roadmap>summary::-webkit-details-marker{display:none}
.pas-roadmap>summary::after{content:'+';float:right;color:var(--text-3)}
.pas-roadmap[open]>summary::after{content:'−'}
.pas-roadmap .teamperf-roadmap{margin:0 0 16px;border:0;padding:0;background:transparent}
.pas-roadmap .teamperf-roadmap-head{display:none}
.pas-roadmap .teamperf-memo{background:var(--so-panel2);border:0;border-radius:18px}
.pas-roadmap .teamperf-memo-icon{background:var(--so-gold-soft);color:var(--so-gold-text)}
.pas-roadmap .teamperf-memo-top strong{color:var(--text)}
.pas-roadmap .teamperf-memo-top span{color:var(--so-gold-text)}
.pas-roadmap .teamperf-memo p,.pas-roadmap .teamperf-roadmap-foot{color:var(--text-2)}
@media(max-width:820px){.pas-stats{grid-template-columns:repeat(2,1fr)}.pas-sdetail-cols{grid-template-columns:1fr}.pas-hero-meta{grid-template-columns:repeat(2,1fr)}}
@media(max-width:560px){.pas-title h2{font-size:25px}.pas-hero{padding:20px}.pas-hero-value{font-size:36px}.pas-toolbar{flex-direction:column;align-items:stretch}.pas-pills{justify-content:space-between}.pas-datenav{justify-content:space-between}.pas-date{flex:1}.pas-server-row{grid-template-columns:28px minmax(0,1fr) auto;gap:10px;padding:13px 14px}.pas-chevron{display:none}.pas-server-amount strong{font-size:18px}.pas-bar-line{grid-template-columns:90px 1fr 70px}}
`;
function mount(){
 const sec=document.getElementById('module-teamperf');if(!sec)return false;
 const shell=sec.querySelector('.module-shell')||sec;
 const root=el('div','pas-root');root.id='pas-root';shell.prepend(root);
 // Mémos « À développer » : gardés, mais repliés en bas de page.
 const roadmap=shell.querySelector('.teamperf-roadmap');
 if(roadmap){const box=el('details','pas-roadmap');const n=roadmap.querySelectorAll('.teamperf-memo').length;box.append(el('summary','','Idées à développer ('+n+')'));roadmap.replaceWith(box);box.append(roadmap);}
 const css=el('style');css.textContent=CSS;document.head.append(css);
 try{let saved=localStorage.getItem(KEY);if(saved)data=normalize(JSON.parse(saved))}catch(e){}
 const open = () => {
  if (sec.classList.contains('open') && !loaded) {
   loaded = true;
   loadDaily();
  }
 };
 const ob = new MutationObserver(open);
 ob.observe(sec, { attributes: true, attributeFilter: ['class'] });
 render();
 open();
 return true;
}
function start(){if(!mount())setTimeout(start,250)}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
