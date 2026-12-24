// Milestones: which flight took each running total past a mark, and what comes next.
import { EARTH_KM, MOON_KM, KM_PER_MI } from './geo.js';
import { num, plural } from './format.js';

const laps = (n) => (n === 1 ? 'Once around the Earth' : n === 2 ? 'Twice around the Earth' : `${num(n)} times around the Earth`);

/** Distance marks up to at least one past `km`, in order. Round figures are in the owner's unit. */
export function distanceMarks(km, units) {
  const marks = [];
  const unit = units === 'mi' ? KM_PER_MI : 1;
  for (const n of [1e4, 1e5, 5e5, 1e6, 2e6, 5e6]) marks.push({ at: n * unit, label: `${num(n)} ${units}` });
  const top = Math.max(km, MOON_KM) + 6 * EARTH_KM;
  for (let n = 1; n * EARTH_KM <= top; n += n < 10 ? 1 : 5) marks.push({ at: n * EARTH_KM, label: laps(n) });
  marks.push({ at: MOON_KM / 2, label: 'Halfway to the Moon' }, { at: MOON_KM, label: 'As far as the Moon' }, { at: 2 * MOON_KM, label: 'To the Moon and back' });
  return marks.sort((a, b) => a.at - b.at);
}

const steps = (list, label) => list.map((at) => ({ at, label: label(at) }));

/** `list` is flown flights in any order. Returns { km, reached: [{ kind, at, label, f }] newest first, next: [...] }. */
export function milestones(list, units) {
  const order = [...list].sort((a, b) => a.sort - b.sort);
  const total = order.reduce((t, f) => t + (f.km ?? 0), 0);
  const seen = { countries: new Set(), airports: new Set() };
  const run = { flights: 0, km: 0, hours: 0, countries: 0, airports: 0 };
  const series = {
    km: distanceMarks(total, units),
    flights: steps([1, 10, 25, 50, 100, 250, 500, 1000, 2000], (n) => (n === 1 ? 'First flight' : plural(n, 'flight'))),
    hours: steps([24, 100, 250, 500, 1000, 2500, 5000], (n) => `${num(n)} hours on board`),
    countries: steps([5, 10, 20, 30, 50, 75, 100], (n) => `${n} countries and regions`),
    airports: steps([10, 25, 50, 100, 200], (n) => `${n} airports`),
  };
  const at = Object.fromEntries(Object.keys(series).map((k) => [k, 0]));
  const reached = [];
  for (const f of order) {
    run.flights++;
    run.km += f.km ?? 0;
    run.hours += (f.duration ?? 0) / 60;
    for (const [code, ap] of [[f.from, f.fromAp], [f.landed, f.landedAp]]) {
      seen.airports.add(code);
      if (ap?.country) seen.countries.add(ap.country);
    }
    run.airports = seen.airports.size;
    run.countries = seen.countries.size;
    for (const [kind, marks] of Object.entries(series)) {
      // The tiny allowance keeps a sum like 0.1 + 0.2 from missing its mark.
      while (at[kind] < marks.length && run[kind] + 1e-6 >= marks[at[kind]].at) reached.push({ kind, ...marks[at[kind]++], f });
    }
  }
  const next = Object.entries(series).filter(([k, marks]) => at[k] < marks.length)
    .map(([kind, marks]) => ({ kind, ...marks[at[kind]], have: run[kind], left: marks[at[kind]].at - run[kind] }));
  return { km: run.km, reached: reached.reverse(), next, marks: series.km };
}

/** Where a distance is on trips to the Moon and back: which leg (0 is the first way out) and how far along it. */
export function moonTrip(km) {
  const leg = Math.floor(km / MOON_KM);
  return { leg, along: km / MOON_KM - leg, back: leg % 2 === 1 };
}
