// One trip: the route, and its flights with the days between them.
import { h, toast } from '../dom.js';
import { dates, distance, hm, inUnits, num, plural } from '../format.js';
import { routeMap, routesOf } from '../map.js';
import { cityOf, near } from '../trips.js';
import { backBar, figures, panel, strip } from './parts.js';

/** “5 nights in Tokyo”, “Connection in Istanbul, 2h 35m”. */
function told(p) {
  const long = p.stay && p.nights ? plural(p.nights, 'night') : p.minutes != null ? hm(p.minutes) : '';
  if (p.home && p.stay) return `${long} at home`;
  const [a, b] = [cityOf(p.at), cityOf(p.next)];
  if (!near(p.at, p.next)) return [long, `${a} to ${b}`].filter(Boolean).join(', ');
  return p.stay ? `${long} in ${a}` : [`Connection in ${a}`, p.at !== p.next && `${p.at} to ${p.next}`, long].filter(Boolean).join(', ');
}

let seen = []; // the flights of the trip last shown: the address names one of them, and that one may have been deleted since

export function trip(app, id) {
  const holding = (ids) => app.trips.findIndex((x) => x.flights.some((f) => ids.includes(f.id)));
  let at = holding([id]);
  if (at < 0 && seen.includes(id)) at = holding(seen);
  if (at < 0) return h('div', {}, backBar(app, 'trips'), h('div', { class: 'page' }, h('h1', {}, 'Trip not found'), h('p', {}, 'Its flights may have been deleted or canceled.')));
  const t = app.trips[at];
  seen = [id, ...t.flights.map((f) => f.id)];
  const [after, before] = [app.trips[at - 1], app.trips[at + 1]];
  const routes = routesOf(t.flights);

  /** Mark a flight as the start of a trip, or as part of the one before it. */
  const mark = async (f, how, done) => {
    const rec = app.records.find((r) => r.id === f.id);
    await app.save([{ ...rec, trip: how }]);
    app.refresh();
    toast(done, { label: 'Undo', run: async () => { await app.save([rec]); app.refresh(); } });
  };
  const join = (other, first, label) => other && h('button', { type: 'button', class: 'btn joint', onclick: () => mark(first, 'join', 'Trips joined.') }, h('span', {}, label, h('small', {}, `${other.title}, ${dates(other.from, other.to)}`)));

  const list = h('div');
  const show = (sorting) => list.replaceChildren(...[
    sorting && join(before, t.flights[0], 'Join the trip before'),
    h('div', { class: 'panel list journey' }, t.flights.map((f, i) => [
      i > 0 && h('div', { class: t.pauses[i - 1].stay ? 'pause stay' : 'pause' }, h('span', {}, told(t.pauses[i - 1])),
        sorting && h('button', { type: 'button', class: 'btn small', 'aria-label': `Split before ${f.code || f.from}`, onclick: () => mark(f, 'start', 'Trip split.') }, 'Split here')),
      strip(f),
    ])),
    sorting && join(after, after?.flights[0], 'Join the trip after'),
    (sorting || before || after || t.flights.length > 1) && h('div', { class: 'stack' }, h('button', { type: 'button', class: 'btn', onclick: () => show(!sorting) }, sorting ? 'Done' : 'Split or join trips')),
  ].filter(Boolean));
  show(false);

  return h('div', {}, backBar(app, 'trips', h('span', { class: 'bar-title' }, 'Trip')), h('div', { class: 'page' },
    h('h1', {}, t.title),
    h('p', { class: 'fine' }, [dates(t.from, t.to), !t.returns && 'one way', t.status === 'upcoming' && 'upcoming', t.status === 'now' && 'under way'].filter(Boolean).join(', ')),
    figures(t.returns ? ['Days', num(t.days)] : ['Flights', num(t.flights.length)], ['Distance', num(inUnits(t.km, app.units)), app.units], ['On board', num(t.minutes / 60), 'h']),
    routes.length > 0 && routeMap({ routes, label: `Map of the trip: ${t.title}, ${dates(t.from, t.to)}`, min: 200, max: 340 }),
    h('section', {}, h('h2', {}, plural(t.flights.length, 'flight')), list)));
}
