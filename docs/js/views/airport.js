// One airport: how often, since when, and where to from there.
import { h } from '../dom.js';
import { visits, routeOf } from '../stats.js';
import { routeMap, routesOf } from '../map.js';
import { ranking } from '../charts.js';
import { airport, countryName } from '../ref.js';
import { num, plural, ordinal, shortDate } from '../format.js';
import { openFlights } from '../filter.js';
import { backBar, facts, figures, panel } from './parts.js';

const section = (title, ...body) => h('section', {}, h('h2', {}, title), panel(body));

/** The leaders of a ranking: nothing that happened only once, and none if too many share the lead. */
function leaders(rows) {
  const best = rows.filter((r) => r.count === rows[0].count);
  return rows[0]?.count > 1 && best.length < 3 ? [best.map((r) => r.key).join(', '), `${plural(best[0].count, 'flight')}${best.length > 1 ? ' each' : ''}`] : [];
}

export function airportPage(app, code) {
  const ap = airport(code);
  const v = visits(app.flights, code);
  const all = h('div', { class: 'stack' }, h('button', { type: 'button', class: 'btn', onclick: () => openFlights(app, { airport: code }) }, 'View flights'));
  const top = [
    h('h1', { class: 'code' }, h('b', {}, code), ' ', ap?.place ?? 'Unknown airport'),
    ap && h('p', { class: 'fine' }, `${ap.name}, ${countryName(ap.country)}`),
  ];
  const frame = (...body) => h('div', {}, backBar(app, 'stats', h('span', { class: 'bar-title' }, 'Airport')), h('div', { class: 'page' }, top, body));
  if (!v.list.length) return frame(h('p', {}, 'You haven’t flown from or to this airport yet.'), app.flights.some((f) => [f.from, f.to].includes(code)) && all);

  const routes = routesOf(v.list);
  const flight = (f) => [h('a', { href: `#flight-${encodeURIComponent(f.id)}` }, shortDate(f.date)), [f.code, `${f.from} to ${f.landed}`].filter(Boolean).join(', ')];
  const [first, latest] = [v.list.at(-1), v.list[0]];
  const share = ({ n, onTime }) => (n ? [`${Math.round((onTime / n) * 100)}%`, `${num(onTime)} of ${plural(n, 'flight')}`] : []);
  const count = (r) => plural(r.count, 'flight');

  return frame(
    figures(['Flights', num(v.list.length)], ['Departures', num(v.departures)], ['Arrivals', num(v.arrivals)]),
    routes.length > 0 && routeMap({ routes, label: `Map of the routes you’ve flown from and to ${code}`, min: 200, max: 340 }),
    all,
    section('Your visits', facts([
      latest === first ? ['Only flight', ...flight(first)] : ['First flight', ...flight(first)],
      latest !== first && ['Latest flight', ...flight(latest)],
      v.of > 1 && ['Among your airports', `${ordinal(v.place)} of ${num(v.of)}`, 'By number of flights'],
      ['Usual terminal', ...leaders(v.terminals)],
      ['Usual gate', ...leaders(v.gates)],
    ].filter(Boolean))),
    v.others.length > 0 && section('Flown to and from', ranking({ rows: v.others, name: (r) => r.key, sub: (r) => airport(r.key)?.place, value: (r) => r.count, format: count, onpick: (r) => openFlights(app, { route: routeOf(code, r.key) }) })),
    v.airlines.length > 0 && section('Airlines here', ranking({ rows: v.airlines, name: (r) => v.list.find((f) => f.airline === r.key).line.name, value: (r) => r.count, format: count, onpick: (r) => openFlights(app, { airport: code, airline: r.key }) })),
    (v.leaving.n > 0 || v.landing.n > 0) && section('On time here', facts([['Departures', ...share(v.leaving)], ['Arrivals', ...share(v.landing)]]),
      h('p', { class: 'fine' }, 'No more than 15 minutes late, among flights with both a scheduled and an actual time.')));
}
