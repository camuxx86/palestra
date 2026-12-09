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
        return Object.assign(L.emptyData(), d, { settings: Object.assign(L.emptyData().settings, { sound: true, watchReminder: true, warmup: true }, d.settings || {}) });
      }
    } catch (e) { /* dati illeggibili: si riparte vuoti */ }
    const d = L.emptyData();
    d.settings.sound = true; d.settings.watchReminder = true; d.settings.warmup = true;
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
  // kind 'pre' = un tono basso (mancano 10 s); altrimenti tre toni (recupero finito).
  function beep(kind) {
    if (navigator.vibrate) try { navigator.vibrate(kind === 'pre' ? 120 : [250, 120, 250]); } catch (e) { /* niente vibrazione */ }
    if (!S.settings.sound || !actx) return;
    const now = actx.currentTime;
    (kind === 'pre' ? [0] : [0, 0.25, 0.5]).forEach((d, i) => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.frequency.value = kind === 'pre' ? 660 : i === 2 ? 1320 : 880;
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
    if (!S.active) return;
    S.active.timerOver = null;
    if (!sec) { S.active.timerEnd = null; save(); tick(); return; }
    S.active.timerEnd = Date.now() + sec * 1000; S.active.timerTotal = sec; S.active.pre = false; save(); tick();
  }
  function stopRest() { if (!S.active) return; S.active.timerEnd = null; S.active.timerOver = null; save(); tick(); }
  // Lampo a tutto schermo (si vede anche con l'iPhone in silenzioso).
  function flash() {
    let f = $('#flash');
    if (!f) { f = document.createElement('div'); f.id = 'flash'; document.body.appendChild(f); }
    f.classList.remove('on'); void f.offsetWidth; f.classList.add('on');
  }
  // A fine recupero il timer NON sparisce: resta verde con il tempo in più (+0:12)
  // finché tocchi OK o confermi la serie successiva. Avvisi a 0, +15 e +30 s; si chiude da solo dopo 3 min.
  const OVER_MARKS = [0, 15, 30], OVER_MAX = 180;
  // Il markup del timer si costruisce una volta sola: a ogni tick si aggiornano solo
  // orologio e barra, così i pulsanti −15/+15/Salta non spariscono durante il tocco.
  let timerMode = null;
  function tick() {
    const el = $('#timer');
    const a = S.active;
    // calorie stimate dell'allenamento in corso: avanzano col tempo anche senza toccare nulla
    const wk = document.getElementById('wkcal');
    if (wk && a) { const v = L.estimateKcal(a, S.settings.bodyKg, id => exById(id).type, Date.now()); if (v != null) wk.textContent = '≈ ' + v + ' kcal'; }
    if (!a || (!a.timerEnd && !a.timerOver)) { el.hidden = true; timerMode = null; return; }
    const now = Date.now();
    if (a.timerEnd && a.timerEnd <= now) { a.timerOver = a.timerEnd; a.timerEnd = null; a.beeps = 0; save(); }
    if (!a.timerEnd) {
      const over = (now - a.timerOver) / 1000;
      if (over > OVER_MAX) { a.timerOver = null; save(); el.hidden = true; timerMode = null; return; }
      const due = OVER_MARKS.filter(m => over >= m).length;
      if (due > (a.beeps || 0)) { a.beeps = due; save(); beep(); flash(); }
      if (timerMode !== 'end') {
        el.className = 'end'; el.hidden = false; timerMode = 'end';
        el.innerHTML = `<div><div class="small">Recupero finito</div><div class="t"></div></div>
          <div class="grow"><b>Vai con la prossima serie</b></div><button class="btn sm" data-act="rest" data-d="ok">OK</button>`;
      }
      el.querySelector('.t').textContent = '+' + fmtClock(over);
      return;
    }
    const left = (a.timerEnd - now) / 1000;
    if (left <= 10 && !a.pre && a.timerTotal > 20) { a.pre = true; save(); beep('pre'); }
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
    el.classList.toggle('soon', left <= 10);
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
    if (ui.tab === 'altro') $('#scrinfo').textContent = 'Versione 7 · ' + screenInfo();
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

  // ---------- #7 tendenza: mini grafico + freccia ----------
  const TREND = { up: ['↑', 'var(--ok)', 'in crescita'], flat: ['→', 'var(--muted)', 'stabile'], down: ['↓', 'var(--warn)', 'in calo'] };
  function spark(pts, w, h) {
    w = w || 56; h = h || 18;
    if (pts.length < 2) return '';
    const vs = pts.map(p => p.v), min = Math.min(...vs), span = (Math.max(...vs) - min) || 1;
    const xy = pts.map((p, i) => [2 + i * (w - 4) / (pts.length - 1), h - 3 - (p.v - min) / span * (h - 6)]);
    const lst = xy[xy.length - 1];
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><polyline fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" points="${xy.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}"/><circle cx="${lst[0].toFixed(1)}" cy="${lst[1].toFixed(1)}" r="2.3" fill="currentColor"/></svg>`;
  }
  function trendBadge(exId, type) {
    const tr = L.trend(S.sessions, exId, type);
    if (!tr.dir) return '';
    const [arrow, color, label] = TREND[tr.dir];
    const pct = tr.dir === 'flat' ? '' : (tr.pct > 0 ? '+' : '') + L.fmtNum(tr.pct) + '%';
    return `<span class="trend" style="color:${color}" title="${label}" data-dir="${tr.dir}">${spark(L.progressSeries(S.sessions, exId, type).slice(-6))}<b>${arrow}</b>${pct}</span>`;
  }
  // Riga unica del carico: cosa fare oggi e perché (sostituisce il vecchio suggerimento).
  function loadLine(it, i) {
    const n = it.next; if (!n) return '';
    const kg = L.fmtNum(n.kg), from = L.fmtNum(n.from);
    const back = it.nextOff
      ? `<button class="link small" data-act="setKg" data-i="${i}" data-kg="${n.kg}">Usa ${kg} kg</button>`
      : `<button class="link small" data-act="setKg" data-i="${i}" data-kg="${n.from}">Resta a ${from}</button>`;
    if (n.reason === 'su') return `<div class="hint row load" data-load="su"><span>↑ Oggi <b>${kg} kg</b> (+${L.fmtNum(n.step)}): l'ultima volta hai chiuso tutte le serie a ${from} kg</span>${back}</div>`;
    if (n.reason === 'giu') return `<div class="hint warn row load" data-load="giu"><span>↓ Oggi <b>${kg} kg</b>: l'ultima volta a ${from} kg eri sotto le ${it.repsMin} rip.</span>${back}</div>`;
    if (n.reason === 'inizio') return `<div class="small muted load" data-load="inizio">Si parte da ${kg} kg (minimo della scheda)</div>`;
    return it.repsMax ? `<div class="small muted load" data-load="uguale">Carico: resta a ${kg} kg finché chiudi tutte le serie a ${it.repsMax} rip., poi +${L.fmtNum(n.step)} kg</div>` : '';
  }

  // Chi ha le 2 serie di riscaldamento: il primo esercizio con i pesi nell'ordine attuale,
  // fissato appena inizi (così non passa a un altro quando il primo, finito, scende in fondo).
  function warmupFirstIndex(items) {
    const fixed = items.findIndex(it => it.wu2);
    if (fixed >= 0) return fixed;
    return items.findIndex(it => !it.skipped && !it.optional && exById(it.exId).type === 'peso');
  }
  function lockWarmupFirst() {
    const items = S.active.items;
    if (items.some(it => it.wu2)) return;
    const k = warmupFirstIndex(items);
    if (k >= 0) items[k].wu2 = true;
  }

  function viewWorkout() {
    const a = S.active;
    const pr = L.workoutProgress(a.items);
    const liveKcal = L.estimateKcal(a, S.settings.bodyKg, id => exById(id).type, Date.now());
    const watch = a.watch === 'si' ? '<span class="pill acc">⌚ Watch avviato</span>'
      : S.settings.watchReminder ? '<button class="pill warn" style="border:0" data-act="watchSheet">⌚ Watch?</button>' : '';
    let h = `<div class="row"><span class="muted small">${esc(a.name)} · iniziato ${new Date(a.start).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}</span>
      <button class="link" data-act="finish">Termina</button></div>
      <div class="row" style="margin:2px 2px 6px"><span class="small" id="wprog"><b>${pr.done}</b>/${pr.total} esercizi fatti${pr.skipped ? ' · ' + pr.skipped + (pr.skipped === 1 ? ' saltato' : ' saltati') : ''}</span><span>${liveKcal != null ? `<span class="pill fire" id="wkcal">≈ ${liveKcal} kcal</span> ` : ''}${watch}</span></div>
      <div class="pbar"><i style="width:${pr.total ? Math.round((pr.done + pr.skipped) / pr.total * 100) : 0}%"></i></div>`;
    const t = tplById(a.templateId);
    if (t && t.note) h += `<div class="small muted" style="margin:4px 2px 10px">${esc(t.note)}</div>`;
    // Esercizio (o superserie) su cui sei adesso: il primo non finito e non saltato.
    let cs = -1, ce = -1;
    const ci = a.items.findIndex((it, i) => !it.skipped && !it.optional && !L.groupComplete(a.items, i));
    if (ci >= 0) [cs, ce] = L.groupBounds(a.items, ci);
    // 2 serie di riscaldamento al primo esercizio con i pesi nell'ordine attuale (segue Rimanda e trascinamento)
    const firstPeso = warmupFirstIndex(a.items);
    a.items.forEach((it, i) => {
      const ex = exById(it.exId);
      const inSS = it.ssNext || (i > 0 && a.items[i - 1].ssNext);
      const flds = setFields(ex.type);
      const complete = !it.skipped && L.itemComplete(it) && L.groupComplete(a.items, i);
      const cls = ['ex', inSS ? 'ss' : '', it.optional ? 'opt' : '', complete ? 'complete' : '', it.skipped ? 'skipped' : '', i >= cs && i <= ce ? 'cur' : ''].filter(Boolean).join(' ');
      h += `<div class="${cls}" data-drag="w" data-i="${i}">
        <div class="exhead"><button class="name" data-act="exinfo" data-id="${ex.id}" data-i="${i}">${complete ? '<span class="okmark">✓</span> ' : ''}${esc(ex.name)}</button>
        ${it.skipped ? '' : trendBadge(ex.id, ex.type)}<span class="grip" aria-label="Trascina per spostare">≡</span></div>`;
      if (it.skipped) {
        h += `<div class="row small muted"><span>Saltato: non verrà salvato</span><button class="link small" data-act="unskipEx" data-i="${i}">Riprendi</button></div></div>`;
        return;
      }
      const tags = (it.ssNext ? '<span class="pill warn">→ superserie</span> ' : '') + (it.optional ? '<span class="pill">facoltativo</span> ' : '');
      h += `${tags ? `<div class="tags">${tags}</div>` : ''}<div class="small muted">Obiettivo ${esc(L.targetText(Object.assign({}, it, { sets: it.tsets }), ex.type))}${it.rest ? ' · rec. ' + fmtClock(it.rest) : ''}</div>
        ${it.lastText ? `<div class="small muted">Ultima volta: ${esc(it.lastText)}</div>` : ''}
        ${loadLine(it, i)}`;
      // #1 riscaldamento: righe leggere prima delle serie, non salvate nello storico.
      if (ex.type === 'peso') {
        const wkg = (it.sets.find(s => s.kg) || {}).kg;
        L.warmupSets(wkg, i === firstPeso, it.step, it.wuN).forEach((w, k) => {
          const dn = (it.wuDone || [])[k];
          h += `<div class="set w wu ${dn ? 'done' : ''}"><span class="n">R${k + 1}</span><div class="wut">${L.fmtNum(w.kg)} kg × ${w.reps} <span class="tiny muted">riscaldamento</span></div><button class="chk" data-act="wuDone" data-i="${i}" data-k="${k}">${dn ? '✓' : '○'}</button></div>`;
        });
      }
      it.sets.forEach((s, j) => {
        h += `<div class="set ${flds.length === 1 ? 'one' : ''} ${ex.type === 'peso' ? 'w' : ''} ${s.done ? 'done' : ''}"><span class="n">${j + 1}</span>` +
          flds.map(([f, u]) => (f === 'kg' || f === 'reps')
            // peso (un gradino) e ripetizioni (una alla volta) con − / +
            ? `<div class="fld kgf"><button class="adj" data-act="adj" data-f="${f}" data-i="${i}" data-j="${j}" data-s="-1" aria-label="meno ${f === 'kg' ? 'peso' : 'ripetizioni'}">−</button><input inputmode="${f === 'kg' ? 'decimal' : 'numeric'}" enterkeyhint="done" data-in="${i}.${j}.${f}" value="${esc(L.fmtNum(s[f]))}"><span>${u}</span><button class="adj" data-act="adj" data-f="${f}" data-i="${i}" data-j="${j}" data-s="1" aria-label="più ${f === 'kg' ? 'peso' : 'ripetizioni'}">+</button></div>`
            : `<div class="fld"><input inputmode="decimal" enterkeyhint="done" data-in="${i}.${j}.${f}" value="${esc(L.fmtNum(s[f]))}"><span>${u}</span></div>`).join('') +
          `<button class="chk" data-act="done" data-i="${i}" data-j="${j}">${s.done ? '✓' : '○'}</button></div>`;
      });
      const lastGroup = L.groupBounds(a.items, i)[1] === a.items.length - 1;
      h += `<div class="setbar"><button class="link small" data-act="addSet" data-i="${i}">+ serie</button>${it.sets.length > 1 ? `<button class="link small" style="color:var(--muted)" data-act="delSet" data-i="${i}">− serie</button>` : ''}
        ${complete ? '' : `${lastGroup ? '' : `<button class="link small" style="color:var(--muted)" data-act="laterEx" data-i="${i}">Rimanda</button>`}<button class="link small" style="color:var(--warn)" data-act="skipEx" data-i="${i}">Salta</button>`}</div></div>`;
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
    if (t.items.length > 1) h += '<div class="tiny muted" style="margin:0 2px 8px">Per spostare un esercizio tienilo premuto (o trascina da ≡). Le superserie si spostano insieme.</div>';
    const wuTxt = { 0: ' · senza riscaldamento', 1: ' · 1 serie di riscaldamento', 2: ' · 2 serie di riscaldamento' };
    t.items.forEach((it, i) => {
      const ex = exById(it.exId);
      h += `<div class="ex ${it.ssNext || (i > 0 && t.items[i - 1].ssNext) ? 'ss' : ''}" data-drag="t" data-i="${i}"><div class="row">
        <div class="grow tap" data-act="editItem" data-i="${i}"><b>${esc(ex.name)}</b>
        <div class="small muted">${X.TYPES[ex.type]} · ${esc(L.targetText(it, ex.type))}${it.rest ? ' · rec. ' + fmtClock(it.rest) : ''}${it.ssNext ? ' · <span style="color:var(--warn)">superserie ↓</span>' : ''}${it.optional ? ' · facoltativo' : ''}${ex.type === 'peso' && it.warmup != null ? wuTxt[it.warmup] || '' : ''}</div></div>
        <span class="grip" aria-label="Trascina per spostare">≡</span></div></div>`;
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
    // #7 tendenze di tutti gli esercizi: ultime 4 sedute contro le precedenti
    const rows = used.map(id => { const e = exById(id); return { e, tr: L.trend(S.sessions, id, e.type) }; }).filter(r => r.tr.dir);
    if (rows.length) {
      h += '<h2>TENDENZA (ULTIME 4 SEDUTE)</h2><div class="card">' + rows.map(r =>
        `<div class="row trow tap" data-act="progSel" data-id="${r.e.id}"><span class="grow">${esc(r.e.name)}</span>${trendBadge(r.e.id, r.e.type)}</div>`).join('') +
        '<div class="tiny muted" style="margin-top:6px">↑ in crescita · → stabile (±2%) · ↓ in calo. Peso: massimale stimato della seduta.</div></div>';
    }
    h += kcalWeeks();
    h += '<h2>STORICO ALLENAMENTI</h2>';
    for (const s of S.sessions.slice().sort((a, b) => b.start - a.start).slice(0, 60)) {
      const vol = L.sessionVolume(s);
      h += `<div class="card tap row" data-act="openSession" data-id="${s.id}"><div class="grow"><b>${esc(s.name)}</b><div class="small muted">${fmtDate(s.start)} · ${fmtDur(s.end - s.start)}</div></div>
        <span>${kcalPill(s)}<span class="pill">${vol ? L.fmtNum(Math.round(vol / 100) / 10) + ' t' : s.items.length + ' es.'}</span></span></div>`;
    }
    return h;
  }

  // ---------- calorie ----------
  // Valore da mostrare: quello del Watch se inserito, altrimenti la stima salvata a fine seduta
  // (o calcolata adesso col peso corporeo attuale, per le sedute vecchie).
  function sessionKcal(s) {
    if (s.kcalWatch != null) return { v: s.kcalWatch, watch: true };
    const v = s.kcal != null ? s.kcal : L.estimateKcal(s, S.settings.bodyKg, id => exById(id).type);
    return v != null ? { v, watch: false } : null;
  }
  function kcalPill(s) {
    const k = sessionKcal(s);
    return k ? `<span class="pill fire">${k.watch ? '⌚' : '≈'} ${k.v} kcal</span> ` : '';
  }
  // Calorie per settimana (lunedì–domenica), ultime 6 settimane.
  function kcalWeeks() {
    const mon0 = L.mondayOf(new Date());
    const weeks = [];
    for (let w = 5; w >= 0; w--) { const d = new Date(mon0); d.setDate(d.getDate() - 7 * w); weeks.push({ from: d.getTime(), v: 0 }); }
    let any = false;
    for (const s of S.sessions) {
      const k = sessionKcal(s); if (!k) continue;
      for (let i = weeks.length - 1; i >= 0; i--) {
        if (s.start >= weeks[i].from) { if (i < weeks.length - 1 || s.start < weeks[i].from + 7 * 864e5) { weeks[i].v += k.v; any = true; } break; }
      }
    }
    if (!any) return '';
    const max = Math.max(...weeks.map(w => w.v)) || 1;
    const d = t => new Date(t).getDate() + '/' + (new Date(t).getMonth() + 1);
    return `<h2>CALORIE (ULTIME 6 SETTIMANE)</h2><div class="card"><div class="row"><span class="small">Questa settimana</span><b class="kcal">${weeks[5].v} kcal</b></div>
      <div class="kbars">${weeks.map((w, i) => `<div class="${i === 5 ? 'cur' : ''}" style="height:${Math.max(3, Math.round(w.v / max * 100))}%" title="${w.v} kcal"><span>${d(w.from)}</span></div>`).join('')}</div></div>`;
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
    const est = s.kcal != null ? s.kcal : L.estimateKcal(s, S.settings.bodyKg, id => exById(id).type);
    const kg = s.bodyKg || S.settings.bodyKg;
    if (s.kcalWatch != null) {
      h += `<div class="card"><div class="row"><div><div class="bigk kcal">⌚ ${s.kcalWatch}</div><div class="small muted">kcal attive dal Watch${est != null ? ' · stima dell\'app ≈ ' + est : ''}</div></div></div>
        <div class="row" style="justify-content:flex-start;gap:14px"><button class="link small" data-act="kcalWatch">Modifica</button><button class="link small" style="color:var(--muted)" data-act="kcalWatchDel">Togli</button></div></div>`;
    } else if (est != null) {
      h += `<div class="card"><div class="bigk kcal">≈ ${est}</div><div class="small muted">kcal attive stimate · ${L.fmtNum(kg)} kg corporei</div>
        <button class="btn ghost block" data-act="kcalWatch">⌚ Inserisci le calorie del Watch</button>
        <div class="tiny muted" style="margin-top:6px">Se le inserisci, lo storico mostra quelle del Watch.</div></div>`;
    } else {
      h += `<div class="card small muted">Calorie: imposta il peso corporeo in Altro per la stima, oppure <button class="link small" data-act="kcalWatch">inserisci quelle del Watch</button>.</div>`;
    }
    for (const it of s.items) {
      const ex = exById(it.exId);
      const f = setFields(ex.type);
      h += `<div class="card"><b>${esc(ex.name)}</b><div class="small muted">${it.sets.map(st => f.filter(([k]) => st[k] != null).map(([k, u]) => L.fmtNum(st[k]) + ' ' + u).join(' × ')).join(' · ')}</div></div>`;
    }
    if (s.skipped && s.skipped.length) h += `<div class="card small muted">Saltati: ${s.skipped.map(id => esc(exById(id).name)).join(', ')}</div>`;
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
      <div class="card row"><span>Peso corporeo</span><span><button class="btn ghost sm" data-act="bodyKg" data-d="-0.5">−</button> <b class="tap" data-act="bodyKg" data-d="ask">${S.settings.bodyKg ? L.fmtNum(S.settings.bodyKg) + ' kg' : 'imposta'}</b> <button class="btn ghost sm" data-act="bodyKg" data-d="0.5">+</button></span></div>
      <div class="card small muted">Serve per stimare le calorie attive: (MET − 1) × peso × ore. MET dal 2024 Compendium of Physical Activities: pesi 3,5 · ellittica 5,0 · cyclette 6,8. È una stima: il Watch, che misura il battito, è più preciso.</div>
      <div class="card row tap" data-act="toggleSet" data-k="sound"><span>Suono fine recupero</span><b style="color:${S.settings.sound ? 'var(--accent)' : 'var(--muted)'}">${S.settings.sound ? 'On' : 'Off'}</b></div>
      <div class="card row tap" data-act="toggleSet" data-k="watchReminder"><span>Conferma avvio Apple Watch</span><b style="color:${S.settings.watchReminder ? 'var(--accent)' : 'var(--muted)'}">${S.settings.watchReminder ? 'On' : 'Off'}</b></div>
      <div class="card row tap" data-act="toggleSet" data-k="warmup"><span>Serie di riscaldamento</span><b style="color:${S.settings.warmup !== false ? 'var(--accent)' : 'var(--muted)'}">${S.settings.warmup !== false ? 'On' : 'Off'}</b></div>
      <div class="card small muted">Riscaldamento automatico: 2 serie leggere (50% × 10, 70% × 6) sul primo esercizio con i pesi, 1 serie (60% × 8) sugli altri. Si cambia per esercizio nella scheda. Non finisce nello storico.</div>
      <div class="card small muted">A fine recupero: suono e lampo verde a 0, +15 e +30 s; il timer resta visibile con il tempo in più finché tocchi OK o confermi la serie. Il suono funziona con l'app aperta e lo schermo acceso (durante l'allenamento lo schermo resta acceso). Con l'interruttore silenzioso attivo l'iPhone potrebbe non suonare: il lampo si vede comunque.</div>
      <h2>INFO</h2>
      <div class="card small muted">Dati salvati solo su questo telefono${S.settings.persisted ? ' (archiviazione persistente attiva)' : ''}.<br>
      Foto esercizi: free-exercise-db (dichiarata di pubblico dominio). Mappa muscoli: body-highlighter, licenza MIT © 2020 GV79.<br>
      Indicazioni generiche: non sostituiscono il parere di medico o fisioterapista.</div>
      <div class="tiny muted" id="scrinfo" style="margin:4px 2px">Versione 7</div>`;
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
    if (ex.type === 'peso') {
      f += n('kgMin', 'Kg min') + n('kgMax', 'Kg max') + n('step', 'Gradino (kg)', '2,5');
      const wv = it.warmup == null ? '' : String(it.warmup);
      f += `<label>Riscaldamento<select id="it-warmup">${[['', 'Automatico'], ['0', 'Nessuno'], ['1', '1 serie'], ['2', '2 serie']].map(([v, l]) => `<option value="${v}" ${v === wv ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
    }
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
    const sets = L.prefillSets(src, last);
    // #7 carico proposto: se va cambiato (su / giù / primo giorno) le serie partono già con quel peso.
    const next = L.nextLoad(src, last, ex.type);
    if (next && next.reason !== 'uguale') sets.forEach(s => { s.kg = next.kg; });
    return Object.assign({}, src, {
      tsets: src.sets, // numero di serie previsto (sets diventa l'elenco delle serie)
      sets,
      next,
      // #1 riscaldamento: undefined = automatico; 0 se spento nelle impostazioni (salvo scelta nella scheda)

      wuN: ex.type !== 'peso' ? 0 : src.warmup != null ? src.warmup : S.settings.warmup === false ? 0 : undefined,
      wuDone: [],
      lastText: last.length ? last.map(s => f.map(([k, u]) => L.fmtNum(s[k]) + (u === 'rip' ? '' : ' ' + u)).join('×')).join(', ') : ''
    });
  }
  function startWorkout(tplId) {
    const t = tplById(tplId);

    S.active = { id: L.uid(), templateId: t.id, name: t.name, start: Date.now(), timerEnd: null, timerTotal: 0, items: t.items.map(it => workoutItem(it)) };
    save(); ui.tab = 'oggi'; keepAwake(true); render(); toTop();
    if (S.settings.watchReminder) watchModal();
  }
  // #2 Apple Watch / Fitness: una PWA non può avviare l'allenamento sul Watch né leggere Salute,
  // quindi si chiede conferma all'inizio e si ricorda di chiuderlo alla fine.
  function watchWorkoutName() {
    const a = S.active;
    if (a.items.some(it => !it.optional && exById(it.exId).type === 'peso')) return 'Forza tradizionale';
    const c = a.items.find(it => exById(it.exId).type === 'cardio');
    return c && c.exId === 'ellittica' ? 'Ellittica' : 'l\'attività al chiuso corrispondente';
  }
  function watchModal() {
    openModal(`<h3>⌚ Avvia l'allenamento sul Watch</h3>
      <div class="small muted" style="margin-bottom:10px">Sull'Apple Watch apri <b style="color:var(--text)">Allenamento → ${esc(watchWorkoutName())}</b>. Questa app non può avviarlo da sola: senza il Watch, Fitness non registra calorie, battito e anelli.</div>
      <button class="btn block" data-act="watchOk" data-v="si">Avviato sul Watch</button>
      <button class="btn ghost block" data-act="watchOk" data-v="no">Oggi senza Watch</button>`);
  }
  function finishWorkout() {
    const a = S.active;
    const items = a.items.map(it => ({ exId: it.exId, sets: it.sets.filter(s => s.done).map(s => { const o = Object.assign({}, s); delete o.done; return o; }) })).filter(it => it.sets.length);
    const skipped = a.items.filter(it => it.skipped).map(it => it.exId);
    let sess = null;
    if (!items.length) { if (!confirm('Nessuna serie confermata. Chiudo senza salvare?')) return; }
    else {
      sess = { id: a.id, templateId: a.templateId, name: a.name, start: a.start, end: Date.now(), items };
      if (skipped.length) sess.skipped = skipped;
      // stima delle calorie salvata con il peso corporeo di oggi (non cambia se il peso cambia dopo)
      const kc = L.estimateKcal(sess, S.settings.bodyKg, id => exById(id).type);
      if (kc != null) { sess.kcal = kc; sess.bodyKg = S.settings.bodyKg; }
      S.sessions.push(sess);
    }
    const watch = a.watch === 'si';
    S.active = null; save(); keepAwake(false); render(); toTop();
    if (sess) {
      const vol = L.sessionVolume(sess);
      openModal(`<h3>Allenamento salvato ✓</h3>
        <div class="kpis"><div class="kpi"><b>${fmtDur(sess.end - sess.start)}</b><span>durata</span></div>
        <div class="kpi"><b class="kcal">${sess.kcal != null ? '≈ ' + sess.kcal : '—'}</b><span>${sess.kcal != null ? 'kcal attive (stima)' : 'kcal: imposta il peso in Altro'}</span></div>
        <div class="kpi"><b>${vol ? L.fmtNum(Math.round(vol / 100) / 10) + ' t' : sess.items.length + ' es.'}</b><span>${vol ? 'volume' : 'esercizi'}</span></div></div>
        ${watch ? `<div class="small muted" style="margin-bottom:6px">Ricorda di <b style="color:var(--text)">terminare l'allenamento anche sul Watch</b>, altrimenti continua a contare. Le sue calorie sono più precise: puoi inserirle nel dettaglio della seduta (Progressi).</div>` : ''}
        <button class="btn block" data-act="close">Fatto</button>`);
    }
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
    watchSheet: () => watchModal(),
    watchOk: d => { if (S.active) { S.active.watch = d.v; save(); } closeModal(); render(); },
    wuDone: d => { const it = S.active.items[+d.i]; it.wuDone = it.wuDone || []; it.wuDone[+d.k] = !it.wuDone[+d.k]; if (it.wuDone[+d.k]) lockWarmupFirst(); save(); render(); },
    setKg: d => {
      const it = S.active.items[+d.i], kg = +d.kg;
      it.sets.forEach(s => { if (!s.done) s.kg = kg; });
      it.nextOff = it.next && kg !== it.next.kg; save(); render();
    },
    skipEx: d => {
      const it = S.active.items[+d.i]; it.skipped = true;
      save(); render(); toast(exById(it.exId).name + ' saltato');
    },
    unskipEx: d => { S.active.items[+d.i].skipped = false; save(); render(); },
    laterEx: d => {
      const it = S.active.items[+d.i];
      S.active.items = L.moveBlock(S.active.items, +d.i, S.active.items.length);
      save(); render(); toast(exById(it.exId).name + ' spostato in fondo');
    },
    progSel: d => { ui.progEx = d.id; render(); toTop(); },
    bodyKg: d => {
      if (d.d === 'ask' || !S.settings.bodyKg) {
        const v = L.parseNum(prompt('Peso corporeo (kg)', S.settings.bodyKg ? L.fmtNum(S.settings.bodyKg) : '') || '');
        if (v == null) return;
        if (v < 30 || v > 250) { toast('Peso non valido'); return; }
        S.settings.bodyKg = v;
      } else S.settings.bodyKg = Math.min(250, Math.max(30, Math.round((S.settings.bodyKg + +d.d) * 10) / 10));
      save(); render();
    },
    kcalWatch: () => {
      const s = S.sessions.find(x => x.id === ui.sessionId); if (!s) return;
      const v = L.parseNum(prompt('Calorie attive dal Watch (kcal)', s.kcalWatch != null ? String(s.kcalWatch) : '') || '');
      if (v == null) return;
      if (v < 0 || v > 5000) { toast('Valore non valido'); return; }
      s.kcalWatch = Math.round(v); save(); render();
    },
    kcalWatchDel: () => { const s = S.sessions.find(x => x.id === ui.sessionId); if (s) { delete s.kcalWatch; save(); render(); } },
    exinfo: d => { const it = d.i !== undefined && S.active ? S.active.items[+d.i] : null; exInfoModal(d.id, it && it.note); },
    done: d => {
      const it = S.active.items[+d.i], s = it.sets[+d.j];
      s.done = !s.done;
      if (s.done) S.active.timerOver = null; // confermare la serie chiude l'avviso di fine recupero
      // Il peso confermato passa alle serie successive ancora senza peso.
      if (s.done && s.kg != null) it.sets.forEach((o, k) => { if (k > +d.j && !o.done && o.kg == null) o.kg = s.kg; });
      if (s.done) lockWarmupFirst();
      let msg = null;
      if (s.done) {
        const next = S.active.items[+d.i + 1];
        if (it.ssNext && next && !L.itemComplete(next)) msg = 'Superserie: vai con ' + exById(next.exId).name;
        // finito tutto l'esercizio (o la superserie): scende in fondo alla lista
        const before = S.active.items;
        S.active.items = L.queueCompleted(before, +d.i);
        if (S.active.items !== before && S.active.items.some((x, k) => x !== before[k])) msg = exById(it.exId).name + ' completato: spostato in fondo';
      }
      save(); render();
      if (s.done) {
        if (!(it.ssNext && msg && msg.startsWith('Superserie'))) startRest(it.rest ?? S.settings.defaultRest);
        if (msg) toast(msg);
      }
    },
    adj: d => {
      const it = S.active.items[+d.i], s = it.sets[+d.j], f = d.f || 'kg';
      if (f === 'reps') {
        // ripetizioni: una alla volta; primo tocco su campo vuoto = massimo (+) o minimo (−) della scheda
        if (s.reps == null) s.reps = (+d.s > 0 ? (it.repsMax ?? it.repsMin) : (it.repsMin ?? it.repsMax)) ?? (+d.s > 0 ? 1 : 0);
        else s.reps = Math.max(0, Math.round(s.reps) + +d.s);
      } else {
        const step = it.step || 2.5;
        if (s.kg == null) s.kg = it.kgMin != null ? it.kgMin : Math.max(0, +d.s * step); // primo tocco: minimo della scheda
        else s.kg = Math.max(0, Math.round((s.kg + +d.s * step) * 100) / 100);
      }
      save();
      const inp = document.querySelector(`[data-in="${d.i}.${d.j}.${f}"]`); if (inp) inp.value = L.fmtNum(s[f]);
    },
    addSet: d => { const it = S.active.items[+d.i]; const l = it.sets[it.sets.length - 1]; it.sets.push(Object.assign({}, l, { done: false })); save(); render(); },
    delSet: d => { const it = S.active.items[+d.i]; if (it.sets.length > 1) it.sets.pop(); save(); render(); },
    rest: d => {
      const a = S.active; if (!a) return;
      if (d.d === 'skip' || d.d === 'ok') { stopRest(); return; }
      if (!a.timerEnd) return;
      a.timerEnd += +d.d * 1000; a.timerTotal = Math.max(a.timerTotal + +d.d, 1);
      if (a.timerEnd - Date.now() > 10000) a.pre = false;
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
      const wsel = $('#it-warmup'); if (wsel) { if (wsel.value === '') delete it.warmup; else it.warmup = +wsel.value; }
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
    toggleSet: d => { S.settings[d.k] = S.settings[d.k] === false; save(); render(); }
  };

  // ---------- #4 riordino: tieni premuto la scheda dell'esercizio (o trascina subito da ≡) ----------
  // Funziona in Schede (salvato) e durante l'allenamento (solo per oggi). Le superserie si spostano insieme.
  const drag = { timer: null, on: false, el: null, kind: null, from: -1, x0: 0, y0: 0, s0: 0, to: -1, swallow: false };
  function dragActivate() {
    if (!drag.el) return;
    drag.on = true; drag.s0 = $('#app').scrollTop; drag.y = drag.y0; drag.el.classList.add('dragging');
    if (navigator.vibrate) try { navigator.vibrate(25); } catch (e) { /* niente */ }
  }
  function dragClearMarks() { document.querySelectorAll('.drop-before,.drop-after').forEach(c => c.classList.remove('drop-before', 'drop-after')); }
  function dragEnd(commit) {
    clearTimeout(drag.timer);
    if (drag.raf) { cancelAnimationFrame(drag.raf); drag.raf = 0; }
    if (drag.on) {
      drag.swallow = true; setTimeout(() => { drag.swallow = false; }, 350);
      dragClearMarks();
      if (drag.el) { drag.el.classList.remove('dragging'); drag.el.style.transform = ''; }
      if (commit && drag.to >= 0) {
        if (drag.kind === 'w' && S.active) S.active.items = L.moveBlock(S.active.items, drag.from, drag.to);
        else if (drag.kind === 't' && tplById(ui.tplId)) { const t = tplById(ui.tplId); t.items = L.moveBlock(t.items, drag.from, drag.to); }
        save(); render();
      }
    }
    drag.on = false; drag.el = null; drag.to = -1;
  }
  document.addEventListener('pointerdown', e => {
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const card = e.target.closest('#app [data-drag]');
    if (!card) return;
    const grip = e.target.closest('.grip');
    if (!grip && e.target.closest('input,textarea,select,.set,.setbar,.load button')) return;
    drag.el = card; drag.kind = card.dataset.drag; drag.from = +card.dataset.i; drag.x0 = e.clientX; drag.y0 = e.clientY; drag.to = -1;
    if (grip) { e.preventDefault(); dragActivate(); } else drag.timer = setTimeout(dragActivate, 400);
  });
  document.addEventListener('pointermove', e => {
    if (!drag.el) return;
    if (!drag.on) {
      // si è mosso prima della pressione lunga: è uno scorrimento, non un trascinamento
      if (Math.abs(e.clientY - drag.y0) > 8 || Math.abs(e.clientX - drag.x0) > 8) { clearTimeout(drag.timer); drag.el = null; }
      return;
    }
    e.preventDefault();
    drag.y = e.clientY; dragUpdate();
    if (!drag.raf) drag.raf = requestAnimationFrame(dragAutoScroll);
  }, { passive: false });
  // Posizione della scheda trascinata e punto di inserimento.
  function dragUpdate() {
    if (!drag.on || !drag.el) return;
    const app = $('#app'), y = drag.y;
    drag.el.style.transform = `translateY(${y - drag.y0 + app.scrollTop - drag.s0}px)`;
    const cards = [...document.querySelectorAll(`#app [data-drag="${drag.kind}"]`)];
    let to = cards.length;
    for (const c of cards) {
      if (c === drag.el) continue;
      const b = c.getBoundingClientRect();
      if (y < b.top + b.height / 2) { to = +c.dataset.i; break; }
    }
    if (to !== drag.to) {
      drag.to = to; dragClearMarks();
      const tgt = cards.find(c => +c.dataset.i === to);
      if (tgt) tgt.classList.add('drop-before'); else if (cards.length) cards[cards.length - 1].classList.add('drop-after');
    }
  }
  // Col dito fermo vicino al bordo la lista continua a scorrere (più veloce più sei vicino al bordo).
  function dragAutoScroll() {
    drag.raf = 0;
    if (!drag.on) return;
    const app = $('#app'), r = app.getBoundingClientRect(), y = drag.y, E = 80;
    let v = 0;
    if (y < r.top + E) v = -Math.ceil((r.top + E - y) / 5);
    else if (y > r.bottom - E) v = Math.ceil((y - (r.bottom - E)) / 5);
    if (v) { const before = app.scrollTop; app.scrollTop += v; if (app.scrollTop !== before) dragUpdate(); }
    drag.raf = requestAnimationFrame(dragAutoScroll);
  }
  document.addEventListener('pointerup', () => dragEnd(true));
  document.addEventListener('pointercancel', () => dragEnd(false));
  // durante il trascinamento la pagina non deve scorrere col dito
  document.addEventListener('touchmove', e => { if (drag.on) e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', e => { if (drag.el) e.preventDefault(); });

  document.addEventListener('click', e => {
    if (drag.swallow) { e.preventDefault(); e.stopPropagation(); drag.swallow = false; return; }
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
