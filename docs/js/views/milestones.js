import { h, s } from '../dom.js';
import * as st from '../stats.js';
import { milestones as find, moonTrip } from '../milestones.js';
import { MOON_KM } from '../geo.js';
import { num, distance, plural, shortDate } from '../format.js';
import { ranking } from '../charts.js';
import { atlas } from '../map.js';
import { backBar, panel } from './parts.js';

const W = 360;
const H = 330;
const EARTH = { x: 52, y: 282, r: 78 };
const MOON = { x: 306, y: 74, r: 26 };
// The way out swings below, the way back above, like a loop around the Moon.
const OUT = [[112, 232], [214, 262], [268, 190], [291, 95]];
const BACK = [[283, 62], [196, 96], [122, 150], [86, 212]];

/** Points evenly spaced along a curve, so that distance on the picture is in proportion. */
function track([a, b, c, d]) {
  const at = (t) => [0, 1].map((i) => (1 - t) ** 3 * a[i] + 3 * (1 - t) ** 2 * t * b[i] + 3 * (1 - t) * t * t * c[i] + t ** 3 * d[i]);
  const pts = Array.from({ length: 401 }, (_, i) => at(i / 400));
  const len = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const upTo = (share) => { const n = len.findIndex((l) => l >= share * len.at(-1) - 1e-9); return n < 0 ? 400 : n; };
  return { at: (share) => pts[upTo(share)], line: (from, to) => `M${pts.slice(upTo(from), upTo(to) + 1).map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}` };
}

function journey(m, units) {
  const { leg, along, back } = moonTrip(m.km);
  const [out, home] = [track(OUT), track(BACK)];
  const start = (leg - (back ? 1 : 0)) * MOON_KM; // where this round trip began
  const place = (km) => { const x = (km - start) / MOON_KM; return x <= 1 ? out.at(Math.max(0, x)) : home.at(Math.min(1, x - 1)); };
  const [x, y] = place(m.km);
  const next = m.next.find((n) => n.kind === 'km');
  const here = m.marks.filter((k) => k.at > start && k.at <= start + (back ? 2 : 1) * MOON_KM);
  const stars = Array.from({ length: 46 }, (_, i) => s('circle', { cx: (i * 97.3 + 13) % W, cy: (i * 61.7 + 29) % H, r: i % 5 ? 0.6 : 1.1, class: 'star' }));

  const earth = s('g', { transform: `translate(${EARTH.x} ${EARTH.y})` },
    s('circle', { r: EARTH.r + 5, class: 'air' }), s('circle', { r: EARTH.r, class: 'sea' }));
  const world = atlas('110m');
  world.ready.then(() => {
    const path = d3.geoPath(d3.geoOrthographic().rotate([-(m.reached.at(-1)?.f.fromAp?.lon ?? 0), -18]).translate([0, 0]).scale(EARTH.r).clipAngle(90).precision(1));
    earth.append(s('path', { d: path(world.land), class: 'soil' }));
  }, () => {});

  return s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `You’ve flown ${distance(m.km, units)}. The Moon is ${distance(MOON_KM, units)} away.` },
    stars, earth,
    s('g', { transform: `translate(${MOON.x} ${MOON.y})` }, s('circle', { r: MOON.r + 6, class: 'moon-glow' }), s('circle', { r: MOON.r, class: 'moon' }),
      [[-9, -7, 5.5], [7, 3, 7], [-6, 11, 4], [8, -13, 3], [-16, 4, 3]].map(([cx, cy, r]) => s('circle', { cx, cy, r, class: 'crater' }))),
    s('path', { d: out.line(0, 1), class: 'ahead' }),
    back && s('path', { d: home.line(0, 1), class: 'ahead' }),
    (back || along > 0) && s('path', { d: out.line(0, back ? 1 : along), class: 'flown-part' }),
    back && along > 0 && s('path', { d: home.line(0, along), class: 'flown-part' }),
    here.map((k) => { const [cx, cy] = place(k.at); return s('circle', { cx, cy, r: k.at === next?.at ? 5 : 3, class: k.at <= m.km ? 'mark done' : k.at === next?.at ? 'mark next' : 'mark' }); }),
    s('circle', { cx: x, cy: y, r: 11, class: 'me-glow' }), s('circle', { cx: x, cy: y, r: 5.5, class: 'me' }),
    s('text', { x: Math.min(x + 4, 292), y: y + 27, class: 'me-label' }, 'You'));
}

export function milestones(app) {
  const list = st.flown(app.flights);
  if (!list.length) return h('div', {}, backBar(app, 'stats'), h('div', { class: 'page' }, h('h1', {}, 'No milestones yet'), h('p', {}, 'They start with your first flight that has departed.')));
  const m = find(list, app.units);
  const { leg, along } = moonTrip(m.km);
  const share = Math.floor((leg === 0 ? along : m.km / MOON_KM) * 100);
  const next = m.next.find((n) => n.kind === 'km');
  const left = (n) => (n.kind === 'km' ? distance(Math.max(1, n.left), app.units) : n.kind === 'hours' ? `${num(Math.ceil(n.left))} h` : num(n.left));
  const years = [...new Set(m.reached.map((r) => r.f.date.slice(0, 4)))];

  return h('div', {}, backBar(app, 'stats', h('h1', { class: 'bar-title' }, 'Milestones')),
    h('div', { class: 'page' },
      h('div', { class: 'moon-card', 'data-theme': 'dark' },
        h('p', { class: 'moon-lead' }, h('b', {}, leg === 0 ? `${share}%` : `${(m.km / MOON_KM).toFixed(1)}×`), leg === 0 ? 'of the way to the Moon' : 'the distance to the Moon', h('span', {}, distance(m.km, app.units))),
        journey(m, app.units),
        next && h('p', { class: 'moon-next' }, h('i', { 'aria-hidden': 'true' }), h('span', {}, 'Next: ', h('b', {}, next.label)), h('span', {}, `${left(next)} left`))),
      h('p', { class: 'fine' }, 'Your place on the line is to scale. The Earth and the Moon are not.'),
      h('section', {}, h('h2', {}, 'Next up'), panel(ranking({ rows: m.next, name: (n) => n.label, value: (n) => n.have / n.at, format: (n) => `${left(n)} left`, max: 1 }))),
      h('section', {}, h('h2', {}, 'Reached'), panel(years.map((y) => [h('h3', {}, y), h('ul', { class: 'reached' }, m.reached.filter((r) => r.f.date.startsWith(y)).map((r) => h('li', {},
        h('a', { href: `#flight-${encodeURIComponent(r.f.id)}` }, h('b', {}, r.label), h('small', {}, `${r.f.code}, ${r.f.from} to ${r.f.landed}`), h('time', { datetime: r.f.date }, shortDate(r.f.date).replace(` ${y}`, ''))))))]))),
      h('p', { class: 'fine' }, `Counted over all ${plural(list.length, 'flight')}, whichever year is chosen elsewhere.`)));
}

/** The way in, from Stats. */
export function moonLink(app) {
  const km = st.totals(st.flown(app.flights)).km;
  const { leg, along } = moonTrip(km);
  return h('a', { class: 'year-link', 'data-theme': 'dark', href: '#milestones' },
    h('b', {}, leg === 0 ? `${Math.floor(along * 100)}%` : `${(km / MOON_KM).toFixed(1)}×`), h('span', {}, 'Milestones', h('small', {}, leg === 0 ? 'of the way to the Moon' : 'the distance to the Moon')), h('i', { class: 'chevron', 'aria-hidden': 'true' }));
}
