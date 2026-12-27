// Obrazovky a reakce na klepnutí.
// Postup je vždy stejný: změň data → ulož → překresli obrazovku.

import {
  TYPES, FIELDS, load, save, newId, today, thisWeek, totals, toNumber, formatSet, newestFirst,
  checkField, checkExerciseName,
  lastSets,
} from './data.js';
import { exportBackup, readBackup, needsBackup } from './backup.js';

const app = document.getElementById('app');
const toast = document.getElementById('toast');

const loaded = load();
let data = loaded.data;

// Co je právě na obrazovce. Tohle se neukládá.
let screen = 'home'; // 'home', 'workout', 'picker' nebo 'backup'
let workoutId = null;
let openExercise = null; // cvik, u kterého je vidět formulář
let justSaved = false; // právě přibyla série, její fajfka se krátce rozhýbe
let editedSet = null; // pořadí upravované série, null = zapisuje se nová
let pendingBackup = null; // načtená záloha, která čeká na potvrzení

// ---------- Pomocné funkce ----------

// Text od uživatele nesmí být spuštěn jako kód stránky, proto se zneškodní znaky HTML.
const esc = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const workout = () => data.workouts.find((w) => w.id === workoutId);
const exercise = (id) => data.exercises.find((e) => e.id === id);
const entryOf = (id) => workout().entries.find((e) => e.exerciseId === id);
const showNumber = (n) => String(n).replace('.', ',');
const showDate = (date, options) => new Date(date + 'T00:00').toLocaleDateString('cs-CZ', options);
const longDate = (date) => {
  const text = showDate(date, { weekday: 'long', day: 'numeric', month: 'long' });
  return text[0].toUpperCase() + text.slice(1);
};

// Čeština má tři tvary: 1 série, 2 série, 5 sérií.
const plural = (n, one, few, many) => ({ one, few }[new Intl.PluralRules('cs').select(n)] ?? many);
const setsText = (n) => `${n} ${plural(n, 'série', 'série', 'sérií')}`;
const volumeText = (n) => `${Math.round(n).toLocaleString('cs-CZ')} kg`;

const ICONS = {
  back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', down: 'M6 9l6 6 6-6', check: 'M5 12.5l4.5 4.5L19 7.5',
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', backup: 'M12 4v11M7.5 8.5L12 4l4.5 4.5M5 15v4h14v-4',
};
const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
const navBar = (action, label) => `<div class="nav">
  <button class="round" data-action="${action}" aria-label="${label}">${icon('back')}</button></div>`;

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
  showFromTop();
}

function showFromTop() {
  app.querySelector('main').classList.add('enter');
  window.scrollTo(0, 0);
  app.querySelector('h1').focus({ preventScroll: true });
}

// ---------- Obrazovky ----------

function homeView() {
  const todays = newestFirst(data.workouts).find((w) => w.date === today());
  return `
    <header class="top home">
      <div><p class="day">${longDate(today())}</p><h1 tabindex="-1">Trénink</h1></div>
      <button class="round" data-action="backup" aria-label="Záloha dat">${icon('backup')}</button>
    </header>
    <main>
      ${installHint()}
      ${needsBackup(data) ? `<div class="card notice"><p>Máš aspoň tři tréninky bez zálohy.</p>
        <button data-action="backup">Zálohovat</button></div>` : ''}
      ${weekCard()}
      ${data.workouts.length ? `<h2 class="section">Historie</h2><ul class="workouts">${newestFirst(data.workouts).map(workoutItem).join('')}</ul>`
        : '<div class="card empty"><h2>Zatím prázdno</h2><p class="muted">Začni první trénink a uvidíš tu svou historii.</p></div>'}
    </main>
    <div class="dock"><div>
      ${todays ? `<button id="continue" class="primary" data-action="open-workout" data-id="${esc(todays.id)}">Pokračovat v dnešním</button>
        <button id="start" class="round" data-action="start-workout" aria-label="Začít nový trénink">${icon('plus')}</button>`
        : '<button id="start" class="primary" data-action="start-workout">Začít trénink</button>'}
    </div></div>`;
}

function weekCard() {
  const days = thisWeek();
  const done = data.workouts.filter((w) => days.includes(w.date));
  const volume = done.reduce((sum, w) => sum + totals(w).volume, 0);
  return `<section class="card week" aria-label="Tento týden">
    <p class="count"><strong>${done.length}</strong>
      <span>${plural(done.length, 'trénink', 'tréninky', 'tréninků')} tento týden${volume ? `<br><span class="muted">${volumeText(volume)} celkem</span>` : ''}</span></p>
    <ul class="days">${days.map((day) => {
      const trained = done.some((w) => w.date === day);
      return `<li class="${trained ? 'done' : ''} ${day === today() ? 'now' : ''}">${showDate(day, { weekday: 'short' })}
        <i>${trained ? icon('check') : Number(day.slice(8))}</i></li>`;
    }).join('')}</ul></section>`;
}

function workoutItem(w) {
  const { sets, volume } = totals(w);
  const names = w.entries.map((e) => exercise(e.exerciseId).name).join(', ');
  return `<li><button data-action="open-workout" data-id="${esc(w.id)}" aria-label="${esc(longDate(w.date))}, ${esc(names || 'bez cviků')}, ${setsText(sets)}">
    <span class="tile"><b>${Number(w.date.slice(8))}</b><span>${showDate(w.date, { month: 'short' })}</span></span>
    <span><span class="names">${esc(names || 'Bez cviků')}</span>
      <span class="muted">${setsText(sets)}${volume ? ` · ${volumeText(volume)}` : ''}</span></span>
    ${icon('next')}</button></li>`;
}

// Safari na iPhonu má jiné úložiště než ikona na ploše, proto na to upozorníme předem.
function installHint() {
  if (navigator.standalone !== false) return '';
  return `<div class="card notice"><p>Nejdřív klepni na Sdílet a vyber <strong>Přidat na plochu</strong>.
    Data zapsaná tady v Safari se do ikony na ploše nepřenesou.</p></div>`;
}

function backupView() {
  return `
    <header class="top">${navBar('home', 'Zpět na přehled')}<h1 tabindex="-1">Záloha</h1></header>
    <main>
      ${pendingBackup ? `<div class="card" role="alert">
        <h2>Nahradit data?</h2>
        <p class="muted">Záloha má tréninků: ${pendingBackup.workouts.length}. Nahradí všechno, co je teď v aplikaci (tréninků: ${data.workouts.length}).</p>
        <div class="stack"><button class="primary" data-action="restore">Nahradit data</button>
          <button data-action="cancel-restore">Zrušit</button></div></div>` : ''}
      <div class="card">
        <p>Tréninky jsou uložené jen v tomto telefonu. Když o něj přijdeš, vrátí ti je jen záloha.</p>
        <div class="stack">
          <button id="export" class="${pendingBackup ? '' : 'primary'}" data-action="export">Uložit zálohu</button>
          <label class="button">Obnovit ze zálohy<input id="import" type="file" accept=".json,application/json"></label>
        </div>
      </div>
    </main>`;
}

function workoutView() {
  const w = workout();
  const { sets, volume } = totals(w);
  return `
    <header class="top">
      ${navBar('home', 'Zpět na přehled')}
      <h1 tabindex="-1">${longDate(w.date)}</h1>
      ${sets ? `<div class="stats">
        <p><b>${w.entries.length}</b><span>${plural(w.entries.length, 'cvik', 'cviky', 'cviků')}</span></p>
        <p><b>${sets}</b><span>${plural(sets, 'série', 'série', 'sérií')}</span></p>
        ${volume ? `<p><b>${volumeText(volume)}</b><span>objem</span></p>` : ''}</div>` : ''}
    </header>
    <main>
      ${w.entries.map(entryView).join('') || '<div class="card empty"><h2>Čím začneš?</h2><p class="muted">Přidej první cvik tlačítkem dole.</p></div>'}
      <details class="card"><summary>Datum a poznámka ${icon('down')}</summary>
        <div class="body">
          <label>Datum<input id="date" type="date" value="${esc(w.date)}" max="${today()}"></label>
          <label>Poznámka<input id="note" value="${esc(w.note)}" maxlength="200" autocomplete="off" placeholder="Jak se cvičilo?"></label>
          <button class="danger" data-action="delete-workout">Smazat trénink</button>
        </div></details>
    </main>
    <div class="dock"><div>
      <button id="add-exercise" class="${w.entries.length ? '' : 'primary'}" data-action="pick">${icon('plus')} Přidat cvik</button>
      ${w.entries.length ? '<button data-action="home">Hotovo</button>' : ''}
    </div></div>`;
}

function entryView(entry) {
  const ex = exercise(entry.exerciseId);
  const isOpen = openExercise === ex.id;
  const last = lastSets(data, ex.id, workout());
  const rows = entry.sets.map((set, i) => {
    const before = last?.sets[i] ? `minule ${formatSet(last.sets[i], ex.type)}` : '';
    const state = editedSet === i ? 'edited' : justSaved && i === entry.sets.length - 1 ? 'new' : '';
    return `<li class="${state}"><button data-action="edit-set" data-id="${esc(ex.id)}" data-index="${i}" aria-label="Upravit sérii ${i + 1}: ${formatSet(set, ex.type)}">
      <span class="no">${i + 1}</span><span class="value">${formatSet(set, ex.type)}</span>
      <span class="before">${before}</span><span class="tick">${icon('check')}</span></button></li>`;
  }).join('');
  const heading = `<h2><button data-action="toggle" data-id="${esc(ex.id)}" aria-expanded="${isOpen}">${esc(ex.name)} ${icon('down')}</button></h2>`;
  if (!isOpen) {
    const summary = entry.sets.map((s) => formatSet(s, ex.type)).join(', ') || 'Zatím bez sérií';
    return `<section class="card entry closed">${heading}<p class="muted summary">${summary}</p></section>`;
  }
  return `<section class="card entry">${heading}<ol class="sets">${rows}</ol>${setForm(entry, ex, last)}</section>`;
}

// Hodnoty, které se ve formuláři nabídnou předem.
function suggestedSet(entry, last) {
  if (editedSet !== null) return entry.sets[editedSet];
  return entry.sets.at(-1) ?? last?.sets[0] ?? {};
}

function setForm(entry, ex, last) {
  const values = suggestedSet(entry, last);
  const editing = editedSet !== null;
  const index = editing ? editedSet : entry.sets.length;
  const before = last?.sets[index];
  const fields = TYPES[ex.type].fields.map((field) => {
    const { label, unit, start } = FIELDS[field];
    return `<div class="field">
      <label for="${field}">${label}${unit ? ` (${unit})` : ''}</label>
      <input id="${field}" inputmode="${field === 'weight' ? 'decimal' : 'numeric'}" autocomplete="off" value="${showNumber(values[field] ?? start)}">
      <div class="stepper">
        <button type="button" data-action="step" data-field="${field}" data-by="-1" aria-label="${label}: ubrat">${icon('minus')}</button>
        <button type="button" data-action="step" data-field="${field}" data-by="1" aria-label="${label}: přidat">${icon('plus')}</button>
      </div>
      <p class="error" id="${field}-error" role="alert"></p>
    </div>`;
  }).join('');
  return `<form class="set-form" id="set-form" novalidate>
    <p class="head">${editing ? 'Úprava' : ''} ${index + 1}. série ${before ? `<span class="muted">minule ${formatSet(before, ex.type)}</span>` : ''}</p>
    <div class="fields">${fields}</div>
    <button id="save-set" class="primary">${icon('check')} ${editing ? 'Uložit změnu' : 'Zapsat sérii'}</button>
    <div class="actions">${editing
      ? `<button type="button" class="text danger" data-action="delete-set">Smazat sérii</button>
         <button type="button" class="text" data-action="cancel-edit">Zrušit úpravu</button>`
      : '<button type="button" class="text danger" data-action="delete-entry">Odebrat cvik</button>'}
    </div></form>`;
}

function pickerView() {
  return `
    <header class="top">${navBar('back', 'Zpět na trénink')}<h1 tabindex="-1">Přidat cvik</h1></header>
    <main>
      <div class="search"><input id="search" type="search" placeholder="Hledat cvik" aria-label="Hledat cvik" autocomplete="off"></div>
      <ul class="picks" id="picks">${pickItems('')}</ul>
      <form class="card" id="exercise-form" novalidate>
        <h2>Vlastní cvik</h2>
        <label>Název<input id="name" maxlength="60" autocomplete="off" placeholder="Třeba Hip thrust"></label>
        <p class="error" id="name-error" role="alert"></p>
        <label>Co se zapisuje<select id="type">${Object.entries(TYPES).map(([id, t]) => `<option value="${id}">${t.label}</option>`).join('')}</select></label>
        <button class="primary">Vytvořit a přidat</button>
      </form>
    </main>`;
}

// Hledání nerozlišuje velikost písmen ani háčky a čárky.
const plain = (text) => text.toLocaleLowerCase('cs').normalize('NFD').replace(/\p{M}/gu, '');

function pickItems(query) {
  return data.exercises
    .filter((e) => plain(e.name).includes(plain(query.trim())))
    .sort((a, b) => a.name.localeCompare(b.name, 'cs'))
    .map((e) => `<li><button data-action="choose" data-id="${esc(e.id)}">${esc(e.name)}
      ${e.type === 'weight' ? '' : `<span class="muted">${TYPES[e.type].label}</span>`}</button></li>`).join('');
}

function render() {
  const focused = document.activeElement?.id; // aby se překreslením neztratilo místo na stránce
  app.innerHTML = { home: homeView, workout: workoutView, picker: pickerView, backup: backupView }[screen]();
  justSaved = false;
  if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
}

// ---------- Klepnutí na tlačítka ----------

const actions = {
  'home'() {
    pendingBackup = null;
    go('home');
  },
  'back': () => go('workout'),
  'pick': () => go('picker'),
  'backup': () => go('backup'),

  'start-workout'() {
    const w = { id: newId(), createdAt: new Date().toISOString(), date: today(), note: '', entries: [] };
    data.workouts.push(w);
    workoutId = w.id;
    openExercise = null;
    screen = 'workout';
    saveAndRender();
    showFromTop();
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
    showFromTop();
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
    screen = 'home';
    saveAndRender();
    showFromTop();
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
  justSaved = editedSet === null;
  if (justSaved) entry.sets.push(set);
  else entry.sets[editedSet] = set;
  editedSet = null;
  saveAndRender();
  document.getElementById('save-set').scrollIntoView({ block: 'nearest' });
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

app.addEventListener('input', (event) => {
  if (event.target.id === 'search') document.getElementById('picks').innerHTML = pickItems(event.target.value);
});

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
