// The four events of a flight and the stretches between them, scheduled against actual.
import { minutesBetween, offsetMinutes } from './time.js';

const DAY = 24 * 60;

export function timetable(f) {
  const u = f.utc;
  const doubtful = f.issues.some((i) => i.startsWith('Check'));
  // After a diversion the schedule is for another airport, so arrival times can't be compared.
  const compare = (arrival, a, b) => (a == null || b == null || doubtful || f.canceled || (arrival && f.divertedTo) ? null : b - a);
  const event = (label, k, arrival) => {
    const change = minutesBetween(u[`${k}Sched`], u[`${k}Actual`]);
    return { label, sched: f[`${k}Sched`] ?? null, actual: f[`${k}Actual`] ?? null, change: Math.abs(change) > 3 * DAY ? null : compare(arrival, 0, change) };
  };
  const gap = (a, b) => { const m = minutesBetween(u[a], u[b]); return m == null || m < 0 || m > DAY ? null : m; };
  const span = (label, a, b, arrival) => {
    const sched = f.divertedTo && arrival ? null : gap(`${a}Sched`, `${b}Sched`);
    const actual = gap(`${a}Actual`, `${b}Actual`);
    return { label, sched, actual, change: compare(arrival, sched, actual), span: true };
  };
  const taxiOut = span('Taxi out', 'gateOut', 'takeoff', false);
  const air = span('Airborne', 'takeoff', 'landing', true);
  const taxiIn = span('Taxi in', 'landing', 'gateIn', true);
  const known = (r) => r.sched != null || r.actual != null;
  return {
    departure: [event('Gate out', 'gateOut', false), taxiOut, event('Take off', 'takeoff', false), { ...air, key: true }].filter(known),
    arrival: [event('Landing', 'landing', true), taxiIn, event('Gate in', 'gateIn', true)].filter(known),
    block: span('Gate to gate', 'gateOut', 'gateIn', true),
    taxiOut, air, taxiIn,
  };
}

/** Minutes ahead of UTC at each end, on the clocks in use at the time of the flight. */
export function clocks(f) {
  const noon = Date.parse(`${f.date}T12:00Z`);
  const first = (...ks) => ks.map((k) => f.utc[k]).find((x) => x != null);
  const dep = first('gateOutActual', 'gateOutSched', 'takeoffActual', 'takeoffSched') ?? noon;
  const arr = first('gateInActual', 'gateInSched', 'landingActual', 'landingSched') ?? dep;
  const at = (ap, ms) => (ap?.tz ? offsetMinutes(ms, ap.tz) : null);
  const [from, to] = [at(f.fromAp, dep), at(f.landedAp, dep)];
  return { departure: from, arrival: at(f.landedAp, arr), difference: from == null || to == null ? null : to - from };
}

export const utcLabel = (min) => `UTC${min < 0 ? '−' : '+'}${String(Math.floor(Math.abs(min) / 60)).padStart(2, '0')}:${String(Math.abs(min) % 60).padStart(2, '0')}`;
