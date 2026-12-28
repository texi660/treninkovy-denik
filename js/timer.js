// Odpočet pauzy mezi sériemi. Ukládá se čas konce, takže přežije i zavření aplikace.

const KEY = 'treninkovy-denik-pauza';
let screenLock = null;

export const restEnd = () => Number(localStorage.getItem(KEY)) || 0;
export const restLeft = () => Math.ceil((restEnd() - Date.now()) / 1000);

export function startRest(seconds) {
  if (!seconds) return;
  localStorage.setItem(KEY, Date.now() + seconds * 1000);
  // Displej během pauzy nezhasne. Když to telefon neumí, nic se neděje.
  if (!screenLock) {
    navigator.wakeLock?.request('screen').then((lock) => {
      screenLock = lock;
      lock.addEventListener('release', () => { screenLock = null; });
    }).catch(() => {});
  }
}

export const addRest = (seconds) => localStorage.setItem(KEY, Math.max(Date.now(), restEnd()) + seconds * 1000);

export function stopRest() {
  localStorage.removeItem(KEY);
  screenLock?.release();
}

export const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
