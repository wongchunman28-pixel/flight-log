import { h, icon } from '../dom.js';
import { strip, pivot } from './parts.js';
import { plural, MONTHS } from '../format.js';
import { countryName } from '../ref.js';
import { blankFilter, matches, WHEN } from '../filter.js';
import { icaoType } from '../aircraft.js';

const PAGE = 60;
const haystacks = new WeakMap();
const plain = (text) => text.toLowerCase().replaceAll('’', '\'');
function haystack(f) {
  let t = haystacks.get(f);
  if (!t) {
    t = [f.code, f.code.replace(' ', ''), f.airline, f.number && `${f.airline ?? ''}${f.number}`, f.line?.name, f.line?.later, `${f.from}-${f.landed}`, f.from, f.to, f.divertedTo, f.fromAp?.city, f.toAp?.city, f.fromAp?.place, f.toAp?.place, f.fromAp?.name, f.toAp?.name, f.landedAp?.city,
      f.aircraft, icaoType(f.aircraft), f.tail, f.tail?.replace('-', ''), f.seat, f.cabin, f.reason, f.pnr, f.notes, f.date].filter(Boolean).join(' ');
    t = plain(t);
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
    if (f.airline && !lines.has(f.airline)) lines.set(f.airline, f.line.name); // the newest flight names it
    for (const [c, a] of [[f.from, f.fromAp], [f.to, f.toAp], [f.landed, f.landedAp]]) airports.set(c, a ? `${c} ${a.place}` : c);
    years.add(f.date.slice(0, 4));
  }
  const results = h('div', { class: 'results' });
  const count = h('p', { class: 'fine', role: 'status' });

  const carried = h('div', { class: 'carried' });
  const tabs = Object.fromEntries(Object.entries(WHEN).map(([k, label]) => [k, h('button', { type: 'button', onclick: () => { filter.when = k; app.listShown = 0; show(); } }, label)]));

  const show = () => {
    const words = plain(filter.q).split(/\s+/).filter(Boolean);
    const list = app.flights.filter((f) => matches(f, filter) && words.every((w) => haystack(f).includes(w)));
    const active = words.length || Object.entries(blankFilter()).some(([k, v]) => k !== 'q' && filter[k] !== v);
    count.replaceChildren(active ? `${plural(list.length, 'flight')} found. ` : '', active ? h('button', { type: 'button', class: 'link', onclick: clear }, 'Clear filters') : '');
    for (const [k, b] of Object.entries(tabs)) b.setAttribute('aria-pressed', String(k === filter.when));
    // Conditions that came from another page and have no menu here.
    carried.replaceChildren(...[['month', (v) => `${MONTHS[v.slice(5) - 1]} ${v.slice(0, 4)}`], ['country', countryName], ['alliance', (v) => v], ['route', (v) => v]].filter(([k]) => filter[k])
      .map(([k, name]) => h('button', { type: 'button', class: 'btn small', 'aria-label': `Remove filter ${name(filter[k])}`, onclick: () => { filter[k] = ''; app.listShown = 0; show(); } }, name(filter[k]), icon('close'))));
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
        group.append(strip(f, { news: filter.when === 'delayed' }));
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
    const el = h('select', { 'aria-label': key, onchange: () => { filter[key] = el.value; if (key === 'year') filter.month = ''; app.listShown = 0; el.classList.toggle('on', !!el.value); show(); } }, h('option', { value: '' }, all), options.map(([v, t]) => h('option', { value: v }, t)));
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
    Object.assign(filter, blankFilter());
    search.value = '';
    for (const c of controls) { c.value = ''; c.classList.remove('on'); }
    app.listShown = 0;
    show();
  }
  show();
  return h('div', {}, pivot('flights'), h('div', { class: 'page' }, h('div', { class: 'filters' }, search, h('div', { class: 'segmented when', role: 'group', 'aria-label': 'Show' }, Object.values(tabs)), controls), carried, count, results));
}
