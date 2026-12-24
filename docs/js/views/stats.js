import { h } from '../dom.js';
import * as st from '../stats.js';
import { calendar, columns, ranking, shares, tableView } from '../charts.js';
import { airport, allianceOf, countryName } from '../ref.js';
import { num, MONTHS, inUnits, distance, duration, delayText, plural, shortDate } from '../format.js';
import { EARTH_KM, MOON_KM } from '../geo.js';
import { yearPicker, facts, panel, head } from './parts.js';
import { yearLink } from './year.js';
import { moonLink } from './milestones.js';
import { openFlights } from '../filter.js';

let metric = 'count';

export function stats(app) {
  const years = st.years(app.flights);
  if (!years.length) return h('div', { class: 'page' }, h('header', { class: 'head' }, h('h1', {}, 'Stats')), h('p', { class: 'none' }, 'Stats appear once you have at least one flight that has departed.'), h('div', { class: 'stack' }, h('a', { class: 'btn primary', href: '#import' }, 'Import from Flighty')));
  const chips = yearPicker(app, years);
  const list = st.flown(app.flights, app.year);
  const find = (x) => openFlights(app, { year: app.year ?? '', ...x });
  const section = (title, ...body) => h('section', {}, h('h2', {}, title), panel(body));
  const flights = (r) => plural(r.count, 'flight');

  return h('div', {},
    head('Stats'), chips,
    h('div', { class: 'page' },
      trendSection(app, list, section),
      !app.year && monthsSection(app, list, section),
      section('Airports', ranking({ rows: st.rank(list, (f) => [f.from, f.landed]), name: (r) => r.key, sub: (r) => airport(r.key)?.place, value: (r) => r.count, format: flights, onpick: (r) => find({ airport: r.key }) }),
        h('p', { class: 'fine' }, 'Flights that left from or landed at each airport.')),
      section('Countries and regions', ranking({ rows: st.rank(list, (f) => [f.fromAp?.country, f.landedAp?.country]), name: (r) => countryName(r.key), value: (r) => r.count, format: flights, onpick: (r) => find({ country: r.key }) }),
        h('p', { class: 'fine' }, 'Flights that left from or landed in each.')),
      section('Airlines', ranking({ rows: st.rank(list, (f) => f.airline), name: (r) => list.find((f) => f.airline === r.key).line.name, value: (r) => r.count, format: flights, onpick: (r) => find({ airline: r.key }) })),
      allianceSection(list, section, find),
      section('Routes', ranking({ rows: st.rank(list, st.routeKey), value: (r) => r.count, format: flights, onpick: (r) => find({ q: r.key.replace('–', ' ') }) }), h('p', { class: 'fine' }, 'Both directions together.')),
      aircraftSection(list, section, flights, find),
      punctualitySection(list, section),
      seatSection(list, section),
      splitSection(list, section),
      recordSection(app, list, section), moonLink(app), yearLink(app)));
}

function trendSection(app, list, section) {
  const metrics = {
    count: { tab: 'Flights', unit: 'flights', value: (x) => x.count, format: (v) => plural(v, 'flight') },
    km: { tab: 'Distance', unit: app.units, value: (x) => inUnits(x.km, app.units), format: (v) => `${num(v)} ${app.units}` },
    minutes: { tab: 'Hours', unit: 'hours', value: (x) => x.minutes / 60, format: (v) => plural(Math.round(v), 'hour') },
  };
  const slots = st.trend(list, app.year);
  const chart = h('div');
  const buttons = Object.entries(metrics).map(([k, m]) => h('button', { type: 'button', onclick: () => { metric = k; draw(); } }, m.tab));
  const draw = () => {
    const m = metrics[metric];
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(Object.keys(metrics)[i] === metric)));
    chart.replaceChildren(columns({ slots, ...m, label: `${m.tab} per ${app.year ? 'month' : 'year'}` }));
  };
  draw();
  return section(app.year ? `${app.year} by month` : 'Year by year', h('div', { class: 'segmented', role: 'group', 'aria-label': 'Measure' }, buttons), chart,
    tableView([app.year ? 'Month' : 'Year', 'Flights', app.units, 'Hours'], slots.map((x) => [x.label, num(x.count), num(inUnits(x.km, app.units)), num(x.minutes / 60)])));
}

function monthsSection(app, list, section) {
  const rows = st.months(list);
  return section('Month by month', calendar({ rows, onopen: (month) => openFlights(app, { month }) }),
    tableView(['Year', ...MONTHS.map((m) => m.slice(0, 3))], rows.map((r) => [r.year, ...r.cells.map(num)])));
}

function allianceSection(list, section, find) {
  const rows = st.rank(list, allianceOf);
  if (!rows.length) return null;
  const n = rows.reduce((t, r) => t + r.count, 0);
  return section('Alliances', ranking({ rows, name: (r) => r.key, value: (r) => r.count, format: (r) => `${plural(r.count, 'flight')}, ${Math.round((r.count / n) * 100)}%`, onpick: (r) => find({ alliance: r.key }) }),
    h('p', { class: 'fine' }, 'By the airline’s alliance on the day you flew.'));
}

function aircraftSection(list, section, flights, find) {
  const rows = st.rank(list, (f) => f.aircraft);
  if (!rows.length) return null;
  const without = list.filter((f) => !f.aircraft).length;
  return section('Aircraft', ranking({ rows, value: (r) => r.count, format: flights, onpick: (r) => find({ q: r.key }) }), without > 0 && h('p', { class: 'fine' }, `${plural(without, 'flight')} with no aircraft recorded.`));
}

function punctualitySection(list, section) {
  const p = st.punctuality(list);
  if (!p.n) return section('Punctuality', h('p', { class: 'fine' }, 'None of these flights has both a scheduled and an actual arrival time.'));
  const pct = (a, b) => `${Math.round((a / b) * 100)}%`;
  return section('Punctuality',
    h('p', { class: 'headline' }, h('b', {}, pct(p.onTime, p.n)), 'on time'),
    h('p', { class: 'fine' }, `${num(p.onTime)} of ${plural(p.n, 'flight')} arrived no more than 15 minutes late.${list.length > p.n ? ` ${num(list.length - p.n)} without comparable times left out.` : ''}`),
    facts([['Average arrival', delayText(p.average)], ['Average when late', p.averageLate && duration(p.averageLate)]]),
    h('h3', {}, 'How arrivals compared with the schedule'),
    ranking({ rows: p.bands, value: (r) => r.count, format: (r) => num(r.count), top: 6 }),
    p.airlines.length > 0 && [h('h3', {}, 'On-time arrivals by airline'), ranking({ rows: p.airlines, name: (r) => r.name, sub: (r) => plural(r.n, 'flight'), value: (r) => r.onTime / r.n, max: 1, format: (r) => pct(r.onTime, r.n) })],
    p.worst.length > 0 && [h('h3', {}, 'Longest delays'), h('ul', { class: 'links' }, p.worst.map((f) => h('li', {}, h('a', { href: `#flight-${encodeURIComponent(f.id)}` }, h('b', {}, duration(f.arrDelay)), h('span', {}, `${f.code}, ${f.from} to ${f.to}, ${shortDate(f.date)}`)))))]);
}

function seatSection(list, section) {
  const x = st.seating(list);
  if (!x.n) return null;
  const most = Math.max(...x.rows.flatMap((r) => r.cells));
  const shade = (n) => (n ? `s${Math.ceil((n / most) * 4)}` : null);
  const names = { left: 'Left', centre: 'Centre', right: 'Right' };
  const left = [x.noSeat && `${plural(x.noSeat, 'flight')} without a seat number`, x.noSide && `${num(x.noSide)} where the side isn’t clear`].filter(Boolean);
  return section('Where you sit',
    h('table', { class: 'cabin' },
      h('caption', {}, 'Front of the aircraft'),
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Rows'), st.SIDES.map((k) => h('th', { scope: 'col' }, names[k])))),
      h('tbody', {}, x.rows.map((r) => h('tr', {}, h('th', { scope: 'row' }, r.label), r.cells.map((n) => h('td', {}, h('span', { class: shade(n) }, num(n)))))))),
    facts([
      ['Usual side', x.side.keys.length < 3 && x.side.keys.map((k) => names[k]).join(' and '), x.side.keys.length === 1 && `${num(x.side.count)} of ${plural(x.n, 'flight')}`],
      ['Usual letter', x.letter.keys.length < 3 && x.letter.keys.join(' and '), x.letter.keys.length < 3 && `${plural(x.letter.count, 'flight')}${x.letter.keys.length > 1 ? ' each' : ''}`],
      ['Furthest forward', `Row ${x.front}`], ['Furthest back', x.back !== x.front && `Row ${x.back}`],
    ]),
    h('p', { class: 'fine' }, `A general cabin, not the layout of any one aircraft. The side comes from the seat letter and aircraft type.${left.length ? ` Not placed: ${left.join(' and ')}.` : ''}`));
}

function splitSection(list, section) {
  const block = (title, field, order) => {
    const x = st.split(list, field);
    if (!x.n) return null;
    return [h('h3', {}, title), shares({ ...x, order }), x.unknown > 0 && h('p', { class: 'fine' }, `${plural(x.unknown, 'flight')} not recorded.`)];
  };
  const parts = [block('Seat', 'seatType', ['Window', 'Aisle', 'Middle']), block('Cabin', 'cabin', ['Economy', 'Premium Economy', 'Business', 'First']), block('Purpose', 'reason', ['Leisure', 'Business', 'Crew'])].filter(Boolean);
  return parts.length ? section('On board', parts) : null;
}

function recordSection(app, list, section) {
  const r = st.records(list);
  const t = st.totals(list);
  const link = (f, main) => f && h('a', { href: `#flight-${encodeURIComponent(f.id)}` }, main);
  const leg = (f) => `${f.code}, ${f.from} to ${f.landed}\n${shortDate(f.date)}`;
  return section('Records', facts([
    ['Around the Earth', `${(t.km / EARTH_KM).toFixed(1)} times`],
    ['To the Moon', `${((t.km / MOON_KM) * 100).toFixed(0)}% of the way`],
    ['Longest distance', r.longest && link(r.longest, distance(r.longest.km, app.units)), r.longest && leg(r.longest)],
    ['Shortest distance', r.shortest && r.shortest !== r.longest && link(r.shortest, distance(r.shortest.km, app.units)), r.shortest && leg(r.shortest)],
    ['Longest time on board', r.longestTime && link(r.longestTime, duration(r.longestTime.duration)), r.longestTime && leg(r.longestTime)],
    ['Same plane again', r.tail && `${r.tail.key}, ${plural(r.tail.count, 'flight')}`, r.tail?.aircraft],
    [app.year ? `First of ${app.year}` : 'First flight here', r.first && link(r.first, shortDate(r.first.date)), r.first && `${r.first.code}, ${r.first.from} to ${r.first.landed}`],
    ['Countries and regions', num(t.countries.length), t.countries.map(countryName).sort().join(', ')],
  ]));
}
