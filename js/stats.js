// Výpočty nad zapsanými tréninky. Nic neukládají, jen počítají, a proto se dobře testují.

import { dateText, newestFirst } from './data.js';

const max = (numbers) => numbers.reduce((a, b) => Math.max(a, b), 0);
const sum = (numbers) => numbers.reduce((a, b) => a + b, 0);

// Pondělí týdne, do kterého datum patří. Poledne kvůli změně letního času.
export function mondayOf(date) {
  const d = new Date(date + 'T12:00');
  d.setDate(d.getDate() - (d.getDay() + 6) % 7);
  return dateText(d);
}

export function addDays(date, days) {
  const d = new Date(date + 'T12:00');
  d.setDate(d.getDate() + days);
  return dateText(d);
}

export const weekDays = (date) => Array.from({ length: 7 }, (_, i) => addDays(mondayOf(date), i));

// Objem = váha krát opakování. U vlastní váhy a cviků na čas je nula.
export const volumeOf = (sets) => sum(sets.map((s) => (s.weight ?? 0) * (s.reps ?? 0)));

export function totals(workout) {
  const sets = workout.entries.flatMap((e) => e.sets);
  return { sets: sets.length, volume: volumeOf(sets) };
}

// Souhrn za posledních několik týdnů, nejstarší první. Týdny bez tréninku mají nuly.
export function weeklyTotals(workouts, count, today) {
  const weeks = Array.from({ length: count }, (_, i) => ({
    monday: addDays(mondayOf(today), (i - count + 1) * 7), workouts: 0, sets: 0, volume: 0,
  }));
  const byMonday = new Map(weeks.map((w) => [w.monday, w]));
  for (const w of workouts) {
    const week = byMonday.get(mondayOf(w.date));
    if (!week) continue;
    const { sets, volume } = totals(w);
    week.workouts += 1;
    week.sets += sets;
    week.volume += volume;
  }
  return weeks;
}

// Odhad, kolik bys zvedl na jedno opakování (Epleyho vzorec).
// Nad 12 opakování je odhad nepřesný, proto ho nepočítáme.
export function oneRepMax({ weight, reps }) {
  if (reps > 12) return 0;
  return reps === 1 ? weight : weight * (1 + reps / 30);
}

// Co se u cviku dá sledovat. První položka je hlavní.
export const METRICS = {
  weight: {
    max: { label: 'Odhad maxima', unit: 'kg', of: (sets) => max(sets.map(oneRepMax)) },
    weight: { label: 'Nejvyšší váha', unit: 'kg', of: (sets) => max(sets.map((s) => s.weight)) },
    volume: { label: 'Objem', unit: 'kg', of: volumeOf },
  },
  body: {
    reps: { label: 'Nejvíc v sérii', unit: '×', of: (sets) => max(sets.map((s) => s.reps)) },
    total: { label: 'Celkem', unit: '×', of: (sets) => sum(sets.map((s) => s.reps)) },
  },
  time: {
    seconds: { label: 'Nejdelší série', unit: 's', of: (sets) => max(sets.map((s) => s.seconds)) },
    total: { label: 'Celkem', unit: 's', of: (sets) => sum(sets.map((s) => s.seconds)) },
  },
};

// Všechny tréninky s daným cvikem, nejnovější první.
export function exerciseHistory(data, exerciseId) {
  return newestFirst(data.workouts).flatMap((w) => {
    const sets = w.entries.find((e) => e.exerciseId === exerciseId)?.sets ?? [];
    return sets.length ? [{ workoutId: w.id, date: w.date, sets }] : [];
  });
}

// Nejlepší hodnota každého ukazatele a den, kdy poprvé padla.
export function records(data, exercise) {
  const oldestFirst = exerciseHistory(data, exercise.id).reverse();
  return Object.values(METRICS[exercise.type]).flatMap(({ label, unit, of }) => {
    let best = { value: 0 };
    for (const { date, sets } of oldestFirst) {
      const value = of(sets);
      if (value > best.value) best = { value, date };
    }
    return best.value ? [{ label, unit, ...best }] : [];
  });
}

// Série stejného cviku z posledního dřívějšího tréninku.
export function lastSets(data, exerciseId, workout) {
  const ordered = newestFirst(data.workouts);
  const older = ordered.slice(ordered.findIndex((w) => w.id === workout.id) + 1);
  for (const w of older) {
    const entry = w.entries.find((e) => e.exerciseId === exerciseId);
    if (entry?.sets.length) return { date: w.date, sets: entry.sets };
  }
  return null;
}

// Pořadí sérií v tréninku, které překonaly všechno předtím. První trénink cviku rekordy nemá.
export function recordSets(data, exercise, workout) {
  const ordered = newestFirst(data.workouts);
  const older = ordered.slice(ordered.findIndex((w) => w.id === workout.id) + 1);
  const setsOf = (w) => w.entries.find((e) => e.exerciseId === exercise.id)?.sets ?? [];
  const before = older.flatMap(setsOf);
  if (!before.length) return new Set();

  const measures = {
    weight: [oneRepMax, (s) => s.weight], body: [(s) => s.reps], time: [(s) => s.seconds],
  }[exercise.type];
  const best = measures.map((of) => max(before.map(of)));
  const found = new Set();
  setsOf(workout).forEach((set, i) => {
    measures.forEach((of, m) => {
      if (of(set) > best[m]) {
        best[m] = of(set);
        found.add(i);
      }
    });
  });
  return found;
}
