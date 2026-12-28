// Obrazovky a reakce na klepnutí.
// Postup je vždy stejný: změň data → ulož → překresli obrazovku.

import {
  TYPES, FIELDS, load, save, newId, today, toNumber, formatSet, describeSet, rirText, RIR, newestFirst,
  checkField, checkExerciseName, checkData, upgrade,
} from './data.js';
import {
  METRICS, addDays, exerciseHistory, lastSets, records, recordSets, totals, weekDays, weeklyTotals,
} from './stats.js';
import { barChart, lineChart } from './charts.js';
import { addRest, beep, clock, prepareSound, restEnd, restLeft, startRest, stopRest } from './timer.js';
import { SPLITS, addSplit, currentSplit, exerciseName } from './splits.js';
import { exportBackup, exportCsv, needsBackup, readBackup } from './backup.js';

const app = document.getElementById('app');
const toast = document.getElementById('toast');
const sheet = document.getElementById('sheet');

const loaded = load();
let data = loaded.data;

// ---------- Co je právě na obrazovce (neukládá se) ----------

const TABS = ['home', 'history', 'stats', 'exercises'];
let tab = 'home';
let stack = []; // obrazovky otevřené nad záložkou, například trénink a nad ním výběr cviku
const tabScroll = {}; // kam byla která záložka odrolovaná
const search = { history: '', exercises: '', pick: '' };

let openExercise = null; // cvik, u kterého je vidět formulář
let editedSet = null; // pořadí upravované série, null = zapisuje se nová
let justSaved = false; // právě přibyla série, její fajfka se krátce rozhýbe
let pendingBackup = null; // načtená záloha, která čeká na potvrzení
let weekMetric = 'volume';
let exerciseMetric = null;
let range = 'all'; // období v grafu cviku
let picked = null; // vybraný sloupec nebo bod v grafu, null = poslední

// ---------- Pomocné funkce ----------

// Text od uživatele nesmí být spuštěn jako kód stránky, proto se zneškodní znaky HTML.
// Jednopísmenná předložka nesmí zůstat na konci řádku: „Přítahy v / předklonu“.
const nice = (text) => esc(text).replace(/(^|[\s(])([ksvzouai]) /gi, '$1$2\u00a0');
const esc = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const top = (name) => stack.findLast((s) => s.name === name);
const workout = () => data.workouts.find((w) => w.id === top('workout')?.id);
const exercise = (id) => data.exercises.find((e) => e.id === id);
const entryOf = (id) => workout().entries.find((e) => e.exerciseId === id);
const showNumber = (n) => String(n).replace('.', ',');
const showDate = (date, options) => new Date(date + 'T12:00').toLocaleDateString('cs-CZ', options);
const shortDate = (date) => showDate(date, { day: 'numeric', month: 'numeric' });
const fullDate = (date) => showDate(date, { day: 'numeric', month: 'numeric', year: 'numeric' });
const capital = (text) => text[0].toUpperCase() + text.slice(1);
const longDate = (date) => capital(showDate(date, {
  weekday: 'long', day: 'numeric', month: 'long', ...(date.slice(0, 4) === today().slice(0, 4) ? {} : { year: 'numeric' }),
}));

// Čeština má tři tvary: 1 série, 2 série, 5 sérií.
const plural = (n, one, few, many) => ({ one, few }[new Intl.PluralRules('cs').select(n)] ?? many);
const setsText = (n) => `${n} ${plural(n, 'série', 'série', 'sérií')}`;
const workoutsText = (n) => `${n} ${plural(n, 'trénink', 'tréninky', 'tréninků')}`;
const amount = (n, unit) => {
  const text = n.toLocaleString('cs-CZ', { maximumFractionDigits: n < 1000 ? 1 : 0 });
  return unit === '×' ? `${text}×` : `${text} ${unit}`;
};

// Hledání nerozlišuje velikost písmen ani háčky a čárky.
const plain = (text) => text.toLocaleLowerCase('cs').normalize('NFD').replace(/\p{M}/gu, '');
const matches = (text, query) => plain(text).includes(plain(query.trim()));

const ICONS = {
  back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', down: 'M6 9l6 6 6-6', check: 'M5 12.5l4.5 4.5L19 7.5',
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', close: 'M6 6l12 12M18 6L6 18',
  home: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z',
  history: 'M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM4 11h16M8 3v4M16 3v4',
  stats: 'M4 19l5-7 4 3 7-10M15 5h5v5',
  exercises: 'M7 7v10M17 7v10M7 12h10M4 9.5v5M20 9.5v5',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4M9 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
  trophy: 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M9 20h6M12 17a3 3 0 0 0-3 3M12 17a3 3 0 0 1 3 3',
  repeat: 'M5 11a7 7 0 0 1 12-4l2 2M19 4v5h-5M19 13a7 7 0 0 1-12 4l-2-2M5 20v-5h5',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
};
const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;

// ---------- Hláška dole a vrácení smazaného ----------

let toastTimer;
let undo = null; // data před posledním smazáním
function showToast(text, before = null) {
  clearTimeout(toastTimer);
  undo = before;
  toast.innerHTML = `<span>${nice(text)}</span>${before ? '<button data-action="undo">Vrátit</button>' : ''}`;
  toastTimer = setTimeout(() => { toast.textContent = ''; undo = null; }, 8000);
}
const copyOfData = () => structuredClone(data);

// Po další změně už vracet nejde, jinak by se s ní ztratil i nový zápis.
function forgetUndo() {
  if (undo) toast.textContent = '';
  undo = null;
}

function saveAndRender() {
  forgetUndo();
  const ok = save(data);
  render();
  if (!ok) showToast('Uložení se nepovedlo. Telefon má možná plnou paměť.');
}

// ---------- Přechody mezi obrazovkami ----------

function rememberScroll() {
  if (stack.length) stack.at(-1).scroll = window.scrollY;
  else tabScroll[tab] = window.scrollY;
}

function show(scroll = 0) {
  editedSet = null;
  picked = null;
  render();
  app.querySelector('main').classList.add('enter');
  window.scrollTo(0, scroll);
  app.querySelector('h1').focus({ preventScroll: true });
}

function open(name, id) {
  rememberScroll();
  stack.push({ name, id });
  show();
}

function back() {
  const closed = stack.pop();
  if (closed?.name === 'settings') pendingBackup = null;
  show((stack.length ? stack.at(-1).scroll : tabScroll[tab]) ?? 0);
}

function goHome() {
  stack = [];
  tab = 'home';
  show();
}

// ---------- Společné části obrazovek ----------

const header = (title, extra = '') => `<header class="top"><div class="nav">
    <button class="round" data-action="back" aria-label="Zpět">${icon('back')}</button></div>
  <h1 tabindex="-1">${title}</h1>${extra}</header>`;

const empty = (title, text, button = '') => `<div class="card empty"><h2>${title}</h2><p class="muted">${text}</p>${button}</div>`;

const segments = (action, options, current, label) => `<div class="segments" role="group" aria-label="${label}">
  ${Object.entries(options).map(([id, text]) => `<button id="${action}-${id}" data-action="${action}" data-id="${id}" aria-pressed="${id === current}">${text}</button>`).join('')}</div>`;

function tabBar() {
  const names = { home: 'Přehled', history: 'Historie', stats: 'Pokrok', exercises: 'Cviky' };
  return `<div class="bar"><nav aria-label="Hlavní nabídka">${TABS.map((id) => `<button id="tab-${id}" data-action="tab" data-id="${id}"
      ${id === tab ? 'aria-current="page"' : ''}>${icon(id)}<span>${names[id]}</span></button>`).join('')}</nav>
    <button id="start" class="add" data-action="start" aria-label="Začít trénink">${icon('plus')}</button></div>`;
}

function workoutItem(w) {
  const { sets, volume } = totals(w);
  const names = w.entries.map((e) => exercise(e.exerciseId).name).join(', ') || 'Bez cviků';
  return `<li><button data-action="open-workout" data-id="${esc(w.id)}" aria-label="${longDate(w.date)}, ${esc(names)}, ${setsText(sets)}">
    <span class="tile"><b>${Number(w.date.slice(8))}</b><span>${showDate(w.date, { weekday: 'short' })}</span></span>
    <span><span class="names">${nice(names)}</span>
      <span class="muted small">${setsText(sets)}${volume ? ` · ${amount(volume, 'kg')}` : ''}</span></span>
    ${icon('next')}</button></li>`;
}

const chartWidth = () => Math.min(document.documentElement.clientWidth, 600) - 64;

// ---------- Záložka Přehled ----------

function homeView() {
  const recent = newestFirst(data.workouts);
  const current = recent.find((w) => w.date === today());
  return `
    <header class="top home">
      <div><p class="day">${longDate(today())}</p><h1 tabindex="-1">Trénink</h1></div>
      <button class="round" data-action="settings" aria-label="Nastavení a záloha">${icon('settings')}</button>
    </header>
    <main>
      ${installHint()}
      ${needsBackup(data) ? `<div class="card notice"><p>Máš aspoň tři tréninky bez zálohy.</p>
        <button data-action="settings">Zálohovat</button></div>` : ''}
      ${weekCard()}
      ${current ? `<button class="primary wide gap" data-action="open-workout" data-id="${esc(current.id)}">Pokračovat v dnešním tréninku</button>`
        : '<button class="primary wide gap" data-action="start">Začít trénink</button>'}
      <div class="month"><h2>Šablony</h2><button class="text accent" data-action="splits">Vybrat split</button></div>
      ${data.templates.length ? `<div class="templates">${data.templates.map((t) => `
        <button data-action="open-template" data-id="${esc(t.id)}"><b>${nice(t.name)}</b>
          <span class="muted small">${t.items.map((i) => nice(exercise(i.exerciseId).name)).join(', ')}</span></button>`).join('')}</div>`
        : '<p class="muted">Split ti připraví tréninky na celý týden. Vlastní šablonu uložíš z kteréhokoli tréninku.</p>'}
      ${recent.length ? `<h2 class="section">Poslední tréninky</h2><ul class="workouts">${recent.slice(0, 3).map(workoutItem).join('')}</ul>`
        : empty('Zatím prázdno', 'Po prvním tréninku tu uvidíš, co a kdy jsi cvičil.')}
    </main>${tabBar()}`;
}

function weekCard() {
  const days = weekDays(today());
  const done = data.workouts.filter((w) => days.includes(w.date));
  const volume = done.reduce((sum, w) => sum + totals(w).volume, 0);
  return `<section class="card week" aria-label="Tento týden">
    <p class="count"><strong>${done.length}</strong>
      <span>${plural(done.length, 'trénink', 'tréninky', 'tréninků')} tento týden${volume ? `<br><span class="muted">${amount(volume, 'kg')} celkem</span>` : ''}</span></p>
    <ul class="days">${days.map((day) => {
      const trained = done.some((w) => w.date === day);
      return `<li class="${trained ? 'done' : ''} ${day === today() ? 'now' : ''}">${showDate(day, { weekday: 'short' })}
        <i>${trained ? icon('check') : `<span class="cap">${Number(day.slice(8))}</span>`}</i></li>`;
    }).join('')}</ul></section>`;
}

// Safari na iPhonu má jiné úložiště než ikona na ploše, proto na to upozorníme předem.
function installHint() {
  if (navigator.standalone !== false) return '';
  return `<div class="card notice"><p>Nejdřív klepni na Sdílet a vyber <strong>Přidat na plochu</strong>.
    Data zapsaná tady v Safari se do ikony na ploše nepřenesou.</p></div>`;
}

// ---------- Záložka Historie ----------

function historyView() {
  return `
    <header class="top"><h1 tabindex="-1">Historie</h1></header>
    <main>
      ${data.workouts.length ? `<input id="search-history" type="search" placeholder="Hledat cvik nebo poznámku" aria-label="Hledat v historii" autocomplete="off" value="${esc(search.history)}">
      <div id="results">${historyItems()}</div>`
        : empty('Žádné tréninky', 'Každý zapsaný trénink se objeví tady.', '<button class="primary" data-action="start">Začít trénink</button>')}
    </main>${tabBar()}`;
}

function historyItems() {
  const found = newestFirst(data.workouts).filter((w) => matches(
    [w.note, ...w.entries.map((e) => exercise(e.exerciseId).name)].join(' '), search.history,
  ));
  if (!found.length) return empty('Nic jsem nenašel', 'Zkus jiný název cviku nebo slovo z poznámky.');
  const months = new Map();
  for (const w of found) {
    const month = w.date.slice(0, 7);
    if (!months.has(month)) months.set(month, []);
    months.get(month).push(w);
  }
  return [...months].map(([month, items]) => `<div class="month"><h2>${capital(showDate(month + '-01', { month: 'long', year: 'numeric' }))}</h2>
    <span class="muted small">${workoutsText(items.length)}</span></div>
    <ul class="workouts">${items.map(workoutItem).join('')}</ul>`).join('');
}

// ---------- Záložka Pokrok ----------

const WEEK_METRICS = {
  volume: { label: 'Objem', text: (n) => amount(n, 'kg') },
  sets: { label: 'Série', text: setsText },
  workouts: { label: 'Tréninky', text: workoutsText },
};

function statsView() {
  const top = '<header class="top"><h1 tabindex="-1">Pokrok</h1></header>';
  if (!data.workouts.length) {
    return `${top}<main>${empty('Pokrok potřebuje data', 'Zapiš první trénink a začnou se tu kreslit grafy a rekordy.',
      '<button class="primary" data-action="start">Začít trénink</button>')}</main>${tabBar()}`;
  }
  const weeks = weeklyTotals(data.workouts, 12, today());
  const { text } = WEEK_METRICS[weekMetric];
  const index = picked ?? weeks.length - 1;
  const span = (w) => `${shortDate(w.monday)} – ${shortDate(addDays(w.monday, 6))}`;
  const items = weeks.map((w) => ({ label: shortDate(w.monday), value: w[weekMetric], text: `${span(w)}: ${text(w[weekMetric])}` }));

  const best = data.exercises
    .map((e) => ({ exercise: e, last: exerciseHistory(data, e.id)[0], record: records(data, e)[0] }))
    .filter((r) => r.record)
    .sort((a, b) => (a.last.date < b.last.date ? 1 : -1));
  return `${top}
    <main>
      ${segments('week-metric', Object.fromEntries(Object.entries(WEEK_METRICS).map(([id, m]) => [id, m.label])), weekMetric, 'Co ukázat v grafu')}
      <section class="card">
        <p class="reading" aria-live="polite"><span class="muted">${index === weeks.length - 1 ? 'Tento týden' : span(weeks[index])}</span><b>${text(weeks[index][weekMetric])}</b></p>
        ${barChart(items, index, chartWidth(), 'Posledních 12 týdnů')}
        ${table(['Týden', WEEK_METRICS[weekMetric].label], weeks.map((w) => [span(w), text(w[weekMetric])]))}
      </section>
      ${best.length ? `<h2 class="section">Osobní rekordy</h2>
        <ul class="rows">${best.map(({ exercise: e, record }) => `<li><button data-action="open-exercise" data-id="${esc(e.id)}">
          <span><b>${nice(e.name)}</b><span class="muted small">${record.label} · ${fullDate(record.date)}</span></span>
          <strong>${amount(record.value, record.unit)}</strong>${icon('next')}</button></li>`).join('')}</ul>` : ''}
    </main>${tabBar()}`;
}

const table = (head, rows) => `<details class="table"><summary>Zobrazit jako tabulku ${icon('down')}</summary>
  <table><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead>
  <tbody>${rows.toReversed().map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`;

// ---------- Záložka Cviky a detail cviku ----------

function exercisesView() {
  return `
    <header class="top home"><h1 tabindex="-1">Cviky</h1>
      <button class="text accent" data-action="new-exercise">Nový cvik</button></header>
    <main>
      <input id="search-exercises" type="search" placeholder="Hledat cvik" aria-label="Hledat cvik" autocomplete="off" value="${esc(search.exercises)}">
      <div id="results">${exerciseItems()}</div>
    </main>${tabBar()}`;
}

const byName = (a, b) => a.name.localeCompare(b.name, 'cs');

function exerciseItems() {
  const found = data.exercises.filter((e) => matches(e.name, search.exercises)).sort(byName);
  if (!found.length) return empty('Takový cvik tu není', 'Můžeš si ho přidat tlačítkem Nový cvik.');
  const group = (items) => `<ul class="rows">${items.map((e) => {
    const last = exerciseHistory(data, e.id)[0];
    return `<li><button data-action="open-exercise" data-id="${esc(e.id)}"><span><b>${nice(e.name)}</b>
      <span class="muted small">${last ? `${shortDate(last.date)} · ${last.sets.map((s) => describeSet(s, e.type)).join(', ')}` : 'Zatím necvičeno'}</span></span>
      ${icon('next')}</button></li>`;
  }).join('')}</ul>`;
  const visible = found.filter((e) => !e.hidden);
  const hidden = found.filter((e) => e.hidden);
  return `${visible.length ? group(visible) : ''}${hidden.length ? `<h2 class="section">Skryté</h2>${group(hidden)}` : ''}`;
}

const RANGES = { 90: '3 měsíce', 365: 'Rok', all: 'Vše' };

function exerciseView() {
  const ex = exercise(top('exercise').id);
  const all = exerciseHistory(data, ex.id);
  const metrics = METRICS[ex.type];
  const id = metrics[exerciseMetric] ? exerciseMetric : Object.keys(metrics)[0];
  const metric = metrics[id];
  const since = range === 'all' ? '' : addDays(today(), -Number(range));
  const items = all.filter((h) => h.date >= since).reverse()
    .map((h) => ({ value: metric.of(h.sets), label: fullDate(h.date), time: Date.parse(h.date), date: h.date }))
    .filter((i) => i.value)
    .map((i) => ({ ...i, text: `${i.label}: ${amount(i.value, metric.unit)}` }));
  const index = Math.min(picked ?? items.length - 1, items.length - 1);

  const chart = items.length ? `<p class="reading" aria-live="polite"><span class="muted">${items[index].label}</span><b>${amount(items[index].value, metric.unit)}</b></p>
      ${lineChart(items, index, chartWidth(), `${metric.label}, vývoj v čase`)}
      ${table(['Datum', metric.label], items.map((i) => [i.label, amount(i.value, metric.unit)]))}`
    : '<p class="muted">V tomto období není co ukázat.</p>';
  return `${header(nice(ex.name), `<p class="muted">${TYPES[ex.type].label}${ex.hidden ? ' · skrytý' : ''}</p>`)}
    <main>
      ${all.length ? `
        ${segments('metric', Object.fromEntries(Object.entries(metrics).map(([k, m]) => [k, m.label])), id, 'Co ukázat v grafu')}
        ${segments('range', RANGES, range, 'Období')}
        <section class="card">${chart}</section>
        ${id === 'max' ? '<p class="muted small note">Odhad, kolik bys zvedl na jedno opakování. Počítá se ze sérií do 12 opakování.</p>' : ''}
        <h2 class="section">Rekordy</h2>
        <div class="records">${records(data, ex).map((r) => `<div class="card"><span class="muted small">${r.label}</span>
          <b>${amount(r.value, r.unit)}</b><span class="muted small">${fullDate(r.date)}</span></div>`).join('')}</div>
        <h2 class="section">Tréninky</h2>
        <ul class="rows">${all.map((h) => `<li><button data-action="open-workout" data-id="${esc(h.workoutId)}">
          <span><b>${longDate(h.date)}</b><span class="muted small">${h.sets.map((s) => describeSet(s, ex.type)).join(', ')}</span></span>${icon('next')}</button></li>`).join('')}</ul>`
        : empty('Zatím bez záznamu', 'Přidej cvik do tréninku a uvidíš tu graf i rekordy.')}
      <div class="stack">
        <button data-action="rename-exercise">Přejmenovat</button>
        ${isUsed(ex.id) ? `<button data-action="hide-exercise">${ex.hidden ? 'Vrátit do seznamu' : 'Skrýt ze seznamu'}</button>`
          : '<button class="danger" data-action="delete-exercise">Smazat cvik</button>'}
      </div>
    </main>`;
}

const isUsed = (id) => data.workouts.some((w) => w.entries.some((e) => e.exerciseId === id))
  || data.templates.some((t) => t.items.some((i) => i.exerciseId === id));

// ---------- Trénink ----------

function workoutView() {
  const w = workout();
  const { sets, volume } = totals(w);
  return `${header(longDate(w.date), sets ? `<div class="stats">
        <p><b>${w.entries.length}</b><span>${plural(w.entries.length, 'cvik', 'cviky', 'cviků')}</span></p>
        <p><b>${sets}</b><span>${plural(sets, 'série', 'série', 'sérií')}</span></p>
        ${volume ? `<p><b>${amount(volume, 'kg')}</b><span>objem</span></p>` : ''}</div>` : '')}
    <main class="tall">
      ${w.entries.map(entryView).join('') || empty('Čím začneš?', 'Přidej první cvik tlačítkem dole.')}
      <details class="card"><summary>Datum, poznámka a další ${icon('down')}</summary>
        <div class="body">
          <label>Datum<input id="date" type="date" value="${esc(w.date)}" max="${today()}"></label>
          <label>Poznámka<input id="note" value="${esc(w.note)}" maxlength="200" autocomplete="off" placeholder="Jak se cvičilo?"></label>
          ${w.entries.length ? '<button data-action="save-template">Uložit jako šablonu</button>' : ''}
          <button class="danger" data-action="delete-workout">Smazat trénink</button>
        </div></details>
    </main>
    <div class="dock"><div id="rest" hidden>
        <span class="time" role="timer"></span>
        <button data-action="rest-add" data-by="-15" aria-label="Zkrátit pauzu o 15 sekund">−15</button>
        <button data-action="rest-add" data-by="15" aria-label="Prodloužit pauzu o 15 sekund">+15</button>
        <button data-action="rest-stop" aria-label="Ukončit pauzu">${icon('close')}</button>
      </div>
      <div class="buttons">
        <button id="add-exercise" class="${w.entries.length ? '' : 'primary'}" data-action="pick">${icon('plus')}<span class="cap">Přidat cvik</span></button>
        ${w.entries.length ? '<button data-action="finish">Hotovo</button>' : ''}
      </div></div>`;
}

function entryView(entry) {
  const ex = exercise(entry.exerciseId);
  const isOpen = openExercise === ex.id;
  const last = lastSets(data, ex.id, workout());
  const best = recordSets(data, ex, workout());
  const planned = Math.max(entry.planned ?? 0, entry.sets.length);
  const heading = `<h2><button data-action="toggle" data-id="${esc(ex.id)}" aria-expanded="${isOpen}">${nice(ex.name)}
    <span class="muted small">${planned ? `${entry.sets.length}${entry.planned ? ` z ${planned}` : ''}` : ''}</span>${icon('down')}</button></h2>`;
  if (!isOpen) {
    const summary = entry.sets.map((s) => describeSet(s, ex.type)).join(', ') || 'Zatím bez sérií';
    return `<section class="card entry closed">${heading}<p class="muted summary">${summary}</p></section>`;
  }
  const rows = entry.sets.map((set, i) => {
    const before = last?.sets[i] ? `minule ${formatSet(last.sets[i], ex.type)}` : '';
    const state = editedSet === i ? 'edited' : justSaved && i === entry.sets.length - 1 ? 'new' : '';
    return `<li class="${state}"><button data-action="edit-set" data-id="${esc(ex.id)}" data-index="${i}" aria-label="Upravit sérii ${i + 1}: ${describeSet(set, ex.type)}${best.has(i) ? ', osobní rekord' : ''}">
      <span class="no">${i + 1}</span><span class="value">${formatSet(set, ex.type)}${set.rir === undefined ? '' : `<span class="rir">${rirText(set.rir)}</span>`}</span>
      <span class="before">${best.has(i) ? `<span class="best">${icon('trophy')}Rekord</span>` : before}</span><span class="tick">${icon('check')}</span></button></li>`;
  }).join('');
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
    <p class="head">${editing ? 'Úprava' : ''} ${index + 1}. série ${before ? `<span class="muted">minule ${describeSet(before, ex.type)}</span>` : ''}</p>
    <div class="fields">${fields}</div>
    ${ex.type === 'time' ? '' : rirChoice(editing ? values.rir : undefined)}
    <button id="save-set" class="primary wide">${icon('check')}<span class="cap">${editing ? 'Uložit změnu' : 'Zapsat sérii'}</span></button>
    <div class="actions">${editing
      ? `<button type="button" class="text danger" data-action="delete-set">Smazat sérii</button>
         <button type="button" class="text" data-action="cancel-edit">Zrušit úpravu</button>`
      : `<button type="button" class="text danger" data-action="delete-entry">Odebrat cvik</button>
         <button type="button" class="text" data-action="open-exercise" data-id="${esc(ex.id)}">Průběh cviku</button>`}
    </div></form>`;
}

// RIR = kolik opakování bylo v rezervě. Nepředvyplňuje se, ať v datech nejsou hodnoty, které nikdo nezadal.
function rirChoice(current) {
  return `<div class="effort" role="group" aria-labelledby="rir-label">
    <p id="rir-label" class="small"><b>RIR</b> <span class="muted">Kolik opakování bylo v rezervě?</span></p>
    <div class="segments">${RIR.map((n) => `<button type="button" data-action="rir" data-value="${n}" aria-pressed="${n === current}">${n === 5 ? '5+' : n}</button>`).join('')}</div>
  </div>`;
}

function pickerView() {
  return `${header('Přidat cvik')}
    <main>
      <div class="search"><input id="search-pick" type="search" placeholder="Hledat cvik" aria-label="Hledat cvik" autocomplete="off" value="${esc(search.pick)}"></div>
      <div id="results">${pickItems()}</div>
    </main>`;
}

function pickItems() {
  const visible = data.exercises.filter((e) => !e.hidden && matches(e.name, search.pick)).sort(byName);
  const rows = (items) => `<ul class="rows">${items.map((e) => `<li><button data-action="choose" data-id="${esc(e.id)}"><b>${nice(e.name)}</b>
    ${e.type === 'weight' ? '' : `<span class="muted small end">${TYPES[e.type].label}</span>`}</button></li>`).join('')}</ul>`;
  const create = `<button class="wide gap" data-action="new-exercise">${icon('plus')}<span class="cap">${search.pick.trim() ? `Vytvořit „${nice(search.pick.trim())}“` : 'Vytvořit vlastní cvik'}</span></button>`;
  if (search.pick.trim()) return (visible.length ? rows(visible) : '') + create;

  // Naposledy cvičené nahoře, ať se nemusí pokaždé hledat.
  const recentIds = [...new Set(newestFirst(data.workouts).slice(0, 10).flatMap((w) => w.entries.map((e) => e.exerciseId)))];
  const recent = recentIds.map(exercise).filter((e) => !e.hidden && !entryOf(e.id)).slice(0, 6);
  return `${recent.length ? `<h2 class="section">Naposledy cvičené</h2>${rows(recent)}<h2 class="section">Všechny</h2>` : ''}${rows(visible)}${create}`;
}

// ---------- Nastavení a záloha ----------

function settingsView() {
  const { rest, step } = data.settings;
  const option = (value, text, current) => `<option value="${value}" ${value === current ? 'selected' : ''}>${text}</option>`;
  return `${header('Nastavení')}
    <main>
      ${pendingBackup ? `<div class="card" role="alert">
        <h2>Nahradit data?</h2>
        <p class="muted">Záloha obsahuje ${workoutsText(pendingBackup.workouts.length)}. Nahradí všechno, co je teď v aplikaci (${workoutsText(data.workouts.length)}).</p>
        <div class="stack"><button class="primary" data-action="restore">Nahradit data</button>
          <button data-action="cancel-restore">Zrušit</button></div></div>` : ''}
      <h2 class="section">Trénink</h2>
      <div class="card body">
        <label>Pauza mezi sériemi<select id="set-rest">${[[0, 'Vypnutá'], [60, '1 minuta'], [90, '1,5 minuty'], [120, '2 minuty'], [180, '3 minuty'], [240, '4 minuty'], [300, '5 minut']].map(([v, t]) => option(v, t, rest)).join('')}</select></label>
        <label>O kolik mění váhu tlačítka plus a minus<select id="set-step">${[0.5, 1, 1.25, 2.5, 5].map((v) => option(v, `${showNumber(v)} kg`, step)).join('')}</select></label>
      </div>
      <h2 class="section">Záloha</h2>
      <div class="card">
        <p>Tréninky jsou uložené jen v tomto telefonu. Když o něj přijdeš nebo smažeš ikonu aplikace, vrátí ti je jen záloha.</p>
        <div class="stack">
          <button id="export" class="${pendingBackup ? '' : 'primary'}" data-action="export">Uložit zálohu</button>
          <label class="button"><span class="cap">Obnovit ze zálohy</span><input id="import" type="file" accept=".json,application/json"></label>
          <button data-action="export-csv">Export do Excelu (CSV)</button>
        </div>
      </div>
    </main>`;
}

// ---------- Panel zespodu ----------

function openSheet(title, body) {
  sheet.innerHTML = `<div class="grip" aria-hidden="true"></div>
    <div class="sheet-head"><h2 id="sheet-title">${title}</h2>
      <button class="round" data-action="close-sheet" aria-label="Zavřít">${icon('close')}</button></div>${body}`;
  if (!sheet.open) sheet.showModal();
}
const closeSheet = () => sheet.close();

function startSheet() {
  const last = newestFirst(data.workouts).find((w) => w.entries.length);
  const option = (action, id, iconName, title, text) => `<li><button data-action="${action}" data-id="${esc(id)}">${icon(iconName)}
    <span><b>${title}</b><span class="muted small">${text}</span></span></button></li>`;
  const names = (ids) => ids.map((id) => nice(exercise(id).name)).join(', ');
  openSheet('Začít trénink', `<ul class="rows options">
    ${option('start-empty', '', 'plus', 'Prázdný trénink', 'Cviky přidáš postupně')}
    ${last ? option('repeat', last.id, 'repeat', 'Zopakovat poslední', names(last.entries.map((e) => e.exerciseId))) : ''}
    ${data.templates.map((t) => option('start-template', t.id, 'list', nice(t.name), names(t.items.map((i) => i.exerciseId)))).join('')}</ul>`);
}

// Čtyři hotové splity. Druhý panel ukáže přesně, co se do šablon přidá.
function splitsSheet() {
  const current = currentSplit(data);
  openSheet('Vybrat split', `<ul class="rows options">${SPLITS.map((s) => `<li><button data-action="open-split" data-id="${s.id}">
    <span><b>${s.name}</b><span class="muted small">${workoutsText(s.days.length)} týdně${s === current ? ' · používáš' : ''}</span>
      <span class="muted small">${s.text}</span></span>${icon('next')}</button></li>`).join('')}</ul>`);
}

function splitSheet(split) {
  const current = currentSplit(data);
  openSheet(split.name, `<p class="muted">${workoutsText(split.days.length)} týdně. ${split.text}
      ${current && current !== split ? `Nahradí šablony splitu ${current.name}, vlastní šablony zůstanou.` : ''}</p>
    <div class="stack"><button class="primary" data-action="use-split" data-id="${split.id}">${current === split ? 'Vrátit původní šablony' : 'Použít tenhle split'}</button></div>
    ${split.days.map(([name, sets]) => `<h3>${name}</h3><ul class="plan">${Object.entries(sets).map(([id, count]) =>
      `<li><span>${nice(exerciseName(data, id))}</span><span class="muted">${setsText(count)}</span></li>`).join('')}</ul>`).join('')}
    <div class="stack"><button data-action="splits">Zpět na výběr</button></div>`);
  sheet.scrollTop = 0;
}

function finishSheet() {
  const w = workout();
  const { sets, volume } = totals(w);
  const best = w.entries.flatMap((entry) => {
    const ex = exercise(entry.exerciseId);
    const last = [...recordSets(data, ex, w)].at(-1);
    return last === undefined ? [] : [`<li>${icon('trophy')}<span><b>${nice(ex.name)}</b> ${formatSet(entry.sets[last], ex.type)}</span></li>`];
  });
  const done = w.entries.filter((e) => e.sets.length).length;
  openSheet('Trénink hotový', `<div class="stats">
      <p><b>${done}</b><span>${plural(done, 'cvik', 'cviky', 'cviků')}</span></p>
      <p><b>${sets}</b><span>${plural(sets, 'série', 'série', 'sérií')}</span></p>
      ${volume ? `<p><b>${amount(volume, 'kg')}</b><span>objem</span></p>` : ''}</div>
    ${best.length ? `<h3>Nové osobní rekordy</h3><ul class="bests">${best.join('')}</ul>` : ''}
    <div class="stack"><button class="primary" data-action="close-workout">Zpět na přehled</button>
      <button data-action="save-template">Uložit jako šablonu</button></div>`);
}

const nameForm = (id, label, value, button, extra = '') => `<form id="${id}" class="body" novalidate>
  <label>${label}<input id="name" maxlength="60" autocomplete="off" value="${esc(value)}"></label>
  <p class="error" id="name-error" role="alert"></p>${extra}
  <button class="primary">${button}</button></form>`;

const VIEWS = {
  home: homeView, history: historyView, stats: statsView, exercises: exercisesView,
  workout: workoutView, picker: pickerView, exercise: exerciseView, settings: settingsView,
};

function render() {
  const focused = document.activeElement?.id; // aby se překreslením neztratilo místo na stránce
  app.innerHTML = VIEWS[stack.at(-1)?.name ?? tab]();
  justSaved = false;
  showRest();
  if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
}

// ---------- Pauza ----------

let lastLeft = 0;
function showRest() {
  const box = document.getElementById('rest');
  if (!box) return;
  const left = restLeft();
  // Pět minut po konci už hláška o pauze nikomu nepomůže.
  box.hidden = !restEnd() || left < -300;
  const text = left > 0 ? `Pauza ${clock(left)}` : 'Pauza skončila';
  const time = box.querySelector('.time');
  if (time.textContent !== text) time.textContent = text;
  box.classList.toggle('over', left <= 0);
  if (lastLeft > 0 && left <= 0 && left > -3 && restEnd()) beep();
  lastLeft = left;
}
setInterval(showRest, 500);

// ---------- Klepnutí na tlačítka ----------

function startWorkout(entries) {
  const w = { id: newId(), createdAt: new Date().toISOString(), date: today(), note: '', entries };
  data.workouts.push(w);
  openExercise = entries[0]?.exerciseId ?? null;
  stopRest();
  if (!save(data)) showToast('Uložení se nepovedlo. Telefon má možná plnou paměť.');
  else forgetUndo();
  if (sheet.open) closeSheet();
  open('workout', w.id);
  // Požádá telefon, aby data nemazal při nedostatku místa. Zálohu to nenahrazuje.
  navigator.storage?.persist?.();
}

const plan = (items) => items.map(({ exerciseId, sets }) => ({ exerciseId, planned: sets, sets: [] }));
const planOf = (w) => w.entries.map((e) => ({ exerciseId: e.exerciseId, sets: e.sets.length || e.planned || 3 }));

const actions = {
  'back': back,
  'close-sheet': closeSheet,
  'settings': () => open('settings'),

  'tab'({ id }) {
    if (tab === id) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    rememberScroll();
    tab = id;
    show(tabScroll[id]);
  },

  // Bez historie a šablon není z čeho vybírat, rovnou začne prázdný trénink.
  'start'() {
    if (data.templates.length || data.workouts.some((w) => w.entries.length)) startSheet();
    else startWorkout([]);
  },
  'start-empty': () => startWorkout([]),
  'repeat': ({ id }) => startWorkout(plan(planOf(data.workouts.find((w) => w.id === id)))),
  'start-template': ({ id }) => startWorkout(plan(data.templates.find((t) => t.id === id).items)),

  'open-workout'({ id }) {
    openExercise = null;
    open('workout', id);
  },
  'open-exercise': ({ id }) => open('exercise', id),

  'splits': splitsSheet,
  'open-split': ({ id }) => splitSheet(SPLITS.find((s) => s.id === id)),
  'use-split'({ id }) {
    const before = copyOfData();
    const split = SPLITS.find((s) => s.id === id);
    addSplit(data, split);
    closeSheet();
    saveAndRender();
    showToast(`${split.name} je v šablonách.`, before);
  },

  'open-template'({ id }) {
    const t = data.templates.find((x) => x.id === id);
    openSheet(nice(t.name), `<ul class="plan">${t.items.map((i) => `<li><span>${nice(exercise(i.exerciseId).name)}</span><span class="muted">${setsText(i.sets)}</span></li>`).join('')}</ul>
      <div class="stack"><button class="primary" data-action="start-template" data-id="${esc(id)}">Začít podle šablony</button>
        <button data-action="rename-template" data-id="${esc(id)}">Přejmenovat</button>
        <button class="danger" data-action="delete-template" data-id="${esc(id)}">Smazat šablonu</button></div>`);
  },

  'rename-template'({ id }) {
    const t = data.templates.find((x) => x.id === id);
    sheet.dataset.id = id;
    openSheet('Přejmenovat šablonu', nameForm('template-form', 'Název', t.name, 'Uložit'));
  },

  'delete-template'({ id }) {
    const before = copyOfData();
    data.templates = data.templates.filter((t) => t.id !== id);
    closeSheet();
    saveAndRender();
    showToast('Šablona je smazaná.', before);
  },

  'save-template'() {
    sheet.dataset.id = '';
    const names = workout().entries.slice(0, 2).map((e) => exercise(e.exerciseId).name).join(' a ');
    openSheet('Nová šablona', nameForm('template-form', 'Název', names.slice(0, 60), 'Uložit šablonu',
      '<p class="muted small">Uloží se cviky a počty sérií. Váhy se vždy nabídnou podle posledního tréninku.</p>'));
  },

  // Souhrn dává smysl jen u dnešního tréninku, ne při prohlížení starého.
  'finish'() {
    if (workout().date === today() && totals(workout()).sets) finishSheet();
    else back();
  },
  'close-workout'() {
    closeSheet();
    stopRest();
    goHome();
  },

  'pick'() {
    search.pick = '';
    open('picker');
  },
  'choose': ({ id }) => addToWorkout(id),

  'new-exercise'() {
    sheet.dataset.id = '';
    const name = stack.at(-1)?.name === 'picker' ? search.pick.trim() : '';
    openSheet('Vlastní cvik', nameForm('exercise-form', 'Název', name, 'Vytvořit cvik',
      `<label>Co se zapisuje<select id="type">${Object.entries(TYPES).map(([id, t]) => `<option value="${id}">${t.label}</option>`).join('')}</select></label>`));
  },
  'rename-exercise'() {
    const ex = exercise(top('exercise').id);
    sheet.dataset.id = ex.id;
    openSheet('Přejmenovat cvik', nameForm('exercise-form', 'Název', ex.name, 'Uložit'));
  },
  'hide-exercise'() {
    const ex = exercise(top('exercise').id);
    if (ex.hidden) delete ex.hidden;
    else ex.hidden = true;
    saveAndRender();
    showToast(ex.hidden ? 'Cvik se už nebude nabízet. Historie zůstává.' : 'Cvik je zpátky v seznamu.');
  },
  'delete-exercise'() {
    const before = copyOfData();
    const { id } = top('exercise');
    data.exercises = data.exercises.filter((e) => e.id !== id);
    save(data);
    back();
    showToast('Cvik je smazaný.', before);
  },

  'toggle'({ id }) {
    openExercise = openExercise === id ? null : id;
    editedSet = null;
    render();
  },

  'step'({ field, by }) {
    const { start, min, max } = FIELDS[field];
    const step = field === 'weight' ? data.settings.step : FIELDS[field].step;
    const input = document.getElementById(field);
    const now = toNumber(input.value);
    const next = Number.isNaN(now) ? start : now + step * Number(by);
    input.value = showNumber(Math.min(max, Math.max(min, next)));
  },

  'edit-set'({ id, index }) {
    openExercise = id;
    editedSet = Number(index);
    render();
    document.getElementById('save-set').scrollIntoView({ block: 'nearest' });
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
    const { id } = top('workout');
    data.workouts = data.workouts.filter((w) => w.id !== id);
    stack = stack.filter((s) => s.id !== id);
    save(data);
    stopRest();
    show(stack.length ? 0 : tabScroll[tab]);
    showToast('Trénink je smazaný.', before);
  },

  // Druhé klepnutí na stejné číslo volbu zruší.
  'rir'({ value }) {
    for (const button of app.querySelectorAll('[data-action="rir"]')) {
      const chosen = button.dataset.value === value && button.getAttribute('aria-pressed') !== 'true';
      button.setAttribute('aria-pressed', String(chosen));
    }
  },
  'rest-add'({ by }) {
    addRest(Number(by));
    showRest();
  },
  'rest-stop'() {
    stopRest();
    showRest();
  },

  'week-metric'({ id }) {
    weekMetric = id;
    render();
  },
  'metric'({ id }) {
    exerciseMetric = id;
    picked = null;
    render();
  },
  'range'({ id }) {
    range = id;
    picked = null;
    render();
  },
  'chart-pick'({ index }) {
    picked = Number(index);
    render();
    app.querySelector(`.hit[data-index="${index}"]`)?.focus({ preventScroll: true });
  },

  'undo'() {
    data = undo;
    editedSet = null;
    // Otevřený trénink nebo cvik ve starších datech být nemusí.
    const exists = (s) => !s.id || data.workouts.some((w) => w.id === s.id) || exercise(s.id);
    if (!stack.every(exists)) stack = [];
    saveAndRender();
    showToast('Vráceno zpět.');
  },

  async 'export'() {
    try {
      const done = await exportBackup(data);
      render();
      if (done) showToast('Záloha je připravená. Zkontroluj, že se soubor opravdu uložil.');
    } catch {
      showToast('Zálohu se nepovedlo uložit.');
    }
  },
  async 'export-csv'() {
    try {
      if (await exportCsv(data)) showToast('Tabulka je připravená.');
    } catch {
      showToast('Tabulku se nepovedlo uložit.');
    }
  },
  'restore'() {
    const before = copyOfData();
    data = pendingBackup;
    pendingBackup = null;
    save(data);
    goHome();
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
  editedSet = null;
  while (stack.at(-1).name !== 'workout') stack.pop();
  saveAndRender();
  document.getElementById('save-set').scrollIntoView({ block: 'nearest' });
}

document.addEventListener('click', (event) => {
  if (event.target === sheet) closeSheet(); // klepnutí mimo panel
  const button = event.target.closest('[data-action]');
  if (button) actions[button.dataset.action](button.dataset);
});

document.addEventListener('keydown', (event) => {
  if (!event.target.matches('.hit') || !['Enter', ' '].includes(event.key)) return;
  event.preventDefault();
  actions['chart-pick'](event.target.dataset);
});

// Panel jde zavřít i tahem dolů za horní část.
let dragFrom = null;
sheet.addEventListener('pointerdown', (event) => {
  if (event.target.closest('.grip, .sheet-head') && !event.target.closest('button')) {
    dragFrom = event.clientY;
    sheet.setPointerCapture(event.pointerId);
  }
});
sheet.addEventListener('pointermove', (event) => {
  if (dragFrom !== null) sheet.style.transform = `translateY(${Math.max(0, event.clientY - dragFrom)}px)`;
});
const endDrag = (event) => {
  if (dragFrom === null) return;
  const far = event.type === 'pointerup' && event.clientY - dragFrom > 90;
  dragFrom = null;
  sheet.style.transform = '';
  if (far) closeSheet();
};
sheet.addEventListener('pointerup', endDrag);
sheet.addEventListener('pointercancel', endDrag);

// ---------- Formuláře ----------

document.addEventListener('submit', (event) => {
  event.preventDefault();
  ({ 'set-form': submitSet, 'exercise-form': submitExercise, 'template-form': submitTemplate })[event.target.id]();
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
  const rir = app.querySelector('[data-action="rir"][aria-pressed="true"]');
  if (rir) set.rir = Number(rir.dataset.value);
  justSaved = editedSet === null;
  if (justSaved) {
    entry.sets.push(set);
    if (workout().date === today() && data.settings.rest) {
      prepareSound();
      startRest(data.settings.rest);
    }
  } else entry.sets[editedSet] = set;
  editedSet = null;
  document.activeElement?.blur(); // schová klávesnici
  saveAndRender();
  document.getElementById('save-set').scrollIntoView({ block: 'nearest' });
}

function submitExercise() {
  const { id } = sheet.dataset;
  const name = document.getElementById('name').value.trim();
  if (showError('name', checkExerciseName(name, data.exercises.filter((e) => e.id !== id)))) {
    document.getElementById('name').focus();
    return;
  }
  if (id) {
    exercise(id).name = name;
    closeSheet();
    saveAndRender();
    return;
  }
  const ex = { id: newId(), name, type: document.getElementById('type').value };
  data.exercises.push(ex);
  closeSheet();
  if (stack.at(-1)?.name === 'picker') addToWorkout(ex.id);
  else {
    saveAndRender();
    showToast('Cvik je přidaný.');
  }
}

function submitTemplate() {
  const { id } = sheet.dataset;
  const name = document.getElementById('name').value.trim();
  if (showError('name', name ? '' : 'Napiš název šablony.')) {
    document.getElementById('name').focus();
    return;
  }
  if (id) data.templates.find((t) => t.id === id).name = name;
  else data.templates.push({ id: newId(), name, items: planOf(workout()) });
  closeSheet();
  saveAndRender();
  showToast(id ? 'Šablona je přejmenovaná.' : 'Šablona je uložená, najdeš ji v Přehledu.');
}

app.addEventListener('input', ({ target }) => {
  if (!target.id.startsWith('search-')) return;
  const key = target.id.slice(7);
  search[key] = target.value;
  document.getElementById('results').innerHTML = { history: historyItems, exercises: exerciseItems, pick: pickItems }[key]();
});

app.addEventListener('change', async ({ target }) => {
  if (target.id === 'note') {
    workout().note = target.value.trim();
    forgetUndo();
    if (!save(data)) showToast('Poznámku se nepovedlo uložit.');
  }
  if (target.id === 'date') {
    const valid = target.value && target.value <= today();
    if (valid) workout().date = target.value;
    saveAndRender();
    if (!valid) showToast('Datum musí být vyplněné a nesmí být v budoucnosti.');
  }
  if (target.id === 'set-rest' || target.id === 'set-step') {
    data.settings[target.id.slice(4)] = Number(target.value);
    saveAndRender();
  }
  if (target.id === 'import' && target.files[0]) {
    try {
      pendingBackup = await readBackup(target.files[0]);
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

// Aplikace otevřená podruhé by jinak přepsala novější data staršími.
window.addEventListener('storage', (event) => {
  if (event.key !== 'treninkovy-denik' || !event.newValue) return;
  data = checkData(upgrade(JSON.parse(event.newValue)));
  forgetUndo();
  stack = [];
  render();
});

// Telefon nechá aplikaci otevřenou i přes noc: po návratu obnov datum a pauzu.
let shownDay = today();
document.addEventListener('visibilitychange', () => {
  if (document.hidden || shownDay === today()) return;
  shownDay = today();
  if (!stack.length && !sheet.open) render();
});

let shownWidth = window.innerWidth;
window.addEventListener('resize', () => {
  if (shownWidth === window.innerWidth) return; // klávesnice mění jen výšku
  shownWidth = window.innerWidth;
  if (app.querySelector('.chart')) render();
});

// Díky service workeru se aplikace otevře i bez signálu.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
