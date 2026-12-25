// The year on one passport page, as a picture to share.
// It carries totals and airport codes only: no dates, seats or booking references.
import { num, distance, plural } from './format.js';
import { paintGlobe, visited, viewpoint } from './globe.js';
import { routesOf } from './map.js';
import { night, picture } from './picture.js';
import { rank } from './stats.js';

const W = 360;
const H = 500;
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
  const routes = routesOf(list);
  const airports = visited(routes);
  const [lon, lat] = viewpoint(airports);
  const lines = machineLines(year, t, rank(list, (f) => [f.from, f.landed]).map((r) => r.key), dist);

  const paint = ({ g, c, text, fine }) => {
    g.save();
    g.beginPath();
    g.rect(0, 0, W, 345);
    g.clip();
    paintGlobe(g, { w: W, H: 345, R: 178, cx: 214, cy: 250, lon, lat, routes, airports, c, dark: true, fine, again: () => {} });
    g.restore();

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
    night(g, W, H);
  };

  const card = picture({ w: W, kind: 'year-card', fonts: ['200 66px Inter', '300 24px Inter', '500 15px Inter'] });
  card.show({ height: H, name: `flight-log-${year}.png`, label: `${year}, ${title.toLowerCase()}. ${figures.map(([k, v]) => `${k}: ${v}`).join('. ')}.`, paint });
  return card;
}
