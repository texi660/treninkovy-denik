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

// Webová aplikace nesmí do Dynamic Islandu ani plánovat upozornění. Umí to ale časovač iPhonu,
// který jde spustit přes aplikaci Zkratky: uživatel v ní má zkratku s tímto názvem.
export const SHORTCUT = 'Pauza';
export function startPhoneTimer(seconds) {
  if (seconds) location.href = `shortcuts://run-shortcut?name=${SHORTCUT}&input=text&text=${seconds}`;
}

// Pípnutí na konci pauzy. Hraje, jen když je aplikace otevřená.
let audio = null;
export function prepareSound() {
  // iPhone povolí zvuk jen po klepnutí, proto se připraví už při zápisu série.
  try {
    audio ??= new AudioContext();
    audio.resume().catch(() => {});
  } catch { audio = null; }
}
export function beep() {
  if (audio?.state !== 'running') return;
  for (const delay of [0, 0.3, 0.6]) {
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    const start = audio.currentTime + delay;
    tone.frequency.value = 880;
    volume.gain.setValueAtTime(0.4, start);
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.2);
    tone.connect(volume).connect(audio.destination);
    tone.start(start);
    tone.stop(start + 0.2);
  }
}

export const addRest = (seconds) => localStorage.setItem(KEY, Math.max(Date.now(), restEnd()) + seconds * 1000);

export function stopRest() {
  localStorage.removeItem(KEY);
  screenLock?.release();
}

export const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
