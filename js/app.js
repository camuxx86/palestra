(function () {
  'use strict';
  const L = window.Logic, X = window.Exercises, BODY = window.BODY, DR = window.Drawings;
  const KEY = 'palestra.v1';
  const DAY_SHORT = ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'];
  const WEEK_LETTERS = ['L', 'M', 'M', 'G', 'V', 'S', 'D'];

  // ---------- stato ----------
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const d = JSON.parse(raw);
        return Object.assign(L.emptyData(), d, { settings: Object.assign(L.emptyData().settings, { sound: true, watchReminder: true }, d.settings || {}) });
      }
    } catch (e) { /* dati illeggibili: si riparte vuoti */ }
    const d = L.emptyData();
    d.settings.sound = true; d.settings.watchReminder = true;
    return d;
  }
  let S = load();
  function save() { localStorage.setItem(KEY, JSON.stringify(S)); }

  const ui = { tab: 'oggi', screen: null, tplId: null, sessionId: null, progEx: null, pick: null, group: 'Tutti', q: '', timerEndShown: 0, watchHint: false };

  // ---------- utilità ----------
  const $ = s => document.querySelector(s);
  const toTop = () => { $('#app').scrollTop = 0; };
  // Misure dello schermo (per diagnosticare spazi vuoti su iOS).
  function screenInfo() {
    const p = document.createElement('div');
    p.style.cssText = 'position:fixed;top:0;left:0;width:0;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);visibility:hidden';
    document.body.appendChild(p);
    const cs = getComputedStyle(p); const st = parseFloat(cs.paddingTop), sb = parseFloat(cs.paddingBottom); p.remove();
    const vv = window.visualViewport ? Math.round(window.visualViewport.height) : '-';
    return `schermo ${screen.width}×${screen.height} · finestra ${innerWidth}×${innerHeight} · vv ${vv} · body ${Math.round(document.body.getBoundingClientRect().height)} · nav ${Math.round($('#nav').getBoundingClientRect().bottom)} · safe ${st}/${sb} · ${standalone ? 'app' : 'browser'}`;
  }
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const exById = id => (S.exercises || []).find(e => e.id === id) || X.LIBRARY.find(e => e.id === id) || { id, name: id, group: '', type: 'peso', p: [], s: [] };
  const allExercises = () => X.LIBRARY.concat(S.exercises || []);
  const tplById = id => S.templates.find(t => t.id === id);
  const fmtDate = t => new Date(t).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' });
  const fmtDur = ms => { const m = Math.round(ms / 60000); return m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : m + ' min'; };
  const fmtClock = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast._h); toast._h = setTimeout(() => { t.hidden = true; }, 2600);
  }

  // ---------- audio e schermo acceso ----------
  let actx = null;
  function unlockAudio() {
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended' || actx.state === 'interrupted') actx.resume();
    } catch (e) { /* niente audio */ }
  }
  document.addEventListener('pointerdown', unlockAudio, { passive: true });
  document.addEventListener('touchend', unlockAudio, { passive: true });
  document.addEventListener('click', unlockAudio, true);
  function beep() {
    if (!S.settings.sound || !actx) return;
    const now = actx.currentTime;
    [0, 0.25, 0.5].forEach((d, i) => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.frequency.value = i === 2 ? 1320 : 880;
      g.gain.setValueAtTime(0.0001, now + d);
      g.gain.exponentialRampToValueAtTime(0.4, now + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + d + 0.2);
      o.connect(g).connect(actx.destination); o.start(now + d); o.stop(now + d + 0.22);
    });
  }
  let wakeLock = null;
  async function keepAwake(on) {
    try {
      if (on && 'wakeLock' in navigator && !wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      } else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
    } catch (e) { wakeLock = null; }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { if (S.active) keepAwake(true); tick(); }
  });

  // ---------- timer di recupero (basato sull'orario di fine) ----------
  function startRest(sec) {
    if (!S.active || !sec) return;
    S.active.timerEnd = Date.now() + sec * 1000; S.active.timerTotal = sec; save(); tick();
  }
  // Il markup del timer si costruisce una volta sola: a ogni tick si aggiornano solo
  // orologio e barra, così i pulsanti −15/+15/Salta non spariscono durante il tocco.
  let timerMode = null;
  function tick() {
    const el = $('#timer');
    const a = S.active;
    if (!a || !a.timerEnd) {
      if (ui.timerEndShown && Date.now() - ui.timerEndShown < 2500) return;
      el.hidden = true; timerMode = null; return;
    }
    const left = (a.timerEnd - Date.now()) / 1000;
    if (left <= 0) {
      a.timerEnd = null; save(); beep();
      ui.timerEndShown = Date.now();
      el.className = 'end'; el.hidden = false; timerMode = 'end';
      el.innerHTML = '<div class="t">0:00</div><div class="grow"><b>Recupero finito</b><div class="small muted">Vai con la prossima serie</div></div>';
      return;
    }
    if (timerMode !== 'run') {
      el.className = ''; el.hidden = false; timerMode = 'run';
      el.innerHTML = `<div><div class="small muted">Recupero</div><div class="t"></div></div>
        <div class="grow"><div class="row" style="justify-content:flex-end;gap:6px">
          <button class="btn ghost sm" data-act="rest" data-d="-15">−15</button>
          <button class="btn ghost sm" data-act="rest" data-d="15">+15</button>
          <button class="btn sm" data-act="rest" data-d="skip">Salta</button></div>
          <div class="bar"><i></i></div></div>`;
    }
    const pct = Math.max(0, Math.min(100, 100 - left / a.timerTotal * 100));
    el.querySelector('.t').textContent = fmtClock(left);
    el.querySelector('.bar i').style.width = pct + '%';
  }
  setInterval(tick, 250);

  // ---------- disegni: mappa muscoli ----------
  function bodySvg(view, p, s) {
    const data = view === 'front' ? BODY.anteriorData : BODY.posteriorData;
    const neutral = new Set(['head', 'neck', 'knees', 'left-soleus', 'right-soleus']);
    const polys = data.flatMap(m => m.svgPoints.map(pt => {
      let fill = '#2c3036';
      if (p.includes(m.muscle) || ((m.muscle === 'left-soleus' || m.muscle === 'right-soleus') && p.includes('calves'))) fill = '#d4ff3a';
      else if (s.includes(m.muscle) || ((m.muscle === 'left-soleus' || m.muscle === 'right-soleus') && s.includes('calves'))) fill = '#6f8a1e';
      else if (neutral.has(m.muscle)) fill = '#3a3e44';
      return `<polygon points="${pt.trim()}" fill="${fill}" stroke="#0e0f11" stroke-width=".4"/>`;
    })).join('');
    return `<svg viewBox="0 0 100 200">${polys}</svg>`;
  }
  function photosHtml(ex) {
    const urls = X.imgUrls(ex);
    if (urls.length) {
      return `<div class="photos"><img crossorigin="anonymous" src="${urls[0]}" alt="${esc(ex.name)}: inizio" onerror="this.closest('.photos').classList.add('noimg')">
        <img crossorigin="anonymous" class="f1" src="${urls[1]}" alt="${esc(ex.name)}: fine" onerror="this.remove()"><span class="cap">inizio ⇄ fine</span></div>`;
    }
    const dr = DR.forExercise(ex.id);
    if (dr) return `<div class="photos drawn">${dr[0]}<div class="f1" style="position:absolute;inset:0">${dr[1]}</div></div>`;
    return '';
  }

  // ---------- schermate ----------
  function render() {
    const app = $('#app');
    let html = '';
    if (ui.tab === 'oggi') html = S.active ? viewWorkout() : viewToday();
    else if (ui.tab === 'schede') html = ui.tplId ? viewTemplate() : viewTemplates();
    else if (ui.tab === 'progressi') html = ui.sessionId ? viewSession() : viewProgress();
    else if (ui.tab === 'altro') html = viewMore();
    app.innerHTML = html;
    renderNav();
    if (ui.tab === 'altro') $('#scrinfo').textContent = 'Versione 5 · ' + screenInfo();
    tick();
  }

  function renderNav() {
    const ico = {
      oggi: '<path d="M3 10h2v4H3zM19 10h2v4h-2zM6 7h2v10H6zM16 7h2v10h-2zM8 12h8"/>',
      schede: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>',
      progressi: '<path d="M4 19V5M4 19h16M8 15l4-5 3 3 4-6"/>',
      altro: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>'
    };
    const lbl = { oggi: S.active ? 'Allenamento' : 'Oggi', schede: 'Schede', progressi: 'Progressi', altro: 'Altro' };
    $('#nav').innerHTML = Object.keys(ico).map(k =>
      `<button class="${ui.tab === k ? 'on' : ''}" data-act="tab" data-tab="${k}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">${ico[k]}</svg>${lbl[k]}</button>`).join('');
  }

  function weekStrip(plan) {
    const todayKey = L.dayKey(Date.now());
    return '<div class="week">' + plan.map((p, i) => {
      const t = p.templateId ? tplById(p.templateId) : null;
      const letter = t ? esc(t.name.replace(/^Seduta\s+/i, '').slice(0, 2)) : '';
      return `<div class="d ${p.status} ${p.date === todayKey ? 'today' : ''}"><span>${WEEK_LETTERS[i]}</span><i>${letter}</i></div>`;
    }).join('') + '</div>';
  }

  function tplSummary(t) {
    return t.items.filter(i => !i.optional).map(i => exById(i.exId).name).filter((v, i, a) => a.indexOf(v) === i).join(' · ');
  }

  function viewToday() {
    let h = '';
    const now = new Date();
    h += `<div class="muted small">${now.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}</div><h1>Oggi</h1>`;
    if (isIOS && !standalone) {
      h += `<div class="banner"><b>Installala sulla schermata Home:</b> tocca Condividi → "Aggiungi alla schermata Home", poi usa sempre l'icona. I dati di Safari e quelli dell'app installata sono separati.</div>`;
    }
    if (!S.templates.length) {
      h += `<div class="card"><b>Nessuna scheda</b><div class="small muted" style="margin:4px 0 8px">Importa il file della tua scheda oppure creane una.</div>
        <button class="btn block" data-act="import">Importa scheda</button>
        <button class="btn ghost block" data-act="newTpl">Crea una scheda</button></div>`;
      return h;
    }
    const exType = id => exById(id).type;
    const { plan, dropped } = L.planWeek(S.templates, S.sessions, S.skips, now, exType);
    h += weekStrip(plan);
    const tk = L.dayKey(now);
    const today = plan.find(p => p.date === tk);
    if (today.templateId && (today.status === 'previsto' || today.status === 'recupero')) {
      const t = tplById(today.templateId);
      h += `<div class="card hero"><div class="row"><b style="font-size:20px">${esc(t.name)}</b>${today.status === 'recupero' ? '<span class="pill warn">recupero</span>' : ''}</div>
        <div class="small muted">${esc(tplSummary(t))}</div>
        <button class="btn block" data-act="start" data-id="${t.id}">Inizia allenamento</button>
        <button class="btn ghost block" data-act="skipToday" data-id="${t.id}">Ho saltato oggi</button></div>`;
    } else if (today.status === 'fatto') {
      h += `<div class="card hero"><b style="font-size:18px">Fatto ✓</b><div class="small muted">${esc((tplById(today.templateId) || {}).name || '')} completata. Buon recupero.</div></div>`;
    } else if (today.status === 'saltato') {
      h += `<div class="card"><b>Oggi saltato</b><div class="small muted">La settimana è stata riorganizzata.</div><button class="btn ghost block" data-act="unskip">Annulla "Ho saltato"</button></div>`;
    } else {
      const next = plan.find(p => p.date > tk && p.templateId);
      h += `<div class="card"><b style="font-size:18px">Riposo</b><div class="small muted">${next ? 'Prossima: ' + esc(tplById(next.templateId).name) + ' ' + DAY_SHORT[next.day].toLowerCase() : 'Settimana completata.'} · camminata 8.000–10.000 passi</div></div>`;
    }
    if (dropped.length) h += `<div class="small muted" style="margin:-2px 2px 8px">Non entra più in settimana: ${dropped.map(id => esc(tplById(id).name)).join(', ')}.</div>`;
    h += '<h2>TUTTE LE SEDUTE</h2>';
    for (const t of S.templates) {
      const last = S.sessions.filter(s => s.templateId === t.id).sort((a, b) => b.start - a.start)[0];
      h += `<div class="card row"><div class="grow"><b>${esc(t.name)}</b> <span class="pill">${(t.days || []).map(d => DAY_SHORT[d].toLowerCase()).join(', ') || '—'}</span>
        <div class="small muted">${last ? 'ultima: ' + fmtDate(last.start) : 'mai fatta'}</div></div>
        <button class="btn ghost sm" data-act="start" data-id="${t.id}">Inizia</button></div>`;
    }
    return h;
  }

  function setFields(type) {
    if (type === 'peso') return [['kg', 'kg'], ['reps', 'rip']];
    if (type === 'corpo') return [['reps', 'rip']];
    if (type === 'tempo') return [['sec', 's']];
    return [['min', 'min'], ['km', 'km']];
  }

  function viewWorkout() {
    const a = S.active;
    let h = `<div class="row"><span class="muted small">${esc(a.name)} · iniziato ${new Date(a.start).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}</span>
      <button class="link" data-act="finish">Termina</button></div>`;
    if (ui.watchHint && S.settings.watchReminder) h += `<div class="banner row"><span>⌚ Avvia "Forza tradizionale" sul Watch</span><button class="link" data-act="hideWatch">OK</button></div>`;
    const t = tplById(a.templateId);
    if (t && t.note) h += `<div class="small muted" style="margin:4px 2px 10px">${esc(t.note)}</div>`;
    a.items.forEach((it, i) => {
      const ex = exById(it.exId);
      const inSS = it.ssNext || (i > 0 && a.items[i - 1].ssNext);
      const flds = setFields(ex.type);
      h += `<div class="ex ${inSS ? 'ss' : ''} ${it.optional ? 'opt' : ''}">
        <div class="row"><button class="name" data-act="exinfo" data-id="${ex.id}" data-i="${i}">${esc(ex.name)}</button>
        <span class="small muted">${it.rest ? 'rec. ' + fmtClock(it.rest) : ''}${it.ssNext ? ' <span class="pill warn">→ superserie</span>' : ''}${it.optional ? ' <span class="pill">facoltativo</span>' : ''}</span></div>
        <div class="small muted">Obiettivo ${esc(L.targetText(Object.assign({}, it, { sets: it.tsets }), ex.type))}</div>
        ${it.lastText ? `<div class="small muted">Ultima volta: ${esc(it.lastText)}</div>` : ''}
        ${it.hint ? `<div class="hint">↑ L'ultima volta hai chiuso tutte le serie a ${L.fmtNum(it.hint.from)} kg: puoi salire a ${L.fmtNum(it.hint.to)} kg</div>` : ''}`;
      it.sets.forEach((s, j) => {
        h += `<div class="set ${flds.length === 1 ? 'one' : ''} ${ex.type === 'peso' ? 'w' : ''} ${s.done ? 'done' : ''}"><span class="n">${j + 1}</span>` +
          flds.map(([f, u]) => f === 'kg'
            // peso con − / + di un gradino
            ? `<div class="fld kgf"><button class="adj" data-act="adj" data-i="${i}" data-j="${j}" data-s="-1" aria-label="meno peso">−</button><input inputmode="decimal" placeholder="kg" enterkeyhint="done" data-in="${i}.${j}.${f}" value="${esc(L.fmtNum(s[f]))}"><button class="adj" data-act="adj" data-i="${i}" data-j="${j}" data-s="1" aria-label="più peso">+</button></div>`
            : `<div class="fld"><input inputmode="decimal" enterkeyhint="done" data-in="${i}.${j}.${f}" value="${esc(L.fmtNum(s[f]))}"><span>${u}</span></div>`).join('') +
          `<button class="chk" data-act="done" data-i="${i}" data-j="${j}">${s.done ? '✓' : '○'}</button></div>`;
      });
      h += `<div class="setbar"><button class="link small" data-act="addSet" data-i="${i}">+ serie</button>${it.sets.length > 1 ? `<button class="link small muted" style="color:var(--muted)" data-act="delSet" data-i="${i}">− serie</button>` : ''}</div></div>`;
    });
    h += `<button class="btn ghost block" data-act="pickForWorkout">+ Aggiungi esercizio</button>
      <button class="btn block" data-act="finish" style="margin-top:14px">Termina e salva</button>
      <button class="btn danger block" data-act="discard">Annulla allenamento</button>`;
    return h;
  }

  function viewTemplates() {
    let h = '<h1>Schede</h1>';
    if (!S.templates.length) h += '<div class="empty">Nessuna scheda. Importala da Altro → Importa, oppure creane una.</div>';
    for (const t of S.templates) {
      h += `<div class="card tap row" data-act="openTpl" data-id="${t.id}"><div class="grow"><b>${esc(t.name)}</b> <span class="pill">${(t.days || []).map(d => DAY_SHORT[d].toLowerCase()).join(', ') || 'nessun giorno'}</span>
        <div class="small muted">${t.items.length} esercizi · ${esc(tplSummary(t))}</div></div><span class="muted">›</span></div>`;
    }
    h += '<button class="btn ghost block" data-act="newTpl">+ Nuova scheda</button>';
    return h;
  }

  function viewTemplate() {
    const t = tplById(ui.tplId);
    if (!t) { ui.tplId = null; return viewTemplates(); }
    const order = [1, 2, 3, 4, 5, 6, 0];
    let h = `<div class="row"><button class="link" data-act="back">‹ Schede</button><button class="link" data-act="renameTpl">Rinomina</button></div>
      <h1>${esc(t.name)}</h1>
      <div class="small muted">Giorni</div>
      <div class="days">${order.map((d, k) => `<button class="${(t.days || []).includes(d) ? 'on' : ''}" data-act="toggleDay" data-d="${d}">${WEEK_LETTERS[k]}</button>`).join('')}</div>`;
    if (t.note) h += `<div class="small muted" style="margin-bottom:10px">${esc(t.note)}</div>`;
    t.items.forEach((it, i) => {
      const ex = exById(it.exId);
      h += `<div class="ex ${it.ssNext || (i > 0 && t.items[i - 1].ssNext) ? 'ss' : ''}"><div class="row">
        <div class="grow tap" data-act="editItem" data-i="${i}"><b>${esc(ex.name)}</b>
        <div class="small muted">${X.TYPES[ex.type]} · ${esc(L.targetText(it, ex.type))}${it.rest ? ' · rec. ' + fmtClock(it.rest) : ''}${it.ssNext ? ' · <span style="color:var(--warn)">superserie ↓</span>' : ''}${it.optional ? ' · facoltativo' : ''}</div></div>
        <div style="display:flex;gap:2px"><button class="btn ghost sm" data-act="moveItem" data-i="${i}" data-d="-1">↑</button><button class="btn ghost sm" data-act="moveItem" data-i="${i}" data-d="1">↓</button></div></div></div>`;
    });
    h += `<button class="btn ghost block" data-act="pickForTpl">+ Aggiungi esercizio</button>
      <button class="btn danger block" data-act="delTpl" style="margin-top:22px">Elimina scheda</button>`;
    return h;
  }

  function viewProgress() {
    let h = '<h1>Progressi</h1>';
    const used = [...new Set(S.sessions.flatMap(s => s.items.map(i => i.exId)))];
    if (!used.length) return h + '<div class="empty">Qui vedrai grafici e record dopo i primi allenamenti.</div>';
    if (!ui.progEx || !used.includes(ui.progEx)) ui.progEx = used[0];
    const ex = exById(ui.progEx);
    h += `<select class="big" data-change="progEx">${used.map(id => `<option value="${id}" ${id === ui.progEx ? 'selected' : ''}>${esc(exById(id).name)}</option>`).join('')}</select>`;
    const pts = L.progressSeries(S.sessions, ex.id, ex.type);
    h += `<div class="card"><div class="small muted">${L.metricLabel(ex.type)}</div>${chart(pts)}</div>`;
    const pr = L.personalRecords(S.sessions, ex.id, ex.type);
    const k = [];
    if (ex.type === 'peso') { k.push([pr.kg, 'kg max']); k.push([pr.e1rm, 'massimale stimato']); k.push([pr.volumeSerie, 'kg×rip in una serie']); }
    else if (ex.type === 'corpo') k.push([pr.reps, 'ripetizioni max']);
    else if (ex.type === 'tempo') k.push([pr.sec, 'secondi max']);
    else { k.push([pr.min, 'minuti max']); k.push([pr.km, 'km max']); }
    h += '<div class="kpis">' + k.map(([r, l]) => `<div class="kpi"><b>${r ? L.fmtNum(r.v) : '—'}</b><span>${l}</span></div>`).join('') + '</div>';
    h += '<h2>STORICO ALLENAMENTI</h2>';
    for (const s of S.sessions.slice().sort((a, b) => b.start - a.start).slice(0, 60)) {
      const vol = L.sessionVolume(s);
      h += `<div class="card tap row" data-act="openSession" data-id="${s.id}"><div class="grow"><b>${esc(s.name)}</b><div class="small muted">${fmtDate(s.start)} · ${fmtDur(s.end - s.start)}</div></div>
        <span class="pill">${vol ? L.fmtNum(Math.round(vol / 100) / 10) + ' t' : s.items.length + ' es.'}</span></div>`;
    }
    return h;
  }

  function chart(pts) {
    if (pts.length < 2) return '<div class="small muted" style="padding:20px 0;text-align:center">Servono almeno 2 allenamenti per il grafico.</div>';
    const W = 320, H = 150, P = 18;
    const vs = pts.map(p => p.v), min = Math.min(...vs), max = Math.max(...vs), span = (max - min) || 1;
    const x = i => P + i * (W - 2 * P) / (pts.length - 1);
    const y = v => H - P - (v - min) / span * (H - 2 * P - 10);
    const line = pts.map((p, i) => x(i).toFixed(1) + ',' + y(p.v).toFixed(1)).join(' ');
    const last = pts[pts.length - 1];
    const d = t => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
    return `<svg class="chart" viewBox="0 0 ${W} ${H}">
      <line x1="${P}" y1="${y(max)}" x2="${W - P}" y2="${y(max)}" stroke="#2a2e33"/><line x1="${P}" y1="${y(min)}" x2="${W - P}" y2="${y(min)}" stroke="#2a2e33"/>
      <polyline fill="none" stroke="#d4ff3a" stroke-width="2.5" stroke-linejoin="round" points="${line}"/>
      ${pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.v)}" r="${i === pts.length - 1 ? 4.5 : 2.5}" fill="#d4ff3a"/>`).join('')}
      <text x="${W - P}" y="${y(last.v) - 9}" fill="#f2f3f5" font-size="12" font-weight="700" text-anchor="end">${L.fmtNum(last.v)}</text>
      <text x="${P}" y="${H - 2}" fill="#8b9097" font-size="10">${d(pts[0].t)}</text>
      <text x="${W - P}" y="${H - 2}" fill="#8b9097" font-size="10" text-anchor="end">${d(last.t)}</text></svg>`;
  }

  function viewSession() {
    const s = S.sessions.find(x => x.id === ui.sessionId);
    if (!s) { ui.sessionId = null; return viewProgress(); }
    let h = `<button class="link" data-act="back">‹ Progressi</button><h1>${esc(s.name)}</h1>
      <div class="small muted" style="margin-bottom:10px">${fmtDate(s.start)} · ${fmtDur(s.end - s.start)}</div>`;
    for (const it of s.items) {
      const ex = exById(it.exId);
      const f = setFields(ex.type);
      h += `<div class="card"><b>${esc(ex.name)}</b><div class="small muted">${it.sets.map(st => f.map(([k, u]) => L.fmtNum(st[k]) + ' ' + u).join(' × ')).join(' · ')}</div></div>`;
    }
    h += '<button class="btn danger block" data-act="delSession">Elimina allenamento</button>';
    return h;
  }

  function viewMore() {
    const lb = S.settings.lastBackup;
    const old = !lb || Date.now() - lb > 7 * 864e5;
    return `<h1>Altro</h1>
      <h2>BACKUP</h2>
      <div class="card tap row" data-act="export"><div><b>Esporta dati</b><div class="small muted">Salva un file in File / iCloud Drive</div></div><span>›</span></div>
      <div class="card tap row" data-act="import"><div><b>Importa dati o scheda</b><div class="small muted">Da un file .json</div></div><span>›</span></div>
      <div class="card small ${old ? '' : 'muted'}" style="${old ? 'color:var(--warn)' : ''}">${lb ? 'Ultimo backup: ' + fmtDate(lb) : 'Nessun backup ancora'}${old && S.sessions.length ? ' · fanne uno' : ''}</div>
      <h2>IMPOSTAZIONI</h2>
      <div class="card row"><span>Recupero predefinito</span><span><button class="btn ghost sm" data-act="defRest" data-d="-15">−</button> <b>${fmtClock(S.settings.defaultRest)}</b> <button class="btn ghost sm" data-act="defRest" data-d="15">+</button></span></div>
      <div class="card row tap" data-act="toggleSet" data-k="sound"><span>Suono fine recupero</span><b style="color:${S.settings.sound ? 'var(--accent)' : 'var(--muted)'}">${S.settings.sound ? 'On' : 'Off'}</b></div>
      <div class="card row tap" data-act="toggleSet" data-k="watchReminder"><span>Promemoria Apple Watch</span><b style="color:${S.settings.watchReminder ? 'var(--accent)' : 'var(--muted)'}">${S.settings.watchReminder ? 'On' : 'Off'}</b></div>
      <div class="card small muted">Il suono funziona con l'app aperta e lo schermo acceso (durante l'allenamento lo schermo resta acceso). Con l'interruttore silenzioso attivo l'iPhone potrebbe non suonare.</div>
      <h2>INFO</h2>
      <div class="card small muted">Dati salvati solo su questo telefono${S.settings.persisted ? ' (archiviazione persistente attiva)' : ''}.<br>
      Foto esercizi: free-exercise-db (dichiarata di pubblico dominio). Mappa muscoli: body-highlighter, licenza MIT © 2020 GV79.<br>
      Indicazioni generiche: non sostituiscono il parere di medico o fisioterapista.</div>
      <div class="tiny muted" id="scrinfo" style="margin:4px 2px">Versione 5</div>`;
  }

  // ---------- modali ----------
  function openModal(html) { const m = $('#modal'); m.innerHTML = `<div class="sheet"><div class="grab"></div>${html}</div>`; m.hidden = false; }
  function closeModal() { $('#modal').hidden = true; $('#modal').innerHTML = ''; ui.pick = null; }

  // Parole significative di un testo (almeno 4 lettere, oppure con cifre come "8–10").
  const words = t => (String(t).toLowerCase().match(/[\p{L}\d–-]+/gu) || []).filter(w => w.length >= 4 || /\d/.test(w));
  // Toglie dalla nota della scheda le frasi che ripetono la nota di esecuzione (>= metà delle parole già presenti).
  function extraNote(base, extra) {
    if (!extra) return '';
    if (!base) return extra;
    const have = new Set(words(base));
    return extra.split(/(?<=\.)\s+/).filter(s => {
      const w = words(s);
      return w.length && w.filter(x => have.has(x)).length / w.length < 0.5;
    }).join(' ');
  }

  function exInfoModal(id, itemNote) {
    const ex = exById(id);
    const notes = [ex.note, extraNote(ex.note, itemNote)].filter(Boolean);
    openModal(`<div class="row"><h3>${esc(ex.name)}</h3><button class="link" data-act="close">Chiudi</button></div>
      <div class="small muted" style="margin-bottom:8px">${esc(ex.group)} · ${X.TYPES[ex.type] || ''}</div>
      ${photosHtml(ex)}
      ${ex.warn ? `<div class="warnbox">⚠ ${esc(ex.warn)}</div>` : ''}
      ${notes.map(n => `<div class="hint" style="color:var(--text)">ⓘ ${esc(n)}</div>`).join('')}
      <div class="bodies"><figure>${bodySvg('front', ex.p || [], ex.s || [])}fronte</figure><figure>${bodySvg('back', ex.p || [], ex.s || [])}retro</figure></div>
      <div class="legend"><span><i style="background:#d4ff3a"></i>principali</span><span><i style="background:#6f8a1e"></i>secondari</span></div>`);
  }

  function pickList() {
    const q = ui.q.toLowerCase();
    const list = allExercises().filter(e => (ui.group === 'Tutti' || e.group === ui.group) && (!q || e.name.toLowerCase().includes(q)));
    return list.map(e => `<div class="card row"><div class="grow tap" data-act="exinfo" data-id="${e.id}"><b>${esc(e.name)}</b><div class="small muted">${esc(e.group)} · ${X.TYPES[e.type]}</div></div>
        <button class="btn sm" data-act="pickEx" data-id="${e.id}">+</button></div>`).join('') || '<div class="empty">Nessun esercizio</div>';
  }
  function pickerModal() {
    const chips = ['Tutti'].concat(X.GROUPS).map(g => `<button class="chip ${ui.group === g ? 'on' : ''}" data-act="pickGroup" data-g="${g}">${g}</button>`).join('');
    openModal(`<div class="row"><button class="link" data-act="close">Annulla</button><b>Aggiungi esercizio</b><span style="width:60px"></span></div>
      <input class="search" placeholder="Cerca esercizio…" data-search value="${esc(ui.q)}">
      <div class="chips">${chips}</div>
      <div id="pickList">${pickList()}</div>
      <button class="btn ghost block" data-act="newEx">+ Nuovo esercizio</button>`);
  }

  function newExModal() {
    openModal(`<h3>Nuovo esercizio</h3><div class="form">
      <label class="full">Nome<input id="nx-name"></label>
      <label>Gruppo<select id="nx-group">${X.GROUPS.map(g => `<option>${g}</option>`).join('')}</select></label>
      <label>Tipo<select id="nx-type">${Object.entries(X.TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label></div>
      <button class="btn block" data-act="saveNewEx">Salva</button><button class="btn ghost block" data-act="close">Annulla</button>`);
  }

  function itemModal(i) {
    const t = tplById(ui.tplId), it = t.items[i], ex = exById(it.exId);
    const n = (k, l, ph) => `<label>${l}<input inputmode="decimal" id="it-${k}" value="${esc(L.fmtNum(it[k]))}" placeholder="${ph || ''}"></label>`;
    let f = '';
    if (ex.type === 'peso' || ex.type === 'corpo') f += n('setsMin', 'Serie min') + n('sets', 'Serie') + n('repsMin', 'Ripetizioni min') + n('repsMax', 'Ripetizioni max');
    if (ex.type === 'peso') f += n('kgMin', 'Kg min') + n('kgMax', 'Kg max') + n('step', 'Gradino (kg)', '2,5');
    if (ex.type === 'tempo') f += n('sets', 'Serie') + n('sec', 'Secondi');
    if (ex.type === 'cardio') f += n('min', 'Minuti');
    f += n('rest', 'Recupero (s)', String(S.settings.defaultRest));
    openModal(`<div class="row"><h3>${esc(ex.name)}</h3><button class="link" data-act="close">Annulla</button></div><div class="form">${f}
      <label class="full">Nota<textarea id="it-note" rows="2">${esc(it.note || '')}</textarea></label>
      <label class="check full"><input type="checkbox" id="it-ssNext" ${it.ssNext ? 'checked' : ''}>Superserie con l'esercizio successivo</label>
      <label class="check full"><input type="checkbox" id="it-optional" ${it.optional ? 'checked' : ''}>Facoltativo</label></div>
      <button class="btn block" data-act="saveItem" data-i="${i}">Salva</button>
      <button class="btn danger block" data-act="delItem" data-i="${i}">Togli dalla scheda</button>`);
  }

  function skipModal(tplId) {
    const now = new Date(), tk = L.dayKey(now);
    const exType = id => exById(id).type;
    const before = L.planWeek(S.templates, S.sessions, S.skips, now, exType);
    const after = L.planWeek(S.templates, S.sessions, S.skips.concat([{ date: tk, templateId: tplId }]), now, exType);
    const rows = after.plan.filter(p => p.date > tk && p.templateId).map(p =>
      `<div class="row small" style="margin:6px 0"><span>${DAY_SHORT[p.day]} ${Number(p.date.slice(8))}</span><b style="${p.status === 'recupero' ? 'color:var(--warn)' : ''}">${esc(tplById(p.templateId).name)}${p.status === 'recupero' ? ' (recupero)' : ''}</b></div>`).join('');
    const lost = after.dropped.filter(id => !before.dropped.includes(id) || id === tplId);
    openModal(`<h3>Hai saltato ${esc(tplById(tplId).name)}</h3><div class="small muted" style="margin-bottom:10px">Ecco come cambia la settimana:</div>
      <div class="card" style="background:var(--card2)">${rows || '<div class="small muted">Nessun altro allenamento questa settimana.</div>'}</div>
      ${lost.length ? `<div class="small" style="color:var(--warn);margin-bottom:8px">Questa settimana non entra più: ${lost.map(id => esc(tplById(id).name)).join(', ')}.</div>` : ''}
      <div class="small muted">Mai due giorni di pesi di fila. Se la settimana non basta, cade prima il cardio. Lunedì si riparte dal calendario normale.</div>
      <button class="btn block" data-act="confirmSkip" data-id="${tplId}">Conferma</button><button class="btn ghost block" data-act="close">Annulla</button>`);
  }

  // ---------- allenamento ----------
  function workoutItem(src) {
    const ex = exById(src.exId);
    const last = L.lastSetsFor(S.sessions, src.exId);
    const f = setFields(ex.type);
    return Object.assign({}, src, {
      tsets: src.sets, // numero di serie previsto (sets diventa l'elenco delle serie)
      sets: L.prefillSets(src, last),
      hint: L.progressionHint(src, last, ex.type),
      lastText: last.length ? last.map(s => f.map(([k, u]) => L.fmtNum(s[k]) + (u === 'rip' ? '' : ' ' + u)).join('×')).join(', ') : ''
    });
  }
  function startWorkout(tplId) {
    const t = tplById(tplId);
    S.active = { id: L.uid(), templateId: t.id, name: t.name, start: Date.now(), timerEnd: null, timerTotal: 0, items: t.items.map(workoutItem) };
    save(); ui.tab = 'oggi'; ui.watchHint = true; keepAwake(true); render(); toTop();
  }
  function finishWorkout() {
    const a = S.active;
    const items = a.items.map(it => ({ exId: it.exId, sets: it.sets.filter(s => s.done).map(s => { const o = Object.assign({}, s); delete o.done; return o; }) })).filter(it => it.sets.length);
    if (!items.length) { if (!confirm('Nessuna serie confermata. Chiudo senza salvare?')) return; }
    else S.sessions.push({ id: a.id, templateId: a.templateId, name: a.name, start: a.start, end: Date.now(), items });
    S.active = null; save(); keepAwake(false); ui.timerEndShown = 0; render(); toTop();
    if (items.length) toast('Allenamento salvato');
  }

  // ---------- export / import ----------
  async function exportData() {
    const data = L.buildExport(S);
    const name = 'palestra-backup-' + L.dayKey(Date.now()) + '.json';
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    const file = new File([blob], name, { type: 'application/json' });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: name });
      } else {
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
        document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      }
      S.settings.lastBackup = Date.now(); save(); render(); toast('Backup pronto');
    } catch (e) { if (e && e.name !== 'AbortError') toast('Esportazione non riuscita'); }
  }
  function importData(text) {
    let d;
    try { d = L.validateImport(JSON.parse(text)); } catch (e) { toast(e.message || 'File non valido'); return; }
    if (!d.sessions.length && S.sessions.length) {
      if (!confirm('Il file contiene solo schede. Sostituisco le schede e tengo il tuo storico?')) return;
      S.templates = d.templates; S.exercises = d.exercises.length ? d.exercises : S.exercises;
    } else {
      if ((S.sessions.length || S.templates.length) && !confirm('Sostituire tutti i dati dell\'app con quelli del file?')) return;
      const keep = { sound: S.settings.sound, watchReminder: S.settings.watchReminder };
      S = Object.assign(d, { active: null });
      S.settings = Object.assign({ sound: true, watchReminder: true }, keep, d.settings);
    }
    save(); ui.tplId = null; ui.sessionId = null; render(); toast('Importazione completata');
  }

  // ---------- eventi ----------
  const A = {
    tab: d => { ui.tab = d.tab; ui.tplId = null; ui.sessionId = null; render(); toTop(); },
    back: () => { ui.tplId = null; ui.sessionId = null; render(); },
    close: () => closeModal(),
    start: d => { if (S.active) { toast('Hai già un allenamento in corso'); return; } startWorkout(d.id); },
    skipToday: d => skipModal(d.id),
    confirmSkip: d => { S.skips.push({ date: L.dayKey(Date.now()), templateId: d.id }); save(); closeModal(); render(); toast('Settimana riorganizzata'); },
    unskip: () => { const k = L.dayKey(Date.now()); S.skips = S.skips.filter(s => s.date !== k); save(); render(); },
    hideWatch: () => { ui.watchHint = false; render(); },
    exinfo: d => { const it = d.i !== undefined && S.active ? S.active.items[+d.i] : null; exInfoModal(d.id, it && it.note); },
    done: d => {
      const it = S.active.items[+d.i], s = it.sets[+d.j];
      s.done = !s.done;
      // Il peso confermato passa alle serie successive ancora senza peso.
      if (s.done && s.kg != null) it.sets.forEach((o, k) => { if (k > +d.j && !o.done && o.kg == null) o.kg = s.kg; });
      save(); render();
      if (s.done) {
        const next = S.active.items[+d.i + 1];
        if (it.ssNext && next) toast('Superserie: vai con ' + exById(next.exId).name);
        else startRest(it.rest ?? S.settings.defaultRest);
      }
    },
    adj: d => {
      const it = S.active.items[+d.i], s = it.sets[+d.j];
      const step = it.step || 2.5;
      if (s.kg == null) s.kg = it.kgMin != null ? it.kgMin : Math.max(0, +d.s * step); // primo tocco: minimo della scheda
      else s.kg = Math.max(0, Math.round((s.kg + +d.s * step) * 100) / 100);
      save();
      const inp = document.querySelector(`[data-in="${d.i}.${d.j}.kg"]`); if (inp) inp.value = L.fmtNum(s.kg);
    },
    addSet: d => { const it = S.active.items[+d.i]; const l = it.sets[it.sets.length - 1]; it.sets.push(Object.assign({}, l, { done: false })); save(); render(); },
    delSet: d => { const it = S.active.items[+d.i]; if (it.sets.length > 1) it.sets.pop(); save(); render(); },
    rest: d => {
      const a = S.active; if (!a || !a.timerEnd) return;
      if (d.d === 'skip') a.timerEnd = null; else { a.timerEnd += +d.d * 1000; a.timerTotal = Math.max(a.timerTotal + +d.d, 1); }
      save(); tick();
    },
    finish: () => finishWorkout(),
    discard: () => { if (confirm('Annullare l\'allenamento? Le serie non verranno salvate.')) { S.active = null; save(); keepAwake(false); render(); } },
    pickForWorkout: () => { ui.pick = 'workout'; ui.q = ''; ui.group = 'Tutti'; pickerModal(); },
    pickForTpl: () => { ui.pick = 'tpl'; ui.q = ''; ui.group = 'Tutti'; pickerModal(); },
    pickGroup: d => { ui.group = d.g; const p = ui.pick; pickerModal(); ui.pick = p; },
    pickEx: d => {
      const ex = exById(d.id);
      const item = { exId: ex.id, sets: ex.type === 'cardio' ? 1 : 3, rest: ex.type === 'cardio' ? 0 : S.settings.defaultRest };
      if (ex.type === 'peso' || ex.type === 'corpo') { item.repsMin = 10; item.repsMax = 12; }
      if (ex.type === 'tempo') item.sec = 30;
      if (ex.type === 'cardio') item.min = 20;
      if (ui.pick === 'workout' && S.active) S.active.items.push(workoutItem(item));
      else if (ui.pick === 'tpl') tplById(ui.tplId).items.push(item);
      save(); closeModal(); render(); toast(ex.name + ' aggiunto');
    },
    newEx: () => { const p = ui.pick; newExModal(); ui.pick = p; },
    saveNewEx: () => {
      const name = $('#nx-name').value.trim(); if (!name) return;
      S.exercises.push({ id: 'u-' + L.uid(), name, group: $('#nx-group').value, type: $('#nx-type').value, img: null, p: [], s: [] });
      save(); const p = ui.pick; ui.q = name; pickerModal(); ui.pick = p;
    },
    openTpl: d => { ui.tplId = d.id; render(); toTop(); },
    newTpl: () => {
      const name = prompt('Nome della scheda', 'Seduta ' + String.fromCharCode(65 + S.templates.length)); if (!name) return;
      const t = { id: L.uid(), name, days: [], items: [] }; S.templates.push(t); save(); ui.tab = 'schede'; ui.tplId = t.id; render();
    },
    renameTpl: () => { const t = tplById(ui.tplId); const n = prompt('Nome della scheda', t.name); if (n) { t.name = n; save(); render(); } },
    delTpl: () => { if (confirm('Eliminare la scheda? Lo storico resta.')) { S.templates = S.templates.filter(t => t.id !== ui.tplId); ui.tplId = null; save(); render(); } },
    toggleDay: d => { const t = tplById(ui.tplId); const n = +d.d; t.days = t.days || []; t.days = t.days.includes(n) ? t.days.filter(x => x !== n) : t.days.concat(n); save(); render(); },
    editItem: d => itemModal(+d.i),
    moveItem: d => { const it = tplById(ui.tplId).items; const i = +d.i, j = i + +d.d; if (j < 0 || j >= it.length) return; [it[i], it[j]] = [it[j], it[i]]; save(); render(); },
    saveItem: d => {
      const it = tplById(ui.tplId).items[+d.i];
      for (const k of ['setsMin', 'sets', 'repsMin', 'repsMax', 'kgMin', 'kgMax', 'step', 'sec', 'min', 'rest']) {
        const el = $('#it-' + k); if (!el) continue;
        const v = L.parseNum(el.value); if (v === null) delete it[k]; else it[k] = v;
      }
      if (it.repsMin != null || it.repsMax != null) delete it.repsBySet;
      it.note = $('#it-note').value.trim(); if (!it.note) delete it.note;
      it.ssNext = $('#it-ssNext').checked || undefined; it.optional = $('#it-optional').checked || undefined;
      save(); closeModal(); render();
    },
    delItem: d => { tplById(ui.tplId).items.splice(+d.i, 1); save(); closeModal(); render(); },
    openSession: d => { ui.sessionId = d.id; render(); toTop(); },
    delSession: () => { if (confirm('Eliminare questo allenamento dallo storico?')) { S.sessions = S.sessions.filter(s => s.id !== ui.sessionId); ui.sessionId = null; save(); render(); } },
    export: () => exportData(),
    import: () => $('#importFile').click(),
    defRest: d => { S.settings.defaultRest = Math.max(15, S.settings.defaultRest + +d.d); save(); render(); },
    toggleSet: d => { S.settings[d.k] = !S.settings[d.k]; save(); render(); }
  };

  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (el && A[el.dataset.act]) { e.preventDefault(); A[el.dataset.act](el.dataset, el); return; }
    if (e.target.id === 'modal') closeModal();
  });
  document.addEventListener('input', e => {
    const k = e.target.dataset && e.target.dataset.in;
    if (k && S.active) {
      const [i, j, f] = k.split('.');
      S.active.items[+i].sets[+j][f] = L.parseNum(e.target.value); save();
    } else if (e.target.hasAttribute && e.target.hasAttribute('data-search')) {
      ui.q = e.target.value; $('#pickList').innerHTML = pickList();
    }
  });
  document.addEventListener('change', e => {
    if (e.target.dataset && e.target.dataset.change === 'progEx') { ui.progEx = e.target.value; render(); }
  });
  $('#importFile').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return;
    f.text().then(importData); e.target.value = '';
  });

  // ---------- avvio ----------
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().then(p => { S.settings.persisted = p; save(); }).catch(() => {});
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('./sw.js').catch(() => {});
  if (S.active) keepAwake(true);
  render();
})();
