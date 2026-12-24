// Turning a Flighty CSV into flights, and working out what an import would change.
import { parseCsv } from './csv.js';
import { airport, airline } from './ref.js';
import { normalizeWall, normalizeDate } from './time.js';
import { TIME_FIELDS, naturalKey, merged, readable } from './flight.js';

const COLUMNS = {
  'Date': 'date',
  'Airline': 'airline',
  'Flight': 'number',
  'From': 'from',
  'To': 'to',
  'Dep Terminal': 'depTerminal',
  'Dep Gate': 'depGate',
  'Arr Terminal': 'arrTerminal',
  'Arr Gate': 'arrGate',
  'Canceled': 'canceled',
  'Diverted To': 'divertedTo',
  'Gate Departure (Scheduled)': 'gateOutSched',
  'Gate Departure (Actual)': 'gateOutActual',
  'Take off (Scheduled)': 'takeoffSched',
  'Take off (Actual)': 'takeoffActual',
  'Landing (Scheduled)': 'landingSched',
  'Landing (Actual)': 'landingActual',
  'Gate Arrival (Scheduled)': 'gateInSched',
  'Gate Arrival (Actual)': 'gateInActual',
  'Aircraft Type Name': 'aircraft',
  'Tail Number': 'tail',
  'PNR': 'pnr',
  'Seat': 'seat',
  'Seat Type': 'seatType',
  'Cabin Class': 'cabin',
  'Flight Reason': 'reason',
  'Notes': 'notes',
  'Flight Flighty ID': 'flightyId',
};
// Flighty's own ids for the airline, airports and aircraft. Nothing here needs them.
const IGNORED = /flighty id$/i;
const norm = (h) => h.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const BY_NORM = new Map(Object.entries(COLUMNS).map(([h, f]) => [norm(h), f]));
BY_NORM.set('cancelled', 'canceled');
BY_NORM.set('takeoff scheduled', 'takeoffSched');
BY_NORM.set('takeoff actual', 'takeoffActual');

const UPPER = new Set(['airline', 'from', 'to', 'divertedTo', 'tail', 'pnr', 'seat']);

/** Throws with a readable message if the file as a whole can't be used. */
export function readFlighty(text) {
  const rows = parseCsv(text);
  if (!rows.length) throw new Error('This file is empty.');
  const header = rows[0];
  const map = header.map((h) => BY_NORM.get(norm(h)) ?? null);
  const has = (f) => map.includes(f);
  if (!has('from') || !has('to')) throw new Error('This doesn’t look like a Flighty export: it has no “From” and “To” columns.');
  if (!has('date') && !TIME_FIELDS.some(has)) throw new Error('This file has no date or time columns, so its flights can’t be placed.');

  const result = {
    flights: [],
    skipped: [], // { row, why }
    warnings: [], // { row, why }
    unknownColumns: header.filter((h, i) => !map[i] && h.trim() && !IGNORED.test(h.trim())),
    missingColumns: Object.entries(COLUMNS).filter(([, f]) => !has(f)).map(([h]) => h),
  };
  const seenIds = new Set();
  const seenKeys = new Set();

  rows.slice(1).forEach((cells, i) => {
    const row = i + 2; // as a spreadsheet numbers it
    const f = {};
    map.forEach((field, c) => {
      let v = (cells[c] ?? '').trim();
      if (!field || !v) return;
      if (UPPER.has(field)) v = v.toUpperCase();
      f[field] ??= v;
    });
    if (!Object.keys(f).length) return;
    const skip = (why) => result.skipped.push({ row, why });
    const warn = (why) => result.warnings.push({ row, why });

    if (!f.from || !f.to) return skip('No departure or arrival airport.');
    if (/^(true|yes|y|1)$/i.test(f.canceled ?? '')) f.canceled = true; else delete f.canceled;

    for (const k of ['from', 'to', 'divertedTo']) if (f[k] && !airport(f[k])) warn(`Airport ${f[k]} isn’t in the airport list, so distance and duration can’t be worked out.`);
    if (f.airline && airline(f.airline).unknown) warn(`Airline ${f.airline} isn’t in the airline list. Its code is shown instead.`);

    for (const k of TIME_FIELDS) {
      if (!f[k]) continue;
      const at = /^(gateOut|takeoff)/.test(k) ? f.from : k.endsWith('Actual') && f.divertedTo ? f.divertedTo : f.to;
      const wall = normalizeWall(f[k], airport(at)?.tz);
      if (wall) f[k] = wall;
      else { warn(`Couldn’t read the time “${f[k].slice(0, 40)}”.`); delete f[k]; }
    }
    if (f.date) {
      const d = normalizeDate(f.date);
      if (!d) warn(`Couldn’t read the date “${f.date.slice(0, 40)}”.`);
      f.date = d ?? undefined;
    }
    f.date ??= (f.gateOutSched ?? f.takeoffSched ?? f.gateOutActual ?? f.takeoffActual)?.slice(0, 10);
    if (!f.date) return skip('No usable date.');

    const key = naturalKey(f);
    if (f.flightyId ? seenIds.has(f.flightyId) : seenKeys.has(key)) return skip('Same flight as an earlier row.');
    if (f.flightyId) seenIds.add(f.flightyId);
    seenKeys.add(key);
    result.flights.push(f);
  });
  return result;
}

const same = (a, b) => {
  const keys = new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})]);
  for (const k of keys) if ((a?.[k] ?? null) !== (b?.[k] ?? null)) return false;
  return true;
};

/** Drop edits that say the same as the imported value. */
export function pruneEdits(imported, edits) {
  if (!imported) return edits;
  const was = readable(imported);
  return Object.fromEntries(Object.entries(readable(edits)).filter(([k, v]) => (v ?? null) !== (was[k] ?? null)));
}

/**
 * Compare parsed flights with what is stored. Only the imported half of a record is
 * ever replaced, so edits stay and deleted flights stay deleted.
 */
export function planImport(flights, records, newId = () => crypto.randomUUID()) {
  const byFlighty = new Map();
  for (const r of records) if (r.imported?.flightyId) byFlighty.set(r.imported.flightyId, r);
  const claimed = new Set();
  const match = new Map();
  for (const f of flights) {
    const r = f.flightyId && byFlighty.get(f.flightyId);
    if (r) { match.set(f, r); claimed.add(r.id); }
  }
  const byKey = new Map();
  for (const r of records) {
    if (claimed.has(r.id)) continue;
    for (const k of [r.imported && naturalKey(r.imported), naturalKey(merged(r))]) if (k && !byKey.has(k)) byKey.set(k, r);
  }
  const plan = { put: [], added: 0, updated: 0, unchanged: 0, stillDeleted: 0, notInFile: 0 };
  for (const f of flights) {
    let r = match.get(f);
    if (!r) {
      const c = byKey.get(naturalKey(f));
      if (c && !claimed.has(c.id)) { r = c; claimed.add(c.id); }
    }
    if (!r) {
      plan.put.push({ id: newId(), imported: f, edits: {}, deleted: false });
      plan.added++;
    } else {
      const changed = !same(r.imported, f);
      if (changed) plan.put.push({ ...r, imported: f, edits: pruneEdits(f, r.edits) });
      if (r.deleted) plan.stillDeleted++;
      else if (changed) plan.updated++;
      else plan.unchanged++;
    }
  }
  plan.notInFile = records.filter((r) => r.imported && !r.deleted && !claimed.has(r.id)).length;
  return plan;
}
