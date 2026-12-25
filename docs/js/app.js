import { h, toast, hideToast } from './dom.js';
import { loadRef } from './ref.js';
import { derive } from './flight.js';
import { homeOf, tripsOf } from './trips.js';
import * as store from './store.js';
import { overview } from './views/overview.js';
import { flights } from './views/flights.js';
import { stats } from './views/stats.js';
import { detail } from './views/detail.js';
import { next } from './views/next.js';
import { edit } from './views/edit.js';
import { importer } from './views/importer.js';
import { settings } from './views/settings.js';
import { year } from './views/year.js';
import { map } from './views/map.js';
import { milestones } from './views/milestones.js';
import { airportPage } from './views/airport.js';
import { trips } from './views/trips.js';
import { trip } from './views/trip.js';
import { share } from './views/share.js';
import { blankFilter } from './filter.js';
import { today } from './time.js';

const TABS = { overview: 'overview', flights: 'flights', trips: 'flights', stats: 'stats' }; // pages with the tab bar, and which tab is lit
const VIEWS = { overview, flights, stats, settings, next, import: importer, new: edit, flight: detail, edit, year, map, milestones, airport: airportPage, trips, trip, share };
const WITH_ID = ['flight', 'edit', 'year', 'airport', 'trip', 'share'];
const view = document.getElementById('view');
const tabs = document.getElementById('tabs');

const nav = navigator;
const ios = /iPhone|iPad|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
const installed = nav.standalone === true || matchMedia('(display-mode: standalone)').matches;

/** What every view gets: the data, the choices made so far, and the ways to change them. */
const app = {
  records: [],
  flights: [], // derived, newest first, without deleted ones
  units: 'km',
  home: null, // the airport chosen in Settings; null is the one used most
  changedAt: null,
  backupAt: null,
  year: null, // shared by Overview and Stats; null is all time
  filter: blankFilter(),
  listShown: 0,
  needsInstall: ios && !installed,

  go(hash) { location.hash = hash; },
  /** Leave this page for good: it won't be there on the way back. `flash` is a message for the next page. */
  replace(hash, ...flash) {
    pending = flash.length ? flash : null;
    history.replaceState({ i: at }, '', `#${hash}`);
    render();
  },
  back(fallback, ...flash) {
    if (at === 0) { app.replace(fallback, ...flash); return; }
    pending = flash.length ? flash : null;
    history.back();
  },
  refresh() { render(true); },
  /** An upcoming flight may have left since the page was drawn, or a new day begun. */
  recheck() {
    const before = app.flights.map((f) => f.status).join();
    rederive();
    if (!/^(edit|new|import)/.test(current) && (drawnOn !== today() || before !== app.flights.map((f) => f.status).join())) render(true);
  },
  /** Trips, newest first. Worked out once for each change. */
  get trips() {
    if (made.flights !== app.flights || made.home !== app.home) made = { flights: app.flights, home: app.home, trips: tripsOf(app.flights, homeOf(app.flights, app.home)) };
    return made.trips;
  },
  get needsBackup() { return app.records.length > 0 && (app.changedAt ?? 0) > (app.backupAt ?? 0); },

  async save(list) {
    const at = Date.now();
    await store.saveRecords(list, at);
    if (list.length) app.changedAt = at;
    const m = new Map(app.records.map((r) => [r.id, r]));
    for (const r of list) m.set(r.id, r);
    app.records = [...m.values()];
    rederive();
  },
  async setMeta(key, value) { await store.saveMeta(key, value); app[key] = value; },
  async replaceAll(records, { units, home = null }) {
    const at = Date.now();
    await store.replaceAll(records, { units, home }, at);
    Object.assign(app, { records, units, home, changedAt: at, backupAt: records.length ? at : null, year: null, filter: blankFilter() });
    rederive();
  },
};

let made = {};
function rederive() {
  const now = Date.now();
  app.flights = app.records.filter((r) => !r.deleted).map((r) => derive(r, now)).sort((a, b) => b.sort - a.sort);
}

// ---- moving between views
const scrolls = new Map();
let current = null;
let at = history.state?.i ?? 0; // how many pages back the first one is
let pending = null;
let drawnOn = null; // the day

function parse() {
  const raw = decodeURIComponent(location.hash.slice(1));
  const [, name, id] = /^(flight|edit|year|airport|trip|share)-(.+)$/.exec(raw) ?? [null, raw, null];
  return Object.hasOwn(VIEWS, name) && (id || !WITH_ID.includes(name)) ? { name, id } : { name: 'overview', id: null };
}

/** `returning`: this page was open before, so it goes on where it was left. */
function render(keepScroll = false, returning = false) {
  const route = parse();
  const key = `${route.name}-${route.id ?? ''}`;
  if (current && !keepScroll) scrolls.set(current, scrollY);
  const y = keepScroll ? scrollY : scrolls.get(key) ?? 0;
  const back = !keepScroll && scrolls.has(key);
  const changed = current !== key;
  current = key;
  drawnOn = today();
  if (!back && !keepScroll) app.listShown = 0;
  view.className = `v-${route.name}`;
  view.replaceChildren(VIEWS[route.name](app, route.id));
  tabs.hidden = !TABS[route.name];
  for (const a of tabs.querySelectorAll('.tabs a')) a.setAttribute('aria-current', a.hash !== `#${TABS[route.name]}` ? 'false' : a.hash === `#${route.name}` ? 'page' : 'true');
  document.title = `${view.querySelector('h1')?.textContent ?? 'Flight log'} | Flight log`;
  if (changed) view.focus({ preventScroll: true });
  scrollTo(0, TABS[route.name] || keepScroll || returning ? y : 0);
  if (!keepScroll) {
    hideToast();
    if (pending) toast(...pending);
    else if (route.name === 'overview') offer(); // moving on hides it, coming home brings it back
    pending = null;
  }
}

addEventListener('hashchange', () => {
  const returning = history.state?.i != null;
  if (returning) at = history.state.i;
  else history.replaceState({ i: ++at }, '');
  render(false, returning);
});
if (history.state?.i == null) history.replaceState({ i: 0 }, '');
history.scrollRestoration = 'manual';
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (current) app.recheck();
  // The phone keeps the app open for days, so look for a new version on every return.
  reg?.update().catch(() => {});
});

// ---- offline copy and updates
let reg = null;
const ready = () => !!(reg?.waiting && nav.serviceWorker.controller);
const offer = () => { if (ready()) toast('An update is ready.', { label: 'Update now', run: app.updates.apply }, 0); };

app.updates = {
  /** The version running now, null without an offline copy, or '' if it doesn’t answer. */
  version: () => new Promise((done) => {
    const worker = nav.serviceWorker?.controller;
    if (!worker) { done(null); return; }
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = (e) => done(e.data);
    worker.postMessage('version', [port2]);
    setTimeout(done, 2000, '');
  }),
  ready,
  /** Looks for a new version and waits for it to download. True if there is one. Throws when offline. */
  async check() {
    await reg.update();
    const worker = reg.installing;
    if (worker) await new Promise((done) => worker.addEventListener('statechange', () => worker.state !== 'installing' && done()));
    if (worker?.state === 'redundant') throw new Error('The download didn’t finish.');
    return ready();
  },
  apply() {
    nav.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
    reg.waiting?.postMessage('activate');
  },
};

async function serviceWorker() {
  if (!('serviceWorker' in nav)) return;
  reg = await nav.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  const watch = () => reg.installing?.addEventListener('statechange', offer);
  reg.addEventListener('updatefound', watch);
  watch();
  offer();
}

try {
  const [saved] = await Promise.all([store.load(), loadRef()]);
  Object.assign(app, saved);
  rederive();
  render();
  nav.storage?.persist?.().catch(() => {});
} catch (e) {
  view.replaceChildren(h('div', { class: 'page' }, h('h1', {}, 'Your flight log didn’t open'), h('p', {}, `Close the app and open it again. If you’re in Private Browsing, use a normal tab. (${e.message})`)));
}
serviceWorker().catch(() => {});
