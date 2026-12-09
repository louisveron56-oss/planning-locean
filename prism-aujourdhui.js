/* Prism — bloc « Aujourd'hui » de l'accueil, sous le tableau de bord.
   La vue d'ensemble d'un jour : qui travaille (planning), les réservations
   (à brancher : Overfull via Cashpad), les rendez-vous Google Agenda,
   les événements notés dans le planning et la liste « À faire » partagée.
   Données : /.netlify/functions/today (lecture seule) et /.netlify/functions/todo.
   Styles : prism-ui.css (section « Accueil : Aujourd'hui »). Aucune couleur ici. */
(function () {
  'use strict';
  if (window.__prismToday) return;
  window.__prismToday = true;

  var DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  var MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  function el(tag, cls, txt, parent) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; if (parent) parent.appendChild(e); return e; }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function localISO(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function shift(day, n) { var d = new Date(day + 'T12:00:00'); d.setDate(d.getDate() + n); return localISO(d); }
  function today() { return localISO(new Date()); }
  function dayName(day) {
    var t = today();
    if (day === t) return 'Aujourd’hui';
    if (day === shift(t, 1)) return 'Demain';
    if (day === shift(t, -1)) return 'Hier';
    var d = new Date(day + 'T12:00:00');
    return cap(DAYS[d.getDay()]) + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()];
  }
  function longDate(day) { var d = new Date(day + 'T12:00:00'); return cap(DAYS[d.getDay()]) + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()]; }
  function shortDate(day) { var d = new Date(day + 'T12:00:00'); return d.getDate() + ' ' + MONTHS[d.getMonth()].slice(0, 4).replace(/\.$/, '') + '.'; }
  /* « 18:00 » → minutes ; une fin avant le début passe au lendemain (service du soir jusqu'à 1 h). */
  function mins(t) { var p = String(t).split(':'); return (+p[0]) * 60 + (+p[1] || 0); }
  function span(s) { var a = mins(s.s), b = mins(s.e); if (b <= a) b += 1440; return [a, b]; }
  function hLabel(m) { var h = Math.floor(m / 60) % 24, r = m % 60; return h + 'h' + (r ? String(r).padStart(2, '0') : ''); }
  function hoursFmt(m) { var h = Math.floor(m / 60), r = m % 60; return h + ' h' + (r ? ' ' + String(r).padStart(2, '0') : ''); }

  var state = { day: today(), data: null, todo: null, loading: false, error: '', busy: false };
  var token = null;

  async function auth() {
    var u = window.netlifyIdentity && window.netlifyIdentity.currentUser && window.netlifyIdentity.currentUser();
    if (!u) return null;
    token = await u.jwt();
    return token;
  }
  async function call(url, opts) {
    if (!(await auth())) throw Error('Connexion Prism requise');
    opts = opts || {};
    opts.headers = Object.assign({ Authorization: 'Bearer ' + token }, opts.headers || {});
    opts.cache = 'no-store';
    var r = await fetch(url, opts), j = {};
    try { j = await r.json(); } catch (_) {}
    if (!r.ok || !j.ok) throw Error(j.error || 'Lecture impossible');
    return j;
  }
  async function load() {
    if (state.loading) return;
    if (!(window.netlifyIdentity && window.netlifyIdentity.currentUser && window.netlifyIdentity.currentUser())) return;
    var day = state.day;
    state.loading = true; state.error = ''; render();
    try {
      var res = await Promise.all([
        call('/.netlify/functions/today?date=' + day),
        call('/.netlify/functions/todo?date=' + day).catch(function (e) { return { items: null, error: e.message }; })
      ]);
      if (day !== state.day) return;
      state.data = res[0]; state.todo = res[1].items; state.todoError = res[1].error || '';
    } catch (e) { state.error = e.message || 'Données indisponibles'; state.data = null; }
    finally { state.loading = false; render(); }
  }
  async function todoAction(body) {
    if (state.busy) return;
    state.busy = true;
    try {
      body.date = state.day;
      var j = await call('/.netlify/functions/todo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      state.todo = j.items; state.todoError = '';
    } catch (e) { state.todoError = e.message || 'Enregistrement impossible'; }
    state.busy = false; render();
  }
  function go(day) { state.day = day; state.data = null; state.todo = null; render(); load(); }

  /* ---------- Placement : sous le tableau de bord de l'accueil ---------- */
  function host() {
    var shell = document.querySelector('#module-dashboard .module-shell'); if (!shell) return null;
    var after = document.getElementById('prismOverview') || document.getElementById('prismAccueil'); if (!after) return null;
    var root = document.getElementById('prismToday');
    if (!root) { root = el('section', 'pt-root no-print'); root.id = 'prismToday'; root.setAttribute('aria-label', 'La journée'); }
    if (after.nextSibling !== root) after.parentNode.insertBefore(root, after.nextSibling);
    return root;
  }

  function render() {
    var root = host(); if (!root) return;
    root.replaceChildren();
    var head = el('div', 'pt-head', null, root);
    var tl = el('div', null, null, head);
    el('h2', 'pt-title', dayName(state.day), tl);
    if (dayName(state.day) !== longDate(state.day)) el('p', 'pt-date', longDate(state.day), tl);
    var nav = el('div', 'p-pills pt-nav', null, head); nav.setAttribute('role', 'group'); nav.setAttribute('aria-label', 'Choisir le jour');
    var b1 = el('button', 'p-pill', '‹', nav); b1.type = 'button'; b1.setAttribute('aria-label', 'Jour précédent'); b1.onclick = function () { go(shift(state.day, -1)); };
    var bt = el('button', 'p-pill' + (state.day === today() ? ' is-on' : ''), 'Aujourd’hui', nav); bt.type = 'button'; bt.onclick = function () { go(today()); };
    var b2 = el('button', 'p-pill', '›', nav); b2.type = 'button'; b2.setAttribute('aria-label', 'Jour suivant'); b2.onclick = function () { go(shift(state.day, 1)); };

    if (!state.data) {
      el('p', 'p-muted pt-state', state.error ? 'La journée n’est pas disponible : ' + state.error + '.' : 'Chargement de la journée…', root);
      return;
    }
    var d = state.data, staff = d.planning.staff || [];
    var working = staff.filter(function (p) { return p.shifts.length; });
    var total = 0; working.forEach(function (p) { p.shifts.forEach(function (s) { var x = span(s); total += x[1] - x[0]; }); });
    var agenda = d.agenda || { events: [] }, todo = state.todo || [];
    var openTodo = todo.filter(function (t) { return !t.done; }).length;
    var toSee = (agenda.events || []).length + (d.planningEvents || []).length + openTodo;

    /* Trois chiffres clés */
    var kpis = el('div', 'pt-kpis', null, root);
    kpi(kpis, 'Équipe', working.length ? working.length + (working.length > 1 ? ' personnes' : ' personne') : '—',
      working.length ? hoursFmt(total) + ' planifiées' : (d.planning.saved ? 'personne au planning' : 'planning non saisi'));
    var resv = kpi(kpis, 'Réservations', 'à brancher', 'Overfull via Cashpad');
    resv.classList.add('pt-kpi-pending');
    kpi(kpis, 'À voir', String(toSee), [plural((agenda.events || []).length + (d.planningEvents || []).length, 'rendez-vous', 'rendez-vous'), plural(openTodo, 'tâche', 'tâches')].join(' · '));

    var grid = el('div', 'pt-grid', null, root);
    grid.appendChild(planningCard(d.planning, working, staff));
    grid.appendChild(seeCard(d, agenda, todo));
  }
  function plural(n, one, many) { return n + ' ' + (n > 1 ? many : one); }
  function kpi(parent, label, value, note) {
    var c = el('div', 'p-card p-kpi pt-kpi', null, parent);
    el('span', 'p-kpi-label', label, c);
    el('strong', 'p-kpi-value', value, c);
    el('span', 'p-muted', note, c);
    return c;
  }

  /* ---------- Planning du jour : une ligne par personne sur l'échelle des heures ---------- */
  function planningCard(planning, working, staff) {
    var card = el('div', 'p-card pt-plan');
    var h = el('div', 'pt-card-head', null, card);
    el('h3', 'p-h3', 'Planning', h);
    var open = el('button', 'p-btn pt-link', 'Ouvrir le planning', h); open.type = 'button';
    open.onclick = function () { if (typeof window.navigateApp === 'function') window.navigateApp('planning'); };
    if (!working.length) {
      el('p', 'p-muted', planning.error ? 'Planning illisible pour le moment.' : planning.saved ? 'Personne n’est planifié ce jour-là.' : 'Le planning de cette semaine n’est pas encore saisi.', card);
    } else {
      var lo = 1440 * 2, hi = 0;
      working.forEach(function (p) { p.shifts.forEach(function (s) { var x = span(s); lo = Math.min(lo, x[0]); hi = Math.max(hi, x[1]); }); });
      lo = Math.floor(lo / 60) * 60; hi = Math.ceil(hi / 60) * 60; var range = Math.max(60, hi - lo);
      var step = range > 12 * 60 ? 180 : 120;
      var axis = el('div', 'pt-axis', null, card); el('span', 'pt-name', null, axis);
      var ticks = el('div', 'pt-ticks', null, axis);
      for (var t = lo; t < hi; t += step) el('span', 'pt-tick', hLabel(t), ticks).style.setProperty('--w', (Math.min(step, hi - t) / range * 100) + '%');
      [['salle', 'Salle'], ['cuisine', 'Cuisine']].forEach(function (g) {
        var people = working.filter(function (p) { return p.department === g[0]; });
        if (!people.length) return;
        people.sort(function (a, b) { return span(a.shifts[0])[0] - span(b.shifts[0])[0]; });
        var grp = el('div', 'pt-group is-' + g[0], null, card);
        el('p', 'pt-group-label', g[1] + ' · ' + people.length, grp);
        people.forEach(function (p) {
          var row = el('div', 'pt-row', null, grp);
          el('span', 'pt-name', p.name, row);
          var track = el('div', 'pt-track', null, row), at = lo;
          var times = p.shifts.map(function (s) { return s.s + '–' + s.e; }).join(' · ');
          track.setAttribute('aria-label', p.name + ' : ' + times); track.setAttribute('role', 'img');
          p.shifts.map(span).sort(function (a, b) { return a[0] - b[0]; }).forEach(function (x, i) {
            el('span', 'pt-gap', null, track).style.setProperty('--w', ((x[0] - at) / range * 100) + '%');
            var seg = el('span', 'pt-seg', hLabel(x[0]) + '–' + hLabel(x[1]), track);
            seg.style.setProperty('--w', ((x[1] - x[0]) / range * 100) + '%');
            at = x[1];
          });
          el('span', 'pt-times', times, row);
        });
      });
    }
    var off = {}; staff.filter(function (p) { return !p.shifts.length && p.absence; }).forEach(function (p) { (off[p.absence] = off[p.absence] || []).push(p.name); });
    var keys = Object.keys(off);
    if (keys.length) {
      var o = el('p', 'p-muted pt-off', null, card);
      keys.forEach(function (k, i) { if (i) o.appendChild(document.createTextNode(' · ')); el('b', null, k + ' : ', o); o.appendChild(document.createTextNode(off[k].join(', '))); });
    }
    return card;
  }

  /* ---------- À voir : rendez-vous, événements du planning, à faire ---------- */
  function seeCard(d, agenda, todo) {
    var card = el('div', 'p-card pt-see');
    el('h3', 'p-h3', state.day === today() ? 'À voir aujourd’hui' : 'À voir ce jour-là', card);

    var rdv = el('div', 'pt-block', null, card);
    el('p', 'pt-block-label', 'Rendez-vous', rdv);
    var list = (agenda.events || []).map(function (e) { return { time: e.allDay ? 'Journée' : e.start + (e.end ? '–' + e.end : ''), title: e.title, place: e.place }; })
      .concat((d.planningEvents || []).map(function (e) { return { time: 'Planning', title: e.title, place: e.place }; }));
    if (list.length) {
      var ul = el('ul', 'pt-list', null, rdv);
      list.forEach(function (e) {
        var li = el('li', 'pt-item', null, ul);
        el('span', 'pt-when', e.time, li);
        var tx = el('span', 'pt-what', e.title, li);
        if (e.place) el('small', 'p-muted', e.place, tx);
      });
    } else {
      el('p', 'p-muted', 'Aucun rendez-vous.', rdv);
    }
    if (!agenda.configured) el('p', 'p-muted pt-note', 'Google Agenda : à brancher.', rdv);
    else if (agenda.error) el('p', 'p-muted pt-note', 'Google Agenda illisible pour le moment.', rdv);

    var td = el('div', 'pt-block', null, card);
    el('p', 'pt-block-label', 'À faire', td);
    if (state.todo === null) el('p', 'p-muted', state.todoError ? 'Liste indisponible : ' + state.todoError + '.' : 'Chargement…', td);
    else {
      var ul2 = el('ul', 'pt-list pt-todo', null, td);
      if (!todo.length) el('li', 'p-muted', 'Rien de prévu.', ul2);
      todo.forEach(function (t) {
        var li = el('li', 'pt-item pt-task' + (t.done ? ' is-done' : ''), null, ul2);
        var lab = el('label', 'pt-check', null, li);
        var cb = el('input', null, null, lab); cb.type = 'checkbox'; cb.checked = !!t.done; cb.disabled = state.busy;
        cb.onchange = function () { todoAction({ action: 'toggle', id: t.id, done: cb.checked }); };
        var tx = el('span', 'pt-what', t.text, lab);
        var meta = [];
        if (!t.done && t.date < state.day) meta.push('depuis le ' + shortDate(t.date));
        if (t.done && t.doneBy) meta.push('fait par ' + t.doneBy); else if (t.by) meta.push(t.by);
        if (meta.length) el('small', 'p-muted', meta.join(' · '), tx);
        var del = el('button', 'pt-del', '×', li); del.type = 'button'; del.setAttribute('aria-label', 'Supprimer « ' + t.text + ' »'); del.disabled = state.busy;
        del.onclick = function () { todoAction({ action: 'delete', id: t.id }); };
      });
      var form = el('form', 'pt-add', null, td);
      var input = el('input', 'p-input', null, form); input.type = 'text'; input.maxLength = 200; input.placeholder = 'Ajouter une tâche'; input.setAttribute('aria-label', 'Nouvelle tâche');
      var ok = el('button', 'p-btn p-btn-primary', 'Ajouter', form); ok.type = 'submit'; ok.disabled = state.busy;
      form.onsubmit = function (e) { e.preventDefault(); var v = input.value.trim(); if (v) todoAction({ action: 'add', text: v }); };
      if (state.todoError) el('p', 'p-muted pt-note', state.todoError, td);
    }
    return card;
  }

  function boot() {
    render(); load();
    if (window.netlifyIdentity && window.netlifyIdentity.on) { window.netlifyIdentity.on('init', load); window.netlifyIdentity.on('login', load); }
    var tries = 0, t = setInterval(function () { tries++; if (state.data || tries > 20) clearInterval(t); else { render(); load(); } }, 1500);
    /* L'accueil et les indicateurs se redessinent : on garde le bloc à sa place, en dessous. */
    var shell = document.querySelector('#module-dashboard .module-shell');
    if (shell) new MutationObserver(function () { var r = document.getElementById('prismToday'); var a = document.getElementById('prismOverview') || document.getElementById('prismAccueil'); if (a && r && a.nextSibling !== r) host(); else if (!r) render(); }).observe(shell, { childList: true });
    /* Changement de jour en laissant la page ouverte : on repasse sur le nouveau jour. */
    var last = today();
    setInterval(function () { var t2 = today(); if (t2 !== last) { if (state.day === last) go(t2); last = t2; } }, 60000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
