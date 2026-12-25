// The shape of a flight, and everything worked out from its raw fields.
import { airport, airline, registration } from './ref.js';
import { distanceKm } from './geo.js';
import { wallToUtc, minutesBetween, today } from './time.js';

export const TIME_FIELDS = ['gateOutSched', 'gateOutActual', 'takeoffSched', 'takeoffActual', 'landingSched', 'landingActual', 'gateInSched', 'gateInActual'];
export const FIELDS = ['date', 'airline', 'number', 'from', 'to', 'divertedTo', 'canceled', ...TIME_FIELDS,
  'depTerminal', 'depGate', 'arrTerminal', 'arrGate', 'aircraft', 'tail', 'seat', 'seatType', 'cabin', 'reason', 'pnr', 'notes'];

export const ON_TIME_MIN = 15;
const MAX_FLIGHT_MIN = 24 * 60;
const MAX_DELAY_MIN = 72 * 60;

/** Flighty writes some choices as PREMIUM_ECONOMY and tail numbers as B16740; these read as they should. */
export function readable(f) {
  const out = { ...f };
  for (const k of ['seatType', 'cabin', 'reason']) if (/^[A-Z][A-Z_ ]+$/.test(out[k] ?? '')) out[k] = out[k].toLowerCase().replaceAll('_', ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase());
  if (out.tail) out.tail = registration(out.tail);
  return out;
}

/** Imported values with the owner's own edits on top. */
export const merged = (rec) => readable({ ...rec.imported, ...rec.edits });

export const naturalKey = (f) => [f.date, f.airline, f.number, f.from, f.to].map((v) => v ?? '').join('|');

const pair = (f, a, b) => [f[`${a}Actual`], f[`${b}Actual`], f[`${a}Sched`], f[`${b}Sched`]];

export function derive(rec, now = Date.now()) {
  const f = merged(rec);
  const from = airport(f.from);
  const planned = airport(f.to);
  const landed = f.divertedTo ? airport(f.divertedTo) : planned;
  const line = airline(f.airline, f.date, f.number);
  const issues = [];

  // Scheduled arrivals are on the planned airport's clock, actual ones on the clock where it landed.
  const utc = {};
  for (const k of TIME_FIELDS) {
    const at = /^(gateOut|takeoff)/.test(k) ? from : k.endsWith('Actual') ? landed : planned;
    utc[k] = f[k] ? wallToUtc(f[k], at?.tz) : null;
  }

  // Gate to gate if both ends are known, else runway to runway. Actual before scheduled.
  let duration = null;
  let durationBasis = null;
  let badTimes = false;
  for (const [a, b, basis] of [
    ['gateOutActual', 'gateInActual', 'Actual, gate to gate'],
    ['gateOutSched', 'gateInSched', 'Scheduled, gate to gate'],
    ['takeoffActual', 'landingActual', 'Actual, runway to runway'],
    ['takeoffSched', 'landingSched', 'Scheduled, runway to runway'],
  ]) {
    if (f.divertedTo && b.endsWith('Sched')) continue;
    const m = minutesBetween(utc[a], utc[b]);
    if (m === null) continue;
    if (m <= 0 || m > MAX_FLIGHT_MIN) {
      issues.push('Check times: arrival doesn’t fit the departure.');
      badTimes = true;
    } else {
      duration = m;
      durationBasis = basis;
    }
    break;
  }

  const delay = (...stages) => {
    for (const s of stages) {
      const m = minutesBetween(utc[`${s}Sched`], utc[`${s}Actual`]);
      if (m === null) continue;
      if (Math.abs(m) <= MAX_DELAY_MIN) return m;
      issues.push('Check times: actual and scheduled are days apart.');
      return null;
    }
    return null;
  };
  const depDelay = f.canceled || badTimes ? null : delay('gateOut', 'takeoff');
  const arrDelay = f.canceled || badTimes || f.divertedTo ? null : delay('gateIn', 'landing');

  if (!from) issues.push(`Airport ${f.from || '?'} isn’t in the airport list.`);
  if (!planned) issues.push(`Airport ${f.to || '?'} isn’t in the airport list.`);
  if (f.divertedTo && !landed) issues.push(`Airport ${f.divertedTo} isn’t in the airport list.`);

  const depWall = f.gateOutActual ?? f.gateOutSched ?? f.takeoffActual ?? f.takeoffSched ?? null;
  const arrWall = f.gateInActual ?? f.gateInSched ?? f.landingActual ?? f.landingSched ?? null;
  const depUtc = utc.gateOutActual ?? utc.gateOutSched ?? utc.takeoffActual ?? utc.takeoffSched;
  const future = depUtc != null ? depUtc > now : f.date > today(new Date(now));

  return {
    ...f,
    id: rec.id,
    manual: !rec.imported,
    edited: !!rec.imported && Object.keys(rec.edits).length > 0,
    trip: rec.trip ?? null,
    line,
    code: flightCode(line, f.number),
    fromAp: from,
    toAp: planned,
    landedAp: landed,
    landed: f.divertedTo || f.to,
    km: from && landed ? distanceKm(from, landed) : null,
    duration: f.canceled ? null : duration,
    durationBasis,
    depDelay,
    arrDelay,
    depWall,
    arrWall,
    utc,
    depUtc: depUtc ?? null,
    sort: depUtc ?? Date.parse(`${f.date}T12:00Z`),
    status: f.canceled ? 'canceled' : future ? 'upcoming' : 'flown',
    issues: [...new Set(issues)],
  };
}

export function flightCode(line, number) {
  if (!number) return line?.iata || line?.icao || '';
  return /^\d/.test(number) && line ? `${line.iata || line.icao} ${number}` : number;
}
