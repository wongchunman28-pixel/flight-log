// Keeps the whole app on the device. The block below is written by scripts/stamp-sw.mjs.
/* files */
const VERSION = 'f937d0601b46';
const FILES = [
  "./",
  "app.css",
  "data/airline-names.json",
  "data/airlines.json",
  "data/airports.json",
  "data/alliances.json",
  "data/cities.json",
  "data/countries-110m.json",
  "data/countries-50m.json",
  "data/registrations.json",
  "fonts/inter-latin.woff2",
  "icons/icon-180.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "index.html",
  "js/aircraft.js",
  "js/app.js",
  "js/charts.js",
  "js/csv.js",
  "js/dom.js",
  "js/filter.js",
  "js/flight.js",
  "js/flightcard.js",
  "js/format.js",
  "js/geo.js",
  "js/globe.js",
  "js/import.js",
  "js/map.js",
  "js/milestones.js",
  "js/picture.js",
  "js/ref.js",
  "js/replay.js",
  "js/seat.js",
  "js/sky.js",
  "js/stats.js",
  "js/store.js",
  "js/theme.js",
  "js/time.js",
  "js/timetable.js",
  "js/trips.js",
  "js/views/airport.js",
  "js/views/detail.js",
  "js/views/edit.js",
  "js/views/flights.js",
  "js/views/importer.js",
  "js/views/map.js",
  "js/views/milestones.js",
  "js/views/next.js",
  "js/views/overview.js",
  "js/views/parts.js",
  "js/views/pass.js",
  "js/views/settings.js",
  "js/views/share.js",
  "js/views/stats.js",
  "js/views/trip.js",
  "js/views/trips.js",
  "js/views/window.js",
  "js/views/year.js",
  "js/worldmap.js",
  "js/yearcard.js",
  "manifest.webmanifest",
  "vendor/d3-array.min.js",
  "vendor/d3-geo.min.js",
  "vendor/topojson-client.min.js"
];
/* end */
const PREFIX = 'flight-log-';
const CACHE = PREFIX + VERSION;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)))));
});
self.addEventListener('message', (e) => {
  if (e.data === 'activate') self.skipWaiting();
  if (e.data === 'version') e.ports[0].postMessage(VERSION);
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })) ?? fetch(e.request)));
});
