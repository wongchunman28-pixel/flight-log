// Route maps on a canvas, coloured like an aeronautical chart. Uses the d3 and topojson globals.
import { h } from './dom.js';
import { greatCircle, centreLongitude } from './geo.js';

// Two coastlines: a light one for wide maps, a detailed one that is only fetched for close-ups.
const coastlines = new Map();
function coastline(detail) {
  if (!coastlines.has(detail)) {
    const entry = { land: null };
    entry.ready = fetch(`data/land-${detail}.json`).then((r) => r.json()).then((t) => { entry.land = topojson.feature(t, t.objects.land); });
    entry.ready.catch(() => coastlines.delete(detail));
    coastlines.set(detail, entry);
  }
  return coastlines.get(detail);
}
const night = matchMedia('(prefers-color-scheme: dark)');

/**
 * routes: [{ from, to, count }], each end { code, lat, lon }.
 * The map picks its own height, between min and max, from the shape of the routes.
 */
export function routeMap({ routes, label, min = 230, max = 380 }) {
  const canvas = h('canvas', { role: 'img', 'aria-label': label });
  const box = h('div', { class: 'map' }, canvas);
  const visits = new Map();
  for (const r of routes) for (const p of [r.from, r.to]) visits.set(p.code, { ...p, n: (visits.get(p.code)?.n ?? 0) + r.count });
  const airports = [...visits.values()].sort((a, b) => b.n - a.n);
  const lon = centreLongitude(routes.flatMap((r) => greatCircle(r.from, r.to).map((p) => p[0])));
  const lines = { type: 'MultiLineString', coordinates: routes.map((r) => [[r.from.lon, r.from.lat], [r.to.lon, r.to.lat]]) };

  let drawnAt = '';
  const draw = (force) => {
    const w = box.clientWidth;
    if (!w || !canvas.isConnected) return;
    const key = `${w}`;
    if (!force && drawnAt === key) return;
    drawnAt = key;

    const pad = 34;
    const proj = d3.geoNaturalEarth1().rotate([-lon, 0]).precision(0.3);
    const target = routes.length ? lines : { type: 'Sphere' };
    const edge = routes.length ? pad : -20;
    proj.fitExtent([[edge, 0], [w - edge, max - 2 * pad]], target);
    // Don't zoom past roughly 1,500 km across: a lone short hop still needs a coastline for context.
    proj.scale(Math.min(proj.scale(), w * 4.2));
    const [[x0, y0], [x1, y1]] = d3.geoPath(proj).bounds(target);
    const H = Math.round(Math.min(max, Math.max(min, y1 - y0 + 2 * pad)));
    const [tx, ty] = proj.translate();
    proj.translate([tx + w / 2 - (x0 + x1) / 2, ty + H / 2 - (y0 + y1) / 2]).clipExtent([[-5, -5], [w + 5, H + 5]]);

    const dpr = Math.min(3, devicePixelRatio || 1);
    canvas.width = w * dpr;
    canvas.height = H * dpr;
    canvas.style.setProperty('height', `${H}px`);
    const css = getComputedStyle(document.documentElement);
    const c = (n) => css.getPropertyValue(n).trim();
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = c('--water');
    g.fillRect(0, 0, w, H);
    const path = d3.geoPath(proj, g);

    const coast = coastline(proj.scale() > w * 0.45 ? '50m' : '110m');
    const { land } = coast;
    if (!land) coast.ready.then(() => draw(true), () => {});
    if (land) {
      g.beginPath();
      path(land);
      g.fillStyle = c('--land');
      g.fill();
      g.strokeStyle = c('--coast');
      g.lineWidth = 0.6;
      g.stroke();
    }

    const most = Math.max(1, ...routes.map((r) => r.count));
    g.strokeStyle = c('--route');
    g.lineCap = 'round';
    for (const r of [...routes].sort((a, b) => a.count - b.count)) {
      g.beginPath();
      path({ type: 'LineString', coordinates: [[r.from.lon, r.from.lat], [r.to.lon, r.to.lat]] });
      g.lineWidth = most === 1 ? 1.8 : 1.2 + 1.8 * Math.sqrt(r.count / most);
      g.globalAlpha = routes.length > 60 ? 0.7 : 0.9;
      g.stroke();
    }
    g.globalAlpha = 1;

    const at = airports.map((a) => ({ a, p: proj([a.lon, a.lat]) })).filter((x) => x.p);
    const rad = airports.length > 40 ? 2.5 : 3.5;
    for (const { p } of [...at].reverse()) {
      g.beginPath();
      g.arc(p[0], p[1], rad, 0, 7);
      g.fillStyle = c('--surface');
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = c('--field');
      g.stroke();
    }

    // Airport codes, most visited first; one that has no clear space is left out.
    g.font = '700 12px B612, sans-serif';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    const taken = at.map(({ p }) => [p[0] - 4, p[1] - 4, p[0] + 4, p[1] + 4]);
    const hits = (b) => b[0] < 4 || b[2] > w - 4 || b[1] < 4 || b[3] > H - 4 || taken.some((t) => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]);
    for (const { a, p } of at) {
      const tw = g.measureText(a.code).width;
      for (const [x, y] of [[p[0] + 8, p[1]], [p[0] - 8 - tw, p[1]], [p[0] - tw / 2, p[1] - 14], [p[0] - tw / 2, p[1] + 14]]) {
        const b = [x - 1, y - 7, x + tw + 1, y + 7];
        if (hits(b)) continue;
        taken.push(b);
        g.lineWidth = 3;
        g.strokeStyle = c('--land');
        g.strokeText(a.code, x, y);
        g.fillStyle = c('--ink');
        g.fillText(a.code, x, y);
        break;
      }
    }
  };

  const sizes = new ResizeObserver(() => draw(false));
  sizes.observe(box);
  if (!document.fonts.check('700 12px B612')) document.fonts.load('700 12px B612').then(() => draw(true), () => {});
  const onTheme = () => { if (canvas.isConnected) draw(true); else night.removeEventListener('change', onTheme); };
  night.addEventListener('change', onTheme);
  return box;
}

/** Merge flights into routes for the map. Flights with an unknown airport can't be drawn. */
export function routesOf(flights) {
  const m = new Map();
  for (const f of flights) {
    if (!f.fromAp || !f.landedAp || f.from === f.landed) continue;
    const [a, b] = f.from < f.landed ? [f.fromAp, f.landedAp] : [f.landedAp, f.fromAp];
    const k = a.code + b.code;
    if (!m.has(k)) m.set(k, { from: a, to: b, count: 0 });
    m.get(k).count++;
  }
  return [...m.values()];
}
