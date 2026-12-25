import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseCsv } from '../docs/js/csv.js';
import { setRef, airport, airline, allianceOf, registration } from '../docs/js/ref.js';
import { wallToUtc, countdown, normalizeWall, normalizeDate, minutesBetween, dayShift } from '../docs/js/time.js';
import { distanceKm, centreLongitude } from '../docs/js/geo.js';
import { derive } from '../docs/js/flight.js';
import { readFlighty, planImport, pruneEdits } from '../docs/js/import.js';
import { makeBackup, readBackup } from '../docs/js/store.js';
import * as stats from '../docs/js/stats.js';
import { readSeat } from '../docs/js/seat.js';
import { aircraft, icaoType, shortType } from '../docs/js/aircraft.js';
import { timetable, clocks, utcLabel } from '../docs/js/timetable.js';
import { change, level } from '../docs/js/format.js';
import { milestones, moonTrip } from '../docs/js/milestones.js';
import { blankFilter, matches } from '../docs/js/filter.js';
import { machineLines } from '../docs/js/yearcard.js';
import { SAMPLE, HEADER, toCsv, flight } from './fixture.mjs';

const json = (f) => JSON.parse(readFileSync(new URL(`../docs/data/${f}`, import.meta.url)));
setRef(json('airports.json'), json('airlines.json'), json('alliances.json'), json('registrations.json'), json('airline-names.json'));
const NOW = Date.UTC(2026, 11, 24);
let n = 0;
const id = () => `id${n++}`;
const importAll = (rows, records = []) => {
  const parsed = readFlighty(toCsv(rows));
  const plan = planImport(parsed.flights, records, id);
  const m = new Map(records.map((r) => [r.id, r]));
  for (const r of plan.put) m.set(r.id, r);
  return { parsed, plan, records: [...m.values()] };
};
const one = (row) => derive(importAll([row]).records[0], NOW);

test('csv: quotes, line breaks in cells, BOM, CRLF', () => {
  assert.deepEqual(parseCsv('\ufeffa,b\r\n"x, ""y""\nz",2\r\n\r\n3,\r\n'), [['a', 'b'], ['x, "y"\nz', '2'], ['3', '']]);
  assert.deepEqual(parseCsv('a\rb'), [['a'], ['b']]);
  assert.deepEqual(parseCsv(''), []);
});

test('time: zones, daylight saving, bad values', () => {
  assert.equal(wallToUtc('2024-01-15T12:00', 'Asia/Taipei'), Date.UTC(2024, 0, 15, 4));
  assert.equal(wallToUtc('2024-07-15T12:00', 'America/New_York'), Date.UTC(2024, 6, 15, 16));
  // 2024-03-10: New York springs forward at 02:00.
  assert.equal(wallToUtc('2024-03-10T01:30', 'America/New_York'), Date.UTC(2024, 2, 10, 6, 30));
  assert.equal(wallToUtc('2024-03-10T03:30', 'America/New_York'), Date.UTC(2024, 2, 10, 7, 30));
  assert.equal(normalizeWall('2024-02-31T10:00', 'UTC'), null);
  assert.equal(normalizeWall('2024-02-03 10:05:30', 'UTC'), '2024-02-03T10:05');
  assert.equal(normalizeWall('2024-02-03T02:05Z', 'Asia/Taipei'), '2024-02-03T10:05');
  assert.equal(normalizeWall('2024-02-03T10:05+09:00', 'Asia/Taipei'), '2024-02-03T09:05');
  assert.equal(normalizeDate('2023-02-29'), null);
  assert.equal(minutesBetween(0, 90000), 2);
  assert.equal(dayShift('2024-12-31T23:00', '2025-01-01T06:00'), 1);
});

test('distance agrees with published great-circle figures', () => {
  // Reference values from the WGS84 ellipsoid; a sphere is within about 0.5%.
  for (const [a, b, km] of [['TPE', 'NRT', 2182], ['JFK', 'LHR', 5554], ['SIN', 'JFK', 15349], ['TPE', 'SFO', 10380]]) {
    const d = distanceKm(airport(a), airport(b));
    assert.ok(Math.abs(d - km) / km < 0.006, `${a}-${b}: ${d}`);
  }
});

test('map centre keeps Pacific routes whole', () => {
  assert.ok(Math.abs(centreLongitude([121, -122]) - 179.5) < 0.01);
  assert.ok(Math.abs(centreLongitude([121, 100, 60, 0]) - 60.5) < 0.01);
});

test('duration across the date line and overnight', () => {
  const sfo = one(SAMPLE.find((r) => r['Flight Flighty ID'] === 'b01'));
  assert.equal(sfo.duration, 11 * 60 + 25 - 10 - 31); // lands "before" it left
  assert.equal(sfo.arrDelay, -31);
  const syd = one(SAMPLE.find((r) => r['Flight Flighty ID'] === 'b08'));
  assert.equal(syd.duration, 7 * 60 + 35 - 9 + 12);
});

test('a flight over a daylight-saving change', () => {
  const f = one(flight('x', 'UAL', '1', 'SFO', 'JFK', '2024-03-09T22:00', '2024-03-10T07:30'));
  assert.equal(f.duration, 330); // the clock moved: 6:30 on the wall, 5:30 in the air
});

test('diverted, canceled and upcoming flights', () => {
  const d = one(SAMPLE.find((r) => r['Flight Flighty ID'] === 'c02'));
  assert.equal(d.landed, 'LGW');
  assert.equal(d.arrDelay, null);
  assert.equal(d.duration, 5 * 60 + 10);
  assert.ok(Math.abs(d.km - distanceKm(airport('IST'), airport('LGW'))) < 1e-9);
  assert.equal(one(SAMPLE.find((r) => r['Flight Flighty ID'] === 'c04')).status, 'canceled');
  assert.equal(one(SAMPLE.find((r) => r['Flight Flighty ID'] === 'z01')).status, 'upcoming');
});

test('contradictory times are flagged, not guessed at', () => {
  const f = one(flight('x', 'EVA', '1', 'TPE', 'NRT', '2024-01-02T10:00', '2024-01-02T14:00', { 'Gate Arrival (Actual)': '2024-01-01T14:00' }));
  assert.equal(f.duration, null);
  assert.equal(f.arrDelay, null);
  assert.match(f.issues[0], /Check times/);
});

test('columns: any order, some missing, unknown ones listed', () => {
  const header = [...HEADER].reverse().filter((h) => !/PNR|Tail/.test(h)).concat('Lounge');
  const r = readFlighty(toCsv(SAMPLE, header));
  assert.equal(r.flights.length, SAMPLE.length);
  assert.deepEqual(r.unknownColumns, ['Lounge']);
  assert.deepEqual(r.missingColumns.sort(), ['PNR', 'Tail Number']);
  assert.equal(r.flights[0].notes, 'Fuji on the left, "clear", first snow\nof the season');
  assert.throws(() => readFlighty('a,b\n1,2'), /From/);
  assert.throws(() => readFlighty('From,To\nTPE,NRT'), /date/);
  assert.throws(() => readFlighty(''), /empty/);
});

test('bad rows are skipped with a reason; odd ones come in with a warning', () => {
  const ok = SAMPLE[0];
  const r = readFlighty(toCsv([ok, { ...ok }, { ...ok, 'From': '', 'Flight Flighty ID': 'q1' }, flight('q2', 'EVA', '1', 'TPE', 'QQQ', '2024-01-01T01:00', '2024-01-01T02:00'),
    { 'From': 'TPE', 'To': 'NRT', 'Date': 'soon' }, flight('q3', 'QXZ', '1', 'TPE', 'NRT', '2024-01-01T01:00', '2024-01-01T05:00', { 'Landing (Actual)': '25:99' })]));
  assert.equal(r.flights.length, 3);
  assert.deepEqual(r.skipped.map((s) => s.row), [3, 4, 6]);
  assert.match(r.warnings.find((w) => w.row === 5).why, /QQQ/);
  assert.equal(r.warnings.filter((w) => w.row === 7).length, 2);
});

test('importing the same file twice changes nothing', () => {
  const a = importAll(SAMPLE);
  assert.equal(a.plan.added, SAMPLE.length);
  const b = importAll(SAMPLE, a.records);
  assert.deepEqual([b.plan.added, b.plan.updated, b.plan.unchanged, b.plan.put.length], [0, 0, SAMPLE.length, 0]);
});

test('re-import keeps edits, keeps deletions, and updates the rest', () => {
  const a = importAll(SAMPLE);
  const at = (rs, fid) => rs.find((r) => r.imported?.flightyId === fid);
  const recs = a.records.map((r) => (r === at(a.records, 'a01') ? { ...r, edits: { seat: '1A', notes: null } } : r === at(a.records, 'a02') ? { ...r, deleted: true } : r));
  const rows = SAMPLE.map((r) => (['a01', 'a02', 'a03'].includes(r['Flight Flighty ID']) ? { ...r, 'Dep Gate': 'Z9' } : r)).filter((r) => r['Flight Flighty ID'] !== 'a05');
  const b = importAll(rows, recs);
  assert.deepEqual([b.plan.added, b.plan.updated, b.plan.stillDeleted, b.plan.notInFile], [0, 2, 1, 1]);
  const f = derive(at(b.records, 'a01'), NOW);
  assert.deepEqual([f.seat, f.notes, f.depGate], ['1A', null, 'Z9']);
  assert.equal(at(b.records, 'a02').deleted, true);
  assert.ok(at(b.records, 'a05'), 'a flight missing from the file is kept');
});

test('a flight added by hand is joined, not doubled, when Flighty has it too', () => {
  const manual = { id: 'h1', imported: null, edits: { date: '2022-03-04', airline: 'EVA', number: '198', from: 'TPE', to: 'NRT', seat: '99Z' }, deleted: false };
  const { plan, records } = importAll([SAMPLE[0]], [manual]);
  assert.deepEqual([plan.added, plan.updated, records.length], [0, 1, 1]);
  assert.deepEqual(records[0].edits, { seat: '99Z' });
});

test('files without Flighty ids still match by date, number and airports', () => {
  const header = HEADER.filter((h) => !/ID$/.test(h));
  const go = (records) => planImport(readFlighty(toCsv(SAMPLE, header)).flights, records, id);
  const first = go([]);
  assert.equal(go(first.put).unchanged, SAMPLE.length);
});

test('an edit equal to the imported value is dropped', () => {
  assert.deepEqual(pruneEdits({ seat: '1A' }, { seat: '1A', notes: null, cabin: 'First' }), { cabin: 'First' });
});

test('totals, punctuality and shares', () => {
  const all = importAll(SAMPLE).records.map((r) => derive(r, NOW));
  const list = stats.flown(all);
  assert.equal(list.length, SAMPLE.length - 2); // one canceled, one upcoming
  const t = stats.totals(list);
  assert.equal(t.noDuration, 0);
  assert.equal(t.flights, 24);
  assert.equal(stats.trend(list).reduce((x, s) => x + s.count, 0), 24);
  assert.equal(stats.trend(stats.flown(all, '2023'), '2023').length, 12);
  const p = stats.punctuality(list);
  assert.equal(p.n, 23); // the diverted one has no comparable arrival
  assert.equal(p.bands.reduce((x, b) => x + b.count, 0), p.n);
  assert.equal(p.onTime + p.late, p.n);
  // 28, 95, 151, 38, 16, 47, 22 and 18 minutes late
  assert.equal(p.late, 8);
  assert.equal(p.averageLate, (28 + 95 + 151 + 38 + 16 + 47 + 22 + 18) / 8);
  assert.equal(p.worst[0].code, 'UA 2210');
  const s = stats.split(list, 'seatType');
  assert.equal(s.n + s.unknown, 24);
  const r = stats.records(list);
  assert.equal(`${r.longest.from}${r.longest.to}`, 'JFKTPE');
  assert.equal(r.tail.count, 3);
});

test('seat side comes from the letter and aircraft, and stays unknown when unclear', () => {
  const side = (...a) => readSeat(...a)?.side;
  assert.deepEqual(readSeat('023k'), { row: 23, letter: 'K', side: 'right' });
  assert.equal(side('12C', 'Airbus A320'), 'left');
  assert.equal(side('7D', 'Airbus A320'), 'right');
  assert.equal(side('31D', 'Airbus A350-900'), 'centre');
  assert.equal(side('19E', 'Boeing 757-200'), 'right');
  assert.equal(side('19E', 'Boeing 787-9'), 'centre');
  for (const wide of ['Airbus A330-300', 'Airbus A330-900neo', 'Airbus A340-600', 'Airbus A380-800', 'Boeing 747-8', 'Boeing 767-300ER', 'Boeing 777-300ER']) assert.equal(side('20E', wide), 'centre', wide);
  for (const slim of ['Airbus A220-300', 'Airbus A319', 'Airbus A321neo', 'Boeing 737-800', 'Boeing 737 MAX 8', 'Embraer E190', 'Embraer 175']) assert.equal(side('20E', slim), 'right', slim);
  assert.equal(side('19E'), null);
  assert.equal(side('14F', '', 'Window'), 'right');
  assert.equal(side('5C', 'Bombardier CRJ900'), null);
  for (const bad of ['', null, 'K23', '0A', '12', 'Jumpseat', '12Z']) assert.equal(readSeat(bad), null, String(bad));
});

test('seating places every seat it can and counts the rest', () => {
  const rows = [['1A'], ['9K'], ['10A'], ['47K'], ['61A'], ['19E'], ['']].map(([s], i) => flight(`s${i}`, 'EVA', String(i + 1), 'TPE', 'NRT', '2022-03-04T08:50', '2022-03-04T13:15', { Seat: s }));
  const x = stats.seating(importAll(rows).records.map((r) => derive(r, NOW)));
  assert.deepEqual(x.rows.map((r) => [r.label, ...r.cells]), [['1–9', 1, 0, 1], ['10–19', 1, 0, 0], ['20–29', 0, 0, 0], ['30–39', 0, 0, 0], ['40–49', 0, 0, 1], ['50+', 1, 0, 0]]);
  assert.deepEqual([x.n, x.noSeat, x.noSide, x.front, x.back], [5, 1, 1, 1, 61]);
  assert.deepEqual([x.side, x.letter], [{ keys: ['left'], count: 3 }, { keys: ['A'], count: 3 }]);
  assert.equal(stats.seating([]).n, 0);
});

test('countdown splits into days, hours and minutes', () => {
  const min = 60000;
  assert.deepEqual(countdown((2 * 1440 + 3 * 60 + 4) * min + 59000), { days: 2, hours: 3, minutes: 4 });
  assert.deepEqual(countdown(1440 * min), { days: 1, hours: 0, minutes: 0 });
  assert.deepEqual(countdown(5000), { days: 0, hours: 0, minutes: 1 });
});

test('timetable: every event and stretch, against the schedule', () => {
  const f = one(SAMPLE.find((r) => r['Flight Flighty ID'] === 'b01')); // TPE to SFO, 10 late out, 31 early in
  const t = timetable(f);
  const show = (rows) => rows.map((r) => [r.label, r.span ? r.sched : r.sched.slice(11), r.span ? r.actual : r.actual.slice(11), r.change]);
  assert.deepEqual(show(t.departure), [['Gate out', '19:40', '19:50', 10], ['Taxi out', 15, 18, 3], ['Take off', '19:55', '20:08', 13], ['Airborne', 660, 618, -42]]);
  assert.deepEqual(show(t.arrival), [['Landing', '14:55', '14:26', -29], ['Taxi in', 10, 8, -2], ['Gate in', '15:05', '14:34', -31]]);
  assert.deepEqual([t.block.sched, t.block.actual, t.block.change], [685, 644, -41]);
  assert.equal(t.taxiOut.actual + t.air.actual + t.taxiIn.actual, t.block.actual);
  assert.deepEqual(clocks(f), { departure: 480, arrival: -480, planned: -480 });
  assert.deepEqual([480, -480, 330, -210, 0].map(utcLabel), ['UTC+08:00', 'UTC−08:00', 'UTC+05:30', 'UTC−03:30', 'UTC+00:00']);
});

test('timetable: a diversion, a cancellation, bad and missing times are not compared', () => {
  const pick = (id) => one(SAMPLE.find((r) => r['Flight Flighty ID'] === id));
  const diverted = timetable(pick('c02'));
  assert.equal(diverted.departure[0].change, 5);
  assert.deepEqual(diverted.arrival.map((r) => r.change), [null, null, null]);
  assert.deepEqual([diverted.air.sched, diverted.air.actual], [null, 280]);
  assert.ok(timetable(pick('c04')).departure.every((r) => r.change === null && r.actual === null));
  const bad = timetable(one({ ...SAMPLE[0], 'Gate Arrival (Actual)': '2022-03-03T13:15' }));
  assert.ok([...bad.departure, ...bad.arrival].every((r) => r.change === null));
  const bare = { 'Date': '2030-05-20', 'Airline': 'EVA', 'Flight': '11', 'From': 'TPE', 'To': 'LAX', 'Flight Flighty ID': 'n' };
  assert.deepEqual([timetable(one(bare)).departure, timetable(one(bare)).arrival], [[], []]);
  assert.deepEqual([change(0), change(-31), change(95), level(0), level(15), level(16)], ['On time', '31m early', '1h 35m late', 'good', 'warn', 'bad']);
});

test('review: a year, its stamps, delays and what was new', () => {
  const all = importAll(SAMPLE).records.map((r) => derive(r, NOW));
  const r = stats.review(all, '2023');
  assert.deepEqual([r.t.flights, r.before.flights, r.delays.n, r.delays.onTime, r.delays.late], [9, 6, 9, 7, 2]);
  assert.equal(r.delays.lost, 151 + 38);
  assert.equal(r.delays.saved, 31 + 9 + 5);
  // Landings by country in order; the date is the local one on arrival.
  assert.deepEqual(r.stamps.map((s) => [s.country, s.code, s.date, s.count, s.first]), [['US', 'SFO', '2023-01-14', 2, true], ['TW', 'TPE', '2023-01-23', 3, false], ['JP', 'NRT', '2023-04-28', 2, false], ['SG', 'SIN', '2023-09-12', 1, true], ['AU', 'SYD', '2023-09-14', 1, true]]);
  assert.deepEqual(r.newAirports, ['SFO', 'JFK', 'HND', 'OKA', 'SIN', 'SYD']);
  // The first year on record has nothing to compare with, and nothing is called new.
  const first = stats.review(all, '2022');
  assert.deepEqual([first.before, first.newAirports, first.stamps.some((s) => s.first)], [null, null, false]);
  // A diverted flight stamps where it landed; a canceled one doesn't count.
  const d = stats.review(all, '2024');
  assert.equal(d.stamps.find((s) => s.country === 'GB').code, 'LGW');
  assert.equal(d.t.flights, 5);
});

test('year card: two lines of 36 characters, whatever the totals', () => {
  const t = { flights: 1234, countries: Array(120) };
  const [a, b] = machineLines('2023', t, ['TPE', 'NRT', 'HKG', 'LHR', 'CDG', 'SFO', 'JFK', 'SIN'], '1,234,567 km');
  assert.equal(a, 'P<2023<<TPE<NRT<HKG<LHR<CDG<SFO<JFK<');
  assert.equal(b, '1234FLIGHTS<1234567KM<120COUNTRIES<<');
});

test('milestones: the flight that passed each mark, and what is next', () => {
  const list = stats.flown(importAll(SAMPLE).records.map((r) => derive(r, NOW)));
  const m = milestones(list, 'km');
  assert.equal(Math.round(m.km), Math.round(stats.totals(list).km));
  const when = Object.fromEntries(m.reached.map((r) => [r.label, r.f.code]));
  const order = [...list].sort((a, b) => a.sort - b.sort);
  assert.equal(when['First flight'], order[0].code);
  assert.equal(when['10 flights'], order[9].code);
  let km = 0;
  assert.equal(when['Once around the Earth'], order.find((f) => (km += f.km) >= 40075).code);
  assert.deepEqual(m.next.map((n) => n.label), ['3 times around the Earth', '25 flights', '250 hours on board', '10 countries and regions', '25 airports']);
  assert.equal(m.next[1].left, 1);
  // Newest first.
  assert.ok(m.reached.every((r, i) => !i || r.f.sort <= m.reached[i - 1].f.sort));
  assert.deepEqual(milestones([], 'km').reached, []);
});

test('milestones: landing exactly on a mark, miles, and beyond the Moon', () => {
  const f = (km, sort) => ({ km, sort, date: '2024-01-01', from: 'AAA', landed: 'BBB', duration: 60 });
  assert.ok(milestones([f(10000, 1)], 'km').reached.some((r) => r.label === '10,000 km'));
  assert.ok(!milestones([f(9999.9, 1)], 'km').reached.some((r) => r.label === '10,000 km'));
  assert.ok(milestones([f(16093.44, 1)], 'mi').reached.some((r) => r.label === '10,000 mi'));
  const far = milestones([f(800000, 1)], 'km');
  assert.ok(far.reached.some((r) => r.label === 'To the Moon and back'));
  assert.ok(far.next.some((n) => n.kind === 'km' && n.at > 800000));
  assert.deepEqual([0, 192200, 384400, 768800].map((km) => { const t = moonTrip(km); return [t.leg, t.along, t.back]; }), [[0, 0, false], [0, 0.5, false], [1, 0, true], [2, 0, false]]);
});

test('months, quick groups and countries', () => {
  const all = importAll(SAMPLE).records.map((r) => derive(r, NOW));
  const list = stats.flown(all);
  const rows = stats.months(list);
  assert.deepEqual(rows.map((r) => [r.year, r.cells.reduce((a, b) => a + b)]), [['2026', 2], ['2025', 2], ['2024', 5], ['2023', 9], ['2022', 6]]);
  assert.deepEqual(rows[4].cells.slice(0, 7), [0, 0, 2, 0, 0, 4, 0]);
  assert.deepEqual(stats.months([list[0], list.at(-1)]).map((r) => r.year), ['2026', '2025', '2024', '2023', '2022']); // gaps stay
  const count = (x) => all.filter((f) => matches(f, { ...blankFilter(), ...x })).length;
  const upcoming = all.filter((f) => f.status === 'upcoming').length;
  assert.deepEqual([count({}), count({ when: 'upcoming' }), count({ when: 'past' })], [26, upcoming, 26 - upcoming]);
  assert.equal(count({ when: 'delayed' }), stats.punctuality(list).late);
  assert.ok(all.filter((f) => f.status === 'canceled').every((f) => matches(f, { ...blankFilter(), when: 'past' })));
  assert.equal(count({ month: '2023-05' }), 2);
  const countries = stats.rank(list, (f) => [f.fromAp?.country, f.landedAp?.country]);
  assert.equal(countries.length, stats.totals(list).countries.length);
});

test('airports are named by the city they serve', () => {
  assert.deepEqual(['NRT', 'HND', 'TPE', 'TSA', 'HKG', 'LHR', 'FUK', 'DEN', 'BOO'].map((c) => airport(c).place),
    ['Tokyo (Narita)', 'Tokyo (Haneda)', 'Taipei (Taoyuan)', 'Taipei (Songshan)', 'Hong Kong', 'London (Heathrow)', 'Fukuoka', 'Denver', 'Bodø']);
  for (const [code, a] of Object.entries(json('airports.json'))) if (a[6]) assert.ok(a[6].length <= 60 && !/\(\)|undefined|\(\s/.test(a[6]), `${code} ${a[6]}`);
});

test('Flighty’s capitals become words, without counting as an edit', () => {
  const raw = { ...SAMPLE[0], 'Seat Type': 'WINDOW', 'Cabin Class': 'PREMIUM_ECONOMY', 'Flight Reason': 'LEISURE' };
  const rec = importAll([raw]).records[0];
  const f = derive(rec, NOW);
  assert.deepEqual([f.seatType, f.cabin, f.reason, f.seat], ['Window', 'Premium Economy', 'Leisure', '23K']);
  assert.deepEqual(pruneEdits(rec.imported, { seatType: 'Window', cabin: 'Premium Economy', reason: 'Business' }), { reason: 'Business' });
  assert.equal(derive({ id: 'x', imported: { ...rec.imported, cabin: 'My own words' }, edits: {}, deleted: false }, NOW).cabin, 'My own words');
});

test('alliances go by the day of the flight', () => {
  const on = (icao, date) => allianceOf({ line: { icao }, date });
  assert.deepEqual([on('SAS', '2024-08-31'), on('SAS', '2024-09-01')], ['Star Alliance', 'SkyTeam']);
  assert.deepEqual([on('ITY', '2025-02-03'), on('ITY', '2025-06-01'), on('ITY', '2026-04-01')], ['SkyTeam', 'No alliance', 'Star Alliance']);
  assert.deepEqual([on('AAR', '2026-12-16'), on('AAR', '2026-12-17')], ['Star Alliance', 'No alliance']);
  assert.deepEqual([on('SJX', '2024-01-01'), allianceOf({ line: null, date: '2024-01-01' })], ['No alliance', null]);
  // The table itself: real airlines, dates in order, no overlaps.
  const lines = json('airlines.json');
  for (const [code, spells] of Object.entries(json('alliances.json').members)) {
    assert.ok(lines[code], code);
    spells.forEach(([name, from, to], i) => {
      assert.ok(['Star Alliance', 'oneworld', 'SkyTeam'].includes(name) && /^\d{4}-\d\d-\d\d$/.test(from) && (to ? to > from : i === spells.length - 1), code);
      if (i) assert.ok(spells[i - 1][2] < from, code);
    });
  }
});

test('history counts up to a flight and in all', () => {
  const all = importAll(SAMPLE).records.map((r) => derive(r, NOW));
  const f = all.find((x) => x.code === 'CX 251');
  assert.deepEqual(stats.history(all, f).map((r) => [r.label, r.then, r.all]), [['Cathay Pacific', 2, 4], ['HKG', 2, 4], ['LHR', 1, 3], ['HKG to LHR', 1, 1], ['Airbus A350-1000', 1, 1], ['B-LXA', 1, 1]]);
});

test('on this day: earlier years only, and only flights taken', () => {
  const day = (id, date, x) => flight(id, 'EVA', '198', 'TPE', 'NRT', `${date}T08:50`, `${date}T13:15`, x);
  const all = importAll([day('t1', '2019-12-24'), day('t2', '2023-12-24'), day('t3', '2023-12-25'), day('t4', '2026-12-24'), day('t5', '2021-12-24', { future: true, 'Canceled': 'true' }), day('t6', '2027-12-24', { future: true })])
    .records.map((r) => derive(r, Date.UTC(2026, 11, 24, 12))).sort((a, b) => b.sort - a.sort);
  assert.deepEqual(stats.onThisDay(all, '2026-12-24').map((f) => f.date), ['2023-12-24', '2019-12-24']);
  assert.deepEqual(stats.onThisDay(all, '2026-12-23'), []);
});

test('airport: every count on its page', () => {
  const all = importAll(SAMPLE).records.map((r) => derive(r, NOW));
  const at = (code) => {
    const v = stats.visits(all, code);
    return { flights: v.list.length, departures: v.departures, arrivals: v.arrivals, others: v.others.map((r) => `${r.key} ${r.count}`), airlines: v.airlines.map((r) => `${r.key} ${r.count}`), leaving: v.leaving, landing: v.landing };
  };
  assert.deepEqual(at('HKG'), { flights: 4, departures: 2, arrivals: 2, others: ['TPE 3', 'LHR 1'], airlines: ['CPA 4'], leaving: { n: 2, onTime: 0 }, landing: { n: 2, onTime: 2 } });
  // A diverted flight belongs to the airport it reached, without the gate and the delay of the other one.
  assert.deepEqual(at('LGW'), { flights: 1, departures: 0, arrivals: 1, others: ['IST 1'], airlines: ['THY 1'], leaving: { n: 0, onTime: 0 }, landing: { n: 0, onTime: 0 } });
  assert.deepEqual(at('LHR').others, ['TPE 1', 'HKG 1', 'CDG 1']);
  // As many as in the ranking on Stats, and as in the lists it leads to.
  const ranks = stats.rank(stats.flown(all), (f) => [f.from, f.landed]);
  for (const r of ranks) assert.equal(stats.visits(all, r.key).list.length, r.count, r.key);
  assert.deepEqual([stats.visits(all, ranks[0].key).place, stats.visits(all, 'HKG').of], [1, ranks.length]);
  assert.deepEqual(stats.visits(all, 'XXX').list, []);
  // Terminals and gates at this airport, whichever end of the flight it was.
  const v = stats.visits(importAll([flight('g1', 'EVA', '1', 'TPE', 'HKG', '2024-01-01T08:00', '2024-01-01T10:00', { 'Dep Gate': 'C6', 'Arr Gate': '23' }), flight('g2', 'EVA', '2', 'HKG', 'TPE', '2024-01-02T08:00', '2024-01-02T10:00', { 'Dep Gate': '23', 'Arr Gate': 'A1' })]).records.map((r) => derive(r, NOW)), 'HKG');
  assert.deepEqual([v.gates.map((r) => [r.key, r.count]), v.terminals], [[['23', 2]], []]);
});

test('a route is found by its two airports, not by letters that also spell something else', () => {
  const all = importAll([...SAMPLE, flight('hs', 'SIA', '891', 'HKG', 'SIN', '2024-07-01T08:00', '2024-07-01T12:00')]).records.map((r) => derive(r, NOW));
  const on = (route) => all.filter((f) => matches(f, { ...blankFilter(), route })).map((f) => f.code);
  assert.deepEqual(on(stats.routeOf('SIN', 'HKG')), ['SQ 891']); // SIN is also in “Business”
  assert.deepEqual(on(stats.routeOf('TPE', 'HKG')).sort(), ['CX 408', 'CX 465', 'CX 469']);
});

test('trend fills years with no flights', () => {
  const rows = [flight('1', 'EVA', '1', 'TPE', 'NRT', '2019-01-01T01:00', '2019-01-01T05:00'), flight('2', 'EVA', '1', 'TPE', 'NRT', '2022-01-01T01:00', '2022-01-01T05:00')];
  assert.deepEqual(stats.trend(importAll(rows).records.map((r) => derive(r, NOW))).map((s) => s.count), [1, 0, 0, 1]);
});

test('backup round-trips and damaged ones are refused', () => {
  const recs = importAll(SAMPLE).records;
  recs[0] = { ...recs[0], edits: { seat: '1A', notes: null }, deleted: true };
  assert.deepEqual(readBackup(makeBackup(recs, 'mi')).records, recs);
  assert.equal(readBackup(makeBackup(recs, 'mi')).units, 'mi');
  assert.throws(() => readBackup('nope'), /isn’t/);
  assert.throws(() => readBackup('{"format":"flight-log-backup","version":2,"flights":[]}'), /newer/);
  assert.throws(() => readBackup('{"format":"flight-log-backup","version":1,"flights":[{"id":"a","edits":{"from":"TPE"}}]}'), /Flight 1/);
});

test('airline codes: ICAO, IATA and unknown', () => {
  assert.equal(airline('EVA').name, 'EVA Air');
  assert.equal(airline('BR').icao, 'EVA');
  // Codes that changed hands: what Flighty exports, and what gets typed.
  assert.deepEqual(airline('TGW'), { icao: 'TGW', name: 'Scoot', iata: 'TR' });
  assert.deepEqual(['TR', 'LX', 'QF', 'CA', 'KA', 'MI', '9C', 'JL', 'CX', 'VZ'].map((c) => airline(c).icao), ['TGW', 'SWR', 'QFA', 'CCA', 'HDA', 'SLK', 'CQH', 'JAL', 'CPA', 'TVJ']);
  assert.equal(airline('constructor').unknown, true);
});

test('airlines go by their name on the day', () => {
  const dayAfter = (d) => new Date(Date.parse(d) + 864e5).toISOString().slice(0, 10);
  const called = (code, date, number) => { const l = airline(code, date, number); return [l.name, l.later]; };
  // The last day under each name, and the day after.
  for (const [code, name, last, now] of [
    ['HDA', 'Dragonair', '2016-11-20', 'Cathay Dragon'], ['MXD', 'Malindo Air', '2022-04-27', 'Batik Air Malaysia'], ['TWB', 'T’way Air', '2026-09-09', 'Trinity Airways'],
    ['VOZ', 'Virgin Blue', '2011-05-03', 'Virgin Australia'], ['FJI', 'Air Pacific', '2013-06-26', 'Fiji Airways'], ['SNJ', 'Skynet Asia Airways', '2011-06-30', 'Solaseed Air'],
    ['KHV', 'Cambodia Angkor Air', '2024-12-31', 'Air Cambodia'], ['CRK', 'CR Airways', '2006-09-21', 'Hong Kong Airlines'], ['PIC', 'Jetstar Pacific', '2020-07-28', 'Pacific Airlines'],
  ]) {
    assert.deepEqual(called(code, last), [name, now]);
    assert.deepEqual(called(code, dayAfter(last)), [now, undefined]);
    assert.deepEqual(called(code), [now, undefined]);
  }
  assert.deepEqual(called('PIC', '2008-05-22'), ['Pacific Airlines', undefined]); // the same name before and after
  // Tigerair flew with four digits. Three were Scoot’s, from its first day until the two became one.
  assert.deepEqual([['2012-06-03', '100'], ['2012-06-04', '100'], ['2012-06-04', '2100'], ['2013-07-02', '2100'], ['2013-07-03', '2100'], ['2017-07-24', '2100'], ['2017-07-24', '100'], ['2017-07-25', '2100']].map((x) => airline('TGW', ...x).name),
    ['Tiger Airways', 'Scoot', 'Tiger Airways', 'Tiger Airways', 'Tigerair', 'Tigerair', 'Scoot', 'Scoot']);
  // Codes that another airline used first.
  assert.deepEqual([airline('BMA', '2012-10-27'), airline('BMA', '2025-01-01').name], [{ icao: 'BMA', name: 'bmi', iata: 'BD' }, 'BermudAir']);
  assert.deepEqual(['2023-12-31', '2025-09-30'].map((d) => airline('WE', d)), [{ icao: 'THD', name: 'Thai Smile', iata: 'WE' }, { icao: 'PTA', name: 'Parata Air', iata: 'WE' }]);
  // On a flight. Rankings keep the two names together.
  const f = one(flight('ka', 'HDA', '488', 'HKG', 'TPE', '2015-03-02T09:15', '2015-03-02T11:00'));
  assert.deepEqual([f.code, f.line.name, f.line.later, f.airline], ['KA 488', 'Dragonair', 'Cathay Dragon', 'HDA']);
  // The table itself.
  const lines = json('airlines.json');
  for (const [code, list] of Object.entries(json('airline-names.json'))) for (const x of list) assert.ok(lines[code] && x.name && /^\d{4}-\d\d-\d\d$/.test(x.to), code);
});

test('aircraft: ICAO type codes, and none where the name leaves it open', () => {
  const codes = {
    'Boeing 787-8': 'B788', 'Boeing 787-9 Dreamliner': 'B789', 'Boeing 787-10': 'B78X', 'Boeing 777-300ER': 'B77W', 'Boeing 777-300': 'B773', 'Boeing 777-200ER': 'B772', 'Boeing 777-200LR': 'B77L',
    'Boeing 737-800': 'B738', 'Boeing 737-8K5': 'B738', 'Boeing 737 MAX 8': 'B38M', 'Boeing 737 MAX 10': 'B3XM', 'Boeing 747-400': 'B744', 'Boeing 747-8': 'B748', 'Boeing 757-200': 'B752', 'Boeing 767-300ER': 'B763',
    'Airbus A320': 'A320', 'Airbus A320neo': 'A20N', 'Airbus A321neo': 'A21N', 'Airbus A321XLR': 'A21N', 'Airbus A330-300': 'A333', 'Airbus A330-900neo': 'A339', 'Airbus A350-900': 'A359', 'Airbus A350-1000': 'A35K', 'Airbus A380-800': 'A388', 'Airbus A220-300': 'BCS3',
    'Embraer 190': 'E190', 'Embraer E195-E2': 'E295', 'Bombardier CRJ-900': 'CRJ9', 'De Havilland Canada Dash 8-400': 'DH8D', 'ATR 72-600': 'AT76', 'McDonnell Douglas MD-11': 'MD11', b789: 'B789',
  };
  assert.deepEqual(Object.fromEntries(Object.keys(codes).map((k) => [k, icaoType(k)])), codes);
  for (const open of ['Airbus A330', 'Boeing 787', 'Embraer 175', 'ATR 72', 'Balloon', '', null]) assert.equal(icaoType(open), '');
  assert.deepEqual(['Airbus A330', 'Boeing 787 Dreamliner', 'Embraer 175', 'Balloon', null].map(shortType), ['A330', '787 Dreamliner', 'Embraer 175', 'Balloon', '']);
  assert.deepEqual(aircraft('Boeing 787-9'), { maker: 'Boeing', type: '787-9' });
});

test('tail numbers: the hyphen Flighty leaves out', () => {
  const real = ['B-HLA', 'B-16740', 'B-LRA', 'B-MAX', 'B-1234', 'B-305A', '9V-SHA', 'G-EUUA', 'TC-JJE', 'D-AIMA', 'F-GSTA', 'CS-TNA', 'C-FIVS', 'EI-DVM', 'PH-BHA', 'HB-JCA', 'VH-OQA', 'ZK-NZE', 'HS-TGA', '9M-MXA', 'PK-GIA', 'RP-C8762',
    'VN-A898', 'XU-787', 'VT-ANA', 'A6-EDA', 'A7-BAA', 'A9C-FG', 'A4O-BX', '4X-EDA', 'JY-AZA', 'HZ-AK11', 'ET-AOO', '5Y-KZA', 'ZS-SXA', 'RA-73701', 'HP-1829CMP', 'LV-FNI', 'PR-GXA', 'CC-BBA', 'XA-AMX', 'VP-BDK', 'RDPL-34222', 'TF-FIJ', 'LN-RKH', 'OH-LWA', '8Q-IAA', '4R-ALA'];
  assert.deepEqual(real.map((r) => registration(r.replace('-', ''))), real);
  // Written without a hyphen, already right, or no registration at all.
  for (const as of ['N12125', 'N7', 'JA840J', 'JA12AN', 'HL8208', 'UK32016', 'YV2850', 'B-HLA', 'B', 'B1', 'QQQQQQ', '', null]) assert.equal(registration(as), as);
  // The two spellings count as one plane, and the full one isn't an edit.
  const rec = (id, imported, edits = {}) => derive({ id, imported: { ...readFlighty(toCsv([SAMPLE[0]])).flights[0], ...imported }, edits });
  assert.equal(rec('a', { tail: 'B16740' }).tail, 'B-16740');
  assert.equal(rec('a', { tail: 'B16740' }, { tail: 'BHLA' }).tail, 'B-HLA');
  assert.deepEqual(pruneEdits({ tail: 'B16740' }, { tail: 'B-16740', seat: '1A' }), { seat: '1A' });
});

test('the offline file list matches docs/', () => {
  execFileSync(process.execPath, [fileURLToPath(new URL('../scripts/stamp-sw.mjs', import.meta.url)), '--check'], { stdio: 'pipe' });
});
