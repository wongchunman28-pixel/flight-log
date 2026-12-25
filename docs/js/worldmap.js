// The full-screen map: drag, pinch, tap. The world is laid out once on a 1,000-unit square and only moved after that.
import { h } from './dom.js';
import { atlas } from './map.js';
import { visited } from './globe.js';
import { greatCircle, centreLongitude } from './geo.js';

const SIZE = 1000;
const mercator = () => d3.geoMercator().scale(SIZE / (2 * Math.PI)).translate([SIZE / 2, SIZE / 2]).precision(0.05);
const plane = ([lon, lat]) => [(lon + 180) / 360 * SIZE, SIZE / 2 - Math.log(Math.tan(Math.PI / 4 + Math.max(-85, Math.min(85, lat)) * Math.PI / 360)) * SIZE / (2 * Math.PI)];
const wrap = (x) => ((x % SIZE) + SIZE) % SIZE;
const near = (dx) => ((dx % SIZE) + 1.5 * SIZE) % SIZE - SIZE / 2; // the short way round

// Land and borders cut into pieces with their extents, so that only what is on screen gets painted.
const laidOut = new Map();
function pieces(detail) {
  const world = atlas(detail);
  if (!world.land) return null;
  if (!laidOut.has(detail)) {
    const proj = mercator();
    const piece = (geometry) => {
      const p = new Path2D();
      d3.geoPath(proj, p)(geometry);
      return { p, box: d3.geoPath(proj).bounds(geometry) };
    };
    const shapes = (world.land.features ?? [world.land]).flatMap((f) => { const g = f.geometry ?? f; return g.type === 'MultiPolygon' ? g.coordinates.map((c) => ({ type: 'Polygon', coordinates: c })) : [g]; });
    // Antarctica would fill a third of the screen and has nowhere to land.
    laidOut.set(detail, { land: shapes.map(piece).filter(({ box }) => box[0][1] < 705), borders: piece(world.borders) });
  }
  return laidOut.get(detail);
}

/**
 * `start` is a view from before ({ x, y, k, chosen }), to come back to the same place.
 * `onpick` gets { airport } or { route }, or null when nothing is chosen.
 * `flights`, oldest first, is for showing how far the map had come after some of them.
 */
export function worldMap({ routes, flights = [], label, start, onpick, onmove }) {
  const canvas = h('canvas', { role: 'img', 'aria-label': label });
  const airports = visited(routes).map((a) => ({ ...a, at: plane([a.lon, a.lat]) }));
  const lines = routes.map((r) => {
    const p = new Path2D();
    d3.geoPath(mercator(), p)({ type: 'LineString', coordinates: [[r.from.lon, r.from.lat], [r.to.lon, r.to.lat]] });
    return { r, p, points: greatCircle(r.from, r.to, 48).map(plane) };
  });
  const most = Math.max(1, ...routes.map((r) => r.count));
  let w = 0;
  let H = 0;
  let view = start ?? null; // x, y: the point of the square at the middle of the screen; k: pixels per unit
  let chosen = start?.chosen ?? null;
  let frame = 0;
  let part = null; // while replaying: { p, playing, tail }

  const byEnds = new Map(lines.map((l) => [l.r.from.code + l.r.to.code, l]));
  // Each flight with its line, and the points along it in the direction it was flown, not broken at the date line.
  const flown = flights.map((f) => {
    const back = f.from > f.landed;
    const l = byEnds.get(back ? f.landed + f.from : f.from + f.landed);
    return { l, back, from: f.from, to: f.landed };
  });
  const track = ({ l, back }) => {
    const [a, b] = back ? [l.r.to, l.r.from] : [l.r.from, l.r.to];
    const points = greatCircle(a, b, 128).map(plane);
    let x = points[0][0];
    return points.map(([px, py]) => { x += near(px - x); return [x, py]; });
  };
  const reached = new Map(); // which flight first touched each airport
  flown.forEach(({ l, from, to }, i) => { if (l) for (const [c, at] of [[from, i], [to, i + 1]]) if (!(reached.get(c) <= at)) reached.set(c, at); });
  // The land as it was last painted: during a replay only the lines change.
  let ground = { key: '', canvas: null };

  const fit = () => {
    const points = lines.flatMap((l) => l.points);
    if (!points.length) return { x: SIZE / 2, y: SIZE * 0.42, k: Math.max(w, H * 0.5) / SIZE };
    const mid = (centreLongitude(routes.flatMap((r) => greatCircle(r.from, r.to).map((p) => p[0]))) + 180) / 360 * SIZE;
    const xs = points.map((p) => near(p[0] - mid));
    const ys = points.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    return { x: mid + (x0 + x1) / 2, y: (y0 + y1) / 2, k: Math.min((w - 90) / Math.max(8, x1 - x0), (H - 330) / Math.max(8, y1 - y0)) };
  };
  const limit = () => {
    const least = w / SIZE;
    view.k = Math.max(least, Math.min(60, view.k));
    view.x = wrap(view.x);
    const half = Math.min(SIZE / 2, H / 2 / view.k);
    view.y = Math.max(half * 0.8, Math.min(SIZE - half * 0.8, view.y));
  };

  const draw = () => {
    frame = 0;
    if (!canvas.isConnected || !w) return;
    const { x, y, k } = view;
    const dpr = Math.min(fingers.size || part?.playing ? 2 : 3, devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(H * dpr);
    }
    const css = getComputedStyle(document.documentElement);
    const c = (n) => css.getPropertyValue(n).trim();
    const front = canvas.getContext('2d');
    let g = front;

    const detail = k > 1.1 ? '50m' : '110m';
    const world = pieces(detail) ?? pieces('110m');
    if (!atlas(detail).land) atlas(detail).ready.then(redraw, () => {});
    // The same world to the left and right, wherever it shows.
    const copies = [-1, 0, 1].map((n) => n * SIZE).filter((off) => (off + SIZE - x) * k + w / 2 > 0 && (off - x) * k + w / 2 < w);
    const place = (off) => g.setTransform(dpr * k, 0, 0, dpr * k, dpr * (w / 2 + (off - x) * k), dpr * (H / 2 - y * k));
    const key = [x, y, k, w, H, dpr, c('--sea-b'), detail, world === pieces(detail), !!world].join();
    const same = part && ground.key === key;
    if (part && !same) {
      ground = { key, canvas: ground.canvas ?? h('canvas') };
      ground.canvas.width = canvas.width;
      ground.canvas.height = canvas.height;
      g = ground.canvas.getContext('2d');
    }
    if (!same) {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = c('--sea-b');
      g.fillRect(0, 0, w, H);
    }
    for (const off of world && !same ? copies : []) {
      place(off);
      g.fillStyle = c('--ground-land');
      g.strokeStyle = c('--shore');
      g.lineWidth = 0.7 / k;
      for (const { p, box: [[x0, y0], [x1, y1]] } of world.land) {
        if ((x1 + off - x) * k < -w / 2 || (x0 + off - x) * k > w / 2 || (y1 - y) * k < -H / 2 || (y0 - y) * k > H / 2) continue;
        if ((x1 - x0) * k < 1 && (y1 - y0) * k < 1) continue;
        g.fill(p);
        g.stroke(p);
      }
      g.lineWidth = 0.6 / k;
      g.strokeStyle = c('--border');
      g.stroke(world.borders.p);
    }
    if (part) {
      g = front;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(ground.canvas, 0, 0);
      drawPart(g, c, { copies, place, dpr });
      return;
    }
    const lit = ({ r }) => !chosen || (chosen.airport ? r.from.code === chosen.airport || r.to.code === chosen.airport : r === chosen.route || `${r.from.code}${r.to.code}` === chosen.routeKey);
    g.lineCap = 'round';
    g.strokeStyle = c('--route');
    for (const l of lines) {
      g.globalAlpha = lit(l) ? 0.95 : 0.18;
      g.lineWidth = ((chosen && lit(l) ? 1 : 0) + 1.2 + 1.4 * Math.sqrt(l.r.count / most)) / k;
      for (const off of copies) { place(off); g.stroke(l.p); }
    }
    const active = (code) => !chosen || chosen.airport === code || lines.some((l) => lit(l) && (l.r.from.code === code || l.r.to.code === code));
    const shown = airports.flatMap((a) => copies.map((off) => ({ a, on: active(a.code), px: (a.at[0] + off - x) * k + w / 2, py: (a.at[1] - y) * k + H / 2 })));
    drawAirports(g, c, dpr, shown.sort((p, q) => q.on - p.on));
  };

  /** Dots and codes, the most important first; one without clear space for its code waits until you zoom in. */
  const drawAirports = (g, c, dpr, all) => {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const shown = all.filter((p) => p.px > -20 && p.px < w + 20 && p.py > -20 && p.py < H + 20);
    for (const { a, on, px, py } of [...shown].reverse()) {
      g.globalAlpha = on ? 1 : 0.35;
      g.beginPath();
      g.arc(px, py, a.code === chosen?.airport ? 7 : 4.2, 0, 7);
      g.fillStyle = c('--route');
      g.fill();
      g.lineWidth = 1.8;
      g.strokeStyle = c('--dot-edge');
      g.stroke();
    }
    g.font = '600 12px Inter, sans-serif';
    g.textBaseline = 'middle';
    const taken = [];
    const clash = (b) => taken.some((t) => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]);
    for (const { a, on, px, py } of shown) {
      if (!on) continue;
      const tw = g.measureText(a.code).width;
      const spot = [[px + 9, py - 10], [px - 23 - tw, py - 10], [px - tw / 2 - 7, py - 29], [px - tw / 2 - 7, py + 9]].map(([l, t]) => [l, t, l + tw + 14, t + 20]).find((b) => b[0] > 3 && b[2] < w - 3 && !clash(b));
      if (!spot) continue;
      taken.push(spot, [px - 5, py - 5, px + 5, py + 5]);
      g.globalAlpha = 1;
      g.fillStyle = c('--tag');
      g.beginPath();
      if (g.roundRect) g.roundRect(spot[0], spot[1], tw + 14, 20, 10);
      else g.rect(spot[0], spot[1], tw + 14, 20);
      g.fill();
      g.fillStyle = '#10131a';
      g.fillText(a.code, spot[0] + 7, spot[1] + 10.5);
    }
    g.globalAlpha = 1;
  };

  /** The routes flown by then, the latest standing out, and the one in the air as far as it has come. */
  const drawPart = (g, c, { copies, place, dpr }) => {
    const { p, tail } = part;
    const { x, y, k } = view;
    const done = Math.floor(p);
    const times = new Map();
    const latest = new Map();
    for (let i = 0; i < done; i++) if (flown[i].l) { times.set(flown[i].l, (times.get(flown[i].l) ?? 0) + 1); latest.set(flown[i].l, i); }
    g.lineCap = 'round';
    g.strokeStyle = c('--route');
    for (const [l, n] of times) {
      const fresh = Math.max(0, 1 - (p - latest.get(l) - 1) / tail) * (p < flown.length);
      g.globalAlpha = p < flown.length ? 0.5 + 0.45 * fresh : 0.95;
      g.lineWidth = (1.2 + 1.4 * Math.sqrt(n / most) + 1.2 * fresh) / k;
      for (const off of copies) { place(off); g.stroke(l.p); }
    }
    g.globalAlpha = 1;
    const names = () => {
      const shown = airports.filter((a) => reached.get(a.code) <= p).sort((a, b) => reached.get(a.code) - reached.get(b.code));
      drawAirports(g, c, dpr, shown.flatMap((a) => copies.map((off) => ({ a, on: true, px: (a.at[0] + off - x) * k + w / 2, py: (a.at[1] - y) * k + H / 2 }))));
    };
    const now = p > done && flown[done]?.l && flown[done];
    if (!now) { names(); return; }
    const points = track(now);
    const along = (p - done) * (points.length - 1);
    const i = Math.min(points.length - 2, Math.floor(along));
    const head = [0, 1].map((n) => points[i][n] + (points[i + 1][n] - points[i][n]) * (along - i));
    // A line over the date line runs on past the edge of its own world, so look one further each way.
    const worlds = [-2, -1, 0, 1, 2].map((n) => ([px, py]) => [(px + n * SIZE - x) * k + w / 2, (py - y) * k + H / 2]);
    g.save();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.lineJoin = 'round';
    g.lineWidth = 3.2;
    for (const at of worlds) {
      g.beginPath();
      points.slice(0, i + 1).concat([head]).forEach((q, n) => (n ? g.lineTo(...at(q)) : g.moveTo(...at(q))));
      g.stroke();
    }
    g.restore();
    names();
    for (const at of worlds) {
      for (const [r, colour] of [[11, c('--halo')], [5, c('--route')]]) {
        g.beginPath();
        g.arc(...at(head), r, 0, 7);
        g.fillStyle = colour;
        g.fill();
      }
    }
  };
  const redraw = () => { frame ||= requestAnimationFrame(draw); };
  const moved = () => { limit(); redraw(); onmove?.({ ...view, chosen }); };

  /** Zoom by a factor, keeping the point under px, py where it is. */
  const zoom = (by, px = w / 2, py = H / 2) => {
    const [dx, dy, old] = [px - w / 2, py - H / 2, view.k];
    view.k = Math.max(w / SIZE, Math.min(60, old * by));
    view.x += dx / old - dx / view.k;
    view.y += dy / old - dy / view.k;
    moved();
  };
  const choose = (x) => { chosen = x; moved(); onpick(x); };

  const tap = (px, py) => {
    if (part) return; // the map only moves during a replay
    const at = (p) => [near(p[0] - view.x) * view.k + w / 2, (p[1] - view.y) * view.k + H / 2];
    const close = airports.map((a) => { const [ax, ay] = at(a.at); return [Math.hypot(ax - px, ay - py), a]; }).filter(([d]) => d < 24).sort((a, b) => a[0] - b[0])[0];
    if (close) return choose({ airport: close[1].code });
    let best = [16, null];
    for (const l of lines) {
      for (let i = 1; i < l.points.length; i++) {
        const [ax, ay] = at(l.points[i - 1]);
        const [bx, by] = at(l.points[i]);
        if (Math.abs(bx - ax) > SIZE * view.k / 2) continue;
        const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
        const d = Math.hypot(ax + t * (bx - ax) - px, ay + t * (by - ay) - py);
        if (d < best[0]) best = [d, l.r];
      }
    }
    return choose(best[1] && { route: best[1], routeKey: `${best[1].from.code}${best[1].to.code}` });
  };

  const fingers = new Map();
  let press = null; // where and when a possible tap began
  let last = { t: 0 };
  const spot = (e) => { const b = canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const grip = () => {
    const p = [...fingers.values()];
    const mid = [0, 1].map((i) => p.reduce((t, q) => t + q[i], 0) / p.length);
    return { mid, spread: p.length > 1 ? Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) : 0 };
  };
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, spot(e));
    press = fingers.size === 1 ? { at: spot(e), t: e.timeStamp } : null;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!fingers.has(e.pointerId)) return;
    const before = grip();
    fingers.set(e.pointerId, spot(e));
    const now = grip();
    if (press && Math.hypot(now.mid[0] - press.at[0], now.mid[1] - press.at[1]) > 8) press = null;
    if (press) { fingers.set(e.pointerId, press.at); return; }
    view.x -= (now.mid[0] - before.mid[0]) / view.k;
    view.y -= (now.mid[1] - before.mid[1]) / view.k;
    if (before.spread && now.spread) zoom(now.spread / before.spread, ...now.mid);
    else moved();
  });
  const lift = (e) => {
    if (!fingers.delete(e.pointerId)) return;
    if (press && e.type === 'pointerup' && e.timeStamp - press.t < 500) {
      const [px, py] = press.at;
      if (e.timeStamp - last.t < 320 && Math.hypot(px - last.x, py - last.y) < 30) { zoom(2.2, px, py); last = { t: 0 }; } else { tap(px, py); last = { t: e.timeStamp, x: px, y: py }; }
    }
    press = null;
    redraw();
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(-e.deltaY / 300), ...spot(e)); }, { passive: false });

  new ResizeObserver(() => {
    w = canvas.clientWidth;
    H = canvas.clientHeight;
    if (!w || !H) return;
    view ??= fit();
    limit();
    redraw();
  }).observe(canvas);
  document.fonts.load('600 12px Inter').then(redraw, () => {});
  const onTheme = () => { if (canvas.isConnected) redraw(); else removeEventListener('themechange', onTheme); };
  addEventListener('themechange', onTheme);
  /** Show the map as it was after the first p flights, or all of it again with null. */
  const show = (p, how) => {
    part = p === null ? null : { p, ...how };
    if (!part) ground = { key: '', canvas: null };
    redraw();
  };
  return { canvas, zoom, show, clear: () => choose(null), chosen: () => chosen };
}
