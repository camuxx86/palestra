// Test della logica pura: node test/logic.test.js
const assert = require('assert');
const L = require('../js/logic.js');

const T = [
  { id: 'A', days: [1], items: [{ exId: 'leg-press' }] },
  { id: 'C', days: [3], items: [{ exId: 'ellittica' }] },
  { id: 'B', days: [5], items: [{ exId: 'lat-machine' }] }
];
const exType = id => (id === 'ellittica' ? 'cardio' : 'peso');
const D = s => new Date(s + 'T10:00:00'); // 2026-12-07 = lunedì
const show = r => r.plan.map(p => p.templateId ? p.templateId + (p.status === 'recupero' ? '*' : '') : (p.status === 'saltato' ? 'x' : '-')).join(' ');

// 1. Settimana normale, nessun dato.
let r = L.planWeek(T, [], [], D('2026-12-07'), exType);
assert.strictEqual(show(r), 'A - C - B - -');

// 2. Lunedì segnato "Ho saltato".
r = L.planWeek(T, [], [{ date: '2026-12-07', templateId: 'A' }], D('2026-12-07'), exType);
assert.strictEqual(show(r), 'x A* C - B - -');

// 3. Lun A fatto, Mer C fatto, venerdì saltato.
const sess = [{ templateId: 'A', start: D('2026-12-07').getTime() }, { templateId: 'C', start: D('2026-12-09').getTime() }];
r = L.planWeek(T, sess, [{ date: '2026-12-11', templateId: 'B' }], D('2026-12-11'), exType);
assert.strictEqual(show(r), 'A - C - x B* -');

// 4. Niente fatto fino a venerdì (lun-gio passati): A ven, C sab, B dom.
r = L.planWeek(T, [], [], D('2026-12-11'), exType);
assert.strictEqual(show(r), '- - - - A* C* B*');

// 5. Saltato anche venerdì: restano sab e dom, due pesi non possono stare di fila
//    -> sab A, dom cardio, la B cade (ricomincia lunedì).
r = L.planWeek(T, [], [{ date: '2026-12-11', templateId: 'A' }], D('2026-12-11'), exType);
assert.strictEqual(show(r), '- - - - x A* C*');
assert.deepStrictEqual(r.dropped, ['B']);

// 6. Lun A fatto, mar segnato saltato (giorno di riposo): niente cambia.
r = L.planWeek(T, [sess[0]], [{ date: '2026-12-08', templateId: null }], D('2026-12-08'), exType);
assert.strictEqual(show(r), 'A x C - B - -');

// Altre funzioni.
assert.strictEqual(L.parseNum('42,5'), 42.5);
assert.strictEqual(L.e1rm(100, 10), 133.3);
assert.deepStrictEqual(L.progressionHint({ setsMin: 3, sets: 4, repsMax: 12, step: 5 }, [{ kg: 80, reps: 12 }, { kg: 80, reps: 12 }, { kg: 80, reps: 12 }], 'peso'), { from: 80, to: 85, step: 5 });
assert.strictEqual(L.progressionHint({ sets: 3, repsMax: 12 }, [{ kg: 80, reps: 12 }, { kg: 80, reps: 11 }, { kg: 80, reps: 12 }], 'peso'), null);
const pre = L.prefillSets({ sets: 3, repsBySet: ['6-8', '4-6', '2-4'] }, []);
assert.deepStrictEqual(pre.map(s => s.reps), [8, 6, 4]);
const exp = L.buildExport({ exercises: [], templates: T, sessions: sess, skips: [], settings: {} });
assert.strictEqual(L.validateImport(JSON.parse(JSON.stringify(exp))).templates.length, 3);
assert.throws(() => L.validateImport({ app: 'altro' }));

// #7 tendenza: ultime 4 sedute, metà recente contro metà precedente, soglia ±2%.
const ses = kgs => kgs.map((kg, i) => ({ start: i + 1, items: [{ exId: 'x', sets: [{ kg, reps: 10 }] }] }));
assert.strictEqual(L.trend(ses([40]), 'x', 'peso').dir, null);
assert.strictEqual(L.trend(ses([40, 40, 42.5, 45]), 'x', 'peso').dir, 'up');
assert.strictEqual(L.trend(ses([45, 45, 42.5, 40]), 'x', 'peso').dir, 'down');
assert.strictEqual(L.trend(ses([40, 40.5, 40, 40.5]), 'x', 'peso').dir, 'flat');
assert.strictEqual(L.trend(ses([20, 20, 20, 40, 40, 40, 40]), 'x', 'peso').dir, 'flat'); // contano solo le ultime 4

// #7 carico proposto
const tpl = { sets: 3, setsMin: 3, repsMin: 10, repsMax: 12, kgMin: 30, step: 2.5 };
assert.deepStrictEqual(L.nextLoad(tpl, [], 'peso'), { kg: 30, reason: 'inizio', step: 2.5 });
assert.strictEqual(L.nextLoad(tpl, [{ kg: 40, reps: 12 }, { kg: 40, reps: 12 }, { kg: 40, reps: 12 }], 'peso').kg, 42.5);
assert.strictEqual(L.nextLoad(tpl, [{ kg: 40, reps: 12 }, { kg: 40, reps: 11 }, { kg: 40, reps: 10 }], 'peso').reason, 'uguale');
const g = L.nextLoad(tpl, [{ kg: 40, reps: 8 }, { kg: 40, reps: 7 }, { kg: 40, reps: 6 }], 'peso');
assert.deepStrictEqual([g.kg, g.reason], [37.5, 'giu']);
assert.strictEqual(L.nextLoad(tpl, [], 'corpo'), null);

// #1 riscaldamento
assert.deepStrictEqual(L.warmupSets(60, true, 2.5).map(w => [w.kg, w.reps]), [[30, 10], [40, 6]]);
assert.deepStrictEqual(L.warmupSets(60, false, 2.5).map(w => [w.kg, w.reps]), [[35, 8]]);
assert.deepStrictEqual(L.warmupSets(100, true, 5).map(w => w.kg), [50, 70]);
assert.deepStrictEqual(L.warmupSets(60, true, 2.5, 0), []);
assert.strictEqual(L.warmupSets(60, false, 2.5, 2).length, 2);
assert.deepStrictEqual(L.warmupSets(null, true, 2.5), []);
assert.strictEqual(L.warmupSets(4, false, 2).map(w => w.kg)[0], 2); // mai sotto un gradino

// #3 / #5 completamento, gruppi, avanzamento
const it = (done, extra) => Object.assign({ sets: done.map(d => ({ done: d })) }, extra);
const W = [it([true, true]), it([true], { ssNext: true }), it([false]), it([false], { skipped: true }), it([false], { optional: true })];
assert.ok(L.itemComplete(W[0]) && L.itemComplete(W[3]) && !L.itemComplete(W[2]));
assert.deepStrictEqual(L.groupBounds(W, 2), [1, 2]);
assert.ok(!L.groupComplete(W, 1)); // superserie finita solo quando lo sono entrambi
assert.deepStrictEqual(L.workoutProgress(W), { done: 2, skipped: 1, total: 4 }); // facoltativo non iniziato non conta

// #4 spostamento a blocchi (superserie insieme, mai spezzate)
const ids = a => a.map(x => x.id).join('');
const M = [{ id: 'a' }, { id: 'b', ssNext: true }, { id: 'c' }, { id: 'd' }, { id: 'e' }];
assert.strictEqual(ids(L.moveBlock(M, 0, 5)), 'bcdea');
assert.strictEqual(ids(L.moveBlock(M, 4, 0)), 'eabcd');
assert.strictEqual(ids(L.moveBlock(M, 2, 0)), 'bcade'); // c trascina con sé b
assert.strictEqual(ids(L.moveBlock(M, 3, 2)), 'adbce'); // non si inserisce dentro b+c
assert.strictEqual(ids(L.moveBlock(M, 0, 1)), 'abcde'); // stessa posizione

// Esercizio completato → in coda (superserie solo quando è finita tutta)
const Q = [{ id: 'a', sets: [{ done: true }] }, { id: 'b', ssNext: true, sets: [{ done: true }] }, { id: 'c', sets: [{ done: false }] }, { id: 'd', sets: [{ done: false }] }];
assert.strictEqual(ids(L.queueCompleted(Q, 0)), 'bcda');
assert.strictEqual(L.queueCompleted(Q, 1), Q); // b finito ma c no: resta
Q[2].sets[0].done = true;
assert.strictEqual(ids(L.queueCompleted(Q, 2)), 'adbc'); // b+c insieme in fondo
assert.strictEqual(ids(L.queueCompleted([{ id: 'x', skipped: true, sets: [] }, { id: 'y', sets: [] }], 0)), 'xy'); // saltato: non si sposta

// Calorie attive stimate: (MET − 1) × kg × ore
const tp = id => (id === 'ellittica' ? 'cardio' : 'peso');
const h1 = { start: 0, end: 3600000, items: [{ exId: 'x', sets: [{ kg: 40, reps: 10 }] }] };
assert.strictEqual(L.estimateKcal(h1, 80, tp), 200); // 2,5 × 80 × 1
assert.strictEqual(L.estimateKcal(h1, null, tp), null);
const h2 = { start: 0, end: 3600000, items: [{ exId: 'ellittica', sets: [{ min: 30 }] }] };
assert.strictEqual(L.estimateKcal(h2, 80, tp), 260); // 4×80×0,5 + 2,5×80×0,5
assert.strictEqual(L.estimateKcal({ start: 0, end: 5 * 3600000, items: [] }, 80, tp), 500); // tetto 150 min

// File privato della scheda: si importa senza errori.
const fs = require('fs'), path = require('path');
const priv = path.join(__dirname, '..', '..', 'palestra-scheda-2026-11.json');
if (fs.existsSync(priv)) {
  const d = L.validateImport(JSON.parse(fs.readFileSync(priv, 'utf8')));
  assert.strictEqual(d.templates.length, 3);
  console.log('scheda privata ok:', d.templates.map(t => t.name + ' ' + t.items.length).join(', '));
}
console.log('tutti i test ok');
