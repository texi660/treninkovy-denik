// Obrazovky a reakce na klepnutí.
// Postup je vždy stejný: změň data → ulož → překresli obrazovku.

import {
  TYPES, FIELDS, load, save, newId, today, toNumber, formatSet, newestFirst,
  checkField, checkExerciseName,
  lastSets,
} from './data.js';
import { exportBackup, readBackup, needsBackup } from './backup.js';

const app = document.getElementById('app');
const toast = document.getElementById('toast');

const loaded = load();
let data = loaded.data;

// Co je právě na obrazovce. Tohle se neukládá.
let screen = 'home'; // 'home', 'workout' nebo 'picker'
let workoutId = null;
let openExercise = null; // cvik, u kterého je vidět formulář
let editedSet = null; // pořadí upravované série, null = zapisuje se nová
let pendingBackup = null; // načtená záloha, která čeká na potvrzení

// ---------- Pomocné funkce ----------

// Text od uživatele nesmí být spuštěn jako kód stránky, proto se zneškodní znaky HTML.
const esc = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const workout = () => data.workouts.find((w) => w.id === workoutId);
const exercise = (id) => data.exercises.find((e) => e.id === id);
const entryOf = (id) => workout().entries.find((e) => e.exerciseId === id);
const showNumber = (n) => String(n).replace('.', ',');
const showDate = (date) => new Date(date + 'T00:00').toLocaleDateString('cs-CZ', {
  weekday: 'long', day: 'numeric', month: 'numeric', year: 'numeric',
});

let toastTimer;
let undo = null; // data před posledním smazáním
function showToast(text, before = null) {
  clearTimeout(toastTimer);
  undo = before;
  toast.innerHTML = `<span>${esc(text)}</span>${before ? '<button data-action="undo">Vrátit</button>' : ''}`;
  toastTimer = setTimeout(() => { toast.textContent = ''; undo = null; }, 8000);
}
const copyOfData = () => structuredClone(data);

// Po další změně už vracet nejde, jinak by se s ní ztratil i nový zápis.
function forgetUndo() {
  if (undo) toast.textContent = '';
  undo = null;
}

function saveAndRender() {
  const ok = save(data);
  forgetUndo();
  render();
  if (!ok) showToast('Uložení se nepovedlo. Telefon má možná plnou paměť.');
}

function go(nextScreen) {
  screen = nextScreen;
  editedSet = null;
  render();
  window.scrollTo(0, 0);
  app.querySelector('h1').focus();
}

// ---------- Obrazovky ----------

function homeView() {
  const items = newestFirst(data.workouts).map((w) => {
    const names = w.entries.map((e) => exercise(e.exerciseId).name).join(', ');
    const sets = w.entries.reduce((sum, e) => sum + e.sets.length, 0);
    return `<li><button data-action="open-workout" data-id="${esc(w.id)}">${esc(showDate(w.date))}
      <small>${esc(names || 'Bez cviků')}${sets ? ` · sérií: ${sets}` : ''}</small>
    </button></li>`;
  }).join('');

  return `
    <header class="top"><h1 tabindex="-1">Tréninkový deník</h1></header>
    <main>
      ${installHint()}
      ${restoreQuestion()}
      ${needsBackup(data) ? '<p class="hint">Od poslední zálohy přibyly aspoň tři tréninky. Ulož si novou, najdeš ji dole.</p>' : ''}
      <button id="start" class="primary" data-action="start-workout">Začít trénink</button>
      ${items ? `<ul class="list">${items}</ul>` : '<p class="empty">Zatím tu není žádný trénink. Začni první.</p>'}
      <section class="backup">
        <h2>Záloha</h2>
        <p>Tréninky jsou uložené jen v tomto telefonu. Soubor se zálohou si ulož třeba do iCloudu.</p>
        <div class="row">
          <button id="export" data-action="export">Uložit zálohu</button>
          <label class="file">Obnovit ze zálohy<input id="import" type="file" accept=".json,application/json"></label>
        </div>
      </section>
    </main>`;
}

// Safari na iPhonu má jiné úložiště než ikona na ploše, proto na to upozorníme předem.
function installHint() {
  if (navigator.standalone !== false) return '';
  return `<p class="hint">Než začneš zapisovat, klepni na Sdílet a vyber <strong>Přidat na plochu</strong>.
    Data zapsaná tady v Safari se do ikony na ploše nepřenesou.</p>`;
}

function restoreQuestion() {
  if (!pendingBackup) return '';
  return `<div class="hint" role="alert">
    <p>Záloha obsahuje tréninků: <strong>${pendingBackup.workouts.length}</strong>.
      Nahradí všechno, co je teď v aplikaci (tréninků: ${data.workouts.length}).</p>
    <div class="actions">
      <button class="danger" data-action="restore">Nahradit data</button>
      <button class="plain" data-action="cancel-restore">Zrušit</button>
    </div></div>`;
}

function workoutView() {
  const w = workout();
  return `
    <header class="top">
      <button class="plain" data-action="home">‹ Tréninky</button>
      <h1 tabindex="-1">${esc(showDate(w.date))}</h1>
    </header>
    <main>
      <div class="row">
        <label>Datum<input id="date" type="date" value="${esc(w.date)}" max="${today()}"></label>
        <label>Poznámka<input id="note" value="${esc(w.note)}" maxlength="200" autocomplete="off"></label>
      </div>
      ${w.entries.map(entryView).join('')}
      <button id="add-exercise" class="${w.entries.length ? '' : 'primary'}" data-action="pick">Přidat cvik</button>
      <div class="actions"><button class="danger" data-action="delete-workout">Smazat trénink</button></div>
    </main>`;
}

function entryView(entry) {
  const ex = exercise(entry.exerciseId);
  const isOpen = openExercise === ex.id;
  const last = lastSets(data, ex.id, workout());
  const sets = entry.sets.map((set, i) => `<li><span class="no">${i + 1}.</span>
    <button data-action="edit-set" data-id="${esc(ex.id)}" data-index="${i}" aria-label="Upravit sérii ${i + 1}: ${formatSet(set, ex.type)}">${formatSet(set, ex.type)}</button></li>`).join('');
  return `<section class="entry">
    <h2><button data-action="toggle" data-id="${esc(ex.id)}" aria-expanded="${isOpen}">${esc(ex.name)}</button></h2>
    ${last ? `<p class="last">Minule: ${last.sets.map((s) => formatSet(s, ex.type)).join(', ')}</p>` : ''}
    <ol class="sets">${sets}</ol>
    ${isOpen ? setForm(entry, ex) : ''}
  </section>`;
}

// Hodnoty, které se ve formuláři nabídnou předem.
function suggestedSet(entry) {
  if (editedSet !== null) return entry.sets[editedSet];
  const previous = entry.sets.at(-1);
  return previous ?? lastSets(data, entry.exerciseId, workout())?.sets[0] ?? {};
}

function setForm(entry, ex) {
  const values = suggestedSet(entry);
  const fields = TYPES[ex.type].fields.map((field) => {
    const { label, start } = FIELDS[field];
    return `<div class="field">
      <label for="${field}">${label}</label>
      <div class="stepper">
        <button type="button" data-action="step" data-field="${field}" data-by="-1" aria-label="${label}: ubrat">−</button>
        <input id="${field}" name="${field}" inputmode="${field === 'weight' ? 'decimal' : 'numeric'}" autocomplete="off" value="${showNumber(values[field] ?? start)}">
        <button type="button" data-action="step" data-field="${field}" data-by="1" aria-label="${label}: přidat">+</button>
      </div>
      <p class="error" id="${field}-error" role="alert"></p>
    </div>`;
  }).join('');
  const editing = editedSet !== null;
  return `<form class="set-form ${editing ? 'editing' : ''}" id="set-form" novalidate>${fields}
    <button id="save-set" class="primary">${editing ? `Uložit změnu ${editedSet + 1}. série` : 'Uložit sérii'}</button>
    <div class="actions">${editing
      ? `<button type="button" class="danger" data-action="delete-set">Smazat sérii</button>
         <button type="button" class="plain" data-action="cancel-edit">Zrušit úpravu</button>`
      : '<button type="button" class="danger" data-action="delete-entry">Odebrat cvik z tréninku</button>'}
    </div></form>`;
}

function pickerView() {
  const byName = [...data.exercises].sort((a, b) => a.name.localeCompare(b.name, 'cs'));
  return `
    <header class="top">
      <button class="plain" data-action="back">‹ Trénink</button>
      <h1 tabindex="-1">Vyber cvik</h1>
    </header>
    <main>
      <ul class="list">${byName.map((e) => `<li><button data-action="choose" data-id="${esc(e.id)}">${esc(e.name)}
        ${e.type === 'weight' ? '' : `<small>${TYPES[e.type].label}</small>`}</button></li>`).join('')}</ul>
      <form class="set-form" id="exercise-form" novalidate>
        <h2>Vlastní cvik</h2>
        <div class="field"><label for="name">Název</label><input id="name" maxlength="60" autocomplete="off">
          <p class="error" id="name-error" role="alert"></p>
        </div>
        <div class="field"><label for="type">Co se zapisuje</label>
          <select id="type">${Object.entries(TYPES).map(([id, t]) => `<option value="${id}">${t.label}</option>`).join('')}</select></div>
        <button class="primary">Přidat cvik</button>
      </form>
    </main>`;
}

function render() {
  const focused = document.activeElement?.id; // aby se překreslením neztratilo místo na stránce
  app.innerHTML = { home: homeView, workout: workoutView, picker: pickerView }[screen]();
  if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
}

// ---------- Klepnutí na tlačítka ----------

const actions = {
  'home': () => go('home'),
  'back': () => go('workout'),
  'pick': () => go('picker'),

  'start-workout'() {
    const w = { id: newId(), createdAt: new Date().toISOString(), date: today(), note: '', entries: [] };
    data.workouts.push(w);
    workoutId = w.id;
    openExercise = null;
    screen = 'workout';
    saveAndRender();
    window.scrollTo(0, 0);
    // Požádá telefon, aby data nemazal při nedostatku místa. Zálohu to nenahrazuje.
    navigator.storage?.persist?.();
  },

  'open-workout'(button) {
    workoutId = button.dataset.id;
    openExercise = null;
    go('workout');
  },

  'choose': (button) => addToWorkout(button.dataset.id),

  'toggle'(button) {
    openExercise = openExercise === button.dataset.id ? null : button.dataset.id;
    editedSet = null;
    render();
  },

  'step'(button) {
    const { field, by } = button.dataset;
    const { step, start, min, max } = FIELDS[field];
    const input = document.getElementById(field);
    const now = toNumber(input.value);
    const next = Number.isNaN(now) ? start : now + step * Number(by);
    input.value = showNumber(Math.min(max, Math.max(min, next)));
  },

  'edit-set'(button) {
    openExercise = button.dataset.id;
    editedSet = Number(button.dataset.index);
    render();
    document.getElementById('set-form').scrollIntoView({ block: 'nearest' });
  },

  'cancel-edit'() {
    editedSet = null;
    render();
  },

  'delete-set'() {
    const before = copyOfData();
    entryOf(openExercise).sets.splice(editedSet, 1);
    editedSet = null;
    saveAndRender();
    showToast('Série je smazaná.', before);
  },

  'delete-entry'() {
    const before = copyOfData();
    const w = workout();
    w.entries = w.entries.filter((e) => e.exerciseId !== openExercise);
    openExercise = null;
    saveAndRender();
    showToast('Cvik je odebraný z tréninku.', before);
  },

  'delete-workout'() {
    const before = copyOfData();
    data.workouts = data.workouts.filter((w) => w.id !== workoutId);
    screen = 'home';
    saveAndRender();
    window.scrollTo(0, 0);
    showToast('Trénink je smazaný.', before);
  },

  'undo'() {
    data = undo;
    editedSet = null;
    saveAndRender();
    showToast('Vráceno zpět.');
  },

  async 'export'() {
    const result = await exportBackup(data);
    render();
    if (result) showToast(result);
  },

  'restore'() {
    const before = copyOfData();
    data = pendingBackup;
    pendingBackup = null;
    saveAndRender();
    showToast('Data jsou obnovená ze zálohy.', before);
  },

  'cancel-restore'() {
    pendingBackup = null;
    render();
  },
};

function addToWorkout(exerciseId) {
  if (!entryOf(exerciseId)) workout().entries.push({ exerciseId, sets: [] });
  openExercise = exerciseId;
  screen = 'workout';
  editedSet = null;
  saveAndRender();
  document.getElementById('set-form').scrollIntoView({ block: 'center' });
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]');
  if (button) actions[button.dataset.action](button);
});

// ---------- Formuláře ----------

app.addEventListener('submit', (event) => {
  event.preventDefault();
  if (event.target.id === 'set-form') submitSet();
  else submitExercise();
});

function showError(inputId, message) {
  const input = document.getElementById(inputId);
  document.getElementById(inputId + '-error').textContent = message;
  input.setAttribute('aria-invalid', String(Boolean(message)));
  input.setAttribute('aria-describedby', inputId + '-error');
  return Boolean(message);
}

function submitSet() {
  const entry = entryOf(openExercise);
  const set = {};
  let hasError = false;
  for (const field of TYPES[exercise(openExercise).type].fields) {
    set[field] = toNumber(document.getElementById(field).value);
    if (showError(field, checkField(field, set[field]))) hasError = true;
  }
  if (hasError) {
    app.querySelector('[aria-invalid="true"]').focus();
    return;
  }
  if (editedSet === null) entry.sets.push(set);
  else entry.sets[editedSet] = set;
  editedSet = null;
  saveAndRender();
}

function submitExercise() {
  const name = document.getElementById('name').value.trim();
  if (showError('name', checkExerciseName(name, data.exercises))) {
    document.getElementById('name').focus();
    return;
  }
  const ex = { id: newId(), name, type: document.getElementById('type').value };
  data.exercises.push(ex);
  addToWorkout(ex.id);
}

app.addEventListener('change', async (event) => {
  const input = event.target;
  if (input.id === 'note') {
    workout().note = input.value.trim();
    forgetUndo();
    if (!save(data)) showToast('Poznámku se nepovedlo uložit.');
  }
  if (input.id === 'date') {
    if (input.value && input.value <= today()) workout().date = input.value;
    else showToast('Datum musí být vyplněné a nesmí být v budoucnosti.');
    saveAndRender();
  }
  if (input.id === 'import' && input.files[0]) {
    try {
      pendingBackup = await readBackup(input.files[0]);
      render();
      window.scrollTo(0, 0);
    } catch {
      render();
      showToast('Tento soubor není platná záloha. Data zůstala beze změny.');
    }
  }
});

// ---------- Start ----------

render();
if (loaded.damaged) showToast('Uložená data nešla přečíst. Odložili jsme je stranou a začínáš s prázdným deníkem.');

// Díky service workeru se aplikace otevře i bez signálu.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
