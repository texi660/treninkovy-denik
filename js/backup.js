// Záloha do souboru a její načtení.

import { checkData, today } from './data.js';

const LAST_BACKUP = 'treninkovy-denik-zaloha'; // kdy proběhla poslední záloha

export function needsBackup(data) {
  const last = localStorage.getItem(LAST_BACKUP) ?? '';
  return data.workouts.filter((w) => w.createdAt > last).length >= 3;
}

// Vrátí zprávu pro uživatele, nebo prázdný text, když zálohu sám zrušil.
export async function exportBackup(data) {
  const name = `treninkovy-denik-${today()}.json`;
  const file = new File([JSON.stringify(data, null, 2)], name, { type: 'application/json' });

  if (navigator.canShare?.({ files: [file] })) {
    // iPhone: otevře nabídku sdílení, kde jde vybrat Uložit do Souborů.
    try {
      await navigator.share({ files: [file] });
    } catch (error) {
      return error.name === 'AbortError' ? '' : 'Zálohu se nepovedlo uložit.';
    }
  } else {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }
  localStorage.setItem(LAST_BACKUP, new Date().toISOString());
  return 'Záloha je připravená. Zkontroluj, že se soubor opravdu uložil.';
}

export async function readBackup(file) {
  return checkData(JSON.parse(await file.text()));
}
