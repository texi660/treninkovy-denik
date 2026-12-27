// Obrazovky a reakce na klepnutí.
// Postup je vždy stejný: změň data → ulož → překresli obrazovku.

import {
  TYPES, FIELDS, load, save, newId, today, toNumber, formatSet, newestFirst,
} from './data.js';

const app = document.getElementById('app');
const toast = document.getElementById('toast');

const loaded = load();
let data = loaded.data;

// Co je právě na obrazovce. Tohle se neukládá.
let screen = 'home'; // 'home', 'workout' nebo 'picker'
let workoutId = null;
let openExercise = null; // cvik, u kterého je vidět formulář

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
function showToast(text) {
  clearTimeout(toastTimer);
  toast.textContent = text;
  toastTimer = setTimeout(() => { toast.textContent = ''; }, 6000);
}

function saveAndRender() {
  const ok = save(data);
  render();
  if (!ok) showToast('Uložení se nepovedlo. Telefon má možná plnou paměť.');
}

function go(nextScreen) {
  screen = nextScreen;
  render();
  window.scrollTo(0, 0);
  app.querySelector('h1').focus();
}

// ---------- Obrazovky ----------

function homeView() {
  const items = newestFirst(data.workouts).map((w) => {
    return `<li><button data-action="open-workout" data-id="${esc(w.id)}">${esc(showDate(w.date))}
    </button></li>`;
  }).join('');

  return `
    <header class="top"><h1 tabindex="-1">Tréninkový deník</h1></header>
    <main>
      ${installHint()}
      <button id="start" class="primary" data-action="start-workout">Začít trénink</button>
      ${items ? `<ul class="list">${items}</ul>` : '<p class="empty">Zatím tu není žádný trénink. Začni první.</p>'}
    </main>`;
}

// Safari na iPhonu má jiné úložiště než ikona na ploše, proto na to upozorníme předem.
function installHint() {
  if (navigator.standalone !== false) return '';
  return `<p class="hint">Než začneš zapisovat, klepni na Sdílet a vyber <strong>Přidat na plochu</strong>.
    Data zapsaná tady v Safari se do ikony na ploše nepřenesou.</p>`;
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
    </main>`;
}

function entryView(entry) {
  const ex = exercise(entry.exerciseId);
  const isOpen = openExercise === ex.id;
  const sets = entry.sets.map((set, i) => `<li><span class="no">${i + 1}.</span>
    <strong>${formatSet(set, ex.type)}</strong></li>`).join('');
  return `<section class="entry">
    <h2><button data-action="toggle" data-id="${esc(ex.id)}" aria-expanded="${isOpen}">${esc(ex.name)}</button></h2>
    <ol class="sets">${sets}</ol>
    ${isOpen ? setForm(entry, ex) : ''}
  </section>`;
}

// Hodnoty, které se ve formuláři nabídnou předem.
function suggestedSet(entry) {
  const previous = entry.sets.at(-1);
  return previous ?? {};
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
    </div>`;
  }).join('');
  return `<form class="set-form" id="set-form" novalidate>${fields}
    <button id="save-set" class="primary">Uložit sérii</button></form>`;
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
  },

  'open-workout'(button) {
    workoutId = button.dataset.id;
    openExercise = null;
    go('workout');
  },

  'choose': (button) => addToWorkout(button.dataset.id),

  'toggle'(button) {
    openExercise = openExercise === button.dataset.id ? null : button.dataset.id;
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
};

function addToWorkout(exerciseId) {
  if (!entryOf(exerciseId)) workout().entries.push({ exerciseId, sets: [] });
  openExercise = exerciseId;
  screen = 'workout';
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

function submitSet() {
  const entry = entryOf(openExercise);
  const set = {};
  for (const field of TYPES[exercise(openExercise).type].fields) {
    set[field] = toNumber(document.getElementById(field).value);
    if (Number.isNaN(set[field])) return; // vysvětlení chyby přibude v další změně
  }
  entry.sets.push(set);
  saveAndRender();
}

function submitExercise() {
  const name = document.getElementById('name').value.trim();
  if (!name) return;
  const ex = { id: newId(), name, type: document.getElementById('type').value };
  data.exercises.push(ex);
  addToWorkout(ex.id);
}

app.addEventListener('change', async (event) => {
  const input = event.target;
  if (input.id === 'note') {
    workout().note = input.value.trim();
    if (!save(data)) showToast('Poznámku se nepovedlo uložit.');
  }
  if (input.id === 'date') {
    if (input.value) workout().date = input.value;
    saveAndRender();
  }
});

// ---------- Start ----------

render();
if (loaded.damaged) showToast('Uložená data nešla přečíst. Odložili jsme je stranou a začínáš s prázdným deníkem.');
