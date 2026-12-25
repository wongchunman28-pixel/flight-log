// Every number on the Overview and Stats pages. Canceled and upcoming flights never count.
import { ON_TIME_MIN } from './flight.js';
import { readSeat } from './seat.js';

export const flown = (flights, year = null) => flights.filter((f) => f.status === 'flown' && (!year || f.date.startsWith(year)));
export const years = (flights) => [...new Set(flown(flights).map((f) => f.date.slice(0, 4)))].sort().reverse();

const sum = (list, get) => list.reduce((t, x) => t + (get(x) ?? 0), 0);

/** Group by a key and rank by count. `get` may return several keys for one flight. */
export function rank(list, get, label = (k) => k) {
  const m = new Map();
  for (const f of list) {
    for (const k of new Set([get(f)].flat())) {
      if (!k) continue;
      const e = m.get(k) ?? { key: k, label: label(k), count: 0, km: 0, minutes: 0 };
      e.count++;
      e.km += f.km ?? 0;
      e.minutes += f.duration ?? 0;
      m.set(k, e);
    }
  }
  return [...m.values()].sort((a, b) => b.count - a.count || b.km - a.km || (a.key < b.key ? -1 : 1));
}

/** Both directions of a route count as one. */
export const routeOf = (a, b) => [a, b].sort().join('–');
export const routeKey = (f) => routeOf(f.from, f.landed);

export function totals(list) {
  const airports = new Set();
  const countries = new Set();
  for (const f of list) {
    for (const [code, ap] of [[f.from, f.fromAp], [f.landed, f.landedAp]]) {
      airports.add(code);
      if (ap?.country) countries.add(ap.country);
    }
  }
  return {
    flights: list.length,
    km: sum(list, (f) => f.km),
    minutes: sum(list, (f) => f.duration),
    noDistance: list.filter((f) => f.km == null).length,
    noDuration: list.filter((f) => f.duration == null).length,
    airports: airports.size,
    countries: [...countries],
    airlines: new Set(list.map((f) => f.airline).filter(Boolean)).size,
  };
}

/** One entry per year (gaps filled), or per month when a year is chosen. */
export function trend(list, year = null) {
  const blank = (key, label) => ({ key, label, count: 0, km: 0, minutes: 0 });
  let slots;
  if (year) {
    slots = Array.from({ length: 12 }, (_, i) => blank(`${year}-${String(i + 1).padStart(2, '0')}`, new Date(Date.UTC(2000, i, 1)).toLocaleString('en', { month: 'short', timeZone: 'UTC' })));
  } else {
    const ys = list.map((f) => +f.date.slice(0, 4));
    if (!ys.length) return [];
    const lo = Math.min(...ys);
    slots = Array.from({ length: Math.max(...ys) - lo + 1 }, (_, i) => blank(String(lo + i), String(lo + i)));
  }
  const at = new Map(slots.map((s) => [s.key, s]));
  for (const f of list) {
    const s = at.get(f.date.slice(0, year ? 7 : 4));
    s.count++;
    s.km += f.km ?? 0;
    s.minutes += f.duration ?? 0;
  }
  return slots;
}

/** Flights in each month of each year, newest year first, gaps filled. */
export function months(list) {
  if (!list.length) return [];
  const ys = list.map((f) => +f.date.slice(0, 4));
  const [lo, hi] = [Math.min(...ys), Math.max(...ys)];
  const rows = Array.from({ length: hi - lo + 1 }, (_, i) => ({ year: String(hi - i), cells: Array(12).fill(0) }));
  for (const f of list) rows[hi - f.date.slice(0, 4)].cells[f.date.slice(5, 7) - 1]++;
  return rows;
}

const BANDS = [
  ['Over 15 min early', -Infinity, -ON_TIME_MIN - 1],
  ['Within 15 min', -ON_TIME_MIN, ON_TIME_MIN],
  ['16–30 min late', ON_TIME_MIN + 1, 30],
  ['31–60 min late', 31, 60],
  ['1–2 h late', 61, 120],
  ['Over 2 h late', 121, Infinity],
];

export function punctuality(list) {
  const known = list.filter((f) => f.arrDelay != null);
  const onTime = (fs) => fs.filter((f) => f.arrDelay <= ON_TIME_MIN).length;
  const late = known.filter((f) => f.arrDelay > ON_TIME_MIN);
  const lines = new Map();
  for (const f of known) if (f.airline) lines.set(f.airline, [...(lines.get(f.airline) ?? []), f]);
  return {
    n: known.length,
    onTime: onTime(known),
    late: late.length,
    average: known.length ? sum(known, (f) => f.arrDelay) / known.length : null,
    averageLate: late.length ? sum(late, (f) => f.arrDelay) / late.length : null,
    worst: [...late].sort((a, b) => b.arrDelay - a.arrDelay).slice(0, 3),
    bands: BANDS.map(([label, lo, hi]) => ({ label, count: known.filter((f) => f.arrDelay >= lo && f.arrDelay <= hi).length })),
    airlines: [...lines].map(([key, fs]) => ({ key, name: fs[0].line.name, n: fs.length, onTime: onTime(fs), average: sum(fs, (f) => f.arrDelay) / fs.length }))
      .sort((a, b) => b.n - a.n || b.onTime / b.n - a.onTime / a.n),
  };
}

/** Shares of a field, with the flights that don't say left out and counted. */
export function split(list, field) {
  const parts = rank(list, (f) => f[field]);
  const n = parts.reduce((t, p) => t + p.count, 0);
  return { parts, n, unknown: list.length - n };
}

export const SIDES = ['left', 'centre', 'right'];

/** Seats by side and by block of ten rows, front to back. Flights that can't be placed are counted, not guessed. */
export function seating(list) {
  const seats = list.map((f) => readSeat(f.seat, f.aircraft, f.seatType));
  const placed = seats.filter((x) => x?.side);
  const block = (x) => Math.min(5, Math.floor(x.row / 10));
  const last = Math.max(-1, ...placed.map(block));
  const rows = Array.from({ length: last + 1 }, (_, i) => ({
    label: i === 0 ? '1–9' : i === 5 ? '50+' : `${i * 10}–${i * 10 + 9}`,
    cells: SIDES.map((side) => placed.filter((x) => block(x) === i && x.side === side).length),
  }));
  const count = (keys) => {
    const m = new Map();
    for (const k of keys) m.set(k, (m.get(k) ?? 0) + 1);
    const most = Math.max(0, ...m.values());
    return { keys: [...m].filter(([, n]) => n === most).map(([k]) => k).sort(), count: most };
  };
  const read = seats.filter(Boolean);
  return {
    n: placed.length, rows,
    noSeat: list.length - read.length,
    noSide: read.length - placed.length,
    side: count(placed.map((x) => x.side)),
    letter: count(read.map((x) => x.letter)),
    front: read.length ? Math.min(...read.map((x) => x.row)) : null,
    back: read.length ? Math.max(...read.map((x) => x.row)) : null,
  };
}

/** Flights with the same airline, airports, route and aircraft: up to this one, and in all. */
export function history(flights, f) {
  const list = flown(flights);
  const row = (label, same, filter) => {
    const hits = label ? list.filter(same) : [];
    return { label, then: hits.filter((x) => x.sort <= f.sort).length, all: hits.length, filter };
  };
  const visits = (code) => row(code, (x) => x.from === code || x.landed === code, { airport: code });
  return [
    row(f.airline && f.line.name, (x) => x.airline === f.airline, { airline: f.airline }),
    visits(f.from), visits(f.landed),
    row(`${f.from} to ${f.landed}`, (x) => x.from === f.from && x.landed === f.landed, { q: `${f.from}-${f.landed}` }),
    row(f.aircraft, (x) => x.aircraft === f.aircraft, { q: f.aircraft }),
    row(f.tail, (x) => x.tail === f.tail, { q: f.tail }),
  ].filter((r) => r.all);
}

/** Everything on the page for one airport. */
export function visits(flights, code) {
  const all = flown(flights);
  const list = all.filter((f) => f.from === code || f.landed === code).sort((a, b) => b.sort - a.sort);
  const [out, back] = [list.filter((f) => f.from === code), list.filter((f) => f.landed === code)];
  const counts = rank(all, (f) => [f.from, f.landed]);
  // The terminal and gate of a diverted flight are at the airport it never reached.
  const stands = (dep, arr) => rank(list, (f) => [f.from === code && f[dep], f.landed === code && !f.divertedTo && f[arr]]);
  const punctual = (fs, delay) => { const known = fs.filter((f) => f[delay] != null); return { n: known.length, onTime: known.filter((f) => f[delay] <= ON_TIME_MIN).length }; };
  return {
    list, departures: out.length, arrivals: back.length,
    place: 1 + counts.filter((r) => r.count > list.length).length, of: counts.length,
    others: rank(list, (f) => (f.from === code ? f.landed : f.from)).filter((r) => r.key !== code),
    airlines: rank(list, (f) => f.airline),
    terminals: stands('depTerminal', 'arrTerminal'), gates: stands('depGate', 'arrGate'),
    leaving: punctual(out, 'depDelay'), landing: punctual(back, 'arrDelay'),
  };
}

/** Flown on this day of the year in earlier years, newest first. `now` is YYYY-MM-DD. */
export const onThisDay = (flights, now) => flown(flights).filter((f) => f.date.slice(4) === now.slice(4) && f.date < now);

/** Everything on the page for one year. */
export function review(flights, year) {
  const list = flown(flights, year);
  const last = flown(flights, String(year - 1));
  const p = punctuality(list);
  const stamps = new Map();
  const seen = new Set();
  const airports = new Set();
  const byTime = flown(flights).sort((a, b) => a.sort - b.sort);
  const earlier = byTime.filter((f) => f.date < year);
  for (const f of earlier) for (const [code, ap] of [[f.from, f.fromAp], [f.landed, f.landedAp]]) { airports.add(code); if (ap?.country) seen.add(ap.country); }
  const added = new Set();
  for (const f of byTime.filter((x) => x.date.startsWith(year))) {
    for (const code of [f.from, f.landed]) if (!airports.has(code)) added.add(code);
    const country = f.landedAp?.country;
    if (country) {
      const s = stamps.get(country) ?? { country, code: f.landed, date: (f.arrWall ?? f.date).slice(0, 10), count: 0, first: earlier.length > 0 && !seen.has(country) };
      s.count++;
      stamps.set(country, s);
    }
    // Setting out from somewhere means you'd been there already.
    if (f.fromAp?.country && !stamps.has(f.fromAp.country)) seen.add(f.fromAp.country);
  }
  const known = list.filter((f) => f.arrDelay != null);
  return {
    list, t: totals(list), before: last.length ? totals(last) : null,
    records: records(list), punctuality: p, stamps: [...stamps.values()],
    // In the first year on record every airport would be new, which says nothing.
    newAirports: earlier.length ? [...added] : null,
    delays: { n: p.n, onTime: p.onTime, late: p.late, lost: sum(known, (f) => (f.arrDelay > ON_TIME_MIN ? f.arrDelay : 0)), saved: sum(known, (f) => Math.max(0, -f.arrDelay)) },
  };
}

export function records(list) {
  const far = list.filter((f) => f.km > 0).sort((a, b) => b.km - a.km);
  const long = list.filter((f) => f.duration).sort((a, b) => b.duration - a.duration);
  const tail = rank(list, (f) => f.tail)[0];
  return {
    longest: far[0] ?? null,
    shortest: far.at(-1) ?? null,
    longestTime: long[0] ?? null,
    first: [...list].sort((a, b) => a.sort - b.sort)[0] ?? null,
    tail: tail?.count > 1 ? { ...tail, aircraft: list.find((f) => f.tail === tail.key && f.aircraft)?.aircraft ?? '' } : null,
  };
}
