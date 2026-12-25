// Everything the app remembers, in IndexedDB on this device.
// A flight record is { id, imported, edits, deleted, trip }:
//   imported  what the last Flighty file said (null for flights added by hand)
//   edits     the owner's own changes, by field; these win
//   deleted   hidden, and kept so that the next import doesn't bring it back
//   trip      'start' or 'join' where the owner split or joined trips here, else missing
import { FIELDS } from './flight.js';
import { pruneEdits } from './import.js';

const DB = 'flight-log';
const BACKUP_FORMAT = 'flight-log-backup';
let db;

const request = (r) => new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
const finished = (tx) => new Promise((ok, fail) => {
  tx.oncomplete = () => ok();
  tx.onabort = tx.onerror = () => fail(tx.error ?? new Error('Saving was interrupted.'));
});

async function open() {
  if (db) return db;
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('flights', { keyPath: 'id' });
    r.result.createObjectStore('meta');
  };
  db = await request(r);
  // iOS can drop the connection of a suspended app; open a new one next time.
  db.onclose = () => { db = null; };
  db.onversionchange = () => { db.close(); db = null; };
  return db;
}

async function write(fn) {
  let d = await open();
  let tx;
  try { tx = d.transaction(['flights', 'meta'], 'readwrite'); } catch (e) {
    if (e.name !== 'InvalidStateError') throw e;
    db = null;
    d = await open();
    tx = d.transaction(['flights', 'meta'], 'readwrite');
  }
  const done = finished(tx);
  fn(tx.objectStore('flights'), tx.objectStore('meta'));
  await done;
}

export async function load() {
  const d = await open();
  const tx = d.transaction(['flights', 'meta']);
  const meta = tx.objectStore('meta');
  const [records, units, changedAt, backupAt, home] = await Promise.all([
    request(tx.objectStore('flights').getAll()),
    ...['units', 'changedAt', 'backupAt', 'home'].map((k) => request(meta.get(k))),
  ]);
  return { records, units: units ?? 'km', changedAt: changedAt ?? null, backupAt: backupAt ?? null, home: home ?? null };
}

/** All or nothing: every record is saved in one transaction. */
export const saveRecords = (list, at = Date.now()) => write((flights, meta) => {
  for (const r of list) flights.put(r);
  if (list.length) meta.put(at, 'changedAt');
});
export const saveMeta = (key, value) => write((_, meta) => meta.put(value, key));

export const replaceAll = (records, { units, home = null }, at = Date.now()) => write((flights, meta) => {
  flights.clear();
  for (const r of records) flights.put(r);
  meta.put(units, 'units');
  meta.put(home, 'home');
  meta.put(at, 'changedAt');
  if (records.length) meta.put(at, 'backupAt'); else meta.delete('backupAt');
});

export const makeBackup = (records, { units, home = null }, now = new Date()) => JSON.stringify({ format: BACKUP_FORMAT, version: 1, savedAt: now.toISOString(), units, home, flights: records });

const KNOWN = new Set([...FIELDS, 'flightyId']);
function cleanFields(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('bad fields');
  const out = {};
  for (const [k, v] of Object.entries(o)) {
    if (!KNOWN.has(k)) continue;
    if (v !== null && typeof v !== 'string' && typeof v !== 'boolean') throw new Error('bad value');
    out[k] = v;
  }
  return out;
}

/** Check a backup fully before anything is replaced. */
export function readBackup(text) {
  let b;
  try { b = JSON.parse(text); } catch { throw new Error('This file isn’t a Flight log backup.'); }
  if (b?.format !== BACKUP_FORMAT || !Array.isArray(b.flights)) throw new Error('This file isn’t a Flight log backup.');
  if (b.version !== 1) throw new Error('This backup was made by a newer version. Update the app, then try again.');
  const ids = new Set();
  const records = b.flights.map((r, i) => {
    try {
      if (typeof r.id !== 'string' || !r.id || ids.has(r.id)) throw new Error('bad id');
      ids.add(r.id);
      const imported = r.imported ? cleanFields(r.imported) : null;
      const edits = pruneEdits(imported, cleanFields(r.edits ?? {}));
      const f = { ...imported, ...edits };
      if (![f.from, f.to, f.date].every((v) => typeof v === 'string' && v)) throw new Error('incomplete');
      return { id: r.id, imported, edits, deleted: r.deleted === true, ...(['start', 'join'].includes(r.trip) ? { trip: r.trip } : {}) };
    } catch { throw new Error(`Flight ${i + 1} in this backup is damaged. Nothing was restored.`); }
  });
  return { records, units: b.units === 'mi' ? 'mi' : 'km', home: /^[A-Z0-9]{3}$/.test(b.home) ? b.home : null, savedAt: typeof b.savedAt === 'string' ? b.savedAt : null };
}
