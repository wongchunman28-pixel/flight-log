import { h } from '../dom.js';
import { hm, change, level, weekday, distance, duration } from '../format.js';
import { clocks } from '../timetable.js';
import { routeMap } from '../map.js';
import { status, wallTime } from './parts.js';

/** The booking reference stays covered until asked for, so the card can be shown to someone. */
function reference(pnr) {
  const code = h('span', { class: 'pnr' });
  const button = h('button', { type: 'button', class: 'link', onclick: () => set(!open) });
  let open = false;
  const set = (on) => {
    open = on;
    code.replaceChildren(on ? pnr : h('span', { role: 'img', 'aria-label': 'Hidden' }, '••••••'));
    button.textContent = on ? 'Hide' : 'Show';
    button.setAttribute('aria-label', `${on ? 'Hide' : 'Show'} booking reference`);
  };
  set(false);
  return h('div', {}, h('dt', {}, 'Booking reference'), h('dd', { class: 'ref' }, code, button));
}

/** The pair of times to show for one end: at the gate, or on the runway if that is all there is. */
function times(f, gate, runway) {
  const pair = (k) => [f[`${k}Sched`], f[`${k}Actual`]];
  return [gate, runway].map(pair).find(([a, b]) => a && b) ?? [gate, runway].map(pair).find(([a, b]) => a || b) ?? [];
}

const outcome = (f) => {
  const st = status(f);
  if (f.status !== 'flown' || f.divertedTo || st?.[1] === 'Check times') return st;
  return f.arrDelay == null ? null : [level(f.arrDelay), change(f.arrDelay)];
};

/** The whole flight on one card: what happened above the tear line, what is yours below it. `title` is the heading's tag. */
export function pass(f, units, title = 'h1') {
  const st = outcome(f);
  const dep = times(f, 'gateOut', 'takeoff');
  const arr = times(f, 'gateIn', 'landing');
  const ran = dep[1] || arr[1];
  const end = ([sched, actual], delay, terminal, gate, where) => h('div', {},
    h('small', {}, 'Scheduled'), h('strong', {}, sched ? wallTime(f, sched) : '—'),
    ran && [h('small', { class: 'then' }, where ? `Actual, ${where}` : 'Actual'), h('strong', { class: actual && delay != null ? level(delay) : null }, actual ? wallTime(f, actual) : '—'),
      h('small', { class: delay != null ? level(delay) : null }, delay != null ? change(delay) : '\u00a0')],
    (f.depTerminal || f.depGate || f.arrTerminal || f.arrGate) && h('div', { class: 'stand' }, h('span', {}, 'Terminal ', h('b', {}, terminal || '—')), h('span', {}, 'Gate ', h('b', {}, gate || '—'))));
  const item = (label, value, note) => value && h('div', {}, h('dt', {}, label), h('dd', {}, value, note && h('small', {}, note)));
  const items = [item('Seat', f.seat || f.seatType, f.seat && f.seatType), item('Cabin', f.cabin), item('Purpose', f.reason), f.pnr && reference(f.pnr)].filter(Boolean);
  const diff = clocks(f).difference;
  const drawn = f.fromAp && f.landedAp && f.from !== f.landed;
  const caption = [f.km != null && 'Great-circle route.', diff != null && drawn && (diff ? `${f.landedAp.city} is ${duration(diff)} ${diff > 0 ? 'ahead' : 'behind'}.`.replace(' 0 min', '') : 'Same local time at both ends.')].filter(Boolean).join(' ');

  return h('article', { class: `sky pass ${f.status}` },
    h('header', { class: 'pass-head' },
      h('div', {}, f.line && f.line.name !== f.code && h('span', {}, f.line.name), h(title, {}, f.code || 'Flight')),
      h('div', {}, st && h('b', { class: st[0] }, st[1]), h('time', { datetime: f.date }, weekday(f.date)))),
    h('div', { class: 'ends' },
      h('div', {}, h('b', {}, f.from), h('span', {}, f.fromAp?.city ?? 'Unknown airport')),
      h('div', { class: 'between' }, h('i', { class: 'line', 'aria-hidden': 'true' }), f.km != null && h('span', {}, distance(f.km, units)), f.duration && h('span', {}, hm(f.duration))),
      h('div', {}, h('b', {}, f.to), h('span', {}, f.toAp?.city ?? 'Unknown airport'))),
    (dep.length > 0 || arr.length > 0) && h('div', { class: 'clocks' }, end(dep, f.depDelay, f.depTerminal, f.depGate), end(arr, f.arrDelay, f.arrTerminal, f.arrGate, f.divertedTo && `at ${f.divertedTo}`)),
    drawn && routeMap({ routes: [{ from: f.fromAp, to: f.landedAp, count: 1 }], label: `Map of the route from ${f.from} to ${f.landed}`, min: 180, max: 220, single: true }),
    caption && h('p', { class: 'caption' }, caption),
    items.length > 0 && [h('div', { class: 'tear', 'aria-hidden': 'true' }), h('dl', { class: 'tiles' }, items)]);
}
