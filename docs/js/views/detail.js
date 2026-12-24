import { h, icon, confirmDialog } from '../dom.js';
import { routeMap } from '../map.js';
import { longDate, clock, distance, duration, delayText } from '../format.js';
import { dayShift } from '../time.js';
import { backBar, panel, tiles, status } from './parts.js';

export function detail(app, id) {
  const f = app.flights.find((x) => x.id === id);
  if (!f) return h('div', {}, backBar(app, 'flights'), h('div', { class: 'page' }, h('h1', {}, 'Flight not found'), h('p', {}, 'It may have been deleted. You can bring deleted flights back in Settings.')));
  const st = status(f);

  const time = (wall) => {
    if (!wall) return '';
    const d = f.depWall ? dayShift(f.depWall, wall) : 0;
    return [clock(wall), d ? h('sup', {}, `${d > 0 ? '+' : '−'}${Math.abs(d)}`) : null];
  };
  const stages = [['Gate departure', 'gateOut'], ['Take off', 'takeoff'], ['Landing', 'landing'], ['Gate arrival', 'gateIn']].filter(([, k]) => f[`${k}Sched`] || f[`${k}Actual`]);

  const place = (code, ap, wall, terminal, gate) => h('div', {}, h('b', {}, code), h('span', {}, ap?.city ?? 'Unknown airport'), wall && h('strong', {}, time(wall)), h('small', {}, [terminal && `Terminal ${terminal}`, gate && `Gate ${gate}`].filter(Boolean).join(', ')));
  // One line that says how it went, or will go.
  const verdict = st ?? (f.arrDelay != null ? ['good', 'On time'] : null);

  const remove = async () => {
    const ok = await confirmDialog({ title: 'Delete this flight?', body: f.manual ? 'You can bring it back in Settings.' : 'It stays deleted when you import from Flighty again. You can bring it back in Settings.', yes: 'Delete flight', danger: true });
    if (!ok) return;
    const rec = app.records.find((r) => r.id === id);
    await app.save([{ ...rec, deleted: true }]);
    app.back('flights', 'Flight deleted.', { label: 'Undo', run: async () => { await app.save([rec]); app.refresh(); } });
  };

  return h('div', {},
    backBar(app, 'flights', h('a', { class: 'round', href: `#edit-${encodeURIComponent(id)}`, 'aria-label': 'Edit' }, icon('edit'))),
    h('div', { class: 'page' },
      h('h1', {}, f.code || 'Flight'), h('p', { class: 'lede' }, [f.line && f.line.name !== f.code && f.line.name, longDate(f.date)].filter(Boolean).join(', ')),
      f.issues.map((i) => h('p', { class: 'note' }, i)),
      h('div', { class: 'ends' }, place(f.from, f.fromAp, f.depWall, f.depTerminal, f.depGate), place(f.to, f.toAp, f.divertedTo ? null : f.arrWall, f.arrTerminal, f.arrGate)),
      f.fromAp && f.landedAp && f.from !== f.landed && routeMap({ routes: [{ from: f.fromAp, to: f.landedAp, count: 1 }], label: `Map of the route from ${f.from} to ${f.landed}`, min: 180, max: 240, single: true }),
      (verdict || f.duration) && h('div', { class: 'glance' }, h('p', { class: verdict?.[0] }, verdict?.[1] ?? ''),
        f.duration && h('div', { class: 'aside' }, h('b', {}, duration(f.duration)), h('span', {}, f.durationBasis))),
      stages.length > 0 && h('section', {}, h('h2', {}, 'Times'), panel(h('table', { class: 'times' },
        h('thead', {}, h('tr', {}, ['', 'Scheduled', 'Actual'].map((t) => h('th', { scope: 'col' }, t)))),
        h('tbody', {}, stages.map(([label, k]) => h('tr', {}, h('th', { scope: 'row' }, label), h('td', {}, time(f[`${k}Sched`])), h('td', {}, time(f[`${k}Actual`]))))))),
        h('p', { class: 'fine' }, 'Local time at each airport.')),
      h('section', {}, h('h2', {}, 'Details'), panel(tiles([
        ['Departed', f.depDelay != null && delayText(f.depDelay)],
        ['Arrived', f.arrDelay != null && delayText(f.arrDelay)],
        ['Diverted to', f.divertedTo && (f.landedAp ? `${f.divertedTo} ${f.landedAp.city}` : f.divertedTo)],
        ['Distance', f.km != null && distance(f.km, app.units), 'Great circle'],
        ['Aircraft', f.aircraft], ['Tail number', f.tail],
        ['Seat', [f.seat, f.seatType].filter(Boolean).join(', ')], ['Cabin', f.cabin], ['Purpose', f.reason], ['Booking reference', f.pnr],
        ['Left from', f.fromAp?.name], ['Bound for', f.toAp?.name],
      ]))),
      f.notes && h('section', {}, h('h2', {}, 'Notes'), panel(h('p', { class: 'notes' }, f.notes))),
      h('p', { class: 'fine' }, f.manual ? 'Added by hand.' : f.edited ? 'From Flighty, with your changes.' : 'From Flighty.'),
      h('button', { type: 'button', class: 'btn danger-text', onclick: remove }, 'Delete flight')));
}
