// Data aplikace: jaký mají tvar, jak se čtou a ukládají.
// Tady není nic o vzhledu, ten řeší app.js.

const KEY = 'treninkovy-denik';

// Co se u série zapisuje podle druhu cviku.
export const TYPES = {
  weight: { label: 'Váha a opakování', fields: ['weight', 'reps'] },
  body: { label: 'Vlastní váha', fields: ['reps'] },
  time: { label: 'Na čas', fields: ['seconds'] },
};

export const FIELDS = {
  weight: { label: 'Váha', unit: 'kg', step: 2.5, start: 20, min: 0, max: 500 },
  reps: { label: 'Opakování', step: 1, start: 8, min: 1, max: 100, whole: true },
  seconds: { label: 'Čas', unit: 's', step: 5, start: 30, min: 1, max: 3600, whole: true },
};

const STARTING_EXERCISES = [
  ['drep', 'Dřep', 'weight'],
  ['mrtvy-tah', 'Mrtvý tah', 'weight'],
  ['rumunsky-tah', 'Rumunský mrtvý tah', 'weight'],
  ['bench', 'Bench press', 'weight'],
  ['sikmy-bench', 'Bench press na šikmé lavici', 'weight'],
  ['tlaky-ramena', 'Tlaky nad hlavu', 'weight'],
  ['upazovani', 'Upažování', 'weight'],
  ['pritahy', 'Přítahy v předklonu', 'weight'],
  ['kladka', 'Stahování horní kladky', 'weight'],
  ['leg-press', 'Leg press', 'weight'],
  ['biceps', 'Bicepsový zdvih', 'weight'],
  ['triceps', 'Tricepsové stahování kladky', 'weight'],
  ['shyby', 'Shyby', 'body'],
  ['kliky', 'Kliky', 'body'],
  ['plank', 'Plank', 'time'],
];

export function emptyData() {
  return {
    // Číslo verze pomůže, až se tvar dat někdy změní.
    version: 1,
    exercises: STARTING_EXERCISES.map(([id, name, type]) => ({ id, name, type })),
    workouts: [],
  };
}

export function load() {
  const text = localStorage.getItem(KEY);
  if (!text) return { data: emptyData(), damaged: false };
  try {
    const data = JSON.parse(text);
    checkData(data);
    return { data, damaged: false };
  } catch {
    // Nečitelná data nepřepisujeme, odložíme je stranou pro případnou záchranu.
    localStorage.setItem(KEY + '-poskozeno', text);
    return { data: emptyData(), damaged: true };
  }
}

// Vrátí false, když telefon uložení odmítne, například kvůli plné paměti.
export function save(data) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// Datum podle hodin telefonu ve tvaru 2026-12-31.
export function dateText(d) {
  const two = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}
export const today = () => dateText(new Date());

// Sedm dní tohoto týdne od pondělí do neděle.
export function thisWeek() {
  const d = new Date();
  const monday = d.getDate() - (d.getDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, i) => dateText(new Date(d.getFullYear(), d.getMonth(), monday + i)));
}

// Počet sérií a objem (váha krát opakování) za trénink.
export function totals(workout) {
  const sets = workout.entries.flatMap((e) => e.sets);
  return { sets: sets.length, volume: sets.reduce((sum, s) => sum + (s.weight ?? 0) * (s.reps ?? 0), 0) };
}

// Lidé píšou desetinnou čárku, počítač chce tečku.
export function toNumber(text) {
  const clean = String(text).trim().replace(',', '.');
  return clean === '' ? NaN : Number(clean);
}

export function formatSet(set, type) {
  const n = (value) => value.toLocaleString('cs-CZ');
  if (type === 'time') return `${n(set.seconds)} s`;
  if (type === 'body') return `${n(set.reps)}×`;
  return `${n(set.weight)} kg × ${n(set.reps)}`;
}

// Nejnovější trénink první. Při stejném datu rozhoduje čas založení.
export function newestFirst(workouts) {
  const key = (w) => w.date + ' ' + w.createdAt;
  return [...workouts].sort((a, b) => (key(a) < key(b) ? 1 : -1));
}

// Zkontroluje jedno políčko. Vrátí text chyby, nebo prázdný text.
export function checkField(field, value) {
  const { min, max, whole } = FIELDS[field];
  if (Number.isNaN(value)) return 'Zadej číslo.';
  if (value < min) return min === 0 ? 'Číslo nesmí být záporné.' : `Zadej aspoň ${min}.`;
  if (value > max) return `Nejvyšší povolená hodnota je ${max}.`;
  if (whole && !Number.isInteger(value)) return 'Zadej celé číslo.';
  return '';
}

export function checkExerciseName(name, exercises) {
  if (!name) return 'Napiš název cviku.';
  if (name.length > 60) return 'Název může mít nejvýš 60 znaků.';
  const same = (a, b) => a.toLocaleLowerCase('cs') === b.toLocaleLowerCase('cs');
  if (exercises.some((e) => same(e.name, name))) return 'Tento cvik už v seznamu je.';
  return '';
}

// Série stejného cviku z posledního dřívějšího tréninku.
export function lastSets(data, exerciseId, workout) {
  const ordered = newestFirst(data.workouts);
  const older = ordered.slice(ordered.findIndex((w) => w.id === workout.id) + 1);
  for (const w of older) {
    const entry = w.entries.find((e) => e.exerciseId === exerciseId);
    if (entry && entry.sets.length) return { date: w.date, sets: entry.sets };
  }
  return null;
}

// Ověří tvar dat. Soubor se zálohou mohl někdo upravit nebo může být z jiné aplikace.
// Povolené hodnoty tu nehlídáme: starší zápisy mimo limity nesmí zablokovat celý deník.
export function checkData(data) {
  const fail = () => { throw new Error('Data nemají očekávaný tvar.'); };
  const isText = (x) => typeof x === 'string';
  if (data?.version !== 1 || !Array.isArray(data.exercises) || !Array.isArray(data.workouts)) fail();

  const types = new Map();
  for (const e of data.exercises) {
    if (!isText(e?.id) || !isText(e.name) || !Object.hasOwn(TYPES, e.type) || types.has(e.id)) fail();
    types.set(e.id, e.type);
  }
  const ids = new Set();
  for (const w of data.workouts) {
    if (!isText(w?.id) || ids.has(w.id) || !isText(w.createdAt) || !isText(w.note)) fail();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(w.date) || Number.isNaN(Date.parse(w.date)) || !Array.isArray(w.entries)) fail();
    ids.add(w.id);
    for (const entry of w.entries) {
      const type = types.get(entry?.exerciseId);
      if (!type || !Array.isArray(entry.sets)) fail();
      for (const set of entry.sets) {
        for (const field of TYPES[type].fields) {
          if (typeof set?.[field] !== 'number') fail();
        }
      }
    }
  }
  return data;
}
