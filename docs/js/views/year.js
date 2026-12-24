import { h, icon, toast, shareFile } from '../dom.js';
import * as st from '../stats.js';
import { columns, ranking, tableView } from '../charts.js';
import { countryName, airport } from '../ref.js';
import { num, hm, distance, inUnits, plural, dayMonth } from '../format.js';
import { today } from '../time.js';
import { yearCard } from '../yearcard.js';
import { backBar, chipRow, facts, panel } from './parts.js';

const INKS = 5;
const section = (title, ...body) => h('section', {}, h('h2', {}, title), body);

export function year(app, y) {
  const years = st.years(app.flights);
  if (!years.includes(y)) return h('div', {}, backBar(app, 'overview'), h('div', { class: 'page' }, h('h1', {}, 'No flights that year'), h('p', {}, 'A year appears here once it has a flight that has departed.')));
  const r = st.review(app.flights, y);
  const soFar = today().startsWith(y);
  const card = yearCard({ year: y, list: r.list, t: r.t, units: app.units, soFar });
  const share = async () => {
    try { await shareFile(await card.picture()); } catch (e) { toast(e.message); }
  };

  return h('div', {},
    backBar(app, 'overview', h('h1', { class: 'bar-title' }, `${y} in review`), h('button', { type: 'button', class: 'round', 'aria-label': 'Share picture', onclick: share }, icon('share'))),
    chipRow(years.map((x) => [x, x]), y, (x) => app.replace(`year-${x}`)),
    h('div', { class: 'page' },
      card.box,
      h('div', { class: 'stack' }, h('button', { type: 'button', class: 'btn', onclick: share }, 'Share this page')),
      h('p', { class: 'fine' }, 'The picture shows totals and airport codes. No dates, seats or booking references.'),
      stampSection(r), compareSection(app, r, y, soFar), monthSection(r, y), extremesSection(app, r), delaySection(app, r), mostSection(r),
      h('div', { class: 'stack' }, h('button', { type: 'button', class: 'btn', onclick: () => { app.year = y; app.go('stats'); } }, `All ${y} stats`))));
}

/** One stamp for each country or region landed in, like the pages of a passport. */
function stampSection(r) {
  if (!r.stamps.length) return null;
  const stamp = ({ country, code, date, count, first }, i) => {
    const n = country.charCodeAt(0) * 7 + country.charCodeAt(1);
    return h('li', { class: `stamp ink${i % INKS} shape${n % 3}`, style: { '--turn': `${(n % 7) - 3}deg` } },
      h('b', {}, countryName(country)), h('span', {}, `${code}, ${dayMonth(date)}`), h('small', {}, [first && 'First visit', count > 1 && `${count} landings`].filter(Boolean).join(', ') || '1 landing'));
  };
  return section('Stamps', h('ul', { class: 'stamps' }, r.stamps.map(stamp)), h('p', { class: 'fine' }, 'One for each country or region you landed in, dated by your first landing there that year.', r.stamps.some((x) => x.first) && ' First visit means the first in this log.'));
}

function compareSection(app, r, y, soFar) {
  if (!r.before) return null;
  const last = String(y - 1);
  const signed = (d, show) => (d === 0 ? 'Same' : `${d > 0 ? '+' : '−'}${show(Math.abs(d))}`);
  const hours = (n) => `${num(n)} h`;
  const row = (label, a, b, show) => h('tr', {}, h('th', { scope: 'row' }, label), h('td', {}, show(a)), h('td', {}, show(b)), h('td', {}, signed(b - a, show)));
  const [a, b] = [r.before, r.t];
  return section(`Compared with ${last}`, panel(h('table', { class: 'times' },
    h('thead', {}, h('tr', {}, ['Total', last, y, 'Change'].map((x) => h('th', { scope: 'col' }, x)))),
    h('tbody', {}, row('Flights', a.flights, b.flights, num), row(app.units === 'mi' ? 'Miles' : 'Km', Math.round(inUnits(a.km, app.units)), Math.round(inUnits(b.km, app.units)), num), row('On board', Math.round(a.minutes / 60), Math.round(b.minutes / 60), hours), row('Airports', a.airports, b.airports, num), row('Countries', a.countries.length, b.countries.length, num)))),
    soFar && h('p', { class: 'fine' }, `${y} isn’t over yet, and is set against the whole of ${last}.`));
}

function monthSection(r, y) {
  const slots = st.trend(r.list, y);
  return section('Month by month', panel(
    columns({ slots, value: (s) => s.count, format: num, unit: 'flights', label: `Flights in each month of ${y}` }),
    tableView(['Month', 'Flights'], slots.map((s) => [s.label, num(s.count)]))));
}

function extremesSection(app, r) {
  const { longest, shortest } = r.records;
  if (!longest || longest === shortest) return null;
  return section('Longest and shortest', panel(ranking({
    rows: [longest, shortest], name: (f) => `${f.from} to ${f.landed}`, sub: (f) => `${f.code}, ${dayMonth(f.date)}`,
    value: (f) => f.km, format: (f) => distance(f.km, app.units), onpick: (f) => app.go(`flight-${encodeURIComponent(f.id)}`),
  })));
}

function delaySection(app, r) {
  const { n, onTime, late, lost, saved } = r.delays;
  if (!n) return null;
  const [worst] = r.punctuality.worst;
  return section('Delays', panel(
    h('p', { class: 'big' }, h('b', {}, lost ? hm(lost) : 'None'), lost ? ' lost to late arrivals' : ' of your flights arrived over 15 minutes late'),
    facts([
      ['On time', `${Math.round((onTime / n) * 100)}%`, `${onTime} of ${plural(n, 'flight')}`],
      ['Late flights', late > 0 && num(late)],
      ['Longest delay', worst && hm(worst.arrDelay), worst && `${worst.code}, ${dayMonth(worst.date)}`],
      ['Gained by early arrivals', saved > 0 && hm(saved)],
    ])),
    h('p', { class: 'fine' }, 'Late means arriving more than 15 minutes after schedule. Only flights with both times are counted.'));
}

function mostSection(r) {
  const top = (get, name = (x) => x.key) => {
    const rows = st.rank(r.list, get);
    if (!rows.length) return [];
    // A tie has no winner, so every leader is named, up to three.
    const best = rows.filter((x) => x.count === rows[0].count);
    return best.length > 3 ? [] : [best.map(name).join(', '), plural(rows[0].count, 'flight')];
  };
  const rows = [
    ['Airline', ...top((f) => f.airline, (x) => r.list.find((f) => f.airline === x.key).line.name)],
    ['Airport', ...top((f) => [f.from, f.landed], (x) => airport(x.key)?.place ?? x.key)],
    ['Route', ...top(st.routeKey)],
    ['Aircraft', ...top((f) => f.aircraft)],
    ['Cabin', ...top((f) => f.cabin)],
    ['Same plane again', r.records.tail?.key, r.records.tail && plural(r.records.tail.count, 'flight')],
    ['New airports', r.newAirports?.length > 0 && r.newAirports.join(', ')],
  ].filter(([, v]) => v);
  return rows.length ? section('Most flown', panel(facts(rows))) : null;
}

/** The way in, from Overview and Stats. */
export function yearLink(app) {
  const years = st.years(app.flights);
  if (!years.length) return null;
  const y = app.year ?? years[0];
  const t = st.totals(st.flown(app.flights, y));
  return h('a', { class: 'year-link', 'data-theme': 'dark', href: `#year-${y}` },
    h('b', {}, y), h('span', {}, 'Year in review', h('small', {}, `${plural(t.flights, 'flight')}, ${distance(t.km, app.units)}`)), h('i', { class: 'chevron', 'aria-hidden': 'true' }));
}
