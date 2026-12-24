import { KM_PER_MI } from './geo.js';

const int = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });
export const num = (n) => int.format(n);
export const plural = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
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
export const weekday = day({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
export const clock = (wall) => wall.slice(11, 16);
export const stamp = (ms) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(ms);

const MAKERS = /^(Airbus|Boeing|Embraer|Bombardier|ATR|De Havilland(?: Canada)?|McDonnell Douglas|COMAC|Sukhoi|Fokker|Saab|British Aerospace|Cessna|Mitsubishi)\s+(.+)$/i;
/** "Boeing 787-9" as its maker and type. The type alone when the maker isn't one of these. */
export function aircraft(name) {
  const [, maker = '', type = name || ''] = MAKERS.exec(name ?? '') ?? [];
  return { maker, type };
}
