import { h } from '../dom.js';
import * as st from '../stats.js';
import { routeMap, routesOf } from '../map.js';
import { num, inUnits, plural } from '../format.js';
import { strip, yearPicker, installNote } from './parts.js';

const gear = () => h('a', { class: 'gear', href: '#settings' }, 'Settings');

export function overview(app) {
  if (!app.flights.length) return empty(app);
  const years = st.years(app.flights);
  const chips = yearPicker(app, years);
  const list = st.flown(app.flights, app.year);
  const t = st.totals(list);
  const next = app.flights.filter((f) => f.status === 'upcoming').at(-1);
  const latest = app.flights.filter((f) => f.status !== 'upcoming' && (!app.year || f.date.startsWith(app.year))).slice(0, 3);
  const figure = (label, value, unit) => h('div', {}, h('dt', {}, label), h('dd', {}, value, unit && h('small', {}, ` ${unit}`)));
  const gaps = [t.noDistance && `${plural(t.noDistance, 'flight')} without a distance`, t.noDuration && `${plural(t.noDuration, 'flight')} without a duration`].filter(Boolean);

  return h('div', {},
    h('header', { class: 'top' }, h('h1', {}, 'Flight log'), gear()),
    routeMap({ routes: routesOf(list), label: `Map of ${plural(t.flights, 'flight')} between ${plural(t.airports, 'airport')}`, min: 260 }),
    chips,
    h('div', { class: 'page' },
      h('p', { class: 'headline' }, h('b', {}, num(t.flights)), t.flights === 1 ? ' flight' : ' flights'),
      h('dl', { class: 'figures' },
        figure('Distance', num(inUnits(t.km, app.units)), app.units),
        figure('Time on board', num(t.minutes / 60), 'hours'),
        figure('Airports', num(t.airports)),
        figure('Countries and regions', num(t.countries.length))),
      gaps.length > 0 && h('p', { class: 'fine' }, `Not counted: ${gaps.join(' and ')}.`),
      app.needsBackup && h('p', { class: 'fine' }, app.backupAt ? 'You’ve made changes since your last backup. ' : 'You haven’t made a backup yet. ', h('a', { href: '#settings' }, 'Back up')),
      next && h('section', {}, h('h2', {}, 'Next flight'), strip(next, app.units)),
      latest.length > 0 && h('section', {}, h('h2', {}, app.year ? `Latest in ${app.year}` : 'Latest flights'), latest.map((f) => strip(f, app.units)))));
}

function empty(app) {
  return h('div', {},
    h('header', { class: 'top' }, h('h1', {}, 'Flight log'), gear()),
    routeMap({ routes: [], label: 'World map with no routes yet' }),
    h('div', { class: 'page' },
      h('p', { class: 'headline small' }, 'Bring in your flights'),
      app.needsInstall && installNote(),
      h('ol', { class: 'steps' },
        h('li', {}, 'In Flighty, open Settings, find Account Data, and choose Export Your Flights.'),
        h('li', {}, 'Save the CSV file to Files.'),
        h('li', {}, 'Come back here and import it. Your flights stay on this device.')),
      h('div', { class: 'stack' }, h('a', { class: 'btn primary', href: '#import' }, 'Import from Flighty'), h('a', { class: 'btn', href: '#new' }, 'Add a flight by hand'), h('a', { class: 'btn plain', href: '#settings' }, 'Restore a backup'))));
}
