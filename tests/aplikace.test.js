// Automatické testy. Na GitHubu se spustí samy při každé změně, na počítači příkazem: node --test

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { checkData, checkField, checkExerciseName, describeSet, emptyData, toNumber, upgrade } from '../js/data.js';
import { exerciseHistory, lastSets, mondayOf, oneRepMax, records, recordSets, weekDays, weeklyTotals } from '../js/stats.js';
import { toCsv } from '../js/backup.js';
import { SPLITS, addSplit, currentSplit } from '../js/splits.js';
import { niceTicks } from '../js/charts.js';

const kg = (weight, reps) => ({ weight, reps });
const workout = (id, date, sets, exerciseId = 'bench') => ({
  id, date, createdAt: `${date}T10:00:00Z`, note: '', entries: [{ exerciseId, sets }],
});
const dataWith = (...workouts) => ({ ...emptyData(), workouts });
const bench = emptyData().exercises.find((e) => e.id === 'bench');

test('data z první verze se převedou a tréninky zůstanou stejné', () => {
  const { templates, settings, ...rest } = dataWith(workout('a', '2026-12-20', [kg(80, 8), kg(-5, 0)]));
  const old = { ...rest, version: 1 };
  const converted = checkData(upgrade(structuredClone(old)));
  assert.equal(converted.version, 2);
  assert.deepEqual(converted.workouts, old.workouts);
  assert.deepEqual(converted.exercises, old.exercises);
});

test('cizí nebo poškozený soubor kontrolou neprojde', () => {
  for (const bad of [null, {}, [], { version: 1 }, { ...emptyData(), workouts: [{ id: 1 }] },
    dataWith(workout('a', '2026-12-20', [], 'neznamy'))]) {
    assert.throws(() => checkData(upgrade(bad)));
  }
});

test('RIR je nepovinné, čitelné a z cizího souboru projde jen platné', () => {
  const withRir = (rir) => dataWith(workout('a', '2026-12-20', [{ ...kg(80, 8), rir }]));
  assert.ok(checkData(withRir(0)));
  assert.ok(checkData(dataWith(workout('a', '2026-12-20', [kg(80, 8)]))));
  for (const bad of ['<b>', 6, -1, null]) assert.throws(() => checkData(withRir(bad)));
  assert.equal(describeSet({ ...kg(80, 8), rir: 5 }, 'weight'), '80\u00a0kg\u00a0×\u00a08 (RIR\u00a05+)');
  assert.equal(describeSet(kg(80, 8), 'weight'), '80\u00a0kg\u00a0×\u00a08');
});

test('políčka hlídají rozsah a celá čísla', () => {
  assert.equal(toNumber(' 82,5 '), 82.5);
  assert.equal(checkField('weight', 82.5), '');
  assert.equal(checkField('weight', 0), '');
  for (const [field, value] of [['weight', -1], ['weight', 501], ['weight', NaN], ['reps', 0], ['reps', 2.5]]) {
    assert.notEqual(checkField(field, value), '');
  }
  assert.notEqual(checkExerciseName('BENCH press', emptyData().exercises), '');
});

test('týden začíná v pondělí, i přes přelom roku', () => {
  assert.equal(mondayOf('2026-12-27'), '2026-12-21');
  assert.equal(mondayOf('2027-01-01'), '2026-12-28');
  assert.equal(weekDays('2027-01-01').at(-1), '2027-01-03');
});

test('týdenní souhrn počítá i prázdné týdny', () => {
  const weeks = weeklyTotals([workout('a', '2026-12-22', [kg(100, 5)]), workout('b', '2026-12-08', [kg(50, 10)])], 3, '2026-12-27');
  assert.deepEqual(weeks.map((w) => w.volume), [500, 0, 500]);
  assert.deepEqual(weeks.map((w) => w.workouts), [1, 0, 1]);
});

test('odhad maxima', () => {
  assert.equal(oneRepMax(kg(100, 1)), 100);
  assert.equal(oneRepMax(kg(90, 10)), 120);
  assert.equal(oneRepMax(kg(50, 20)), 0);
});

test('minulý výkon, rekordy a historie', () => {
  const a = workout('a', '2026-12-10', [kg(80, 5)]);
  const b = workout('b', '2026-12-15', [kg(80, 5), kg(80, 6), kg(82.5, 1)]);
  const data = dataWith(b, a);
  assert.equal(lastSets(data, 'bench', b).date, '2026-12-10');
  assert.equal(lastSets(data, 'bench', a), null);
  assert.deepEqual([...recordSets(data, bench, a)], []);
  assert.deepEqual([...recordSets(data, bench, b)], [1, 2]);
  assert.deepEqual(exerciseHistory(data, 'bench').map((h) => h.workoutId), ['b', 'a']);
  const heaviest = records(data, bench).find((r) => r.label === 'Nejvyšší váha');
  assert.deepEqual([heaviest.value, heaviest.date], [82.5, '2026-12-15']);
});

test('tabulka pro Excel má české oddělovače a nespustí vzorec', () => {
  const data = dataWith(workout('a', '2026-12-20', [kg(82.5, 8)]));
  data.workouts[0].note = '=1+1 "test"';
  assert.equal(toCsv(data).split('\r\n')[1], '"2026-12-20";"Bench press";1;82,5;8;"";"";"\'=1+1 ""test"""');
});

test('split přidá šablony i chybějící cviky a vlastní šablony nechá být', () => {
  const own = { id: 'moje', name: 'Moje', items: [{ exerciseId: 'bench', sets: 3 }] };
  const data = { ...dataWith(workout('a', '2026-12-20', [kg(80, 8)])), templates: [own] };
  // Vlastní cvik se stejným názvem se použije a smazaný základní cvik se vrátí.
  data.exercises = data.exercises.filter((e) => e.id !== 'drep');
  data.exercises.push({ id: 'vlastni', name: 'hip thrust', type: 'weight' });
  for (const split of SPLITS) {
    addSplit(data, split);
    checkData(data);
    assert.equal(currentSplit(data), split);
    assert.equal(data.templates.length, split.days.length + 1);
    assert.deepEqual(data.templates.at(-1), own);
  }
  const names = data.exercises.map((e) => e.name.toLowerCase());
  assert.equal(new Set(names).size, names.length);
  assert.ok(data.exercises.some((e) => e.id === 'drep'));
  assert.equal(data.workouts.length, 1);
});

test('každý split má dost sérií na velké partie', () => {
  const groups = {
    hrudník: ['bench', 'sikmy-bench', 'rozpazovani', 'kliky'],
    záda: ['pritahy', 'shyby', 'kladka', 'veslovani', 'mrtvy-tah'],
    stehna: ['drep', 'leg-press', 'predkopavani'],
  };
  for (const { name, days } of SPLITS) {
    for (const [group, ids] of Object.entries(groups)) {
      const sets = days.reduce((sum, [, day]) => sum + ids.reduce((s, id) => s + (day[id] ?? 0), 0), 0);
      assert.ok(sets >= 9 && sets <= 20, `${name}, ${group}: ${sets}`);
    }
  }
});

test('osa grafu pokryje všechny hodnoty', () => {
  for (const [from, to] of [[0, 1], [0, 8723], [97, 103], [80, 80], [0, 0.5]]) {
    const ticks = niceTicks(from, to);
    assert.ok(ticks[0] <= from && ticks.at(-1) >= to && ticks.length >= 2 && ticks.length <= 6, `${from} až ${to}: ${ticks}`);
  }
});

test('pro provoz bez signálu se ukládají všechny soubory aplikace', () => {
  const worker = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  for (const file of readdirSync(new URL('../js/', import.meta.url))) {
    assert.ok(worker.includes(`'js/${file}'`), `V sw.js chybí js/${file}`);
  }
});
