import { h } from '../dom.js';
import { strip, head } from './parts.js';
import { plural } from '../format.js';

const PAGE = 60;
const haystacks = new WeakMap();
function haystack(f) {
  let t = haystacks.get(f);
  if (!t) {
    t = [f.code, f.code.replace(' ', ''), f.airline, f.number && `${f.airline ?? ''}${f.number}`, f.line?.name, `${f.from}-${f.landed}`, f.from, f.to, f.divertedTo, f.fromAp?.city, f.toAp?.city, f.fromAp?.name, f.toAp?.name, f.landedAp?.city,
      f.aircraft, f.tail, f.seat, f.cabin, f.reason, f.pnr, f.notes, f.date].filter(Boolean).join(' ').toLowerCase();
    haystacks.set(f, t);
  }
  return t;
}

const groupOf = (f) => (f.status === 'upcoming' ? 'Upcoming' : f.date.slice(0, 4));

export function flights(app) {
  const { filter } = app;
  const lines = new Map();
  const airports = new Map();
  const years = new Set();
  for (const f of app.flights) {
    if (f.airline) lines.set(f.airline, f.line.name);
    for (const [c, a] of [[f.from, f.fromAp], [f.to, f.toAp], [f.landed, f.landedAp]]) airports.set(c, a ? `${c} ${a.city}` : c);
    years.add(f.date.slice(0, 4));
  }
  const results = h('div', { class: 'results' });
  const count = h('p', { class: 'fine', role: 'status' });

  const show = () => {
    const words = filter.q.toLowerCase().split(/\s+/).filter(Boolean);
    const list = app.flights.filter((f) => (!filter.airline || f.airline === filter.airline)
      && (!filter.airport || [f.from, f.to, f.landed].includes(filter.airport))
      && (!filter.year || f.date.startsWith(filter.year))
      && words.every((w) => haystack(f).includes(w)));
    const active = words.length || filter.airline || filter.airport || filter.year;
    count.replaceChildren(active ? `${plural(list.length, 'flight')} found. ` : '', active ? h('button', { type: 'button', class: 'link', onclick: clear }, 'Clear filters') : '');
    results.replaceChildren();
    if (!list.length) results.append(h('p', { class: 'none' }, app.flights.length ? 'No flights match. Try fewer words or clear the filters.' : 'No flights yet. Import your Flighty file or add one by hand.'));

    let i = 0;
    let heading = null;
    let group = null; // the panel that holds the current year
    const end = h('div', { class: 'end' });
    const more = (n) => {
      for (const stop = Math.min(list.length, i + n); i < stop; i++) {
        const f = list[i];
        const name = groupOf(f);
        if (name !== heading) {
          heading = name;
          group = h('div', { class: 'panel list' });
          end.before(h('h2', {}, name, h('small', {}, plural(list.filter((x) => groupOf(x) === name).length, 'flight'))), group);
        }
        group.append(strip(f, app.units));
      }
      app.listShown = i;
      if (i >= list.length) watch.disconnect();
    };
    results.append(end);
    const watch = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) more(PAGE); }, { rootMargin: '800px' });
    more(Math.max(PAGE, app.listShown));
    if (i < list.length) watch.observe(end);
  };

  const search = h('input', { type: 'search', id: 'q', placeholder: 'Search flights', 'aria-label': 'Search flights', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search', value: filter.q });
  let wait;
  search.addEventListener('input', () => { filter.q = search.value; app.listShown = 0; clearTimeout(wait); wait = setTimeout(show, 120); });
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter') search.blur(); });
  const select = (key, all, options) => {
    const el = h('select', { 'aria-label': key, onchange: () => { filter[key] = el.value; app.listShown = 0; el.classList.toggle('on', !!el.value); show(); } }, h('option', { value: '' }, all), options.map(([v, t]) => h('option', { value: v }, t)));
    el.value = filter[key];
    if (el.value !== filter[key]) { filter[key] = ''; el.value = ''; }
    el.classList.toggle('on', !!el.value);
    return el;
  };
  const byText = (a, b) => a[1].localeCompare(b[1]);
  const controls = [
    select('year', 'Year', [...years].sort().reverse().map((y) => [y, y])),
    select('airline', 'Airline', [...lines].sort(byText)),
    select('airport', 'Airport', [...airports].sort(byText)),
  ];
  function clear() {
    Object.assign(filter, { q: '', airline: '', airport: '', year: '' });
    search.value = '';
    for (const c of controls) { c.value = ''; c.classList.remove('on'); }
    app.listShown = 0;
    show();
  }
  show();
  return h('div', {}, head('Flights'), h('div', { class: 'page' }, h('div', { class: 'filters' }, search, controls), count, results));
}
