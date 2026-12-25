import { KM_PER_MI } from './geo.js';

const int = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });
export const num = (n) => int.format(n);
export const plural = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
const places = new Intl.PluralRules('en', { type: 'ordinal' });
export const ordinal = (n) => `${num(n)}${{ one: 'st', two: 'nd', few: 'rd', other: 'th' }[places.select(n)]}`;
export const inUnits = (km, units) => (units === 'mi' ? km / KM_PER_MI : km);
export const distance = (km, units) => `${num(inUnits(km, units))} ${units}`;
export const compact = (n) => (n >= 10000 ? `${+(n / 1000).toFixed(1)}K` : num(n));

export function duration(min) {
  const m = Math.round(Math.abs(min));
  const hrs = Math.floor(m / 60);
  return hrs ? `${num(hrs)} h ${m % 60} min` : `${m} min`;
}
export function delayText(min) {
  const m = Math.round(min);
  if (m === 0) return 'On schedule';
  return `${duration(m)} ${m > 0 ? 'late' : 'early'}`;
}

/** Tight form for tables: 2h 31m. */
export function hm(min) {
  const m = Math.round(Math.abs(min));
  return m >= 60 ? `${num(Math.floor(m / 60))}h ${m % 60}m` : `${m}m`;
}
export const change = (min) => (min === 0 ? 'On time' : `${hm(min)} ${min > 0 ? 'late' : 'early'}`);
/** Colour of a delay. The words beside it always say the same. */
export const level = (min) => (min <= 0 ? 'good' : min <= 15 ? 'warn' : 'bad');

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const day = (opts) => { const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...opts }); return (d) => f.format(Date.parse(`${d}T00:00Z`)); };
export const shortDate = day({ day: 'numeric', month: 'short', year: 'numeric' });
export const dayMonth = day({ day: 'numeric', month: 'short' });
export const monthYear = day({ month: 'long', year: 'numeric' });
export const weekday = day({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
/** From one day to another, saying no more than it has to: 2–6 May 2023, 28 Apr – 6 May 2023. */
export function dates(a, b) {
  if (a >= b) return shortDate(a);
  if (a.slice(0, 7) === b.slice(0, 7)) return `${+a.slice(8)}–${shortDate(b)}`;
  return `${a.slice(0, 4) === b.slice(0, 4) ? dayMonth(a) : shortDate(a)} – ${shortDate(b)}`;
}
export const clock = (wall) => wall.slice(11, 16);
export const stamp = (ms) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(ms);
