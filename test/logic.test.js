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

// File privato della scheda: si importa senza errori.
const fs = require('fs'), path = require('path');
const priv = path.join(__dirname, '..', '..', 'palestra-scheda-2026-11.json');
if (fs.existsSync(priv)) {
  const d = L.validateImport(JSON.parse(fs.readFileSync(priv, 'utf8')));
  assert.strictEqual(d.templates.length, 3);
  console.log('scheda privata ok:', d.templates.map(t => t.name + ' ' + t.items.length).join(', '));
}
console.log('tutti i test ok');
