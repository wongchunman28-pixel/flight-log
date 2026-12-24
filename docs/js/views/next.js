import { h } from '../dom.js';
import { longDate, plural, num, duration } from '../format.js';
import { countdown, dayShift, today } from '../time.js';
import { backBar, panel, strip } from './parts.js';
import { pass, wallTime } from './pass.js';

export function next(app) {
  const [f, ...later] = app.flights.filter((x) => x.status === 'upcoming').reverse();
  if (!f) {
    return h('div', {}, backBar(app, 'overview'), h('div', { class: 'page' }, h('h1', {}, 'Next flight'),
      h('p', {}, 'Nothing coming up. Import from Flighty again after you book, or add the flight by hand.'),
      h('div', { class: 'stack' }, h('a', { class: 'btn primary', href: '#import' }, 'Import from Flighty'), h('a', { class: 'btn', href: '#new' }, 'Add a flight by hand'))));
  }
  const at = (code, terminal, gate) => [code, terminal && `Terminal\u00a0${terminal}`, gate && `Gate\u00a0${gate}`].filter(Boolean).join(', ');
  const stages = [
    ['Gate departure', 'gateOut', at(f.from, f.depTerminal, f.depGate)], ['Take off', 'takeoff'], ['Landing', 'landing'], ['Gate arrival', 'gateIn', at(f.to, f.arrTerminal, f.arrGate)],
  ].map(([label, k, where]) => [label, f[`${k}Sched`], where]).filter(([, wall]) => wall);

  return h('div', {}, backBar(app, 'overview'), h('div', { class: 'page' },
    h('h1', {}, 'Next flight'),
    h('p', { class: 'lede' }, [f.code, f.line && f.line.name !== f.code && f.line.name, longDate(f.date)].filter(Boolean).join(', ')),
    f.issues.map((i) => h('p', { class: 'note' }, i)),
    timer(app, f), pass(f),
    stages.length > 0 && h('section', {}, h('h2', {}, 'Schedule'), panel(h('ol', { class: 'timeline' }, stages.map(([label, wall, where]) => h('li', {}, h('time', {}, wallTime(f, wall)), h('span', {}, label, where && h('small', {}, where)))))),
      h('p', { class: 'fine' }, `Local time at each airport.${f.duration ? ` ${duration(f.duration)} in all.` : ''} These are the times you imported or typed in, not live ones, so check with the airline before you leave.`)),
    h('div', { class: 'stack' }, h('a', { class: 'btn', href: `#flight-${encodeURIComponent(f.id)}` }, 'All details')),
    later.length > 0 && h('section', {}, h('h2', {}, 'After that'), h('div', { class: 'panel list' }, later.map((x) => strip(x, app.units))))));
}

/** Time left until departure. Without a departure time, or the airport's zone, it can only count days. */
function timer(app, f) {
  const box = h('p', { class: 'countdown', role: 'timer' });
  const part = (n, unit) => h('span', {}, h('b', {}, num(n)), ` ${unit}`);
  let shown = null;
  const tick = () => {
    if (f.depUtc == null) {
      const days = dayShift(today(), f.date);
      box.replaceChildren(...(days > 0 ? [part(days, days === 1 ? 'day' : 'days')] : [h('span', {}, h('b', {}, 'Today'))]));
      return;
    }
    const left = f.depUtc - Date.now();
    if (left <= 0) { stop(); app.recheck(); return; }
    const c = countdown(left);
    const text = `${c.days} ${c.hours} ${c.minutes}`;
    if (text === shown) return;
    shown = text;
    box.setAttribute('aria-label', [c.days && plural(c.days, 'day'), c.hours && plural(c.hours, 'hour'), plural(c.minutes, 'minute')].filter(Boolean).join(', '));
    box.replaceChildren(...[c.days > 0 && part(c.days, c.days === 1 ? 'day' : 'days'), (c.days > 0 || c.hours > 0) && part(c.hours, 'h'), part(c.minutes, 'min')].filter(Boolean));
  };
  const id = setInterval(() => (box.isConnected ? tick() : stop()), 1000);
  const stop = () => clearInterval(id);
  tick();
  return h('div', { class: 'until' }, box, h('p', { class: 'fine' }, f.depUtc == null ? 'until the day you fly' : 'until departure'));
}
