import { h } from '../dom.js';
import { clock } from '../format.js';
import { dayShift } from '../time.js';

/** Clock time, with the days since departure if it isn't the same day. */
export function wallTime(f, wall) {
  if (!wall) return '';
  const d = f.depWall ? dayShift(f.depWall, wall) : 0;
  return [clock(wall), d ? h('sup', { 'aria-label': `${d > 0 ? 'plus' : 'minus'} ${Math.abs(d)} day` }, `${d > 0 ? '+' : '−'}${Math.abs(d)}`) : null];
}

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
  return h('div', { class: 'half' }, h('dt', {}, 'Booking reference'), h('dd', { class: 'ref' }, code, button));
}

/** Where and when on top; what you need at the airport below the tear line. */
export function pass(f) {
  const place = (code, ap, wall, ...extra) => h('div', {}, h('b', {}, code), h('span', {}, ap?.city ?? 'Unknown airport'), wall && h('strong', {}, wallTime(f, wall)),
    h('small', {}, extra.filter(Boolean).map((x) => h('span', {}, x))));
  const item = (label, value, note, half) => value && h('div', { class: half ? 'half' : null }, h('dt', {}, label), h('dd', {}, value, note && h('small', {}, note)));
  const items = [
    item('Terminal', f.depTerminal), item('Gate', f.depGate), item('Seat', f.seat || f.seatType, f.seat && f.seatType), item('Cabin', f.cabin, null, true), f.pnr && reference(f.pnr),
  ].filter(Boolean);
  return h('div', { class: 'sky pass' },
    h('div', { class: 'ends' }, place(f.from, f.fromAp, f.depWall), place(f.to, f.toAp, f.divertedTo ? null : f.arrWall, f.arrTerminal && `Terminal ${f.arrTerminal}`, f.arrGate && `Gate ${f.arrGate}`)),
    items.length > 0 && [h('div', { class: 'tear', 'aria-hidden': 'true' }), h('dl', { class: 'tiles' }, items)]);
}
