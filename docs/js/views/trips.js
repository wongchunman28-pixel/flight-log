// Flights put together into trips.
import { h } from '../dom.js';
import { dates, distance, plural } from '../format.js';
import { pivot } from './parts.js';

const href = (t) => `#trip-${encodeURIComponent(t.id)}`;
const span = (t) => (t.returns ? plural(t.days, 'day') : 'One way');

/** The airports one after another. Where the next flight left from somewhere else, there is no line. */
const chain = (t) => h('span', { class: 'chain' }, h('b', {}, t.flights[0].from), t.flights.map((f, i) => [
  i > 0 && f.from !== t.flights[i - 1].landed && h('b', { class: 'skip' }, f.from),
  h('span', { class: `hop ${f.status}` }, h('i', { class: 'line', 'aria-hidden': 'true' }), h('b', {}, f.landed)),
]));

const row = (app, t) => h('a', { class: 'outing', href: href(t) },
  h('span', { class: 'outing-top' }, h('strong', {}, t.title), h('span', {}, span(t))), chain(t),
  h('span', { class: 'outing-foot' }, h('span', {}, dates(t.from, t.to)), h('span', {}, t.km > 0 && distance(t.km, app.units))));

export function trips(app) {
  const groups = new Map();
  for (const t of app.trips) {
    const name = t.status === 'upcoming' ? 'Upcoming' : t.status === 'now' ? 'Now' : t.from.slice(0, 4);
    groups.set(name, [...(groups.get(name) ?? []), t]);
  }
  return h('div', {}, pivot('trips'), h('div', { class: 'page results' },
    !groups.size && h('p', { class: 'none' }, 'No trips yet. They’re put together from your flights: import your Flighty file or add a flight by hand.'),
    [...groups].map(([name, list]) => [h('h2', {}, name, h('small', {}, plural(list.length, 'trip'))), h('div', { class: 'panel list' }, list.map((t) => row(app, t)))])));
}

/** From a flight to the trip it was part of. */
export function tripLink(app, f) {
  const t = app.trips.find((x) => x.flights.some((y) => y.id === f.id));
  return t ? h('a', { class: 'panel trip-link', href: href(t) }, h('span', {}, h('b', {}, `Trip: ${t.title}`), h('small', {}, [span(t), dates(t.from, t.to), plural(t.flights.length, 'flight')].join(', '))), h('i', { class: 'chevron', 'aria-hidden': 'true' })) : null;
}
