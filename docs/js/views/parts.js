import { h, icon } from '../dom.js';
import { shortDate, clock, hm, delayText } from '../format.js';
import { shortType } from '../aircraft.js';
import { dayShift } from '../time.js';
import { ON_TIME_MIN } from '../flight.js';

/** Clock time, with the days since the flight's date if it isn't the same day. */
export function wallTime(f, wall) {
  if (!wall) return '';
  const d = dayShift(f.date, wall);
  return [clock(wall), d ? h('sup', { 'aria-label': `${d > 0 ? 'plus' : 'minus'} ${Math.abs(d)} day` }, `${d > 0 ? '+' : '−'}${Math.abs(d)}`) : null];
}

export function status(f) {
  if (f.status === 'canceled') return ['bad', 'Canceled'];
  if (f.divertedTo) return ['bad', `Diverted to ${f.divertedTo}`];
  if (f.issues.some((i) => i.startsWith('Check'))) return ['bad', 'Check times'];
  if (f.status === 'upcoming') return ['', 'Upcoming'];
  if (f.arrDelay > ON_TIME_MIN) return ['', delayText(f.arrDelay)];
  return null;
}

/**
 * One flight as a strip: who, on what and when on top, the leg below. The middle says the same thing
 * all down a list: the time on board, unless the flight never got there. With `news` it says how the
 * flight went instead.
 */
export function strip(f, { href = `#flight-${encodeURIComponent(f.id)}`, news = false, plane = true } = {}) {
  let st = status(f);
  if (!news && st?.[0] !== 'bad') st = null;
  const type = plane && shortType(f.aircraft);
  return h('a', { class: `strip ${f.status}`, href },
    h('span', { class: 'strip-top' }, h('b', {}, f.code || 'Flight'), h('span', {}, f.line?.name !== f.code ? f.line?.name : ''), type && h('span', { class: 'plane' }, type), h('time', { datetime: f.date }, shortDate(f.date))),
    h('span', { class: 'leg' },
      h('span', { class: 'ap' }, f.from), h('i', { class: 'line', 'aria-hidden': 'true' }), h('span', { class: 'ap' }, f.to)),
    h('span', { class: 'strip-times' },
      h('span', {}, wallTime(f, f.depWall)),
      h('span', { class: st ? `mid ${st[0]}` : 'mid' }, st ? st[1] : f.duration ? hm(f.duration) : ''),
      h('span', {}, wallTime(f, f.arrWall))));
}

export function yearPicker(app, years) {
  if (app.year && !years.includes(app.year)) app.year = null;
  return chipRow([[null, 'All time'], ...years.map((y) => [y, y])], app.year, (y) => { app.year = y; app.refresh(); });
}

/** One choice in a row that scrolls sideways: [value, label] pairs. */
export function chipRow(options, chosen, pick) {
  const row = h('div', { class: 'chips', role: 'group', 'aria-label': 'Period' }, options.map(([v, label]) => h('button', { type: 'button', 'aria-pressed': String(v === chosen), onclick: () => pick(v) }, label)));
  requestAnimationFrame(() => {
    const on = row.querySelector('[aria-pressed=true]');
    if (on) row.scrollLeft = on.offsetLeft - row.clientWidth / 2 + on.offsetWidth / 2;
  });
  return row;
}

export const backBar = (app, fallback, ...right) => h('header', { class: 'bar' },
  h('button', { type: 'button', class: 'round', 'aria-label': 'Back', onclick: () => app.back(fallback) }, icon('back')), right);

export const installNote = () => h('aside', { class: 'note' }, h('strong', {}, 'Add this to your Home Screen first'),
  h('p', {}, 'Tap Share in Safari, then Add to Home Screen, and open Flight log from its icon. The installed app keeps its own flights: anything you import here in Safari won’t show up there.'));

export const panel = (...body) => h('div', { class: 'panel' }, body);
/** Large figures side by side: [label, value, unit] each. */
export const figures = (...rows) => h('dl', { class: 'panel figures' }, rows.map(([label, value, unit]) => h('div', {}, h('dt', {}, label), h('dd', {}, value, unit && h('small', {}, ` ${unit}`)))));
export const head = (title, ...right) => h('header', { class: 'head page' }, h('h1', {}, title), right);

/** The heading of one of two pages that share a tab, and the way to the other. */
export const pivot = (here) => h('header', { class: 'head page pivot' }, h('div', {}, [['flights', 'Flights'], ['trips', 'Trips']].map(([k, label]) => (k === here ? h('h1', {}, label) : h('a', { href: `#${k}` }, label)))));

/** Label over value, two across. A third entry is a note; long values take the full width. */
export const tiles = (rows) => h('dl', { class: 'tiles' }, rows.filter(([, v]) => v).map(([k, v, note]) => h('div', { class: String(v).length > 20 ? 'wide' : null }, h('dt', {}, k), h('dd', {}, v, note && h('small', {}, note)))));

export const facts = (rows) => h('dl', { class: 'facts' }, rows.filter(([, v]) => v).map(([k, v, note]) => h('div', {}, h('dt', {}, k), h('dd', {}, v, note && h('small', {}, note)))));
