// Prism — « Aujourd'hui » sur l'accueil (lecture seule).
// GET /.netlify/functions/today?date=AAAA-MM-JJ
// Renvoie, pour un jour :
//  - l'équipe planifiée (noms, service, horaires, absences) lue dans le planning enregistré.
//    Jamais de taux horaire, de contrat ni d'autre donnée de paie.
//  - les événements notés dans le planning de la semaine ;
//  - les rendez-vous de Google Agenda (adresse iCal secrète dans PRISM_AGENDA_ICS_URL) ;
//  - les réservations : « à brancher » tant qu'Overfull / Cashpad n'est pas relié.
// Accès : comptes listés dans SALES_ALLOWED_EMAILS.

import { getUser } from "@netlify/identity";
import { getStore } from "@netlify/blobs";

const TZ = "Europe/Paris";
const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}

const iso = d => d.toISOString().slice(0, 10);
function addDays(day, n) { const d = new Date(day + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return iso(d); }
function weekday(day) { return new Date(day + "T12:00:00Z").getUTCDay(); } // 0 = dimanche
function mondayOf(day) { const w = weekday(day); return addDays(day, w === 0 ? -6 : 1 - w); }
function daysBetween(a, b) { return Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86400000); }

/* ---------- Planning ---------- */
async function planningFor(day) {
  const store = getStore({ name: "locean-planning", consistency: "strong" });
  const monday = mondayOf(day);
  const [team, week] = await Promise.all([
    store.get("team", { type: "json", consistency: "strong" }),
    store.get(`weeks/${monday}`, { type: "json", consistency: "strong" })
  ]);
  const di = (weekday(day) + 6) % 7; // 0 = lundi, comme le planning
  const staff = [];
  if (Array.isArray(team) && week && week.data) {
    team.forEach((emp, ei) => {
      if (!emp || emp.hidden || !emp.name) return;
      const cell = week.data[ei] && week.data[ei][di];
      if (!cell) return;
      const shifts = (Array.isArray(cell.shifts) ? cell.shifts : [])
        .filter(s => s && /^\d{1,2}:\d{2}$/.test(s.s || "") && /^\d{1,2}:\d{2}$/.test(s.e || ""))
        .map(s => ({ s: s.s, e: s.e }));
      const status = String(cell.status || "");
      const absence = shifts.length ? "" : (cell.x ? "Repos" : (status && !/^Coupure/.test(status) ? status : ""));
      if (!shifts.length && !absence) return;
      // Seulement le nom, le service et les horaires : rien sur la paie.
      staff.push({ name: String(emp.name).trim(), department: emp.department === "cuisine" ? "cuisine" : "salle", shifts, absence });
    });
  }
  const manual = Array.isArray(week?.manualEvents) ? week.manualEvents : [];
  return { saved: !!(week && week.data), savedAt: week?.savedAt || "", staff, manual };
}

/* Les événements du planning ont une date libre (« samedi 12 », « 12/12 », « 2026-12-12 »…) :
   on garde ceux qui désignent clairement ce jour. */
function manualForDay(items, day) {
  const d = new Date(day + "T12:00:00Z"), dd = d.getUTCDate(), mm = d.getUTCMonth() + 1;
  const name = DAYS[d.getUTCDay()], month = MONTHS[d.getUTCMonth()];
  const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  return items.filter(it => {
    const t = norm(it.date);
    if (!t) return false;
    if (t.includes(day)) return true;
    if (new RegExp("(^|\\D)0?" + dd + "\\s*/\\s*0?" + mm + "(\\D|$)").test(t)) return true;
    if (new RegExp("(^|\\D)0?" + dd + "\\s+" + norm(month)).test(t)) return true;
    if (t.includes(norm(name)) && !/\d/.test(t)) return true;
    if (t.includes(norm(name)) && new RegExp("(^|\\D)0?" + dd + "(\\D|$)").test(t)) return true;
    return false;
  }).map(it => ({ title: String(it.name || "Événement"), place: String(it.lieu || ""), when: String(it.date || "") }));
}

/* ---------- Google Agenda (iCal) ---------- */
function unfold(text) { return text.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, ""); }
function unescape(v) { return String(v || "").replace(/\\n/gi, " ").replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\\\/g, "\\").trim(); }
function parseProp(line) {
  const i = line.indexOf(":"); if (i < 0) return null;
  const head = line.slice(0, i), value = line.slice(i + 1);
  const parts = head.split(";"), params = {};
  parts.slice(1).forEach(p => { const k = p.indexOf("="); if (k > 0) params[p.slice(0, k).toUpperCase()] = p.slice(k + 1); });
  return { name: parts[0].toUpperCase(), params, value };
}
const parisFmt = new Intl.DateTimeFormat("fr-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/* Date iCal → { day: AAAA-MM-JJ, time: HH:MM | "" } à l'heure de Paris. */
function icsDate(prop) {
  if (!prop) return null;
  const v = prop.value.trim();
  let m = v.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m || prop.params.VALUE === "DATE") { m = m || v.match(/^(\d{4})(\d{2})(\d{2})/); return m ? { day: `${m[1]}-${m[2]}-${m[3]}`, time: "", allDay: true } : null; }
  m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
  if (!m) return null;
  if (m[7] === "Z") {
    const parts = Object.fromEntries(parisFmt.formatToParts(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]))).map(p => [p.type, p.value]));
    return { day: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}`, allDay: false };
  }
  return { day: `${m[1]}-${m[2]}-${m[3]}`, time: `${m[4]}:${m[5]}`, allDay: false };
}
function parseRule(v) { const r = {}; String(v || "").split(";").forEach(p => { const [k, x] = p.split("="); if (k) r[k.toUpperCase()] = x; }); return r; }
const BYDAY = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

/* Le jour « day » est-il une occurrence de la règle ? */
function ruleMatches(rule, start, day) {
  const freq = rule.FREQ, step = Math.max(1, +rule.INTERVAL || 1);
  const days = rule.BYDAY ? rule.BYDAY.split(",").map(x => BYDAY[x.slice(-2)]).filter(x => x != null) : null;
  const diff = daysBetween(start, day);
  if (diff < 0) return false;
  const s = new Date(start + "T12:00:00Z"), d = new Date(day + "T12:00:00Z");
  if (freq === "DAILY") return diff % step === 0 && (!days || days.includes(d.getUTCDay()));
  if (freq === "WEEKLY") {
    const weeks = Math.floor(daysBetween(mondayOf(start), mondayOf(day)) / 7);
    return weeks % step === 0 && (days ? days.includes(d.getUTCDay()) : d.getUTCDay() === s.getUTCDay());
  }
  const months = (d.getUTCFullYear() - s.getUTCFullYear()) * 12 + d.getUTCMonth() - s.getUTCMonth();
  if (freq === "MONTHLY") {
    if (months % step !== 0) return false;
    if (rule.BYMONTHDAY) return rule.BYMONTHDAY.split(",").map(Number).includes(d.getUTCDate());
    if (rule.BYDAY) { // ex. 2TU, -1FR
      return rule.BYDAY.split(",").some(x => {
        const mm = x.match(/^([+-]?\d)?(MO|TU|WE|TH|FR|SA|SU)$/); if (!mm || BYDAY[mm[2]] !== d.getUTCDay()) return false;
        if (!mm[1]) return true;
        const n = +mm[1], dom = d.getUTCDate(), dim = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
        return n > 0 ? Math.ceil(dom / 7) === n : Math.ceil((dim - dom + 1) / 7) === -n;
      });
    }
    return d.getUTCDate() === s.getUTCDate();
  }
  if (freq === "YEARLY") return months % (12 * step) === 0 && d.getUTCDate() === s.getUTCDate();
  return false;
}
function occursOn(ev, day) {
  if (ev.exdates.has(day)) return false;
  const start = ev.start.day;
  const span = ev.end && ev.start.allDay ? Math.max(1, daysBetween(start, ev.end.day)) : 1;
  if (!ev.rule) return daysBetween(start, day) >= 0 && daysBetween(start, day) < span;
  const rule = ev.rule;
  if (rule.UNTIL) { const u = icsDate({ value: rule.UNTIL, params: {} }); if (u && day > u.day) return false; }
  if (rule.COUNT) { // on compte les occurrences jusqu'au jour demandé (au plus 4 ans)
    const limit = +rule.COUNT; let n = 0;
    for (let x = start, i = 0; x <= day && i < 1500; x = addDays(x, 1), i++) {
      if (ruleMatches(rule, start, x)) { n++; if (n > limit) return false; if (x === day) return !ev.exdates.has(day); }
    }
    return false;
  }
  return ruleMatches(rule, start, day);
}
async function agendaFor(day) {
  const url = process.env.PRISM_AGENDA_ICS_URL;
  if (!url) return { configured: false, events: [] };
  const res = await fetch(url, { headers: { Accept: "text/calendar" } });
  if (!res.ok) throw new Error("Agenda illisible (" + res.status + ")");
  const lines = unfold(await res.text()).split("\n");
  const events = [], moved = new Map();
  let cur = null;
  for (const line of lines) {
    if (line === "BEGIN:VEVENT") { cur = { exdates: new Set() }; continue; }
    if (line === "END:VEVENT") {
      if (cur && cur.start && cur.status !== "CANCELLED") {
        if (cur.recurrenceId) { const k = cur.uid + "|" + cur.recurrenceId.day; moved.set(k, cur); }
        else events.push(cur);
      }
      cur = null; continue;
    }
    if (!cur) continue;
    const p = parseProp(line); if (!p) continue;
    if (p.name === "DTSTART") cur.start = icsDate(p);
    else if (p.name === "DTEND") cur.end = icsDate(p);
    else if (p.name === "SUMMARY") cur.title = unescape(p.value);
    else if (p.name === "LOCATION") cur.place = unescape(p.value);
    else if (p.name === "UID") cur.uid = p.value;
    else if (p.name === "STATUS") cur.status = p.value.toUpperCase();
    else if (p.name === "RRULE") cur.rule = parseRule(p.value);
    else if (p.name === "RECURRENCE-ID") cur.recurrenceId = icsDate(p);
    else if (p.name === "EXDATE") p.value.split(",").forEach(v => { const x = icsDate({ value: v, params: p.params }); if (x) cur.exdates.add(x.day); });
  }
  const out = [];
  for (const ev of events) {
    if (!occursOn(ev, day)) continue;
    if (moved.has(ev.uid + "|" + day)) continue; // occurrence déplacée : la version modifiée la remplace
    out.push(ev);
  }
  for (const ev of moved.values()) if (ev.start && occursOn({ ...ev, rule: null }, day)) out.push(ev);
  return {
    configured: true,
    events: out.map(ev => ({
      title: ev.title || "Sans titre",
      place: ev.place || "",
      allDay: !!ev.start.allDay,
      start: ev.start.allDay ? "" : ev.start.time,
      end: ev.end && !ev.end.allDay && ev.end.day === day ? ev.end.time : ""
    })).sort((a, b) => (a.allDay === b.allDay ? a.start.localeCompare(b.start) : a.allDay ? -1 : 1))
  };
}

export default async function (request) {
  if (request.method !== "GET") return json({ error: "Méthode non autorisée" }, 405);
  const user = await getUser();
  if (!user?.email) return json({ error: "Connexion requise" }, 401);
  const allowed = (process.env.SALES_ALLOWED_EMAILS || "").split(",").map(e => e.trim().toLowerCase());
  if (!allowed.includes(user.email.toLowerCase())) return json({ error: "Accès non autorisé" }, 403);

  const day = new URL(request.url).searchParams.get("date") || "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return json({ error: "Date invalide" }, 400);

  const [planning, agenda] = await Promise.allSettled([planningFor(day), agendaFor(day)]);
  const p = planning.status === "fulfilled" ? planning.value : null;
  return json({
    ok: true,
    date: day,
    planning: p ? { saved: p.saved, savedAt: p.savedAt, staff: p.staff } : { saved: false, error: "Planning illisible", staff: [] },
    planningEvents: p ? manualForDay(p.manual, day) : [],
    agenda: agenda.status === "fulfilled" ? agenda.value : { configured: true, error: agenda.reason?.message || "Agenda illisible", events: [] },
    reservations: { connected: false, source: "Overfull via Cashpad" }
  });
}
