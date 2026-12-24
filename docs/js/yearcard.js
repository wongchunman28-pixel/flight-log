// The year on one passport page, drawn as a picture so that what you see is exactly what you share.
// It is always the dark page, and carries totals and airport codes only: no dates, seats or booking references.
import { h } from './dom.js';
import { num, distance, plural } from './format.js';
import { loadLights, paintGlobe, visited, viewpoint } from './globe.js';
import { atlas, routesOf } from './map.js';
import { rank } from './stats.js';

const W = 360;
const H = 500;
const SCALE = 3;
const LINE = 36;

/** Two lines like the foot of a passport page. */
export function machineLines(year, t, codes, dist) {
  const fit = (s) => s.padEnd(LINE, '<');
  let first = `P<${year}<`;
  for (const c of codes) {
    if (first.length + c.length + 1 > LINE) break;
    first += `<${c}`;
  }
  const second = [plural(t.flights, 'flight'), dist, plural(t.countries.length, 'country', 'countries')].map((x) => x.toUpperCase().replace(/[^A-Z0-9]/g, '')).join('<');
  return [fit(first), fit(second.slice(0, LINE))];
}

export function yearCard({ year, list, t, units, soFar }) {
  const dist = distance(t.km, units);
  const figures = [
    ['Distance', dist], ['Flights', num(t.flights)], ['On board', `${num(t.minutes / 60)} h`],
    ['Countries & regions', num(t.countries.length)], ['Airports', num(t.airports)], ['Airlines', num(t.airlines)],
  ];
  const title = soFar ? 'Year in review, so far' : 'Year in review';
  const canvas = h('canvas', { role: 'img', width: W * SCALE, height: H * SCALE, 'aria-label': `${year}, ${title.toLowerCase()}. ${figures.map(([k, v]) => `${k}: ${v}`).join('. ')}.` });
  const box = h('div', { class: 'year-card', 'data-theme': 'dark' }, canvas);
  const routes = routesOf(list);
  const airports = visited(routes);
  const [lon, lat] = viewpoint(airports);
  const lines = machineLines(year, t, rank(list, (f) => [f.from, f.landed]).map((r) => r.key), dist);
  let file = null;

  let detailed = false;
  const draw = () => {
    if (!canvas.isConnected) return;
    file = null;
    const css = getComputedStyle(box);
    const c = (n) => css.getPropertyValue(n).trim();
    const g = canvas.getContext('2d');
    g.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    g.clearRect(0, 0, W, H);
    g.save();
    g.beginPath();
    g.rect(0, 0, W, 345);
    g.clip();
    paintGlobe(g, { w: W, H: 345, R: 178, cx: 214, cy: 250, lon, lat, routes, airports, c, dark: true, fine: detailed, again: () => {} });
    g.restore();

    const text = (s, x, y, size, weight, colour, room = W - 22 - x) => {
      const font = (px) => `${weight} ${px}px Inter, sans-serif`;
      g.font = font(size);
      const wide = g.measureText(s).width;
      if (wide > room) g.font = font(size * room / wide);
      g.fillStyle = colour;
      g.fillText(s, x, y);
    };
    text(year, 19, 74, 66, 200, c('--ink'));
    text(title, 22, 98, 15, 500, c('--sky-soft'));
    const cols = [[22, 132], [170, 78], [262, 76]];
    figures.forEach(([k, v], i) => {
      const [x, room] = cols[i % 3];
      const y = 346 + Math.floor(i / 3) * 50;
      text(k, x, y, 13, 400, c('--sky-soft'), room);
      text(v, x, y + 25, 24, 300, c('--ink'), room);
    });
    g.fillStyle = 'rgb(255 255 255 / .07)';
    g.fillRect(0, 440, W, H - 440);
    g.font = '500 14px ui-monospace, Menlo, monospace';
    const size = 14 * (W - 44) / g.measureText(lines[0]).width;
    g.font = `500 ${size}px ui-monospace, Menlo, monospace`;
    g.fillStyle = c('--sky-soft');
    lines.forEach((s, i) => g.fillText(s, 22, 465 + i * 19));

    // The page itself goes in last, behind everything.
    g.globalCompositeOperation = 'destination-over';
    const page = g.createLinearGradient(0, 0, W * 0.5, H);
    page.addColorStop(0, '#0d1730');
    page.addColorStop(0.6, '#11214a');
    page.addColorStop(1, '#1b3778');
    g.fillStyle = page;
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'source-over';
  };
  // Drawing it is heavy, so wait for the parts: once with the light outline, then once with the detailed one.
  const fonts = ['200 66px Inter', '300 24px Inter', '500 15px Inter'].map((f) => document.fonts.load(f));
  Promise.allSettled([...fonts, loadLights(), atlas('110m').ready]).then(() => {
    draw();
    setTimeout(() => { if (canvas.isConnected) atlas('50m').ready.then(() => { detailed = true; draw(); }, () => {}); }, 500);
  });

  return {
    box,
    /** The page as a PNG file, 1,080 pixels wide. */
    picture: () => (file ??= new Promise((ok, fail) => {
      canvas.toBlob((b) => (b ? ok(new File([b], `flight-log-${year}.png`, { type: 'image/png' })) : fail(new Error('The picture couldn’t be made. Try again.'))), 'image/png');
    })),
  };
}
