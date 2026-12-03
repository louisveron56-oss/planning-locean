/* PRISM — Analyse des achats & simulation de négociation.
 * Zéro vente simulée, chiffres issus exclusivement des lignes d'achats importées.
 * Lecture seule, calcul local et chargement progressif des lots historiques.
 * Visuel Sable & Or (prism-purchase-analysis.css) : 3 onglets — Achats, Négocier, Marge au verre.
 * Les calculs sont ceux de la version précédente, à l'identique.
 */
(function(){
'use strict';
const API='/.netlify/functions/purchase-analysis';
const euro=new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'});
const fmt=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:2});
const months=['Jan','Fév','Mar','Avr','Mai','Juin','Juil','Août','Sep','Oct','Nov','Déc'];
const monthsLong=['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
const norm=x=>String(x??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
const num=x=>{if(x===null||x===undefined||String(x).trim()==='')return null;const v=Number(String(x).replace(',','.'));return Number.isFinite(v)?v:null;};
const el=(root,tag,text,cls)=>{const v=document.createElement(tag);if(text!==undefined)v.textContent=String(text);if(cls)v.className=cls;if(root)root.appendChild(v);return v;};
const btn=(root,text,cls,fn)=>{const b=el(root,'button',text,cls);b.type='button';if(fn)b.onclick=fn;return b;};
const money=x=>euro.format(x||0);
const qty=x=>fmt.format(x||0);
const key=p=>[norm(p.supplier),norm(p.reference),norm(p.unit)].join('|');
/* Nom lisible à l'affichage (« BIERE BLONDE FUT 30L » → « Biere blonde fut 30L ») ; l'original reste en info-bulle. */
function tidy(raw){const t=String(raw||'').trim(),l=t.replace(/[^A-Za-zÀ-ÿ]/g,'');if(l.length<3||l.replace(/[^A-ZÀ-Þ]/g,'').length/l.length<=.7)return t;return t.toLowerCase().replace(/(^|\s)([a-zà-ÿ])/,(_,a,b)=>a+b.toUpperCase()).replace(/(\d)l\b/g,'$1L');}
function tidySupplier(raw){const t=String(raw||'').trim(),l=t.replace(/[^A-Za-zÀ-ÿ]/g,'');if(l.length<3||l.replace(/[^A-ZÀ-Þ]/g,'').length/l.length<=.7)return t;return t.toLowerCase().replace(/(^|[\s-])([a-zà-ÿ])/g,(_,a,b)=>a+b.toUpperCase());}

let overlay=null,host=null,summary=null,tableHost=null,detailHost=null,loadingHost=null,lastFocus=null;
let entries=[],index=new Map(),loaded=false,loading=null,ignored={},importedAt='',lineCount=0,progress=0;
let year=2026,basisYear=2025,search='',supplier='',page=0,selection='',discount=0.03,mode='litre',litresPerUnit=null,scenarioType='target',targetPrice=null,salePriceTTC=null,servingCl=25,saleVat=20,servingLoss=0,salePackL=null;
let tab='achats';
/* Sélecteur d'analyse. Les lots historiques sont agrégés au mois :
   les plages libres portent sur des mois complets, sans inventer de totaux journaliers. */
const periodStorageKey='prism-analysis-period-mode-v1';
function readPeriod(){try{const p=localStorage.getItem(periodStorageKey);return ['fiscal','civil','custom'].includes(p)?p:'fiscal';}catch(_){return 'fiscal';}}
function writePeriod(value){try{localStorage.setItem(periodStorageKey,value);}catch(_){}window.dispatchEvent(new CustomEvent('prism-analysis-period-change',{detail:{basis:value}}));}
let periodMode=readPeriod(),customStart='2026-01',customEnd='2026-12';
const rowMonth=x=>String(x.year)+'-'+String(x.month).padStart(2,'0');
const shiftMonth=(m,n)=>(Number(m.slice(0,4))+n)+'-'+m.slice(5,7);
function periodRange(y){
 if(periodMode==='fiscal')return {start:(y-1)+'-10',end:y+'-09'};
 if(periodMode==='custom'){const n=y-year;return {start:shiftMonth(customStart,n),end:shiftMonth(customEnd,n)};}
 return {start:y+'-01',end:y+'-12'};
}
function inPeriod(x,y){const m=rowMonth(x),r=periodRange(y);return m>=r.start&&m<=r.end;}
const periodText=y=>{const r=periodRange(y);return (periodMode==='fiscal'?'Exercice ':periodMode==='civil'?'Année ':'Période ')+y+' · '+r.start+' → '+r.end;};
function periodMonths(y){const r=periodRange(y),a=[];let [yy,mm]=r.start.split('-').map(Number);for(let i=0;i<120;i++){const m=yy+'-'+String(mm).padStart(2,'0');if(m>r.end)break;a.push(m);if(++mm===13){mm=1;yy++;}}return a;}
function availableYears(){return [...new Set(entries.flatMap(x=>[x.year,x.year+1]))].filter(y=>entries.some(x=>inPeriod(x,y))).sort((a,b)=>b-a);}


function pane(){
 if(overlay)return;
 lastFocus=document.activeElement;
 overlay=el(document.body,'div',undefined,'ng-overlay');
 overlay.addEventListener('click',e=>{if(e.target===overlay)close();});
 overlay.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
 host=el(overlay,'section',undefined,'ng-panel');
 host.setAttribute('role','dialog');host.setAttribute('aria-modal','true');host.setAttribute('aria-label','Analyse des achats et négociation');
 const top=el(host,'header',undefined,'ng-top');
 el(top,'h2','Achats & négociation','ng-title');
 btn(top,'Inflation fournisseurs','ng-close',inflationOpen);
 btn(top,'Simulation tarifaire','ng-close',tariffOpen);
 const closeBtn=btn(top,'Fermer','ng-close',close);closeBtn.setAttribute('aria-label','Fermer l’analyse des achats');
 loadingHost=el(host,'div',undefined,'ng-status');
 summary=el(host,'div',undefined,'ng-summary');tableHost=el(host,'div',undefined,'ng-body');
 document.documentElement.classList.add('ng-open');
 closeBtn.focus();
 if(loaded)render();else{drawLoading();fetchAll();}
}
function close(){inflationClose();tariffClose();overlay?.remove();overlay=null;host=null;summary=null;tableHost=null;detailHost=null;loadingHost=null;document.documentElement.classList.remove('ng-open');try{lastFocus?.focus?.();}catch(_){}}
function drawLoading(){
 if(!loadingHost)return;loadingHost.replaceChildren();
 const box=el(loadingHost,'div',undefined,'ng-loading');
 el(box,'span',progress?'Lecture des factures : '+progress+' %':'Lecture des historiques d’achats…');
 const bar=el(box,'div',undefined,'ng-progress');const fill=el(bar,'div');fill.style.width=Math.max(4,progress)+'%';
}
async function api(query){
 const user=window.netlifyIdentity?.currentUser?.();
 if(!user)throw Error('Connecte-toi à PRISM pour consulter les factures.');
 const result=await fetch(API+'?'+query,{headers:{Authorization:'Bearer '+await user.jwt()},cache:'no-store'});
 const data=await result.json();
 if(!result.ok)throw Error(data.error||'Analyse indisponible');return data;
}
async function fetchAll(){
 if(loading)return loading;
 loading=(async()=>{
  progress=0;drawLoading();
  const manifest=await api('mode=manifest');
  if(!manifest.ready){lineCount=0;entries=[];loaded=true;render();return;}
  lineCount=manifest.rowCount||0;importedAt=manifest.importedAt||'';
  const data=new Map(),loss={invalidDate:0,invalidQuantity:0,invalidPrice:0,missingBatch:0};
  const pages=manifest.totalBatches||0;
  for(let offset=0;offset<pages;offset+=36){
   const pagesRead=await Promise.all(Array.from({length:Math.min(3,Math.ceil((pages-offset)/12))},(_,j)=>api('offset='+(offset+j*12)+'&limit=12')));
   for(const result of pagesRead){
   for(const part of result.entries||[]){
    const id=part.key,old=data.get(id);
    if(!old)data.set(id,{...part});
    else{
     old.quantity+=part.quantity;old.amountHT+=part.amountHT;old.lines+=part.lines;old.flagged+=part.flagged;old.dutyMissing+=part.dutyMissing;
     for(const s of part.sourceNames||[])if(!old.sourceNames.includes(s))old.sourceNames.push(s);
    }
   }
   for(const k of Object.keys(loss))loss[k]+=result.ignored?.[k]||0;
   }
   progress=pages?Math.round(Math.min(offset+36,pages)/pages*100):100;drawLoading();
  }
  entries=[...data.values()];ignored=loss;index=new Map();
  for(const a of entries){
   const id=key(a),values=index.get(id)||[];
   values.push(a);index.set(id,values);
  }
  const years=availableYears();
  if(years.length&&!years.includes(year))year=years[0];
  if(years.length)basisYear=years.includes(year-1)?year-1:year;
  loaded=true;render();
 })().catch(err=>{if(loadingHost){loadingHost.replaceChildren();el(loadingHost,'p','Analyse indisponible : '+err.message,'ng-alert');}});
 await loading;loading=null;
}
const yearList=()=>availableYears();
function productsFor(yr){
 const grouped=new Map();
 for(const part of entries){
  if(!inPeriod(part,yr))continue;
  const id=key(part);
  let p=grouped.get(id);
  if(!p){p={...part,quantity:0,amountHT:0,lines:0,flagged:0,dutyMissing:0,months:periodMonths(yr).map(()=>({qty:0,amount:0}))};grouped.set(id,p);}
  p.quantity+=part.quantity;p.amountHT+=part.amountHT;p.lines+=part.lines;p.flagged+=part.flagged;p.dutyMissing+=part.dutyMissing;
  const offset=periodMonths(yr).indexOf(rowMonth(part));const m=p.months[offset];if(m){m.qty+=part.quantity;m.amount+=part.amountHT;}
 }
 return [...grouped.values()].sort((a,b)=>b.amountHT-a.amountHT);
}
function render(){
 if(!overlay||!loaded)return;
 loadingHost.replaceChildren();
 if(!entries.length){el(loadingHost,'p','Aucune ligne exploitable : importe d’abord un historique de factures datées avec quantités et prix HT.','ng-empty');summary.replaceChildren();tableHost.replaceChildren();return;}
 summary.replaceChildren();tableHost.replaceChildren();
 const filters=el(summary,'div',undefined,'ng-filters');
 const searchBox=el(filters,'label',undefined,'ng-search');
 const q=el(searchBox,'input');q.type='search';q.placeholder='Produit, code ou fournisseur…';q.value=search;q.setAttribute('aria-label','Rechercher un produit acheté');
 q.oninput=()=>{search=q.value;page=0;drawContent();};
 const periodControls=el(filters,'div',undefined,'ng-seg');
 periodControls.setAttribute('role','group');periodControls.setAttribute('aria-label','Type de période des achats');
 [['fiscal','Fiscale'],['civil','Civile'],['custom','Personnalisée']].forEach(([v,t])=>{const b=btn(periodControls,t,'ng-seg-btn',()=>{periodMode=v;writePeriod(v);const opts=availableYears();if(opts.length&&!opts.includes(year))year=opts[0];basisYear=year-1;page=0;selection='';render();});b.setAttribute('aria-pressed',String(v===periodMode));});
 if(periodMode==='custom'){
  const rangeBox=el(filters,'div',undefined,'ng-seg');
  [['Début',customStart,true],['Fin',customEnd,false]].forEach(([label,value,isStart])=>{const l=el(rangeBox,'label',label+' · ','ng-muted');const input=el(l,'input');input.type='month';input.value=value;input.setAttribute('aria-label',label+' de la période personnalisée');input.style.cssText='width:135px;max-width:100%;font:inherit;padding:6px;border:1px solid #ccd3dc;border-radius:6px;';input.onchange=()=>{const next=input.value;if(!/^\d{4}-\d{2}$/.test(next))return;const a=isStart?next:customStart,b=isStart?customEnd:next;if(a>b){input.setCustomValidity('La fin doit être postérieure au début');input.reportValidity();return;}if((Number(b.slice(0,4))-Number(a.slice(0,4)))*12+Number(b.slice(5,7))-Number(a.slice(5,7))>35){input.setCustomValidity('Maximum 36 mois');input.reportValidity();return;}input.setCustomValidity('');if(isStart)customStart=next;else customEnd=next;const ys=availableYears();if(ys.length&&!ys.includes(year))year=ys[0];basisYear=year-1;render();};});
 }
 const years=yearList(),yearGroup=el(filters,'div',undefined,'ng-seg');yearGroup.setAttribute('role','group');yearGroup.setAttribute('aria-label','Année des achats');
 (periodMode==='custom'?[year]:years.slice(0,4)).forEach(y=>{const b=btn(yearGroup,String(y),'ng-seg-btn',()=>{year=y;basisYear=years.includes(year-1)?year-1:year;page=0;selection='';render();});b.setAttribute('aria-pressed',String(y===year));});
 const suppliers=[...new Set(entries.map(e=>e.supplier))].sort((a,b)=>a.localeCompare(b,'fr'));
 const select=el(filters,'select',undefined,'ng-select');select.setAttribute('aria-label','Fournisseur');
 let all=el(select,'option','Tous les fournisseurs');all.value='';
 suppliers.forEach(s=>{const o=el(select,'option',tidySupplier(s));o.value=s;});select.value=supplier;select.onchange=()=>{supplier=select.value;page=0;drawContent();};
 const metrics=el(summary,'div',undefined,'ng-kpis');metrics.id='paMetrics';
 const layout=el(tableHost,'div',undefined,'ng-layout');
 const left=el(layout,'section',undefined,'ng-list-card');left.setAttribute('aria-label','Produits achetés');
 const head=el(left,'div',undefined,'ng-list-head');el(head,'span','Produit');el(head,'span','Achats HT');
 const results=el(left,'div',undefined,'ng-list');results.id='paResults';
 const pager=el(left,'div',undefined,'ng-pagination');pager.id='paPager';
 detailHost=el(layout,'section',undefined,'ng-detail');
 const foot=el(tableHost,'details',undefined,'ng-method');
 el(foot,'summary','Comment ces chiffres sont calculés');
 el(foot,'p','Achats positifs uniquement. Montant = quantité facturée × prix unitaire HT importé. Les avoirs, remises de pied de facture, conditionnements inconnus et factures manquantes peuvent modifier le total réel.');
 el(foot,'p','Ventes KSD non connectées : les volumes affichés sont des volumes achetés, jamais des ventes.');
 el(foot,'p','Historique importé : '+lineCount.toLocaleString('fr-FR')+' lignes · '+index.size.toLocaleString('fr-FR')+' références / conditionnements'+(importedAt?' · import du '+new Date(importedAt).toLocaleDateString('fr-FR'):'')+'.');
 drawContent();
}
function drawContent(){
 if(!overlay||!loaded)return;
 const f=productsFor(year).filter(p=>(!supplier||p.supplier===supplier)&&(!search||norm([p.description,p.supplier,p.reference,p.unit,...(p.sourceNames||[])].join(' ')).includes(norm(search))));
 const amount=f.reduce((n,p)=>n+p.amountHT,0),lines=f.reduce((n,p)=>n+p.lines,0),flaggedRefs=f.filter(p=>p.flagged).length;
 const met=document.getElementById('paMetrics');if(met){met.replaceChildren();
  const hero=el(met,'div',undefined,'ng-kpi ng-kpi-hero');el(hero,'span','Achats HT · '+periodText(year)+(supplier?' · '+tidySupplier(supplier):''),'ng-kpi-label');el(hero,'strong',money(amount),'ng-kpi-value');
  const a=el(met,'div',undefined,'ng-kpi');el(a,'span','Références achetées','ng-kpi-label');el(a,'strong',qty(f.length),'ng-kpi-value');
  const b=el(met,'div',undefined,'ng-kpi');el(b,'span','Lignes de factures','ng-kpi-label');el(b,'strong',qty(lines),'ng-kpi-value');
  const c=el(met,'div',undefined,'ng-kpi');el(c,'span','Références à vérifier','ng-kpi-label');el(c,'strong',qty(flaggedRefs),'ng-kpi-value'+(flaggedRefs?' ng-down':''));
 }
 const list=document.getElementById('paResults'),pager=document.getElementById('paPager');
 if(!list||!pager)return;list.replaceChildren();pager.replaceChildren();
 if(!f.length){el(list,'p','Aucun produit pour ces filtres.','ng-empty');detailHost.replaceChildren();return;}
 if(!selection||!f.some(p=>key(p)===selection))selection=key(f[0]);
 const max=f[0]?.amountHT||1;
 f.slice(page*50,(page+1)*50).forEach(p=>{
  const active=key(p)===selection;
  const row=btn(list,undefined,'ng-row'+(active?' is-active':''),()=>{selection=key(p);litresPerUnit=null;targetPrice=null;salePriceTTC=null;salePackL=null;servingCl=/vin|bouteille/i.test(p.description+' '+p.unit)?12.5:25;drawContent();detailHost.scrollTop=0;});
  if(active)row.setAttribute('aria-current','true');
  row.title=p.description;
  const t=el(row,'span',undefined,'ng-row-text');
  const name=el(t,'span',tidy(p.description),'ng-row-name');
  if(p.flagged)el(name,'span',p.flagged+' à vérifier','ng-pill ng-pill-warn');
  el(t,'span',tidySupplier(p.supplier)+' · '+qty(p.quantity)+' '+p.unit,'ng-row-sub');
  const v=el(row,'span',undefined,'ng-row-value');el(v,'span',money(p.amountHT),'ng-row-amount');
  const bar=el(v,'span',undefined,'ng-row-bar');el(bar,'span').style.width=Math.max(2,p.amountHT/max*100)+'%';
 });
 if(f.length>50){
  const prev=btn(pager,'←','ng-icon-btn',()=>{page--;drawContent();list.scrollTop=0;});prev.disabled=page===0;prev.setAttribute('aria-label','Page précédente');
  el(pager,'span',(page+1)+' / '+Math.ceil(f.length/50),'ng-muted');
  const next=btn(pager,'→','ng-icon-btn',()=>{page++;drawContent();list.scrollTop=0;});next.disabled=(page+1)*50>=f.length;next.setAttribute('aria-label','Page suivante');
 }
 const p=f.find(x=>key(x)===selection)||f[0];drawDetail(p);
}

/* ---------- Calculs (identiques à la version précédente) ---------- */
function directLitres(p){return p.unit==='L'?1:p.unit==='cl'?0.01:p.unit==='ml'?0.001:null;}
function negotiation(p){
 const records=(index.get(selection)||[]).filter(x=>inPeriod(x,basisYear));
 const q=records.reduce((n,x)=>n+x.quantity,0);
 const monthsKnown=new Set(records.map(x=>x.month)).size;
 const direct=directLitres(p);
 const liters=mode==='litre'?(direct===null?litresPerUnit:direct):null;
 const validUnit=mode==='unite'||(liters!==null&&liters>0);
 const volume=mode==='unite'?q:validUnit?q*liters:0;
 const totalHT=records.reduce((n,x)=>n+x.amountHT,0);
 const avgPrice=volume>0?totalHT/volume:null;
 const validTarget=scenarioType==='discount'||(targetPrice!==null&&targetPrice>=0);
 const valid=validUnit&&volume>0&&avgPrice!==null&&validTarget;
 const newPrice=scenarioType==='target'?targetPrice:avgPrice-discount;
 const gain=valid?totalHT-volume*newPrice:null;
 const negative=valid&&newPrice<0;
 const flagged=records.reduce((n,x)=>n+x.flagged,0),missing=records.reduce((n,x)=>n+x.dutyMissing,0);
 return {records,q,monthsKnown,direct,liters,validUnit,volume,totalHT,avgPrice,validTarget,valid,newPrice,gain,negative,flagged,missing,unitLabel:mode==='litre'?'litre':p.unit};
}
function glassMargin(p,n){
 const directPack=directLitres(p);
 const pack=directPack!==null?directPack:(salePackL!==null?salePackL:litresPerUnit),sz=servingCl,saleTTC=salePriceTTC,loss=servingLoss;
 const ok=n.valid&&!n.negative&&pack!==null&&pack>0&&sz!==null&&sz>0&&saleTTC!==null&&saleTTC>=0&&loss!==null&&loss>=0&&loss<100;
 if(!ok)return {ok:false,pack};
 const oldPerLiter=mode==='litre'?n.avgPrice:n.avgPrice/pack;
 const newPerLiter=mode==='litre'?n.newPrice:n.newPrice/pack;
 const consumedLiters=(sz/100)/(1-loss/100),oldCost=oldPerLiter*consumedLiters,newCost=newPerLiter*consumedLiters;
 const saleHT=saleTTC/(1+saleVat/100),oldMargin=saleHT-oldCost,newMargin=saleHT-newCost,delta=oldCost-newCost;
 const yieldGlasses=pack*(1-loss/100)/(sz/100);
 return {ok:true,pack,saleHT,oldCost,newCost,oldMargin,newMargin,delta,yieldGlasses,rate:saleHT>0?newMargin/saleHT*100:null,oldRate:saleHT>0?oldMargin/saleHT*100:null};
}

/* ---------- Fiche produit ---------- */
function drawDetail(p){
 detailHost.replaceChildren();
 const head=el(detailHost,'div',undefined,'ng-detail-head');
 el(head,'h3',tidy(p.description),'ng-detail-title').title=p.description;
 el(head,'p',tidySupplier(p.supplier)+' · réf. '+p.reference+' · prix par '+p.unit,'ng-muted');
 const tabs=el(detailHost,'div',undefined,'ng-tabs');tabs.setAttribute('role','tablist');
 [['achats','Achats'],['negocier','Négocier'],['marge','Marge au verre']].forEach(([id,label],i)=>{
  const b=btn(tabs,undefined,'ng-tab',()=>{tab=id;drawDetail(p);});
  el(b,'span',String(i+1),'ng-tab-num');el(b,'span',label);
  b.setAttribute('role','tab');b.setAttribute('aria-selected',String(tab===id));
 });
 const body=el(detailHost,'div',undefined,'ng-tab-body');
 if(tab==='achats')drawPurchases(body,p);
 else if(tab==='negocier')drawNegotiation(body,p);
 else drawGlass(body,p);
}
function drawPurchases(body,p){
 const hero=el(body,'div',undefined,'ng-hero');
 el(hero,'span','Achats · '+periodText(year),'ng-hero-label');
 el(hero,'strong',money(p.amountHT)+' HT','ng-hero-value');
 const facts=el(hero,'div',undefined,'ng-hero-facts');
 [[qty(p.quantity)+' '+p.unit,'achetés'],[money(p.amountHT/p.quantity),'prix moyen / '+p.unit],[String(p.lines),'lignes de factures']].forEach(([v,l])=>{const f=el(facts,'span');el(f,'b',v);el(f,'span',' '+l);});
 const prior=(index.get(selection)||[]).filter(x=>inPeriod(x,year-1));
 if(prior.length){
  const pq=prior.reduce((n,x)=>n+x.quantity,0),pa=prior.reduce((n,x)=>n+x.amountHT,0);
  const n1=el(body,'div',undefined,'ng-n1');
  el(n1,'span',(year-1)+' (N-1)','ng-muted');
  el(n1,'strong',qty(pq)+' '+p.unit+' · '+money(pa)+' HT');
  el(n1,'span','Comparaison brute : périodes et factures pas forcément complètes.','ng-muted');
 }
 if(p.flagged||p.dutyMissing||p.unitAssumed)el(body,'p','Chiffres indicatifs : '+p.flagged+' ligne(s) avec alerte'+(p.dutyMissing?', '+p.dutyMissing+' sans prix avec droits':'')+(p.unitAssumed?', unité supposée':'')+'. Vérifier conditionnements et factures avant de négocier.','ng-alert');
 const chartCard=el(body,'div',undefined,'ng-card');
 el(chartCard,'p','Quantités achetées par mois · '+periodText(year),'ng-card-title');
 const bars=el(chartCard,'div',undefined,'ng-chart'),max=Math.max(...p.months.map(x=>x.qty),1);
 bars.setAttribute('role','img');bars.setAttribute('aria-label','Quantités achetées par mois · '+periodText(year));
 p.months.forEach((m,i)=>{
  const c=el(bars,'div',undefined,'ng-column');
  el(c,'span',m.qty?qty(m.qty):'','ng-data');
  const bar=el(c,'div',undefined,'ng-bar'+(m.qty?'':' is-empty'));bar.style.height=(m.qty?Math.max(4,m.qty/max*100):2)+'%';
  bar.title=periodMonths(year)[i]+' : '+qty(m.qty)+' '+p.unit+' · '+money(m.amount)+' HT';
  el(c,'span',periodMonths(year)[i].slice(5,7)+'/'+periodMonths(year)[i].slice(2,4),'ng-month');
 });
 const more=el(chartCard,'details',undefined,'ng-months');el(more,'summary','Voir le détail par mois');
 const mt=el(more,'table',undefined,'ng-table'),mh=el(el(mt,'thead'),'tr');['Mois','Quantité','Montant HT'].forEach(t=>el(mh,'th',t));
 const mtBody=el(mt,'tbody');
 p.months.forEach((m,i)=>{if(!m.qty&&!m.amount)return;const row=el(mtBody,'tr');el(row,'td',periodMonths(year)[i]);el(row,'td',qty(m.qty)+' '+p.unit,'num');el(row,'td',money(m.amount),'num');});
 const go=btn(body,'Simuler une négociation sur ce produit →','ng-primary',()=>{tab='negocier';drawDetail(p);});
 go.setAttribute('aria-label','Passer à l’onglet Négocier');
}
function field(root,label,hint){const f=el(root,'label',undefined,'ng-field');el(f,'span',label,'ng-field-label');const box=el(f,'span',undefined,'ng-input');if(hint)el(f,'span',hint,'ng-field-hint');return box;}
function numberInput(box,value,step,placeholder,suffix,onInput){
 const i=el(box,'input');i.type='text';i.inputMode='decimal';i.value=value===null||value===undefined?'':String(value).replace('.',',');if(placeholder)i.placeholder=placeholder;i.dataset.step=step;
 i.oninput=()=>onInput(num(i.value));
 if(suffix)el(box,'span',suffix,'ng-suffix');
 return i;
}
function seg(root,label,options,value,onPick){
 const f=el(root,'div',undefined,'ng-field');el(f,'span',label,'ng-field-label');
 const g=el(f,'div',undefined,'ng-seg');g.setAttribute('role','group');g.setAttribute('aria-label',label);
 options.forEach(([v,t])=>{const b=btn(g,t,'ng-seg-btn',()=>onPick(v));b.setAttribute('aria-pressed',String(v===value));});
 return f;
}
function drawNegotiation(body,p){
 const form=el(body,'div',undefined,'ng-form');
 const yrs=yearList().filter(y=>(index.get(selection)||[]).some(x=>inPeriod(x,y)));if(!yrs.includes(basisYear))basisYear=yrs.includes(year-1)?year-1:year;
 seg(form,'Volumes de référence',yrs.slice(0,4).map(y=>[y,String(y)]),basisYear,v=>{basisYear=v;drawDetail(p);});
 seg(form,'Je simule',[['target','Un nouveau prix'],['discount','Une baisse']],scenarioType,v=>{scenarioType=v;drawDetail(p);});
 if(p.unit!=='L')seg(form,'Négocier le prix',[['litre','au litre'],['unite','par '+p.unit]],mode,v=>{mode=v;drawDetail(p);});
 const unitTxt='€ HT '+(mode==='litre'?'le litre':'par '+p.unit);
 if(scenarioType==='discount')numberInput(field(form,'Baisse obtenue'),discount,'0.01','0,05',unitTxt,v=>{discount=v!==null&&v>=0?v:0;update();});
 else numberInput(field(form,'Prix proposé par le fournisseur'),targetPrice,'0.0001','Prix négocié',unitTxt,v=>{targetPrice=v;update();});
 const direct=directLitres(p);
 if(mode==='litre'){
  const box=field(form,'Litres par '+p.unit,direct!==null?'Conversion automatique':'Ex. : 20 pour un fût de 20 L, 0,75 pour une bouteille');
  const i=numberInput(box,direct!==null?direct:litresPerUnit,'0.01','—','litres',v=>{litresPerUnit=v;update();});
  if(direct!==null){i.readOnly=true;box.classList.add('is-readonly');}
 }
 const result=el(body,'div',undefined,'ng-hero ng-result');
 const rLabel=el(result,'span','','ng-hero-label'),rValue=el(result,'strong','—','ng-hero-value'),rSub=el(result,'span','','ng-hero-sub');
 const compare=el(body,'div',undefined,'ng-compare');
 const note=el(body,'p','','ng-alert');
 const method=el(body,'details',undefined,'ng-method');el(method,'summary','Hypothèses de la simulation');const caveat=el(method,'p');
 function update(){
  const n=negotiation(p);
  rLabel.textContent='Économie sur les achats · '+periodText(basisYear);
  compare.replaceChildren();note.hidden=true;result.dataset.tone='';
  if(!n.validUnit){rValue.textContent='—';rSub.textContent='Indique le nombre de litres par '+p.unit+' pour négocier au litre.';}
  else if(!n.volume){rValue.textContent='—';rSub.textContent='Aucune quantité exploitable sur '+basisYear+'.';}
  else if(!n.validTarget){rValue.textContent='—';rSub.textContent='Prix moyen payé : '+money(n.avgPrice)+' HT '+(mode==='litre'?'le litre':'par '+p.unit)+'. Saisis le prix proposé pour voir le gain.';}
  else if(n.negative){rValue.textContent='—';rSub.textContent='';note.hidden=false;note.textContent='La baisse dépasse le prix moyen payé : un prix négatif est impossible.';}
  else{
   const up=n.gain>=0;result.dataset.tone=up?'up':'down';
   rValue.textContent=(up?'▲ ':'▼ ')+(up?'':'−')+money(Math.abs(n.gain))+' HT';
   rSub.textContent=(up?'d’économie':'de surcoût')+' · '+fmt.format(n.totalHT?Math.abs(n.gain)/n.totalHT*100:0)+' % du coût d’achat · à volumes '+basisYear+' identiques';
   const col=(title,price,total,cls)=>{const c=el(compare,'div',undefined,'ng-compare-col '+cls);el(c,'span',title,'ng-muted');el(c,'strong',money(price),'ng-compare-price');el(c,'span','HT '+(mode==='litre'?'le litre':'par '+p.unit),'ng-muted');el(c,'span',money(total)+' HT sur '+qty(n.volume)+' '+(mode==='litre'?'litres':p.unit),'ng-compare-total');};
   col('Aujourd’hui (prix moyen payé)',n.avgPrice,n.totalHT,'');
   el(compare,'span','→','ng-arrow').setAttribute('aria-hidden','true');
   col('Après négociation',n.newPrice,n.volume*n.newPrice,'is-new');
  }
  caveat.textContent='Simulation non enregistrée, le tarif réel ne change pas. '+n.monthsKnown+' mois avec achats en '+periodText(basisYear)+'. '+(n.flagged?n.flagged+' ligne(s) incertaine(s). ':'')+(n.missing?'Prix avec droits manquant sur '+n.missing+' ligne(s). ':'')+'Gain théorique à quantités achetées et prix de vente constants : ce n’est ni un gain de chiffre d’affaires, ni une prévision de ventes. Factures manquantes, avoirs et conditionnements non rapprochés exclus.';
 }
 update();
 btn(body,'Voir l’effet sur la marge au verre →','ng-ghost',()=>{tab='marge';drawDetail(p);});
}
function drawGlass(body,p){
 const n=negotiation(p);
 if(!(n.valid&&!n.negative)){
  const box=el(body,'div',undefined,'ng-card ng-empty-card');
  el(box,'p','Renseigne d’abord le prix négocié dans l’onglet « Négocier ».','ng-card-title');
  el(box,'p','La marge au verre compare le coût matière actuel et le coût négocié pour un verre servi.','ng-muted');
  btn(box,'Aller à Négocier','ng-primary',()=>{tab='negocier';drawDetail(p);});
  return;
 }
 el(body,'p','Repères : une bouteille de 75 cl = 6 verres de 12,5 cl ; un litre de bière = 4 demis de 25 cl.','ng-muted');
 const form=el(body,'div',undefined,'ng-form');
 const directPack=directLitres(p);
 const packBox=field(form,'Litres par '+p.unit,directPack!==null?'Conversion automatique':'Vin : 0,75 · fût : 30 · litre : 1');
 const packI=numberInput(packBox,directPack!==null?directPack:(salePackL!==null?salePackL:litresPerUnit),'0.01','—','litres',v=>{salePackL=v;update();});
 if(directPack!==null){packI.readOnly=true;packBox.classList.add('is-readonly');}
 numberInput(field(form,'Verre servi'),servingCl,'0.5','25','cl',v=>{servingCl=v;update();});
 numberInput(field(form,'Prix du verre à la carte'),salePriceTTC,'0.01','Prix carte','€ TTC',v=>{salePriceTTC=v;update();});
 const vat=el(form,'label',undefined,'ng-field');el(vat,'span','TVA de vente','ng-field-label');
 const vs=el(el(vat,'span',undefined,'ng-input'),'select');[['20','20 % · alcool'],['10','10 %'],['5.5','5,5 %']].forEach(([v,t])=>{const o=el(vs,'option',t);o.value=v;});vs.value=String(saleVat);vs.onchange=()=>{saleVat=Number(vs.value);update();};
 numberInput(field(form,'Pertes (mousse, fonds)'),servingLoss,'1','0','%',v=>{servingLoss=v;update();});
 const result=el(body,'div',undefined,'ng-hero ng-result');
 const rLabel=el(result,'span','Gain par verre servi','ng-hero-label'),rValue=el(result,'strong','—','ng-hero-value'),rSub=el(result,'span','','ng-hero-sub');
 const table=el(body,'div',undefined,'ng-glass');
 const hint=el(body,'p','','ng-muted');
 function update(){
  const g=glassMargin(p,negotiation(p));
  table.replaceChildren();result.dataset.tone='';
  if(!g.ok){rValue.textContent='—';rSub.textContent=!g.pack?'Renseigne les litres par '+p.unit+'.':'Complète le prix du verre, sa taille et les pertes (moins de 100 %).';hint.textContent='';return;}
  const up=g.delta>=0;result.dataset.tone=up?'up':'down';
  rValue.textContent=(up?'▲ ':'▼ ')+(up?'+':'−')+money(Math.abs(g.delta));
  rSub.textContent='Prix du verre : '+money(g.saleHT)+' HT · '+qty(g.yieldGlasses)+' verres par '+p.unit;
  const head=el(table,'div',undefined,'ng-glass-row ng-glass-head');el(head,'span','');el(head,'span','Aujourd’hui');el(head,'span','Après négociation');
  const row=(label,a,b,strong)=>{const r=el(table,'div',undefined,'ng-glass-row'+(strong?' is-strong':''));el(r,'span',label);el(r,'span',a);el(r,'span',b,'is-new');};
  row('Coût matière du verre',money(g.oldCost),money(g.newCost));
  row('Marge brute du verre',money(g.oldMargin),money(g.newMargin),true);
  row('Taux de marge brute',g.oldRate===null?'—':fmt.format(g.oldRate)+' %',g.rate===null?'—':fmt.format(g.rate)+' %');
  hint.textContent='Prix TTC saisi, TVA '+saleVat+' %, pertes '+servingLoss+' %. Hors personnel, frais fixes et autres consommables. Volumes vendus non connus : les achats ne sont pas des ventes.';
 }
 update();
}

let tariffProjection=null;

/* Inflation fournisseurs — scénario local par période et référence facturée. */
let inflationPanel=null, inflationDrafts=new Map(), inflationQuery='', inflationSupplier='', inflationOnly=false, inflationSort='budget', inflationPage=0;
let inflationYear=null, inflationBasis=null, inflationRange=null;
const inflationKey=p=>inflationBasis+'|'+inflationRange.start+'|'+inflationRange.end+'|'+key(p);
function inflationCalc(q,old,announced,negotiated){
 const final=negotiated===null?announced:negotiated;
 return {gross:q*(announced-old),saving:q*(announced-final),net:q*(final-old),final};
}
function inflationClose(){inflationPanel?.remove();inflationPanel=null;}
async function inflationOpen(){
 if(inflationPanel||!host)return;
 const panel=inflationPanel=el(host,'div');host.style.position='relative';panel.style.cssText='position:absolute;inset:0;z-index:5;background:var(--so-bg);padding:24px;overflow:auto;border-radius:inherit';
 const top=el(panel,'div',undefined,'ng-top');el(top,'h2','Inflation fournisseurs','ng-title');btn(top,'Retour aux achats','ng-close',inflationClose);
 const root=el(panel,'div');el(root,'p','Chargement des factures…','ng-muted');
 if(!loaded)await fetchAll();
 if(panel!==inflationPanel)return;
 if(!loaded){root.replaceChildren();el(root,'p','Historique indisponible.','ng-alert');btn(root,'Réessayer','ng-close',()=>{inflationClose();inflationOpen();});return;}
 inflationDraw(root);
}
function inflationDraw(root){
 root.replaceChildren();
 const years=availableYears();
 if(!years.length){el(root,'p','Aucun historique exploitable.','ng-alert');return;}
 if(inflationBasis!==periodMode||!years.includes(inflationYear)){inflationYear=years.includes(2025)?2025:years[0];inflationBasis=periodMode;}
 inflationRange=periodRange(inflationYear);
 const items=productsFor(inflationYear).filter(p=>p.quantity>0&&p.amountHT>=0);
 const monthsPresent=new Set(entries.filter(x=>inPeriod(x,inflationYear)).map(rowMonth)).size;
 el(root,'p','Base : '+periodText(inflationYear)+' · '+monthsPresent+'/'+periodMonths(inflationYear).length+' mois avec factures. Quantités historiques non annualisées.','ng-muted');
 el(root,'p','Saisis le nouveau tarif annoncé puis, si besoin, le tarif obtenu après négociation. Les deux sont comparés au prix moyen HT facturé de référence, modifiable. Aucun prix réel ne change.','ng-muted');
 el(root,'p','Attention : les quantités positives incluent éventuellement des unités gratuites. Vérifie le volume facturé exposé à la hausse, les avoirs, droits, conditionnements et accords commerciaux.','ng-alert');
 const controls=el(root,'div',undefined,'ng-filters');
 function select(opts,val,cb,label){const x=el(controls,'select',undefined,'ng-select');x.setAttribute('aria-label',label);for(const [v,t] of opts){const o=el(x,'option',t);o.value=v;}x.value=val;x.onchange=()=>cb(x.value);}
 select([['fiscal','Exercice comptable'],['civil','Année civile'],['custom','Période personnalisée (achats)']],periodMode,v=>{periodMode=v;writePeriod(v);inflationPage=0;inflationDraw(root);},'Type de période');
 select(years.map(y=>[String(y),String(y)]),String(inflationYear),v=>{inflationYear=Number(v);inflationPage=0;inflationDraw(root);},'Année de référence');
 const suppliers=[...new Set(items.map(p=>p.supplier))].sort((a,b)=>a.localeCompare(b,'fr'));
 select([['','Tous fournisseurs'],...suppliers.map(v=>[v,tidySupplier(v)])],inflationSupplier,v=>{inflationSupplier=v;inflationPage=0;renderList();},'Fournisseur');
 const sb=el(controls,'label',undefined,'ng-search'),q=el(sb,'input');q.type='search';q.placeholder='Produit, référence…';q.value=inflationQuery;q.oninput=()=>{inflationQuery=q.value;inflationPage=0;renderList();};
 select([['budget','Budget historique'],['impact','Surcoût net décroissant'],['gross','Hausse annoncée décroissante']],inflationSort,v=>{inflationSort=v;inflationPage=0;renderList();},'Tri');
 const only=el(controls,'label',' Modifiés uniquement ');const check=el(only,'input');check.type='checkbox';check.checked=inflationOnly;check.onchange=()=>{inflationOnly=check.checked;inflationPage=0;renderList();};
 const actions=el(root,'div',undefined,'ng-filters'),totals=el(root,'div',undefined,'ng-kpis'),projection=el(root,'div'),list=el(root,'div');list.style.overflowX='auto';
 const get=p=>inflationDrafts.get(inflationKey(p))||{q:p.quantity,old:p.amountHT/p.quantity,announced:null,negotiated:null};
 const set=(p,k,v)=>inflationDrafts.set(inflationKey(p),{...get(p),[k]:v});
 const result=p=>{const d=get(p);return [d.q,d.old,d.announced].every(v=>Number.isFinite(v)&&v>=0)?inflationCalc(d.q,d.old,d.announced,d.negotiated):null;};
 const changed=p=>inflationDrafts.has(inflationKey(p));
 function totalsCalc(){let gross=0,saving=0,net=0,count=0,invalid=0,budget=0;
  for(const p of items.filter(changed)){const x=result(p);if(!x){invalid++;continue;}const d=get(p);gross+=x.gross;saving+=x.saving;net+=x.net;budget+=d.q*d.old;count++;}
  return {gross,saving,net,count,invalid,budget};
 }
 function summary(){
  const t=totalsCalc();totals.replaceChildren();
  for(const [label,value] of [['Références simulées',String(t.count)+(t.invalid?' · '+t.invalid+' incomplète(s)':'')],['Surcoût annoncé HT',tSigned(t.gross)],['Gain de négociation HT',tSigned(t.saving)],['Impact net sur marge HT',tSigned(-t.net)]]){
   const b=el(totals,'div',undefined,'ng-kpi');el(b,'span',label,'ng-kpi-label');el(b,'strong',value,'ng-kpi-value');
  }
  projection.replaceChildren();
  const box=el(projection,'div');box.style.cssText='background:var(--so-panel);border:1px solid var(--so-line);padding:14px;border-radius:14px;margin:12px 0';
  el(box,'h3','Projection de marge');
  el(box,'p','Inflation annoncée '+tSigned(-t.gross)+' · négociations '+tSigned(t.saving)+' · solde achats '+tSigned(-t.net));
  const card=tariffProjection;
  if(card&&card.count){
   el(box,'p','Carte KSD '+card.year+' : '+tSigned(card.margin)+' de marge calculable'+(card.missing?' · '+card.missing+' article(s) incomplet(s)':'')+(card.variable?' · volumes variables':''));
   const aligned=inflationBasis==='civil'&&String(inflationYear)===String(card.year)&&!card.variable&&monthsPresent===12&&card.complete;
   if(aligned&&!card.missing&&!t.invalid)el(box,'strong','Impact net indicatif (périmètres saisis) : '+tSigned(card.margin-t.net));
   else el(box,'p','Pas de total consolidé automatique : périodes potentiellement différentes, volumes variables, historiques incomplets ou coûts manquants.','ng-alert');
  }else el(box,'p','Aucune simulation de carte active.','ng-muted');
  btn(box,'Ouvrir la simulation tarifaire','ng-close',()=>{inflationClose();tariffOpen();});
 }
 function filtered(){return items.filter(p=>(!inflationSupplier||p.supplier===inflationSupplier)&&norm([p.description,p.reference,p.supplier,p.unit].join(' ')).includes(norm(inflationQuery))&&(!inflationOnly||changed(p)));}
 const group=el(actions,'input');group.type='number';group.step='0.1';group.placeholder='Hausse %';group.setAttribute('aria-label','Hausse groupée en pourcentage');group.style.cssText='width:110px;padding:10px';
 btn(actions,'Appliquer % au filtre', 'ng-close',()=>{const v=tnum(group.value),rows=filtered();if(v===null||v<0||v>1000||!rows.length)return;if(!confirm('Appliquer +'+v+' % à '+rows.length+' références filtrées ? Les prix annoncés et négociés de ces lignes seront remplacés.'))return;for(const p of rows){const d=get(p);set(p,'announced',Math.round(d.old*(1+v/100)*10000)/10000);set(p,'negotiated',null);}renderList();});
 btn(actions,'Réinitialiser la période','ng-close',()=>{if(confirm('Effacer les simulations de cette période ?')){for(const p of items)inflationDrafts.delete(inflationKey(p));renderList();}});
 btn(actions,'Exporter CSV','ng-close',()=>{
  const header=['Fournisseur','Référence','Produit','Unité facturée','Quantité historique','Volume exposé','Prix référence HT','Tarif annoncé HT','Tarif négocié HT','Surcoût annoncé','Gain négociation','Surcoût net'];
  const safe=v=>/^[=+@\-\t\r]/.test(String(v))?"'"+v:v;
  const rows=items.filter(changed).map(p=>{const d=get(p),x=result(p);return [safe(p.supplier),safe(p.reference),safe(p.description),safe(p.unit),p.quantity,d.q,d.old,d.announced,d.negotiated,x?.gross,x?.saving,x?.net];});
  const csv=[header,...rows].map(row=>row.map(v=>'"'+String(typeof v==='number'?Math.round(v*10000)/10000:v??'').replace(/"/g,'""')+'"').join(';')).join('\r\n');
  const url=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));const a=el(document.body,'a');a.href=url;a.download='prism-inflation-'+inflationYear+'.csv';a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 });
 function renderList(){
  summary();list.replaceChildren();
  const rows=filtered().sort((a,b)=>inflationSort==='impact'?(result(b)?.net||0)-(result(a)?.net||0):inflationSort==='gross'?(result(b)?.gross||0)-(result(a)?.gross||0):b.amountHT-a.amountHT);
  inflationPage=Math.min(inflationPage,Math.max(0,Math.ceil(rows.length/60)-1));
  el(list,'p',rows.length+' références · totaux de toutes les références simulées, filtres inclus ou non.','ng-muted');
  const pager=el(list,'div',undefined,'ng-filters');const prev=btn(pager,'←','ng-close',()=>{inflationPage--;renderList();});prev.disabled=inflationPage===0;el(pager,'span',(inflationPage+1)+' / '+Math.max(1,Math.ceil(rows.length/60)));const next=btn(pager,'→','ng-close',()=>{inflationPage++;renderList();});next.disabled=(inflationPage+1)*60>=rows.length;
  const table=el(list,'table');table.style.cssText='width:100%;border-collapse:collapse;min-width:1100px;font-size:13px';
  const head=el(el(table,'thead'),'tr');for(const h of ['Produit / fournisseur','Volume historique','Volume exposé','Réf. HT / unité','Annoncé HT','Négocié HT','Hausse %','Surcoût annoncé','Gain négo','Δ marge HT']){const th=el(head,'th',h);th.style.cssText='text-align:left;padding:9px 5px;border-bottom:1px solid var(--so-line)';}
  const body=el(table,'tbody');
  for(const p of rows.slice(inflationPage*60,(inflationPage+1)*60)){
   const tr=el(body,'tr'),cell=t=>{const td=el(tr,'td',t);td.style.cssText='padding:8px 5px;border-bottom:1px solid var(--so-line)';return td;};
   const name=cell();el(name,'strong',tidy(p.description));el(name,'div',tidySupplier(p.supplier)+' · '+p.reference+' · '+p.unit,'ng-muted');if(p.flagged||p.dutyMissing)el(name,'div','Données à vérifier','ng-alert');
   cell(qty(p.quantity)+' '+p.unit);
   let update;
   for(const [k,step] of [['q','0.01'],['old','0.0001'],['announced','0.0001'],['negotiated','0.0001']]){
    const input=el(cell(),'input');input.type='number';input.min='0';input.step=step;input.value=get(p)[k]??'';input.placeholder='—';input.setAttribute('aria-label',p.description+' '+k);input.style.cssText='width:90px;padding:7px;background:var(--so-panel);color:var(--so-ink);border:1px solid var(--so-line);border-radius:8px';
    input.oninput=()=>{const v=tnum(input.value);if(v!==null&&v<0)return;set(p,k,v);update();summary();};
   }
   const out=Array.from({length:4},()=>cell('—'));
   update=()=>{const d=get(p),x=result(p);const values=x?[d.old>0?qty((d.announced/d.old-1)*100)+' %':'—',tSigned(x.gross),tSigned(x.saving),tSigned(-x.net)]:['—','—','—','—'];out.forEach((c,i)=>c.textContent=values[i]);};update();
  }
 }
 renderList();
 el(root,'p','Surcoût annoncé = volume exposé × (tarif annoncé − référence). Gain négocié = volume exposé × (annoncé − négocié). Impact net marge = −surcoût annoncé + gain négocié. Le tarif négocié vide signifie que le tarif annoncé reste applicable. Simulation à volume constant, hors charges fixes.','ng-muted');
}

/* Simulation tarifaire — lecture seule, scénario de carte indépendant des achats. */
let tariffPanel=null, tariffRows=null, tariffCatalog=[], tariffRecipes=[], tariffRecipeWarning='', tariffDrafts=new Map(), tariffYear='', tariffQuery='', tariffFamily='', tariffOnly=false, tariffSort='ca';
const tnum=v=>v==null||String(v).trim()===''?null:num(String(v).replace(/[\s€]/g,''));
const tMoney=v=>Number.isFinite(v)?euro.format(v):'—';
const tSigned=v=>Number.isFinite(v)?(v>0?'+':'')+tMoney(v):'—';
function tariffCalc(q,oldP,newP,vat,cost,change){
 const q2=Math.max(0,q*(1+change/100)), ca=q2*newP-q*oldP;
 const ht=vat===null?null:ca/(1+vat/100);
 const margin=ht===null?null:cost===null?(q2===q?ht:null):ht-(q2-q)*cost;
 return {q2,ca,ht,margin,rate:vat!==null&&cost!==null&&newP>0?100*(1-cost/(newP/(1+vat/100))):null,threshold:newP>0?100*(1-oldP/newP):null};
}
async function tariffFetch(sheet){
 let rows=[],total=1;
 for(let start=1;start<=total;start+=1000){
  const u=window.netlifyIdentity?.currentUser?.();if(!u)throw Error('Connexion Prism nécessaire');
  const res=await fetch('/.netlify/functions/sales-details?sheet='+encodeURIComponent(sheet)+'&start='+start,{headers:{Authorization:'Bearer '+await u.jwt()},cache:'no-store'});
  const j=await res.json();if(!res.ok)throw Error(j.error||'Lecture des ventes impossible');
  total=Number(j.totalRows)||(j.rows||[]).length;if(total>21000)throw Error('Historique trop volumineux pour une lecture complète');
  rows.push(...(j.rows||[]));
 }
 const heads=rows.shift()||[];return rows.map(row=>Object.fromEntries(heads.map((h,i)=>[h,row[i]])));
}
function tariffClose(){tariffPanel?.remove();tariffPanel=null;}
async function tariffOpen(){
 if(tariffPanel)return;
 const panel=tariffPanel=el(host,'div');panel.style.cssText='position:absolute;inset:0;z-index:5;background:var(--so-bg);padding:24px;overflow:auto;border-radius:inherit';
 host.style.position='relative';
 const top=el(panel,'div',undefined,'ng-top');el(top,'h2','Simulation tarifaire','ng-title');btn(top,'Inflation fournisseurs','ng-close',()=>{tariffClose();inflationOpen();});btn(top,'Retour aux achats','ng-close',tariffClose);
 const content=el(panel,'div');el(content,'p','Chargement des ventes KSD…','ng-muted');
 try{
  if(!tariffRows){
   const [sales,cat]=await Promise.all([tariffFetch('Ventes_Articles'),tariffFetch('Catalogue').catch(()=>[])]);
   tariffRows=sales;tariffCatalog=cat;
   try{tariffRecipes=await window.PrismRecipeSimulator?.tariffCosts?.()||[];}catch(e){tariffRecipeWarning='Fiches techniques indisponibles : '+e.message;}
  }
  if(panel!==tariffPanel)return;
  tariffDraw(content);
 }catch(e){if(panel===tariffPanel){content.replaceChildren();el(content,'p',e.message,'ng-alert');btn(content,'Réessayer','ng-close',()=>{tariffRows=null;tariffClose();tariffOpen();});}}
}
function tariffDraw(root){
 root.replaceChildren();
 const years=[...new Set(tariffRows.map(r=>String(r.annee||'')).filter(y=>/^20\d\d$/.test(y)))].sort().reverse();
 if(!years.length){el(root,'p','Aucun historique de ventes disponible.','ng-alert');return;}
 if(!years.includes(tariffYear))tariffYear=years.includes('2025')?'2025':years[0];
 const map=new Map(), cat=new Map(tariffCatalog.map(r=>[String(r.id_article),r]));
 let cutoff='';
 for(const r of tariffRows){
  if(String(r.annee)!==tariffYear||!String(r.id_article||'').trim())continue;
  const id=String(r.id_article),a=map.get(id)||{id,name:String(r.article||id),family:String(r.famille||'Sans famille'),q:0,ca:0,ht:0,htKnown:true,price:null};
  a.q+=tnum(r.quantite)||0;a.ca+=tnum(r.ca_ttc)||0;
  if(tnum(r.ca_ht)===null)a.htKnown=false;else a.ht+=tnum(r.ca_ht);
  if(tnum(r.prix_ttc)>0)a.price=tnum(r.prix_ttc);
  map.set(id,a);
  const d=String(r.jusqu_au||'');if(/^\d{4}-\d{2}-\d{2}/.test(d)&&d>cutoff)cutoff=d.slice(0,10);
 }
 const items=[...map.values()].filter(a=>a.q>0).map(a=>{
  const c=cat.get(a.id),matches=tariffRecipes.filter(r=>norm(r.name)===norm(a.name));
  const recipe=matches.length===1?matches[0]:null;
  const vatRaw=tnum(c?.tva??c?.vat??c?.taux_tva);
  const ratio=a.htKnown&&a.ht>0?100*(a.ca/a.ht-1):null;
  const inferred=[0,5.5,10,20].find(v=>ratio!==null&&Math.abs(v-ratio)<0.35);
  a.old=tnum(c?.prix_ttc)>0?tnum(c.prix_ttc):a.price>0?a.price:a.ca/a.q;
  a.source=tnum(c?.prix_ttc)>0?'Catalogue KSD':a.price>0?'Tarif export KSD':'Prix moyen historique';
  a.vat=[0,5.5,10,20].includes(vatRaw)?vatRaw:inferred??null;
  a.cost=recipe&&Number.isFinite(recipe.cost)&&recipe.cost>=0?recipe.cost:null;
  return a;
 });
 const families=[...new Set(items.map(a=>a.family))].sort((a,b)=>a.localeCompare(b,'fr'));
 el(root,'p','Volumes de l’année exportée KSD, non annualisés'+(cutoff?' · données jusqu’au '+cutoff:'')+'. Les exports annuels ne permettent pas de reconstituer un exercice fiscal octobre–septembre.','ng-muted');
 el(root,'p','Comparaison au tarif de référence appliqué au volume historique, pas au CA réellement encaissé. Les prix de caisse et les fiches restent inchangés.','ng-muted');
 if(tariffRecipeWarning)el(root,'p',tariffRecipeWarning,'ng-alert');
 const controls=el(root,'div',undefined,'ng-filters');
 function select(opts,val,cb,label){const x=el(controls,'select',undefined,'ng-select');x.setAttribute('aria-label',label);for(const [v,t] of opts){const o=el(x,'option',t);o.value=v;}x.value=val;x.onchange=()=>cb(x.value);return x;}
 select(years.map(y=>[y,'Année KSD '+y]),tariffYear,v=>{tariffYear=v;tariffDraw(root);},'Année des ventes');
 select([['','Toutes familles'],...families.map(f=>[f,f])],tariffFamily,v=>{tariffFamily=v;renderList();},'Famille');
 const searchBox=el(controls,'label',undefined,'ng-search'),q=el(searchBox,'input');q.type='search';q.placeholder='Rechercher un article…';q.value=tariffQuery;q.oninput=()=>{tariffQuery=q.value;renderList();};
 select([['ca','CA historique'],['gain','Gain CA décroissant'],['name','Nom article']],tariffSort,v=>{tariffSort=v;renderList();},'Tri');
 const only=el(controls,'label',' Modifiés uniquement');const check=el(only,'input');check.type='checkbox';check.checked=tariffOnly;check.onchange=()=>{tariffOnly=check.checked;renderList();};
 const actions=el(root,'div',undefined,'ng-filters');
 const totals=el(root,'div');totals.style.cssText='display:flex;flex-wrap:wrap;gap:12px;margin:12px 0';
 const list=el(root,'div');list.style.cssText='overflow-x:auto';
 const key=a=>tariffYear+'|'+a.id;
 const get=a=>tariffDrafts.get(key(a))||{old:a.old,price:a.old,vat:a.vat,cost:a.cost,volume:0};
 function set(a,k,v){const d={...get(a),[k]:v};tariffDrafts.set(key(a),d);}
 const changed=a=>{const d=get(a);return d.price!==null&&d.old!==null&&(d.price!==d.old||d.volume!==0);};
 const result=a=>{const d=get(a);return d.price===null||d.old===null?null:tariffCalc(a.q,d.old,d.price,d.vat,d.cost,d.volume||0);};
 function summary(){
  totals.replaceChildren();let ca=0,ht=0,margin=0,missingHT=0,missingM=0,count=0;
  for(const a of items.filter(changed)){const x=result(a);if(!x)continue;count++;ca+=x.ca;if(x.ht===null)missingHT++;else ht+=x.ht;if(x.margin===null)missingM++;else margin+=x.margin;}
  tariffProjection={year:tariffYear,count,margin,missing:missingM,variable:items.filter(changed).some(a=>get(a).volume!==0),complete:cutoff>=tariffYear+'-12-31'};
  for(const [label,value] of [['Articles modifiés',String(count)],['Gain CA TTC',tSigned(ca)],['Gain CA HT',missingHT?'Incomplet · '+tSigned(ht):tSigned(ht)],['Gain marge matière HT',missingM?'Incomplet · '+tSigned(margin):tSigned(margin)]]){
   const box=el(totals,'div');box.style.cssText='flex:1 1 190px;background:var(--so-panel);border:1px solid var(--so-line);padding:14px;border-radius:14px';el(box,'div',label,'ng-muted');const big=el(box,'strong',value);big.style.fontSize='22px';
  }
 }
 btn(actions,'Appliquer +0,10 € aux articles affichés','ng-close',()=>{for(const a of filtered()){const d=get(a);set(a,'price',Math.round(((d.price??d.old)+0.1)*100)/100);}renderList();});
 btn(actions,'Réinitialiser cette année','ng-close',()=>{if(!confirm('Réinitialiser les simulations de cette année ?'))return;for(const a of items)tariffDrafts.delete(key(a));renderList();});
 btn(actions,'Exporter Excel (CSV UTF-8)','ng-close',()=>{
  const header=['Article','Famille','Volume historique','Prix référence TTC','Nouveau prix TTC','TVA %','Coût matière HT','Variation volume %','Gain CA TTC','Gain CA HT','Gain marge HT'];
  const quote=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
  const safe=v=>/^[=+@\-]/.test(String(v))?"'"+v:v;
  const csv=[header,...items.filter(changed).map(a=>{const d=get(a),x=result(a);return [safe(a.name),safe(a.family),a.q,d.old,d.price,d.vat,d.cost,d.volume,x.ca,x.ht,x.margin].map(v=>typeof v==='number'?String(Math.round(v*10000)/10000).replace('.',','):v);})].map(row=>row.map(quote).join(';')).join('\r\n');
  const url=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));const link=el(document.body,'a');link.href=url;link.download='prism-simulation-'+tariffYear+'.csv';link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 });
 function filtered(){return items.filter(a=>(!tariffFamily||a.family===tariffFamily)&&norm(a.name+' '+a.family).includes(norm(tariffQuery))&&(!tariffOnly||changed(a)));}
 function renderList(){
  summary();list.replaceChildren();
  const data=filtered().sort((a,b)=>tariffSort==='name'?a.name.localeCompare(b.name,'fr'):tariffSort==='gain'?(result(b)?.ca||0)-(result(a)?.ca||0):b.ca-a.ca);
  el(list,'p',data.length+' articles · les totaux incluent tous les articles modifiés, même masqués par les filtres.','ng-muted');
  const table=el(list,'table');table.style.cssText='width:100%;border-collapse:collapse;min-width:1150px;font-size:13px';
  const head=el(el(table,'thead'),'tr');
  for(const h of ['Article / famille','Volume','CA historique','Réf. TTC','Nouveau TTC','TVA %','Coût HT','Vol. ± %','Δ CA TTC','Δ CA HT','Δ marge HT','Marge %','Baisse max. CA']){const th=el(head,'th',h);th.style.cssText='text-align:left;padding:9px 5px;border-bottom:1px solid var(--so-line)';}
  const body=el(table,'tbody');
  for(const a of data){
   const tr=el(body,'tr');const cell=t=>{const td=el(tr,'td',t);td.style.cssText='padding:8px 5px;border-bottom:1px solid var(--so-line)';return td;};
   const name=cell();el(name,'strong',a.name);el(name,'div',a.family,'ng-muted');el(name,'div',a.source,'ng-muted');
   cell(qty(a.q));cell(tMoney(a.ca));
   const fields=[['old','0.01',0,100000],['price','0.01',0,100000],['vat','0.1',0,100],['cost','0.001',0,100000],['volume','1',-100,1000]];
   let update;
   for(const [k,step,min,max] of fields){const td=cell();const input=el(td,'input');input.type='number';input.step=step;input.min=min;input.max=max;input.value=get(a)[k]??'';input.placeholder='—';input.title=k==='cost'?(a.cost===null?'Coût matière HT à renseigner':'Coût fiche technique, modifiable'):'Saisie de simulation';input.setAttribute('aria-label',a.name+' '+k);input.style.cssText='width:78px;background:var(--so-panel);color:var(--so-ink);border:1px solid var(--so-line);border-radius:8px;padding:7px';input.oninput=()=>{const v=tnum(input.value);if(v!==null&&(v<min||v>max))return;set(a,k,v);update();summary();};}
   const outputs=Array.from({length:5},()=>cell('—'));
   update=()=>{const x=result(a);const vals=x?[tSigned(x.ca),tSigned(x.ht),tSigned(x.margin),x.rate===null?'—':qty(x.rate)+' %',x.threshold===null?'—':qty(x.threshold)+' %']:['—','—','—','—','—'];outputs.forEach((c,i)=>c.textContent=vals[i]);};update();
  }
 }
 renderList();
 el(root,'p','Marge = CA HT moins coût matière. À volume constant, le gain de marge est égal au gain de CA HT même sans coût renseigné. Si le volume varie, un coût est nécessaire. Le seuil CA suppose le nouveau prix appliqué à toutes les ventes.','ng-muted');
}

function open(event){
 const d=event?.detail||{};
 if(d.reference)search=d.reference;else if(d.name)search=d.name;else if(d.supplier)search=d.supplier;
 page=0;selection='';tab='achats';pane();if(loaded)render();
}
window.addEventListener('prism-analysis-period-change',event=>{const next=event.detail?.basis;if(!['fiscal','civil','custom'].includes(next)||next===periodMode)return;periodMode=next;const ys=availableYears();if(ys.length&&!ys.includes(year))year=ys[0];basisYear=year-1;page=0;selection='';if(overlay&&loaded)render();});
window.addEventListener('prism-open-purchase-analysis',open);
window.PrismPurchaseAnalysis={open:()=>open()};
})();
