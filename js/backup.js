// Záloha do souboru, její načtení a export do tabulky.

import { checkData, newestFirst, today, upgrade } from './data.js';

const LAST_BACKUP = 'treninkovy-denik-zaloha'; // kdy proběhla poslední záloha

export function needsBackup(data) {
  const last = localStorage.getItem(LAST_BACKUP) ?? '';
  return data.workouts.filter((w) => w.createdAt > last).length >= 3;
}

// Předá soubor telefonu. Vrátí false, když to uživatel sám zrušil.
async function shareFile(name, content, type) {
  const file = new File([content], name, { type });
  if (navigator.canShare?.({ files: [file] })) {
    // iPhone: otevře nabídku sdílení, kde jde vybrat Uložit do Souborů.
    try {
      await navigator.share({ files: [file] });
    } catch (error) {
      if (error.name === 'AbortError') return false;
      throw error;
    }
  } else {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }
  return true;
}

export async function exportBackup(data) {
  const done = await shareFile(`treninkovy-denik-${today()}.json`, JSON.stringify(data, null, 2), 'application/json');
  if (done) localStorage.setItem(LAST_BACKUP, new Date().toISOString());
  return done;
}

export async function readBackup(file) {
  return checkData(upgrade(JSON.parse(await file.text())));
}

// Tabulka pro Excel: středník a desetinná čárka, jak je čeká české nastavení.
export function toCsv(data) {
  const cell = (value) => {
    if (typeof value === 'number') return String(value).replace('.', ',');
    // Text začínající například rovnítkem by Excel spustil jako vzorec.
    const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return `"${text.replaceAll('"', '""')}"`;
  };
  const names = new Map(data.exercises.map((e) => [e.id, e.name]));
  const rows = newestFirst(data.workouts).reverse().flatMap((w) => w.entries.flatMap((e) => e.sets.map((s, i) => [
    w.date, names.get(e.exerciseId), i + 1, s.weight ?? '', s.reps ?? '', s.rir ?? '', s.seconds ?? '', w.note,
  ])));
  const header = ['Datum', 'Cvik', 'Série', 'Váha (kg)', 'Opakování', 'RIR', 'Čas (s)', 'Poznámka'];
  return '\uFEFF' + [header, ...rows].map((row) => row.map(cell).join(';')).join('\r\n');
}

export const exportCsv = (data) => shareFile(`treninky-${today()}.csv`, toCsv(data), 'text/csv');
