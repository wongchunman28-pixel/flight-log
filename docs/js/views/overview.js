import { h, icon } from '../dom.js';
import * as st from '../stats.js';
import { routesOf } from '../map.js';
import { globe } from '../globe.js';
import { num, distance, plural } from '../format.js';
import { EARTH_KM } from '../geo.js';
import { today } from '../time.js';
import { strip, yearPicker, installNote, panel, head, figures } from './parts.js';
import { yearLink } from './year.js';

const settingsLink = () => h('a', { class: 'round', href: '#settings', 'aria-label': 'Settings' }, icon('settings'));

export function overview(app) {
  if (!app.flights.length) return empty(app);
  const chips = yearPicker(app, st.years(app.flights));
  const list = st.flown(app.flights, app.year);
  const t = st.totals(list);
  const next = app.flights.filter((f) => f.status === 'upcoming').at(-1);
  const latest = app.flights.filter((f) => f.status !== 'upcoming' && (!app.year || f.date.startsWith(app.year))).slice(0, 3);
  const gaps = [t.noDistance && `${plural(t.noDistance, 'flight')} without a distance`, t.noDuration && `${plural(t.noDuration, 'flight')} without a duration`].filter(Boolean);

  return h('div', {}, head('Flight log', settingsLink()), chips,
    h('div', { class: 'page' },
      globe({ routes: routesOf(list), label: `Globe with ${plural(t.flights, 'flight')} between ${plural(t.airports, 'airport')}` },
        h('p', { class: 'headline' }, h('b', {}, num(t.flights)), t.flights === 1 ? 'flight' : 'flights'),
        h('div', { class: 'aside' }, h('b', {}, distance(t.km, app.units)), h('span', {}, `${(t.km / EARTH_KM).toFixed(1)} times around the Earth`)),
        h('a', { class: 'round to-map', href: '#map', 'aria-label': 'Open map' }, icon('map'))),
      figures(['On board', num(t.minutes / 60), 'h'], ['Airports', num(t.airports)], ['Countries & regions', num(t.countries.length)]),
      gaps.length > 0 && h('p', { class: 'fine' }, `Not counted: ${gaps.join(' and ')}.`),
      app.needsBackup && h('p', { class: 'fine' }, app.backupAt ? 'You’ve made changes since your last backup. ' : 'You haven’t made a backup yet. ', h('a', { href: '#settings' }, 'Back up')),
      next && h('section', {}, h('h2', {}, 'Next flight'), h('div', { class: 'sky' }, strip(next, { href: '#next', news: true, plane: false }))),
      !app.year && anniversary(app),
      yearLink(app),
      latest.length > 0 && h('section', {}, h('h2', {}, app.year ? `Latest in ${app.year}` : 'Latest flights'), h('div', { class: 'panel list' }, latest.map((f) => strip(f))))));
}

/** Flights from this day in other years, if there were any. */
function anniversary(app) {
  const list = st.onThisDay(app.flights, today());
  if (!list.length) return null;
  const ys = new Set(list.map((f) => f.date.slice(0, 4)));
  return h('section', {}, h('h2', {}, ys.size === 1 ? `On this day in ${[...ys][0]}` : 'On this day'), h('div', { class: 'panel list' }, list.map((f) => strip(f))));
}

function empty(app) {
  return h('div', {}, head('Flight log', settingsLink()),
    h('div', { class: 'page' },
      globe({ routes: [], label: 'Globe with no routes yet' }),
      h('p', { class: 'headline small' }, 'Bring in your flights'),
      app.needsInstall && installNote(),
      h('div', { class: 'stack' }, panel(h('ol', { class: 'steps' },
        h('li', {}, 'In Flighty, open Settings, find Account Data, and choose Export Your Flights.'),
        h('li', {}, 'Save the CSV file to Files.'),
        h('li', {}, 'Come back here and import it. Your flights stay on this device.'))),
      h('a', { class: 'btn primary', href: '#import' }, 'Import from Flighty'), h('a', { class: 'btn', href: '#new' }, 'Add a flight by hand'), h('a', { class: 'btn plain', href: '#settings' }, 'Restore a backup'))));
}
