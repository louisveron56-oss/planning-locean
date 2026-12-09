/* Prism - tableau de bord financier unifie, toutes les cases sur la meme periode. */
(function(){
"use strict";
const euro=new Intl.NumberFormat("fr-FR",{style:"currency",currency:"EUR",maximumFractionDigits:0});
const integer=new Intl.NumberFormat("fr-FR",{maximumFractionDigits:0});
const dec=new Intl.NumberFormat("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2});
const amount=x=>Number(String(x??"").replace(/[\s\u00a0\u202f€]/g,"").replace(",",".")),money=x=>Number.isFinite(x)?euro.format(x):"—";
const percent=x=>Number.isFinite(x)?dec.format(x)+" %":"—";
const keydate=x=>String(x||"").slice(0,10);
const fiscal=window.PrismFiscal;
const create=(p,tag,cl,txt)=>{const el=document.createElement(tag);if(cl)el.className=cl;if(txt!==undefined)el.textContent=txt;p.appendChild(el);return el;};
const total=(rows,k)=>rows.reduce((s,r)=>s+(Number.isFinite(r[k])?r[k]:0),0);
let sources=null,error="",loading=false,mode="month",anchor=new Date().toLocaleDateString("sv-SE");
const periodStorageKey="prism-analysis-period-mode-v1";
function readPeriod(){try{const p=localStorage.getItem(periodStorageKey);return ["fiscal","civil","custom"].includes(p)?p:"fiscal";}catch(_){return "fiscal";}}
function writePeriod(value){try{localStorage.setItem(periodStorageKey,value);}catch(_){}window.dispatchEvent(new CustomEvent("prism-analysis-period-change",{detail:{basis:value}}));}
let periodBasis=readPeriod(),customStart="2026-01",customEnd="2026-12";
const periodYear=()=>periodBasis==="civil"?Number(anchor.slice(0,4)):fiscal.fiscalYear(anchor);
const monthsBetween=(a,b)=>(Number(b.slice(0,4))-Number(a.slice(0,4)))*12+Number(b.slice(5,7))-Number(a.slice(5,7))+1;
function interval(){const y=periodYear(),m=anchor.slice(0,7),r=periodBasis==="civil"?{start:y+"-01-01",end:y+"-12-31",title:"Année civile "+y}:fiscal.range(y);
 if(periodBasis==="custom")return {start:customStart+"-01",end:customEnd+"-31",title:"Personnalisée · "+customStart+" → "+customEnd};
 if(mode==="day")return {start:anchor,end:anchor,title:anchor};
 if(mode==="month")return {start:m+"-01",end:m+"-31",title:m};
 if(mode==="ytd")return {start:r.start,end:anchor,title:"Depuis "+r.start+" → "+anchor};
 return r;
}
function shift(n){const d=new Date(anchor+"T12:00:00");if(mode==="day")d.setDate(d.getDate()+n);if(mode==="month")d.setMonth(d.getMonth()+n,1);if(mode==="year"||mode==="ytd")d.setFullYear(d.getFullYear()+n);anchor=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");render()}
async function fetchJson(url,token){const r=await fetch(url,{headers:{Authorization:"Bearer "+token},cache:"no-store"});let j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||"Lecture impossible : "+url);return j;}
async function load(force){
 if(loading||sources&&!force)return;loading=true;error="";render();
 try{
  const user=window.netlifyIdentity?.currentUser?.();if(!user)throw Error("Connexion Prism requise.");
  const token=await user.jwt();
  const [sales,rh,mat]=await Promise.all([fetchJson("/.netlify/functions/sales",token),fetchJson("/.netlify/functions/rh-monthly"+(force?"?refresh=1":""),token),fetchJson("/.netlify/functions/materials-monthly",token)]);
  const salesRows=(sales.rows||[]).filter(x=>String(x.etablissement||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().includes("ocean")).map(x=>({...x,day:keydate(x.date),ttc:amount(x.ca_ttc),ht:amount(x.ca_ht),cover:amount(x.couverts),ticket:amount(x.ticket_moyen)})).filter(x=>/^\d{4}-\d\d-\d\d$/.test(x.day));
  const last=salesRows.map(x=>x.day).sort().at(-1);if(last&&anchor>last)anchor=last;
  sources={sales:salesRows,rh:rh.months||[],materials:mat.months||[]};
 }catch(e){error=e.message}finally{loading=false;render()}
}
function salesSummary(rows){
 const ca=total(rows,"ht"),ttc=total(rows,"ttc"),covers=total(rows,"cover");
 // CA par couvert derived from restaurant-side counts where full split is unavailable; legacy ticket_mean weighted uses covers.
 const weighted=covers?rows.reduce((s,r)=>s+(Number.isFinite(r.ticket)?r.ticket:0)*(Number.isFinite(r.cover)?r.cover:0),0)/covers:NaN;
 return {ca,ttc,covers,ticket:weighted,hasSales:rows.length>0,invalid:rows.some(x=>!Number.isFinite(x.ht)||!Number.isFinite(x.ttc))};
}
function summarize(){
 const p=interval(),sales=sources.sales.filter(x=>x.day>=p.start&&x.day<=p.end),s=salesSummary(sales);
 let rh=[],mat=[];
 if(mode==="month"&&periodBasis!=="custom"){rh=sources.rh.filter(x=>x.month===anchor.slice(0,7));mat=sources.materials.filter(x=>x.month===anchor.slice(0,7));}
 if(mode==="year"||mode==="ytd"||periodBasis==="custom"){const lo=p.start.slice(0,7),hi=p.end.slice(0,7);rh=sources.rh.filter(x=>x.month>=lo&&x.month<=hi);mat=sources.materials.filter(x=>x.month>=lo&&x.month<=hi);}
 const needed=mode==="day"&&periodBasis!=="custom"?0:mode==="month"&&periodBasis!=="custom"?1:monthsBetween(p.start,p.end);
 const rhCost=x=>x.status==="complet"&&Number.isFinite(x.cout_comptable)?x.cout_comptable:x.cout_charge;
 const availableRH=!(mode==="day"&&periodBasis!=="custom")&&rh.length===needed&&rh.every(x=>Number.isFinite(rhCost(x)));
 const availableMat=!(mode==="day"&&periodBasis!=="custom")&&mat.length===needed&&mat.every(x=>Number.isFinite(x.total));
 const costRH=availableRH?rh.reduce((sum,row)=>sum+rhCost(row),0):NaN,costMat=availableMat?total(mat,"total"):NaN;
 const rhCostBasis=availableRH?(rh.every(x=>x.status==="complet"&&Number.isFinite(x.cout_comptable))?"coût comptable net":rh.some(x=>x.status==="complet"&&Number.isFinite(x.cout_comptable))?"bases mixtes : contrôle":"brut + patronales"):"";
 const warnings=[];
 if(s.invalid)warnings.push("Une ligne de vente présente un montant invalide.");
 if(!s.hasSales)warnings.push("Pas encore de données pour cette période.");
 if(mode==="day"&&periodBasis!=="custom")warnings.push("RH et achats matières : sources mensuelles, pas de coût journalier constaté.");
 if((mode==="year"||mode==="ytd"||periodBasis==="custom")&&(!availableRH||!availableMat))warnings.push("Période incomplète : aucun ratio RH ou matières extrapolé.");
 if(mat.some(x=>x.warnings?.length))warnings.push("Achats matières incomplets ou à rapprocher : voir Rapports.");
 if(rh.some(x=>!["rapproche_sources","complet"].includes(x.status)))warnings.push("RH : écarts de rapprochement comptable encore ouverts.");
 if(availableRH&&rhCostBasis==="bases mixtes : contrôle")warnings.push("RH annuel : bases historiques différentes ; harmoniser les mois avant comparaison.");
 return {p,s,rh,mat,availableRH,availableMat,costRH,costMat,rhCostBasis,warnings,
  ratioRH:availableRH&&s.ca>0&&!s.invalid?costRH/s.ca*100:NaN,
  ratioMat:availableMat&&s.ca>0&&!s.invalid?costMat/s.ca*100:NaN};
}
function card(container,name,value,sub,action){
 const el=create(container,action?"button":"div","prism-overview-card"+(action?" prism-overview-card-link":""));
 if(action){el.type="button";el.title="Ouvrir le détail : "+name;el.addEventListener("click",action);}
 create(el,"div","prism-overview-card-label",name);
 create(el,"strong","prism-overview-card-value",value);
 if(sub)create(el,"p","prism-overview-card-note",sub);
 if(action)create(el,"span","prism-overview-card-open","Voir l'analyse →");
 return el;
}
function openDetails(page,selector){
 if(typeof window.navigateApp!=="function")return;
 window.navigateApp(page);
 if(selector)window.setTimeout(function(){
  const node=document.querySelector(selector);if(node)node.scrollIntoView({behavior:"smooth",block:"start"});
 },180);
}
let breakEvenOpen=false;
function breakEvenDetail(root){
 const panel=create(root,"section","prism-overview-break-even");
 create(panel,"h3","","Seuil de rentabilité — diagnostic 2025");
 create(panel,"p","","Objectif : calculer le chiffre d'affaires HT minimum nécessaire pour couvrir les charges fixes, en fonction du taux de marge sur coûts variables.");
 const ul=create(panel,"ul","");
 [
 "Le seuil chiffré ci-dessous est une estimation de l’exercice comptable 2025, pas un seuil certifié pour la période du tableau de bord.",
 "Répartition fiable des charges mixtes et variables (matières consommées, commissions et autres charges dépendant de l'activité).",
 "Marchandises consommées 2025 : achats nets et variation de stocks rapprochés avec le compte de résultat.",
 "Périmètre du personnel : distinguer les coûts fixes des coûts réellement variables, sans double comptage.",
 "Période et saisonnalité : définir la base mensuelle et la méthode de projection annuelle."
 ].forEach(function(t){create(ul,"li","",t)});
 create(panel,"p","prism-overview-break-even-formula","Un modèle estimatif 2025 est disponible ci-dessous, sans validation des paramètres fixes / variables.");
 const fy=fiscal.fiscalYear(anchor);
 if(periodBasis==="fiscal"&&mode==="year"&&fy===2025){if(window.PrismSeuil2025)window.PrismSeuil2025.render(panel);if(window.PrismCharges2025)window.PrismCharges2025.render(panel);if(window.PrismAuditFY2025)window.PrismAuditFY2025.render(panel,sources?.sales||[])}
 else create(panel,"p","","Exercice "+fy+" : seuil non encore établi. Référence 2025 accessible en sélectionnant l’exercice clos au 30 septembre 2025.");
 const btn=create(panel,"button","prism-overview-btn","Voir les données matières et RH dans Rapports →");
 btn.type="button";btn.onclick=function(){openDetails("reports")};
}
function button(container,name,fn,selected){const b=create(container,"button","prism-overview-btn"+(selected?" selected":""),name);b.type="button";b.onclick=fn;return b;}
function render(){
 const host=document.querySelector("#module-dashboard .module-shell");if(!host)return;
 let root=host.querySelector("#prismOverview");if(!root){root=create(host,"section","prism-overview");root.id="prismOverview";const place=host.querySelector("#prismDashboardMount");if(place)place.replaceWith(root);}
 root.replaceChildren();
 // La période est choisie une seule fois, en haut de l'accueil (événement prism-periode).
 const controls=create(root,"div","prism-overview-controls");controls.hidden=!!window.__prismPeriode;["day","month","ytd","year"].forEach((x,i)=>button(controls,["Journalier","Mensuel","Exercice à date","Exercice complet"][i],()=>{mode=x;render()},mode===x));
 const nav=create(controls,"div","prism-overview-nav");button(nav,"‹",()=>shift(-1));
 create(nav,"strong","",interval().title);
 button(nav,"›",()=>shift(1));
 const picker=create(nav,"input","prism-overview-date");picker.type="date";picker.value=anchor;picker.onchange=()=>{if(picker.value){anchor=picker.value;render()}};
 button(controls,"↻ Actualiser",()=>load(true));
 const onAccueil=!!document.getElementById("prismAccueil");
 const fiscalSwitch=create(root,"div","prism-overview-nav");fiscalSwitch.hidden=onAccueil;create(fiscalSwitch,"span","","Vue :");
 [["fiscal","Fiscale"],["civil","Civile"],["custom","Personnalisée"]].forEach(([k,t])=>button(fiscalSwitch,t,()=>{periodBasis=k;mode="year";writePeriod(k);render();},periodBasis===k));
 if(periodBasis==="custom"){
  [["Début",customStart,true],["Fin",customEnd,false]].forEach(([label,value,first])=>{const l=create(fiscalSwitch,"label","",label+" "),i=create(l,"input","prism-overview-date");i.type="month";i.value=value;i.onchange=()=>{const v=i.value;if(!/^\d{4}-\d{2}$/.test(v))return;const a=first?v:customStart,b=first?customEnd:v;if(a>b||monthsBetween(a,b)>36){i.setCustomValidity("Sélectionne entre 1 et 36 mois.");i.reportValidity();return;}i.setCustomValidity("");customStart=a;customEnd=b;render();};});
 }else{
  const sel=create(fiscalSwitch,"select","prism-overview-date"),cy=periodYear();
  [...new Set([2024,2025,2026,2027,...(sources?.sales||[]).map(x=>periodBasis==="civil"?Number(x.day.slice(0,4)):fiscal.fiscalYear(x.day)).filter(Number.isFinite)])].sort((a,b)=>b-a).forEach(y=>{const opt=create(sel,"option","",(periodBasis==="civil"?"Année ":"Exercice ")+y);opt.value=y;});
  sel.value=String(cy);sel.onchange=()=>{const y=Number(sel.value);anchor=(periodBasis==="civil"?y:y-1)+"-"+(periodBasis==="civil"?"06":"10")+"-15";mode="year";render();};
 }
 if(!onAccueil)create(root,"p","prism-overview-info","Période financière : "+interval().title+".");
 if(!sources){if(onAccueil)return;create(root,"p","prism-overview-info",loading?"Chargement des ventes, des RH et des achats matières…":error||"Pas encore de données pour cette période.");return;}
 const d=summarize(),grid=create(root,"div","prism-overview-grid");
 const valid=d.s.hasSales&&!d.s.invalid;
 // Le CA HT et l'objectif TTC sont dans la carte noire de l'accueil, juste au-dessus : pas de doublon ici.
 card(grid,"Couverts",d.s.hasSales?integer.format(d.s.covers):"—","Analyse des ventes",function(){openDetails("sales")});
 card(grid,"Ticket moyen",d.s.hasSales&&Number.isFinite(d.s.ticket)?money(d.s.ticket):"—","Analyse des ventes",function(){openDetails("sales")});
 card(grid,"Ratio RH",percent(d.ratioRH),mode==="day"&&periodBasis!=="custom"?"Non disponible au jour · coûts mensuels":d.availableRH?money(d.costRH)+" · "+d.rhCostBasis:"Période RH incomplète",function(){openDetails("reports",".rh-monthly-panel")});
 card(grid,"Ratio achats matières",percent(d.ratioMat),mode==="day"&&periodBasis!=="custom"?"Non disponible au jour · achats mensuels":d.availableMat?money(d.costMat)+" · hors variation de stocks":"Période achats incomplète",function(){openDetails("reports",".mat-ratio-panel")});
 const fy=fiscal.fiscalYear(anchor);
 card(grid,"Seuil de rentabilité",periodBasis==="fiscal"&&mode==="year"&&fy===2025?"≈ 2,91 M€":"—",periodBasis==="fiscal"&&mode==="year"&&fy===2025?"Estimation · exercice clos le 30/09/2025":"Seuil de référence fiscal 2025 uniquement",function(){breakEvenOpen=!breakEvenOpen;render()});
 if(breakEvenOpen)breakEvenDetail(root);

 if(d.warnings.length){const notes=create(root,"div","prism-overview-warnings");notes.setAttribute("role","status");d.warnings.forEach(w=>create(notes,"p","",w));}

}
window.addEventListener("prism-analysis-period-change",function(e){const p=e.detail?.basis;if(!["fiscal","civil","custom"].includes(p)||p===periodBasis)return;periodBasis=p;mode="year";render();});
window.addEventListener("prism-periode",function(e){
 const p=e.detail||{};if(!p.month)return;
 const newMode=p.mode==="ytd"?"ytd":"month",last=sources&&sources.sales.length?sources.sales.map(x=>x.day).sort().at(-1):"";
 let newAnchor=p.month+"-15";if(last&&last.slice(0,7)===p.month)newAnchor=last;
 if(newMode===mode&&newAnchor===anchor&&window.__prismPeriode)return;
 window.__prismPeriode=true;mode=newMode;anchor=newAnchor;render();
});
function init(){
 const css=document.createElement("style");css.textContent=[
 ".prism-overview{margin:18px 0;padding:20px;background:#fff;border:1px solid #e0e6e9;border-radius:13px;color:#263f4b}",
 ".prism-overview-title{display:flex;justify-content:space-between;align-items:center;gap:15px;flex-wrap:wrap}",
 ".prism-overview-title h3{font-size:16px;margin:0}.prism-overview-title span{font-size:11px;color:#77828b}",
 ".prism-overview-controls{display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin:18px 0}",
 ".prism-overview-btn{padding:9px 11px;background:white;border:1px solid #d5e0e6;border-radius:7px;color:#24495d;cursor:pointer;font-size:11px}",
 ".prism-overview-btn.selected{background:#194a64;border-color:#194a64;color:white}",
 ".prism-overview-nav{display:flex;align-items:center;gap:9px;flex-wrap:wrap}.prism-overview-nav strong{font-size:12px;min-width:110px;text-align:center}",
 ".prism-overview-date{padding:8px;border:1px solid #d6dee2;border-radius:7px;font-size:11px}",
 ".prism-overview-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}",
 ".prism-overview-card{background:#fff;border:1px solid #e3e9ec;border-radius:10px;padding:15px;min-width:0;text-align:left;font:inherit;color:inherit;width:100%}",
 ".prism-overview-card-link{cursor:pointer;transition:border-color .15s,box-shadow .15s}.prism-overview-card-link:hover,.prism-overview-card-link:focus-visible{border-color:#678da4;box-shadow:0 0 0 2px #dfeaf0;outline:none}",
 ".prism-overview-card-open{display:block;font-size:10px;margin-top:10px;color:#1b607f;font-weight:600}",
 ".prism-overview-break-even{padding:17px;margin-top:13px;border:1px solid #e1d3c2;border-radius:11px;background:#fffaf4;color:#604a35;font-size:12px;line-height:1.6}.prism-overview-break-even h3{font-size:15px;margin:0 0 7px}.prism-overview-break-even ul{padding-left:20px}.prism-overview-break-even-formula{font-weight:600}",
 ".prism-overview-card-label{font-size:11px;color:#74808a}.prism-overview-card-value{display:block;color:#194c67;font-size:25px;font-variant-numeric:tabular-nums;margin:8px 0}",
 ".prism-overview-card-note{font-size:10px;color:#78848b;margin:0;line-height:1.5}",
 ".prism-overview-next{border:1px dashed #d5e1e6;padding:13px;margin-top:14px;border-radius:9px;display:flex;gap:15px;flex-wrap:wrap;font-size:11px;color:#74808a}",
 ".prism-overview-next strong{color:#294c61}.prism-overview-warnings{border-left:3px solid #c39561;background:#fff9f2;padding:12px;margin-top:14px;font-size:11px;color:#825d38}",
 ".prism-overview-warnings p{margin:7px 0}.prism-overview-source,.prism-overview-info{font-size:11px;color:#78858c;margin:14px 0}",
 "@media(max-width:960px){.prism-overview-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}",
 "@media(max-width:560px){.prism-overview-grid{grid-template-columns:1fr}.prism-overview{padding:12px}.prism-overview-card-value{font-size:22px}}"
 ].join("");document.head.appendChild(css);
 render();const node=document.getElementById("module-dashboard");if(node){const observer=new MutationObserver(()=>{if(node.classList.contains("open"))load(false)});observer.observe(node,{attributes:true,attributeFilter:["class"]});if(node.classList.contains("open"))load(false);}
 window.addEventListener("prism-overview-refresh",()=>load(true));
 // Connexion pas encore prête au premier affichage : on relance quand elle l'est.
 const retry=()=>{if(!sources&&node&&node.classList.contains("open"))load(false);};
 if(window.netlifyIdentity?.on){window.netlifyIdentity.on("init",retry);window.netlifyIdentity.on("login",retry);}
 let tries=0;const t=setInterval(()=>{tries++;if(sources||tries>20)clearInterval(t);else if(!loading)retry();},1500);
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();