// Prism — liste « À faire » partagée de l'accueil.
// Écrit uniquement dans son propre stockage Netlify (prism-todo) : rien dans le Google Sheet.
// GET  ?date=AAAA-MM-JJ      → tâches du jour + tâches non faites des jours passés
// POST { action: "add", text, date } | { action: "toggle", id, done } | { action: "delete", id }
// Accès : comptes listés dans SALES_ALLOWED_EMAILS.

import { getUser } from "@netlify/identity";
import { getStore } from "@netlify/blobs";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}
const validDay = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ""));
const who = email => { const n = String(email || "").split("@")[0].split(/[._-]/)[0]; return n ? n.charAt(0).toUpperCase() + n.slice(1) : ""; };

function forDay(items, day) {
  return items
    .filter(it => it.date === day || (!it.done && it.date < day))
    .sort((a, b) => (a.done - b.done) || a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
}

export default async function (request) {
  const user = await getUser();
  if (!user?.email) return json({ error: "Connexion requise" }, 401);
  const allowed = (process.env.SALES_ALLOWED_EMAILS || "").split(",").map(e => e.trim().toLowerCase());
  if (!allowed.includes(user.email.toLowerCase())) return json({ error: "Accès non autorisé" }, 403);

  const store = getStore({ name: "prism-todo", consistency: "strong" });
  const load = async () => (await store.get("items", { type: "json", consistency: "strong" })) || [];

  if (request.method === "GET") {
    const day = new URL(request.url).searchParams.get("date");
    if (!validDay(day)) return json({ error: "Date invalide" }, 400);
    return json({ ok: true, items: forDay(await load(), day) });
  }
  if (request.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);

  let body = {};
  try { body = await request.json(); } catch (_) { return json({ error: "JSON invalide" }, 400); }
  let items = await load();
  const now = new Date().toISOString();

  if (body.action === "add") {
    const text = String(body.text || "").trim().slice(0, 200);
    if (!text) return json({ error: "Texte vide" }, 400);
    if (!validDay(body.date)) return json({ error: "Date invalide" }, 400);
    items.push({ id: "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text, date: body.date, done: false, by: who(user.email), createdAt: now });
  } else if (body.action === "toggle") {
    const it = items.find(x => x.id === body.id); if (!it) return json({ error: "Tâche introuvable" }, 404);
    it.done = !!body.done; it.doneBy = it.done ? who(user.email) : ""; it.doneAt = it.done ? now : "";
    if (it.done && validDay(body.date)) it.date = body.date; // une tâche en retard cochée aujourd'hui reste visible aujourd'hui
  } else if (body.action === "delete") {
    items = items.filter(x => x.id !== body.id);
  } else {
    return json({ error: "Action inconnue" }, 400);
  }
  // Ménage : on oublie les tâches faites depuis plus de 90 jours.
  const cut = new Date(Date.now() - 90 * 86400000).toISOString();
  items = items.filter(x => !x.done || (x.doneAt || x.createdAt) > cut);
  await store.setJSON("items", items);
  return json({ ok: true, items: validDay(body.date) ? forDay(items, body.date) : [] });
}
