// Logica pura (senza DOM): usata dall'app e dai test con node.
(function (root) {
  'use strict';

  const SCHEMA_VERSION = 1;

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  // Accetta "42,5" e "42.5"; restituisce null se vuoto o non numerico.
  function parseNum(v) {
    if (v === null || v === undefined) return null;
    const s = String(v).trim().replace(',', '.');
    if (s === '') return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  function fmtNum(n) {
    if (n === null || n === undefined || n === '') return '';
    return String(Math.round(n * 100) / 100).replace('.', ',');
  }

  // Massimale stimato (Epley).
  function e1rm(kg, reps) {
    if (!kg || !reps || reps < 1) return null;
    if (reps === 1) return kg;
    return Math.round(kg * (1 + reps / 30) * 10) / 10;
  }

  // Sessioni ordinate dalla più recente.
  function sortedSessions(sessions) {
    return (sessions || []).slice().sort((a, b) => b.start - a.start);
  }

  // Serie completate l'ultima volta che è stato fatto l'esercizio.
  function lastSetsFor(sessions, exId) {
    for (const s of sortedSessions(sessions)) {
      const it = (s.items || []).find(i => i.exId === exId && i.sets && i.sets.length);
      if (it) return it.sets;
    }
    return [];
  }

  // Valore chiave di una serie in base al tipo di esercizio.
  function setScore(type, set) {
    switch (type) {
      case 'peso': return e1rm(set.kg, set.reps);
      case 'corpo': return set.reps || null;
      case 'tempo': return set.sec || null;
      case 'cardio': return set.km || set.min || null;
      default: return null;
    }
  }

  function metricLabel(type) {
    return { peso: 'Massimale stimato (kg)', corpo: 'Ripetizioni max', tempo: 'Secondi max', cardio: 'Km (o minuti)' }[type] || '';
  }

  // Un punto per sessione: miglior valore della sessione per quell'esercizio.
  function progressSeries(sessions, exId, type) {
    const pts = [];
    for (const s of (sessions || []).slice().sort((a, b) => a.start - b.start)) {
      const it = (s.items || []).find(i => i.exId === exId);
      if (!it) continue;
      let best = null;
      for (const set of it.sets || []) {
        const v = setScore(type, set);
        if (v !== null && (best === null || v > best)) best = v;
      }
      if (best !== null) pts.push({ t: s.start, v: best });
    }
    return pts;
  }

  // Record personali.
  function personalRecords(sessions, exId, type) {
    const r = {};
    const upd = (k, v, t) => { if (v && (!r[k] || v > r[k].v)) r[k] = { v, t }; };
    for (const s of sessions || []) {
      for (const it of s.items || []) {
        if (it.exId !== exId) continue;
        for (const set of it.sets || []) {
          if (type === 'peso') {
            upd('kg', set.kg, s.start);
            upd('e1rm', e1rm(set.kg, set.reps), s.start);
            upd('volumeSerie', (set.kg || 0) * (set.reps || 0), s.start);
          } else if (type === 'corpo') {
            upd('reps', set.reps, s.start);
          } else if (type === 'tempo') {
            upd('sec', set.sec, s.start);
          } else if (type === 'cardio') {
            upd('km', set.km, s.start);
            upd('min', set.min, s.start);
          }
        }
      }
    }
    return r;
  }

  // Volume totale (kg × ripetizioni) di una sessione.
  function sessionVolume(session) {
    let v = 0;
    for (const it of session.items || []) for (const set of it.sets || []) v += (set.kg || 0) * (set.reps || 0);
    return Math.round(v);
  }

  // Obiettivo di una voce di scheda. Campi: setsMin/sets, repsMin/repsMax,
  // kgMin/kgMax, sec, min, km, step (kg per gradino), rest (s), repsBySet (["6-8","4-6"]).
  function rangeText(a, b, unit) {
    if (a == null && b == null) return '';
    const s = (a != null && b != null && a !== b) ? fmtNum(a) + '–' + fmtNum(b) : fmtNum(b ?? a);
    return unit ? s + ' ' + unit : s;
  }

  function targetText(item, type) {
    const sets = rangeText(item.setsMin, item.sets);
    if (type === 'cardio') return rangeText(null, item.min, 'min');
    if (type === 'tempo') return sets + ' × ' + rangeText(null, item.sec, 's');
    if (item.repsBySet && item.repsBySet.length) return item.repsBySet.join(' / ') + ' rip.';
    const reps = rangeText(item.repsMin, item.repsMax);
    const kg = rangeText(item.kgMin, item.kgMax, 'kg');
    return sets + ' × ' + reps + (kg ? ' · ' + kg : '');
  }

  // Valori iniziali delle serie: ultima volta, altrimenti obiettivo della scheda
  // (ripetizioni al massimo dell'intervallo, peso vuoto: si legge l'intervallo indicato).
  function prefillSets(tplItem, lastSets) {
    const n = Math.max(1, tplItem.sets || 1);
    const out = [];
    for (let i = 0; i < n; i++) {
      const last = lastSets[i] || lastSets[lastSets.length - 1] || null;
      let reps = tplItem.repsMax ?? null;
      if (tplItem.repsBySet && tplItem.repsBySet[i]) reps = parseNum(String(tplItem.repsBySet[i]).split(/[-–]/).pop());
      out.push({
        kg: last ? last.kg ?? null : null,
        reps: last ? last.reps ?? null : reps,
        sec: last ? last.sec ?? null : (tplItem.sec ?? null),
        min: last ? last.min ?? null : (tplItem.min ?? null),
        km: last ? last.km ?? null : null,
        done: false
      });
    }
    return out;
  }

  // Regola della scheda: se l'ultima volta tutte le serie (almeno setsMin) sono arrivate
  // al massimo delle ripetizioni con lo stesso peso, suggerisce di salire di un gradino.
  function progressionHint(tplItem, lastSets, type) {
    if (type !== 'peso' || !tplItem.repsMax || !lastSets.length) return null;
    const need = tplItem.setsMin || tplItem.sets || 1;
    if (lastSets.length < need) return null;
    const kg = lastSets[0].kg;
    if (!kg) return null;
    const ok = lastSets.every(s => s.kg === kg && (s.reps || 0) >= tplItem.repsMax);
    if (!ok) return null;
    const step = tplItem.step || 2.5;
    return { from: kg, to: Math.round((kg + step) * 100) / 100, step };
  }

  // ---- #7 Tendenza e prossimo carico ----
  // Confronta la media delle ultime sedute con quella delle precedenti (ultime n sedute).
  // Variazione entro ±2% = stabile, per evitare frecce "nervose".
  function trend(sessions, exId, type, n) {
    const pts = progressSeries(sessions, exId, type).slice(-(n || 4));
    if (pts.length < 2) return { dir: null, pct: 0, pts };
    const half = Math.floor(pts.length / 2);
    const avg = a => a.reduce((s, p) => s + p.v, 0) / a.length;
    const old = avg(pts.slice(0, half)), rec = avg(pts.slice(half));
    const pct = old ? (rec - old) / old * 100 : 0;
    return { dir: pct > 2 ? 'up' : pct < -2 ? 'down' : 'flat', pct: Math.round(pct * 10) / 10, pts };
  }

  // Piano di carico unico: peso proposto per la prossima esecuzione, con il motivo.
  // su = tutte le serie al massimo delle ripetizioni; giu = tutte sotto il minimo; uguale = resta.
  function nextLoad(tplItem, lastSets, type) {
    if (type !== 'peso') return null;
    const step = tplItem.step || 2.5;
    const withKg = (lastSets || []).filter(s => s.kg);
    if (!withKg.length) return tplItem.kgMin != null ? { kg: tplItem.kgMin, reason: 'inizio', step } : null;
    const h = progressionHint(tplItem, lastSets, type);
    if (h) return { kg: h.to, from: h.from, reason: 'su', step };
    const kg = Math.max(...withKg.map(s => s.kg));
    if (tplItem.repsMin && withKg.every(s => (s.reps || 0) < tplItem.repsMin)) {
      return { kg: Math.max(0, Math.round((kg - step) * 100) / 100), from: kg, reason: 'giu', step };
    }
    return { kg, from: kg, reason: 'uguale', step };
  }

  // ---- #1 Riscaldamento ----
  // Serie di avvicinamento leggere: 2 per il primo esercizio con i pesi (50%×10, 70%×6),
  // 1 per gli altri (60%×8). override: numero di serie dalla scheda (0, 1, 2) o undefined = automatico.
  function warmupSets(workKg, isFirst, step, override) {
    const n = override != null ? override : (isFirst ? 2 : 1);
    if (!n || !workKg) return [];
    const st = step || 2.5;
    const plan = n >= 2 ? [[0.5, 10], [0.7, 6]] : [[0.6, 8]];
    return plan.slice(0, n).map(([p, reps]) => ({ kg: Math.max(st, Math.floor(workKg * p / st) * st), reps, done: false }));
  }

  // ---- #3 / #5 Completamento, salto e gruppi ----
  function itemComplete(it) {
    return !!it.skipped || (!!it.sets && it.sets.length > 0 && it.sets.every(s => s.done));
  }
  // Indici [inizio, fine] della superserie/circuito che contiene l'esercizio i.
  function groupBounds(items, i) {
    let s = i, e = i;
    while (s > 0 && items[s - 1].ssNext) s--;
    while (e < items.length - 1 && items[e].ssNext) e++;
    return [s, e];
  }
  function groupComplete(items, i) {
    const [s, e] = groupBounds(items, i);
    return items.slice(s, e + 1).every(itemComplete);
  }
  // Avanzamento: gli esercizi facoltativi contano solo se iniziati.
  function workoutProgress(items) {
    const counted = items.filter(it => !it.optional || it.skipped || (it.sets || []).some(s => s.done));
    return {
      done: counted.filter(it => !it.skipped && itemComplete(it)).length,
      skipped: counted.filter(it => it.skipped).length,
      total: counted.length
    };
  }

  // ---- #4 Riordino ----
  // Sposta l'esercizio "from" (con tutta la sua superserie) prima della posizione "to"
  // (indice nell'array originale, 0..length). Non spezza mai un'altra superserie.
  function moveBlock(items, from, to) {
    const [s, e] = groupBounds(items, from);
    if (to >= s && to <= e + 1) return items.slice();
    // dentro un'altra superserie: verso l'alto si va prima del gruppo, verso il basso dopo
    if (to > 0 && to < items.length && items[to - 1].ssNext) {
      const [gs, ge] = groupBounds(items, to);
      to = to < s ? gs : ge + 1;
    }
    if (to >= s && to <= e + 1) return items.slice();
    const block = items.slice(s, e + 1);
    const rest = items.filter((_, k) => k < s || k > e);
    rest.splice(to > e ? to - block.length : to, 0, ...block);
    return rest;
  }

  // Esercizio (o superserie intera) appena completato: va in coda, dopo quelli ancora da fare
  // e dopo quelli completati prima (resta l'ordine di completamento). I saltati non si spostano.
  function queueCompleted(items, i) {
    if (!items[i] || items[i].skipped || !groupComplete(items, i)) return items;
    return moveBlock(items, i, items.length);
  }

  // ---- Calorie stimate ----
  // MET dal 2024 Adult Compendium of Physical Activities: pesi 8-15 rip. = 3,5 (cod. 02054),
  // ellittica moderata = 5,0 (02048), cyclette generale = 6,8. Camminata su tapis roulant: 3,5 (stima).
  // Calorie "attive" come l'Apple Watch: si toglie il metabolismo a riposo (1 MET) → (MET − 1) × kg × ore.
  const MET_PESI = 3.5;
  const MET_CARDIO = { ellittica: 5.0, cyclette: 6.8, 'cyclette-reclinata': 6.8, 'tapis-roulant-camminata': 3.5 };
  const MAX_MIN = 150; // oltre: probabilmente l'allenamento non è stato chiuso subito
  function estimateKcal(session, bodyKg, exType, now) {
    if (!bodyKg || !session || session.start == null) return null;
    const totMin = Math.min(MAX_MIN, Math.max(0, ((session.end || now || Date.now()) - session.start) / 60000));
    let cardioMin = 0, kcal = 0;
    for (const it of session.items || []) {
      if (exType(it.exId) !== 'cardio') continue;
      for (const s of it.sets || []) {
        if (s.done === false || !s.min) continue;
        const m = Math.min(s.min, totMin - cardioMin);
        if (m <= 0) continue;
        cardioMin += m;
        kcal += ((MET_CARDIO[it.exId] || 5.0) - 1) * bodyKg * m / 60;
      }
    }
    kcal += (MET_PESI - 1) * bodyKg * (totMin - cardioMin) / 60;
    return Math.round(kcal);
  }

  // Seduta proposta: quella assegnata al giorno (0=dom..6=sab), altrimenti la prossima in settimana.
  function templateForDay(templates, day) {
    const withDays = (templates || []).filter(t => Array.isArray(t.days) && t.days.length);
    for (let k = 0; k < 7; k++) {
      const d = (day + k) % 7;
      const t = withDays.find(x => x.days.includes(d));
      if (t) return { template: t, today: k === 0 };
    }
    return templates && templates.length ? { template: templates[0], today: false } : null;
  }

  // ---- Calendario settimanale con recupero dei giorni saltati ----
  function dayKey(d) {
    const x = new Date(d);
    return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
  }

  function mondayOf(d) {
    const x = new Date(d); x.setHours(0, 0, 0, 0);
    x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
    return x;
  }

  // Tipo di una seduta: 'pesi' se contiene almeno un esercizio non opzionale di tipo peso.
  function templateKind(t, exType) {
    return (t.items || []).some(it => !it.optional && exType(it.exId) === 'peso') ? 'pesi' : 'cardio';
  }

  // Regole: la seduta saltata va al primo giorno utile; mai due giorni di pesi di fila;
  // se la settimana non basta cade prima il cardio; il lunedì si riparte dal calendario base.
  // skips: [{date:'YYYY-MM-DD', templateId}] = giorni segnati "Ho saltato".
  function planWeek(templates, sessions, skips, today, exType) {
    const mon = mondayOf(today);
    const todayKey = dayKey(today);
    const days = [];
    for (let i = 0; i < 7; i++) { const d = new Date(mon); d.setDate(mon.getDate() + i); days.push(d); }
    const keys = days.map(dayKey);
    const kind = id => { const t = templates.find(x => x.id === id); return t ? templateKind(t, exType) : null; };

    // Fatti questa settimana (per giorno) e debiti in ordine di calendario.
    const doneByDay = {};
    const doneIds = [];
    for (const s of sessions || []) {
      const k = dayKey(s.start);
      if (keys.includes(k)) { (doneByDay[k] = doneByDay[k] || []).push(s.templateId); doneIds.push(s.templateId); }
    }
    const skipped = new Set((skips || []).filter(x => keys.includes(x.date)).map(x => x.date));
    const queue = [];
    days.forEach((d, i) => {
      for (const t of templates) {
        if (!(t.days || []).includes(d.getDay())) continue;
        const j = doneIds.indexOf(t.id);
        if (j >= 0) { doneIds.splice(j, 1); continue; }
        queue.push({ id: t.id, due: i, kind: kind(t.id) });
      }
    });

    const plan = keys.map((k, i) => ({ date: k, day: days[i].getDay(), templateId: null, status: 'riposo' }));
    // Giorni passati: fatto / saltato / riposo.
    let start = keys.indexOf(todayKey);
    for (let i = 0; i < start; i++) {
      if (doneByDay[keys[i]]) { plan[i].templateId = doneByDay[keys[i]][0]; plan[i].status = 'fatto'; }
      else if (skipped.has(keys[i])) plan[i].status = 'saltato';
    }
    // Oggi già fatto o segnato saltato: si pianifica da domani.
    if (doneByDay[todayKey]) { plan[start].templateId = doneByDay[todayKey][0]; plan[start].status = 'fatto'; start++; }
    else if (skipped.has(todayKey)) { plan[start].status = 'saltato'; start++; }

    const pesiOn = i => i >= 0 && plan[i].templateId && kind(plan[i].templateId) === 'pesi';
    for (let i = start; i < 7; i++) {
      const due = queue.filter(q => q.due <= i);
      if (!due.length) continue;
      const canPesi = !pesiOn(i - 1);
      const pesi = due.find(q => q.kind === 'pesi');
      // I pesi hanno la precedenza; il cardio occupa i giorni in cui i pesi non possono stare
      // (non toglie mai posto ai pesi: pesi dopo cardio è permesso). Quel che non entra cade.
      const pick = (pesi && canPesi) ? pesi : (due.find(q => q.kind !== 'pesi') || null);
      if (!pick) continue;
      queue.splice(queue.indexOf(pick), 1);
      plan[i].templateId = pick.id;
      plan[i].status = pick.due < i ? 'recupero' : 'previsto';
    }
    return { plan, dropped: queue.map(q => q.id) };
  }

  function emptyData() {
    return { schemaVersion: SCHEMA_VERSION, exercises: [], templates: [], sessions: [], skips: [], active: null, settings: { defaultRest: 90 } };
  }

  // Controlla un file di backup e restituisce i dati o lancia un errore leggibile.
  function validateImport(obj) {
    if (!obj || obj.app !== 'palestra' || !obj.data) throw new Error('Il file non è un backup di questa app.');
    if ((obj.schemaVersion || 0) > SCHEMA_VERSION) throw new Error('Backup creato da una versione più nuova dell\'app.');
    const d = obj.data;
    for (const k of ['exercises', 'templates', 'sessions']) {
      if (!Array.isArray(d[k])) throw new Error('Backup incompleto: manca "' + k + '".');
    }
    const out = emptyData();
    out.exercises = d.exercises;
    out.templates = d.templates;
    out.sessions = d.sessions;
    out.skips = Array.isArray(d.skips) ? d.skips : [];
    out.settings = Object.assign(out.settings, d.settings || {});
    return out;
  }

  function buildExport(data, now) {
    return {
      app: 'palestra',
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date(now || Date.now()).toISOString(),
      data: { exercises: data.exercises, templates: data.templates, sessions: data.sessions, skips: data.skips || [], settings: data.settings }
    };
  }

  const L = { SCHEMA_VERSION, uid, parseNum, fmtNum, e1rm, lastSetsFor, setScore, metricLabel, progressSeries, personalRecords, sessionVolume, rangeText, targetText, prefillSets, progressionHint, trend, nextLoad, warmupSets, itemComplete, groupBounds, groupComplete, workoutProgress, moveBlock, queueCompleted, estimateKcal, templateForDay, dayKey, mondayOf, templateKind, planWeek, emptyData, validateImport, buildExport };
  if (typeof module !== 'undefined' && module.exports) module.exports = L; else root.Logic = L;
})(this);
