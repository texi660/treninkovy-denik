// Grafy jako SVG. Klepnutí na sloupec nebo bod vybere hodnotu, která se ukáže nad grafem.

const HEIGHT = 190;
const TOP = 10;
const BOTTOM = 26; // místo pro popisky pod osou
const LEFT = 44; // místo pro čísla u osy

// Zaokrouhlené hodnoty na ose, například 0, 50, 100.
export function niceTicks(from, to) {
  const span = to - from || Math.abs(to) || 1;
  const rough = span / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((n) => n * power).find((n) => n >= rough);
  const ticks = [];
  for (let i = Math.floor(from / step); ; i += 1) {
    ticks.push(Number((i * step).toFixed(6)));
    if (i * step >= to) return ticks;
  }
}

// Velká čísla v tunách, ale vždy celá osa ve stejné jednotce.
const short = (n, highest) => (highest >= 10000 && n ? `${(n / 1000).toLocaleString('cs-CZ')} t` : n.toLocaleString('cs-CZ'));

function frame(width, ticks, y, labels, marks, hits, title) {
  return `<svg class="chart" viewBox="0 0 ${width} ${HEIGHT}" role="group" aria-label="${title}">
    ${ticks.map((t) => `<line class="grid" x1="${LEFT}" x2="${width}" y1="${y(t)}" y2="${y(t)}"/>
      <text x="${LEFT - 8}" y="${y(t) + 4}" text-anchor="end">${short(t, ticks.at(-1))}</text>`).join('')}
    ${labels}${marks}${hits}</svg>`;
}

const hit = (x, w, i, label) => `<rect class="hit" x="${x}" y="0" width="${w}" height="${HEIGHT}" tabindex="0"
  role="button" data-action="chart-pick" data-index="${i}" aria-label="${label}"/>`;

// items: [{ label, value, text }], text je celý popis pro čtečku obrazovky.
export function barChart(items, selected, width, title) {
  const ticks = niceTicks(0, Math.max(...items.map((i) => i.value), 1));
  const bottom = HEIGHT - BOTTOM;
  const y = (v) => bottom - (v / ticks.at(-1)) * (bottom - TOP);
  const slot = (width - LEFT) / items.length;
  const bar = Math.min(24, slot - 4);
  const x = (i) => LEFT + slot * i + (slot - bar) / 2;

  const marks = items.map(({ value }, i) => {
    if (!value) return '';
    const h = bottom - y(value);
    const r = Math.min(4, h);
    return `<path class="bar ${i === selected ? 'on' : ''}" d="M${x(i)} ${bottom}v${-(h - r)}q0 ${-r} ${r} ${-r}h${bar - 2 * r}q${r} 0 ${r} ${r}v${h - r}z"/>`;
  }).join('');
  // Popisek jen u každého třetího sloupce, počítáno od konce, aby se nepřekrývaly.
  const labels = items.map(({ label }, i) => ((items.length - 1 - i) % 3 ? ''
    // Poslední popisek by uprostřed sloupce přečníval přes okraj grafu.
    : i === items.length - 1 ? `<text x="${width}" y="${HEIGHT - 6}" text-anchor="end">${label}</text>`
      : `<text x="${x(i) + bar / 2}" y="${HEIGHT - 6}" text-anchor="middle">${label}</text>`)).join('');
  const hits = items.map(({ text }, i) => hit(LEFT + slot * i, slot, i, text)).join('');
  return frame(width, ticks, y, labels, marks, hits, title);
}

// items navíc obsahují time v milisekundách, aby delší přestávka byla v grafu opravdu delší.
export function lineChart(items, selected, width, title) {
  const values = items.map((i) => i.value);
  const ticks = niceTicks(Math.min(...values), Math.max(...values));
  const bottom = HEIGHT - BOTTOM;
  const low = ticks[0];
  const y = (v) => bottom - ((v - low) / (ticks.at(-1) - low || 1)) * (bottom - TOP);
  const start = items[0].time;
  const span = items.at(-1).time - start;
  const x = (i) => (span ? LEFT + 10 + ((items[i].time - start) / span) * (width - LEFT - 20) : (LEFT + width) / 2);

  const line = `<polyline class="line" points="${items.map((item, i) => `${x(i)},${y(item.value)}`).join(' ')}"/>`;
  const dots = items.map((item, i) => (i === selected || items.length <= 12
    ? `<circle class="dot ${i === selected ? 'on' : ''}" cx="${x(i)}" cy="${y(item.value)}" r="${i === selected ? 7 : 4}"/>` : '')).join('');
  const labels = `<text x="${span ? LEFT : x(0)}" y="${HEIGHT - 6}" text-anchor="${span ? 'start' : 'middle'}">${items[0].label}</text>
    ${span ? `<text x="${width}" y="${HEIGHT - 6}" text-anchor="end">${items.at(-1).label}</text>` : ''}`;
  const hits = items.map(({ text }, i) => {
    const from = i ? (x(i - 1) + x(i)) / 2 : LEFT;
    const to = i < items.length - 1 ? (x(i) + x(i + 1)) / 2 : width;
    return hit(from, to - from, i, text);
  }).join('');
  return frame(width, ticks, y, labels, line + dots, hits, title);
}
