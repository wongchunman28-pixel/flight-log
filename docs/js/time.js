// Times in a Flighty export are wall-clock times at the airport, with no zone.
// A "wall" string here is always "YYYY-MM-DDTHH:MM".

const WALL = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/;
const MIN = 60000;
const pad = (n) => String(n).padStart(2, '0');

const formatters = new Map();
function formatter(tz) {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
    formatters.set(tz, f);
  }
  return f;
}

function offsetAt(ms, tz) {
  const p = {};
  for (const { type, value } of formatter(tz).formatToParts(ms)) p[type] = +value;
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}

/** Minutes ahead of UTC in a zone at an instant. */
export const offsetMinutes = (ms, tz) => Math.round(offsetAt(ms, tz) / MIN);

function wallAsUtc(wall) {
  const m = WALL.exec(wall ?? '');
  if (!m) return NaN;
  const [y, mo, d, h, mi] = m.slice(1, 6).map(Number);
  const t = Date.UTC(y, mo - 1, d, h, mi);
  const back = new Date(t);
  // Reject things like 2024-02-31 or 25:00, which Date would roll over.
  if (back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d || back.getUTCHours() !== h || mi > 59) return NaN;
  return t;
}

/** UTC milliseconds of a wall-clock time in a zone, or null. */
export function wallToUtc(wall, tz) {
  const guess = wallAsUtc(wall);
  if (Number.isNaN(guess) || !tz) return null;
  // Two passes settle everything but the hour skipped or repeated at a DST change,
  // where either reading is defensible.
  let utc = guess - offsetAt(guess, tz);
  utc = guess - offsetAt(utc, tz);
  return utc;
}

export function utcToWall(ms, tz) {
  const d = new Date(ms + offsetAt(ms, tz));
  return d.toISOString().slice(0, 16);
}

/** Tidy one time cell. Returns a wall string, or null if it can't be read. */
export function normalizeWall(value, tz) {
  const m = WALL.exec(value.trim());
  if (!m || Number.isNaN(wallAsUtc(value.trim()))) return null;
  const wall = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`;
  if (!m[6]) return wall;
  // A zone was given after all: turn it into the airport's own clock.
  const sign = m[6][0] === '-' ? -1 : 1;
  const digits = m[6].replace(/\D/g, '');
  const off = m[6] === 'Z' ? 0 : sign * (+digits.slice(0, 2) * 60 + +digits.slice(2)) * MIN;
  return tz ? utcToWall(wallAsUtc(wall) - off, tz) : null;
}

export function normalizeDate(value) {
  const s = value.trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(wallAsUtc(`${s}T00:00`)) ? s : null;
}

export const minutesBetween = (a, b) => (a == null || b == null ? null : Math.round((b - a) / MIN));

/** Whole days, hours and minutes in a stretch of time. The last minute counts as one. */
export function countdown(ms) {
  const m = Math.max(1, Math.floor(ms / MIN));
  return { days: Math.floor(m / 1440), hours: Math.floor((m % 1440) / 60), minutes: m % 60 };
}

/** Whole calendar days from one wall time's date to another's. */
export const dayShift = (fromWall, toWall) => Math.round((wallAsUtc(`${toWall.slice(0, 10)}T00:00`) - wallAsUtc(`${fromWall.slice(0, 10)}T00:00`)) / 86400000);

/** Today's date on this device. */
export function today(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
