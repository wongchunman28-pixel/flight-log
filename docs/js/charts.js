import { h, s } from './dom.js';
import { num, compact, plural, MONTHS } from './format.js';

function niceStep(max, ticks = 3) {
  const raw = max / ticks;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * p).find((v) => v >= raw);
}

/** Columns over time, with a readout on tap, hover or focus and a table below. */
export function columns({ slots, value, format, unit, label }) {
  const H = 190;
  const top = 26;
  const base = H - 24;
  const left = 40;
  const svg = s('svg', { class: 'columns', height: H, role: 'group', 'aria-label': label });
  const tip = h('div', { class: 'tip', hidden: true });
  const box = h('div', { class: 'chart' }, svg, tip);
  const vals = slots.map(value);
  const max = Math.max(...vals);
  const step = max > 0 ? Math.max(unit === 'flights' ? 1 : 0, niceStep(max)) : 1;
  const topVal = Math.max(step, Math.ceil(max / step) * step);

  const draw = () => {
    const w = box.clientWidth;
    if (!w) return;
    tip.hidden = true;
    const y = (v) => base - (v / topVal) * (base - top);
    const band = (w - left) / slots.length;
    const bw = Math.max(2, Math.min(24, band - 2));
    const every = Math.ceil((slots[0].label.length * 9 + 6) / band);
    const nodes = [];
    for (let v = 0; v <= topVal + 1e-9; v += step) {
      nodes.push(s('line', { x1: left, x2: w, y1: y(v), y2: y(v), class: v ? 'gl' : 'axis' }), s('text', { x: left - 8, y: y(v) + 4, class: 'tick', 'text-anchor': 'end' }, topVal >= 10000 ? compact(v) : num(v)));
    }
    slots.forEach((slot, i) => {
      const x = left + band * i + (band - bw) / 2;
      const v = vals[i];
      const g = s('g', { tabindex: 0, class: 'col', role: 'img', 'aria-label': `${slot.label}: ${format(v)}` }, s('rect', { x: left + band * i, y: top - 10, width: band, height: base - top + 34, class: 'hit' }));
      if (v > 0) {
        const t = Math.min(y(v), base - 1);
        const r = Math.min(4, bw / 2, base - t);
        g.append(s('path', { d: `M${x} ${base}V${t + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${base}z`, class: 'column' }));
      }
      // Count back from the newest so the latest period always has its label.
      if ((slots.length - 1 - i) % every === 0) g.append(s('text', { x: left + band * (i + 0.5), y: H - 6, class: 'tick', 'text-anchor': 'middle' }, slot.label));
      const show = () => {
        tip.replaceChildren(h('strong', {}, format(v)), ` ${slot.label}`);
        tip.hidden = false;
        const tw = tip.offsetWidth;
        tip.style.setProperty('left', `${Math.max(0, Math.min(w - tw, x + bw / 2 - tw / 2))}px`);
      };
      for (const e of ['pointerenter', 'pointerdown', 'focus']) g.addEventListener(e, show);
      for (const e of ['pointerleave', 'blur']) g.addEventListener(e, (ev) => { if (ev.pointerType !== 'touch') tip.hidden = true; });
      nodes.push(g);
    });
    svg.setAttribute('width', w);
    svg.replaceChildren(...nodes);
  };
  new ResizeObserver(draw).observe(box);
  return box;
}

/** A year to a row and a month to a square, darker for more. Tapping a square names it before it leads anywhere. */
export function calendar({ rows, onopen, top = 6 }) {
  const most = Math.max(...rows.flatMap((r) => r.cells));
  const shade = (n) => `s${Math.ceil((n / most) * 4)}`;
  const readout = h('div', { class: 'readout', role: 'status' }, h('span', {}, 'Tap a month to see its flights.'));
  let on = null;
  const pick = (button, r, i) => {
    on?.setAttribute('aria-pressed', 'false');
    on = button;
    on.setAttribute('aria-pressed', 'true');
    readout.replaceChildren(h('span', {}, h('b', {}, `${MONTHS[i]} ${r.year}`), plural(r.cells[i], 'flight')),
      h('button', { type: 'button', class: 'btn small', onclick: () => onopen(`${r.year}-${String(i + 1).padStart(2, '0')}`) }, 'View flights'));
  };
  const row = (r) => h('tr', {}, h('th', { scope: 'row' }, r.year), r.cells.map((n, i) => {
    if (!n) return h('td', {}, h('span', { 'aria-label': `${MONTHS[i]}: none` }));
    const b = h('button', { type: 'button', class: shade(n), 'aria-pressed': 'false', 'aria-label': `${MONTHS[i]} ${r.year}: ${plural(n, 'flight')}`, onclick: () => pick(b, r, i) }, num(n));
    return h('td', {}, b);
  }));
  const body = h('tbody', {}, rows.slice(0, top).map(row));
  const more = rows.length > top && h('button', { type: 'button', class: 'more', onclick: () => { body.append(...rows.slice(top).map(row)); more.remove(); } }, `Show all ${num(rows.length)} years`);
  // Legend: each shade with the counts it stands for.
  const range = [1, 2, 3, 4].map((q) => [Math.floor((q - 1) * most / 4) + 1, Math.floor(q * most / 4), q]).filter(([lo, hi]) => hi >= lo);
  return h('div', {}, h('table', { class: 'calendar' }, h('thead', {}, h('tr', {}, h('td', {}), MONTHS.map((m) => h('th', { scope: 'col', 'aria-label': m }, m[0])))), body), more, readout,
    h('ul', { class: 'legend squares' }, range.map(([lo, hi, q]) => h('li', {}, h('i', { class: `s${q}` }), lo === hi ? num(lo) : `${num(lo)}–${num(hi)}`)), h('li', {}, 'flights in a month')));
}

/** Ranked bars. Rows link somewhere if `href` or `onpick` is given; the tail opens on demand. */
export function ranking({ rows, value, format, name = (r) => r.label, sub, onpick, top = 5, max }) {
  const most = max ?? Math.max(1, ...rows.map(value));
  const row = (r) => h('li', {}, h(onpick ? 'button' : 'div', { class: 'rank', type: onpick ? 'button' : null, onclick: onpick && (() => onpick(r)) },
    h('span', { class: 'rank-name' }, name(r), sub?.(r) && h('small', {}, sub(r))),
    h('span', { class: 'rank-value' }, format(r)),
    h('span', { class: 'track', 'aria-hidden': 'true' }, h('i', { class: value(r) ? null : 'nil', style: { width: `${(value(r) / most) * 100}%` } }))));
  const list = h('ol', { class: 'ranking' }, rows.slice(0, top).map(row));
  if (rows.length <= top) return list;
  const more = h('button', { type: 'button', class: 'more', onclick: () => { list.append(...rows.slice(top).map(row)); more.remove(); } }, `Show all ${num(rows.length)}`);
  return h('div', {}, list, more);
}

/** One whole split into up to four named parts. `order` fixes which colour each name gets. */
export function shares({ parts, n, order }) {
  const slots = [...order.map((k) => ({ label: k, count: 0 })), { label: 'Other', count: 0 }];
  for (const p of parts) (slots.find((x) => x.label.toLowerCase() === p.key.toLowerCase()) ?? slots.at(-1)).count += p.count;
  const shown = slots.map((x, i) => ({ ...x, slot: i + 1 })).filter((x) => x.count);
  const pct = (x) => `${Math.round((x.count / n) * 100)}%`;
  return h('div', { class: 'shares' },
    h('div', { class: 'share-bar', role: 'img', 'aria-label': shown.map((x) => `${x.label} ${pct(x)}`).join(', ') },
      shown.map((x) => h('i', { class: `c${x.slot}`, style: { 'flex-grow': x.count } }, x.count / n >= 0.14 ? pct(x) : ''))),
    h('ul', { class: 'legend' }, shown.map((x) => h('li', {}, h('i', { class: `c${x.slot}` }), x.label, h('b', {}, num(x.count))))));
}

export const tableView = (head, rows) => h('details', { class: 'as-table' }, h('summary', {}, 'Show as table'),
  h('table', {}, h('thead', {}, h('tr', {}, head.map((c) => h('th', { scope: 'col' }, c)))), h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c, i) => h(i ? 'td' : 'th', i ? {} : { scope: 'row' }, c)))))));
