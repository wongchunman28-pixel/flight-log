import { h, icon, confirmDialog } from '../dom.js';
import { num, hm, change, level } from '../format.js';
import { aircraft } from '../aircraft.js';
import { timetable, clocks, utcLabel } from '../timetable.js';
import { history } from '../stats.js';
import { openFlights } from '../filter.js';
import { countryName } from '../ref.js';
import { backBar, panel, facts, wallTime } from './parts.js';
import { tripLink } from './trips.js';
import { pass } from './pass.js';
import { windowSection } from './window.js';

const section = (title, ...body) => h('section', {}, h('h2', {}, title), body);

export function detail(app, id) {
  const f = app.flights.find((x) => x.id === id);
  if (!f) return h('div', {}, backBar(app, 'flights'), h('div', { class: 'page' }, h('h1', {}, 'Flight not found'), h('p', {}, 'It may have been deleted. You can bring deleted flights back in Settings.')));

  const remove = async () => {
    const ok = await confirmDialog({ title: 'Delete this flight?', body: f.manual ? 'You can bring it back in Settings.' : 'It stays deleted when you import from Flighty again. You can bring it back in Settings.', yes: 'Delete flight', danger: true });
    if (!ok) return;
    const rec = app.records.find((r) => r.id === id);
    await app.save([{ ...rec, deleted: true }]);
    app.back('flights', 'Flight deleted.', { label: 'Undo', run: async () => { await app.save([rec]); app.refresh(); } });
  };

  const t = timetable(f);
  return h('div', {},
    backBar(app, 'flights', h('span', { class: 'bar-title' }, 'Flight details'),
      f.status !== 'canceled' && h('a', { class: 'round', href: `#share-${encodeURIComponent(id)}`, 'aria-label': 'Share picture' }, icon('share')),
      h('a', { class: 'round', href: `#edit-${encodeURIComponent(id)}`, 'aria-label': 'Edit' }, icon('edit'))),
    h('div', { class: 'page' },
      f.issues.map((i) => h('p', { class: 'note' }, i)),
      pass(f, app.units),
      tripLink(app, f),
      timetableSection(f, t), durationSection(t), windowSection(f), aircraftSection(f),
      f.notes && section('Notes', panel(h('p', { class: 'notes' }, f.notes))),
      historySection(app, f),
      h('p', { class: 'fine' }, f.manual ? 'Added by hand.' : f.edited ? 'From Flighty, with your changes.' : 'From Flighty.'),
      h('button', { type: 'button', class: 'btn danger-text', onclick: remove }, 'Delete flight')));
}

function timetableSection(f, t) {
  if (!t.departure.length && !t.arrival.length) return null;
  const zone = clocks(f);
  const show = (r, k) => (r[k] == null ? '—' : r.span ? hm(r[k]) : wallTime(f, r[k]));
  const row = (r) => h('tr', { class: r.key ? 'key' : null }, h('th', { scope: 'row' }, r.label), h('td', {}, show(r, 'sched')), h('td', {}, show(r, 'actual')),
    h('td', { class: r.change == null ? null : r.span ? (r.change > 0 ? 'warn' : 'good') : level(r.change) }, r.change == null ? '' : r.span ? `${r.change > 0 ? '+' : r.change < 0 ? '−' : ''}${hm(r.change)}` : change(r.change)));
  const block = (name, code, ap, offset, rows) => rows.length > 0 && h('div', { class: 'port' },
    h('header', {}, h('h3', {}, `${name} ${code}`), offset != null && h('span', {}, utcLabel(offset)), ap && h('small', {}, `${ap.name}, ${countryName(ap.country)}`)),
    h('table', { class: 'times', 'aria-label': `${name} times` },
      h('thead', {}, h('tr', {}, ['Event', 'Sched.', 'Actual', 'Change'].map((x) => h('th', { scope: 'col' }, x)))),
      h('tbody', {}, rows.map(row))));
  const late = [...t.departure, ...t.arrival].some((r) => !r.span && [r.sched, r.actual].some((w) => w && w.slice(0, 10) !== f.date));
  return section('Timetable',
    panel(block('Departure', f.from, f.fromAp, zone.departure, t.departure), block('Arrival', f.landed, f.landedAp, zone.arrival, t.arrival)),
    h('p', { class: 'fine' }, `Local time at each airport.${late ? ' +1 means the next day.' : ''}${f.divertedTo ? ` Scheduled arrival times are for ${f.to}.` : ''}`));
}

function durationSection(t) {
  const { block, taxiOut, air, taxiIn } = t;
  const taxi = taxiOut.actual != null && taxiIn.actual != null ? taxiOut.actual + taxiIn.actual : null;
  const parts = [taxiOut, air, taxiIn].map((x) => x.actual);
  const whole = parts.every((x) => x != null) && air.actual > 0;
  const dot = (slot, text) => (whole ? [h('i', { class: `dot c${slot}`, 'aria-hidden': 'true' }), text] : text);
  const rows = [
    ['Scheduled, gate to gate', block.sched != null && hm(block.sched)],
    ['Actual, gate to gate', block.actual != null && hm(block.actual)],
    ['Against schedule', block.change != null && (block.change ? `${hm(block.change)} ${block.change > 0 ? 'longer' : 'shorter'}` : 'The same')],
    [dot(1, 'In the air'), air.actual != null && hm(air.actual)],
    [dot(2, 'Taxi out'), taxiOut.actual != null && hm(taxiOut.actual)],
    [dot(2, 'Taxi in'), taxiIn.actual != null && hm(taxiIn.actual)],
    ['Total taxi', taxi != null && hm(taxi)],
  ];
  if (!rows.some(([, v]) => v)) return null;
  return section('Duration', panel(
    whole && h('div', { class: 'share-bar thin', role: 'img', 'aria-label': `Taxi out ${hm(parts[0])}, in the air ${hm(parts[1])}, taxi in ${hm(parts[2])}` }, parts.map((m, i) => h('i', { class: i === 1 ? 'c1' : 'c2', style: { 'flex-grow': m } }))),
    facts(rows)));
}

function aircraftSection(f) {
  const { maker, type } = aircraft(f.aircraft);
  const codes = f.line && !f.line.unknown && [f.line.iata, f.line.icao].filter(Boolean).join(' / ');
  const rows = [['Airline', f.line?.name, f.line?.later && `Later ${f.line.later}`], ['Airline codes', codes], ['Manufacturer', maker], ['Type', type], ['Tail number', f.tail]];
  return rows.some(([, v]) => v) ? section('Aircraft', panel(facts(rows))) : null;
}

/** How often you'd flown each part of this flight by then, and in all. Rows lead to those flights. */
function historySection(app, f) {
  const rows = history(app.flights, f);
  if (!rows.length) return null;
  const upTo = f.status === 'flown';
  return section('Your history', panel(h('ul', { class: 'history' }, rows.map((r) => h('li', {}, h('button', { type: 'button', class: 'rank', onclick: () => (r.filter.airport ? app.go(`airport-${r.filter.airport}`) : openFlights(app, r.filter)) },
    h('span', {}, r.label), h('b', {}, upTo ? [num(r.then), h('small', {}, ` of ${num(r.all)}`)] : num(r.all)), h('i', { class: 'chevron', 'aria-hidden': 'true' })))))),
    h('p', { class: 'fine' }, upTo ? 'Which flight this was with each, out of all your flights so far.' : 'Flights you’ve taken so far with each.'));
}
