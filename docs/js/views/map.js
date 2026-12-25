import { h, icon } from '../dom.js';
import * as st from '../stats.js';
import { routesOf } from '../map.js';
import { worldMap } from '../worldmap.js';
import { airport, countryName } from '../ref.js';
import { distanceKm } from '../geo.js';
import { distance, plural } from '../format.js';
import { openFlights } from '../filter.js';
import { replay } from '../replay.js';
import { backBar, yearPicker } from './parts.js';

let kept = null; // the last view, so that Back from a list returns to the same place

export function map(app) {
  const chips = yearPicker(app, st.years(app.flights));
  const list = st.flown(app.flights, app.year);
  const routes = routesOf(list);
  const about = `${app.year}|${routes.length}|${list.length}`;
  if (kept?.about !== about) kept = null;
  const sheet = h('div', { class: 'sheet panel', role: 'status', hidden: true });

  const pick = (x) => {
    sheet.hidden = !x;
    if (!x) return;
    let title;
    let text;
    let conditions;
    let page;
    if (x.airport) {
      const a = airport(x.airport);
      const mine = list.filter((f) => f.from === x.airport || f.landed === x.airport);
      title = `${x.airport} ${a.place}`;
      text = `${plural(mine.length, 'flight')}, ${countryName(a.country)}`;
      conditions = { airport: x.airport };
      page = `#airport-${x.airport}`;
    } else {
      const r = routes.find((q) => `${q.from.code}${q.to.code}` === x.routeKey);
      title = `${r.from.code}–${r.to.code}`;
      text = `${plural(r.count, 'flight')}, ${distance(distanceKm(r.from, r.to), app.units)}`;
      conditions = { route: st.routeOf(r.from.code, r.to.code) };
    }
    sheet.replaceChildren(page ? h('a', { href: page }, h('b', {}, title, h('i', { class: 'chevron', 'aria-hidden': 'true' })), h('small', {}, text)) : h('div', {}, h('b', {}, title), h('small', {}, text)),
      h('button', { type: 'button', class: 'btn small primary', onclick: () => openFlights(app, { year: app.year ?? '', ...conditions }) }, 'View flights'),
      h('button', { type: 'button', class: 'round', 'aria-label': 'Close', onclick: () => world.clear() }, icon('close')));
  };
  const world = worldMap({ routes, flights: [...list].reverse(), start: kept?.view, label: `Map of ${plural(list.length, 'flight')} between ${plural(st.totals(list).airports, 'airport')}. The same airports and routes are listed on Stats.`, onpick: pick, onmove: (view) => { kept = { about, view }; } });
  pick(world.chosen());

  const player = h('div', { hidden: true });
  const begin = h('button', { type: 'button', class: 'btn begin', onclick: () => {
    if (world.chosen()) world.clear();
    begin.hidden = true;
    const r = replay({ flights: [...list].reverse(), world, units: app.units, onclose: () => { player.hidden = true; begin.hidden = false; world.show(null); begin.focus(); } });
    player.replaceChildren(r.box);
    player.hidden = false;
    r.play();
    r.box.querySelector('[aria-label=Pause]').focus({ preventScroll: true });
  } }, icon('play'), 'Replay flights');

  return h('div', { class: 'world' }, world.canvas,
    h('div', { class: 'world-top' }, backBar(app, 'overview', h('h1', { class: 'bar-title' }, 'Map')), chips),
    h('div', { class: 'world-foot' },
      h('div', { class: 'world-row' }, routes.length > 0 && list.length > 1 && begin, h('div', { class: 'zoom' }, h('button', { type: 'button', class: 'round', 'aria-label': 'Zoom in', onclick: () => world.zoom(1.8) }, icon('plus')), h('button', { type: 'button', class: 'round', 'aria-label': 'Zoom out', onclick: () => world.zoom(1 / 1.8) }, icon('minus')))),
      sheet, player));
}
