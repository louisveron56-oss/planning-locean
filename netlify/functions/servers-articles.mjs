// Ventes par serveur et par article (onglet Articles_Serveurs, rempli par le script Z KSD).
// Renvoie des totaux déjà calculés sur une période, jamais les lignes brutes :
// l'onglet grossit d'environ 600 lignes par jour.
// GET ?from=AAAA-MM-JJ&to=AAAA-MM-JJ  (mêmes droits que les ventes : SALES_ALLOWED_EMAILS)
import { getUser } from "@netlify/identity";
import { readSheetCached, wantsRefresh, cacheInfo } from "./lib/sheet-cache.mjs";

const response = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const num = v => { const n = Number(String(v ?? "").replace(/\s/g, "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const day = v => {
  const t = String(v ?? "").trim();
  if (ISO.test(t.slice(0, 10))) return t.slice(0, 10);
  const fr = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (fr) return fr[3] + "-" + fr[2].padStart(2, "0") + "-" + fr[1].padStart(2, "0");
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(d);
};

export default async function (req) {
  if (req.method !== "GET") return response({ error: "Méthode non autorisée" }, 405);
  let user;
  try { user = await getUser(); } catch (_) { return response({ error: "Session indisponible" }, 401); }
  if (!user?.email) return response({ error: "Connexion requise" }, 401);
  const allowed = (process.env.SALES_ALLOWED_EMAILS || "").split(",").map(s => s.trim().toLowerCase());
  if (!allowed.includes(user.email.toLowerCase())) return response({ error: "Accès refusé" }, 403);
  const url = process.env.LOCEAN_SHEETS_API_URL, secret = process.env.LOCEAN_SHEETS_API_SECRET;
  if (!url || !secret) return response({ error: "Configuration Sheets manquante" }, 503);

  const args = new URL(req.url).searchParams;
  const from = args.get("from") || "", to = args.get("to") || "";
  if ((from && !ISO.test(from)) || (to && !ISO.test(to))) return response({ error: "Paramètres invalides" }, 400);

  let cached;
  try {
    cached = await readSheetCached({ url, secret, sheet: "Articles_Serveurs", maxRows: 150000, refresh: wantsRefresh(req) });
  } catch (err) {
    console.error("Articles_Serveurs", err);
    return response({ error: err.tooLarge ? "Onglet Articles_Serveurs trop volumineux : à résumer par mois" : "Lecture des ventes par serveur indisponible" }, 502);
  }

  const [head = [], ...records] = cached.rows;
  const c = name => head.indexOf(name);
  const C = { date: c("date"), etab: c("etablissement"), z: c("z"), serveur: c("serveur"), fam: c("famille"), code: c("code_famille"), art: c("article"), id: c("id_article"), q: c("quantite"), ca: c("ca_ttc") };
  if (C.date < 0 || C.serveur < 0 || C.ca < 0) return response({ error: "Onglet Articles_Serveurs non reconnu" }, 502);

  const servers = new Map(), days = new Set(), zs = new Set(), allArticles = new Map();
  let firstDay = "", lastDay = "";
  for (const r of records) {
    const d = day(r[C.date]);
    if (!d || !/^l['’]océan$/i.test(String(r[C.etab] ?? "").trim())) continue;
    if (!firstDay || d < firstDay) firstDay = d;
    if (d > lastDay) lastDay = d;
    if ((from && d < from) || (to && d > to)) continue;
    const name = String(r[C.serveur] ?? "").trim();
    if (!name) continue;
    days.add(d); zs.add(d + "|" + r[C.z]);
    const s = servers.get(name) || { serveur: name, ca_ttc: 0, quantite: 0, jours: new Set(), familles: new Map(), articles: new Map() };
    const q = num(r[C.q]), ca = num(r[C.ca]);
    s.ca_ttc += ca; s.quantite += q; s.jours.add(d);
    const fam = String(r[C.fam] ?? "").trim() || "Sans famille";
    const f = s.familles.get(fam) || { famille: fam, code: r[C.code] === "" ? null : num(r[C.code]), ca_ttc: 0, quantite: 0 };
    f.ca_ttc += ca; f.quantite += q; s.familles.set(fam, f);
    const id = String(r[C.id] ?? "").trim() || String(r[C.art]);
    const a = s.articles.get(id) || { id_article: id, article: String(r[C.art] ?? "").trim(), famille: fam, ca_ttc: 0, quantite: 0 };
    a.ca_ttc += ca; a.quantite += q; s.articles.set(id, a);
    const g = allArticles.get(id) || { id_article: id, article: a.article, famille: fam, ca_ttc: 0, quantite: 0 };
    g.ca_ttc += ca; g.quantite += q; allArticles.set(id, g);
    servers.set(name, s);
  }

  const out = [...servers.values()].map(s => ({
    serveur: s.serveur, ca_ttc: round(s.ca_ttc), quantite: round(s.quantite, 3), jours: s.jours.size,
    familles: [...s.familles.values()].map(f => ({ ...f, ca_ttc: round(f.ca_ttc), quantite: round(f.quantite, 3) })).sort((a, b) => b.ca_ttc - a.ca_ttc),
    articles: [...s.articles.values()].map(a => ({ ...a, ca_ttc: round(a.ca_ttc), quantite: round(a.quantite, 3) })).sort((a, b) => b.ca_ttc - a.ca_ttc || b.quantite - a.quantite).slice(0, 30),
  })).sort((a, b) => b.ca_ttc - a.ca_ttc);

  return response({
    from: from || firstDay, to: to || lastDay, disponible: { du: firstDay, au: lastDay },
    jours: days.size, z: zs.size, ca_ttc: round(out.reduce((t, s) => t + s.ca_ttc, 0)), serveurs: out,
    articles: [...allArticles.values()].map(a => ({ ...a, ca_ttc: round(a.ca_ttc), quantite: round(a.quantite, 3) })).sort((a, b) => b.ca_ttc - a.ca_ttc).slice(0, 50), cache: cacheInfo(cached),
  });
}
