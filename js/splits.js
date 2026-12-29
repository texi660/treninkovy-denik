// Hotové splity, tedy rozdělení cviků do tréninkových dnů. Výběr čtyř nejčastějších vychází
// z přehledu aplikace Boostcamp za rok 2025: https://www.boostcamp.app/state-of-lifting-2025

import { emptyData, newId } from './data.js';

// Cviky, které nejsou v základním seznamu. Do deníku se přidají až se splitem, který je potřebuje.
const EXTRA = {
  'predkopavani': 'Předkopávání',
  'zakopavani': 'Zakopávání',
  'lytka': 'Výpony na lýtka',
  'hip-thrust': 'Hip thrust',
  'veslovani': 'Veslování na kladce',
  'rozpazovani': 'Rozpažování',
  'face-pull': 'Face pull',
  'kladiva': 'Kladivový zdvih',
  'francouzsky-tlak': 'Francouzský tlak',
};

const BASIC = new Map(emptyData().exercises.map((e) => [e.id, e]));

// Den: [název, { cvik: počet sérií }]
// Velké cviky jsou v každém dni první, doplňkové až po nich. Hrudník, záda a přední stehna mají
// týdně 9 až 15 sérií, protože jako rozumné rozmezí se uvádí zhruba 10 až 20 sérií na partii.
export const SPLITS = [
  { id: 'upper-lower', name: 'Upper / Lower', text: 'Každou partii procvičíš dvakrát týdně.', days: [
    ['Upper A', { 'bench': 4, 'pritahy': 4, 'tlaky-ramena': 3, 'kladka': 3, 'biceps': 3, 'triceps': 3 }],
    ['Lower A', { 'drep': 4, 'rumunsky-tah': 3, 'predkopavani': 3, 'zakopavani': 3, 'lytka': 3 }],
    ['Upper B', { 'sikmy-bench': 3, 'shyby': 3, 'veslovani': 3, 'rozpazovani': 3, 'upazovani': 3, 'kladiva': 3, 'francouzsky-tlak': 3 }],
    ['Lower B', { 'mrtvy-tah': 3, 'leg-press': 4, 'hip-thrust': 3, 'zakopavani': 3, 'lytka': 3 }],
  ] },
  { id: 'ppl', name: 'Push / Pull / Legs', text: 'Tlaky, tahy a nohy zvlášť. Když ho projedeš dvakrát, máš 6 tréninků.', days: [
    ['Push', { 'bench': 4, 'tlaky-ramena': 3, 'sikmy-bench': 3, 'rozpazovani': 3, 'upazovani': 3, 'triceps': 3 }],
    ['Pull', { 'pritahy': 4, 'shyby': 3, 'veslovani': 3, 'face-pull': 3, 'biceps': 3 }],
    ['Legs', { 'drep': 4, 'rumunsky-tah': 3, 'leg-press': 3, 'predkopavani': 3, 'zakopavani': 3, 'lytka': 4 }],
  ] },
  { id: 'partie', name: 'Bro split', text: 'Každý den jiná partie, každá jednou týdně.', days: [
    ['Hrudník', { 'bench': 4, 'sikmy-bench': 3, 'rozpazovani': 3, 'kliky': 3 }],
    ['Záda', { 'mrtvy-tah': 3, 'shyby': 3, 'pritahy': 3, 'kladka': 3, 'veslovani': 3 }],
    ['Ramena', { 'tlaky-ramena': 4, 'upazovani': 4, 'face-pull': 3 }],
    ['Nohy', { 'drep': 4, 'rumunsky-tah': 3, 'leg-press': 3, 'predkopavani': 3, 'zakopavani': 3, 'lytka': 4 }],
    ['Ruce', { 'biceps': 4, 'triceps': 4, 'kladiva': 4, 'francouzsky-tlak': 4 }],
  ] },
  { id: 'full-body', name: 'Full body', text: 'Celé tělo v každém tréninku, mezi nimi den volna.', days: [
    ['Full body A', { 'drep': 4, 'bench': 4, 'pritahy': 4, 'upazovani': 3, 'biceps': 3, 'plank': 3 }],
    ['Full body B', { 'rumunsky-tah': 4, 'tlaky-ramena': 4, 'kladka': 4, 'predkopavani': 3, 'kliky': 3, 'triceps': 3 }],
    ['Full body C', { 'leg-press': 4, 'sikmy-bench': 4, 'veslovani': 4, 'zakopavani': 3, 'upazovani': 3, 'lytka': 3 }],
  ] },
];

const PREFIX = 'split-';
const isFrom = (split) => (template) => template.id.startsWith(`${PREFIX}${split.id}-`);

// Split, jehož šablony jsou právě v deníku.
export const currentSplit = (data) => SPLITS.find((split) => data.templates.some(isFrom(split)));

const same = (a, b) => a.trim().toLocaleLowerCase('cs') === b.trim().toLocaleLowerCase('cs');

// Název cviku tak, jak ho uvidí uživatel: přejmenovaný cvik si nový název nechá.
export const exerciseName = (data, id) => data.exercises.find((e) => e.id === id)?.name ?? EXTRA[id] ?? BASIC.get(id).name;

// Přidá šablony splitu a chybějící cviky. Nahradí jen šablony předchozího splitu, vlastní nechá být.
export function addSplit(data, split) {
  const idOf = (id) => {
    if (data.exercises.some((e) => e.id === id)) return id;
    // Smazaný základní cvik se vrátí, vlastní cvik se stejným názvem se použije místo nového.
    const name = EXTRA[id] ?? BASIC.get(id).name;
    const own = data.exercises.find((e) => same(e.name, name));
    if (own) return own.id;
    data.exercises.push({ id, name, type: BASIC.get(id)?.type ?? 'weight' });
    return id;
  };
  const added = split.days.map(([name, sets], i) => ({
    id: `${PREFIX}${split.id}-${i + 1}-${newId()}`,
    name,
    items: Object.entries(sets).map(([id, count]) => ({ exerciseId: idOf(id), sets: count })),
  }));
  const own = data.templates.filter((t) => !SPLITS.some((s) => isFrom(s)(t)));
  data.templates = [...added, ...own];
}
