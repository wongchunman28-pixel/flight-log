// Routes on a globe: painted onto any canvas, and as the one on Overview that turns with a sideways drag. Uses the d3 and topojson globals.
import { h } from './dom.js';
import { atlas } from './map.js';

const RAD = Math.PI / 180;
let lights = null;
let lightsReady = null;
export const loadLights = () => (lightsReady ??= fetch('data/cities.json').then((r) => r.json()).then((x) => {
  // As points on the sphere, so that turning it is only arithmetic.
  lights = x.map(([lon, lat, n]) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), n]);
}));
let graticule = null;

/** Where to look: the middle of the airports, weighted by visits, seen from a little to the south. */
export function viewpoint(airports) {
  if (!airports.length) return [-new Date().getTimezoneOffset() / 4, 8];
  let [x, y, up, all] = [0, 0, 0, 0];
  for (const { lat, lon, n } of airports) {
    x += n * Math.cos(lat * RAD) * Math.cos(lon * RAD);
    y += n * Math.cos(lat * RAD) * Math.sin(lon * RAD);
    up += n * lat;
    all += n;
  }
  return [Math.atan2(y, x) / RAD, Math.max(-35, Math.min(30, up / all - 14))];
}

/** Every airport on these routes with its visits, busiest first. */
export function visited(routes) {
  const m = new Map();
  for (const r of routes) for (const p of [r.from, r.to]) m.set(p.code, { ...p, n: (m.get(p.code)?.n ?? 0) + r.count });
  return [...m.values()].sort((a, b) => b.n - a.n);
}

/**
 * Paint the globe on a clear canvas `w` by `H`, looking at lon, lat, with north `roll` degrees left of up. `c` reads a colour token.
 * `again` is called when something that was still loading has arrived. `near` is for a close look, where
 * city lights are round and glow. Returns the projection.
 */
export function paintGlobe(g, { w, H, R, cx, cy, lon, lat, roll = 0, routes, airports, c, dark, moving = false, fine = false, faded = true, near = false, again }) {
  const proj = d3.geoOrthographic().rotate([-lon, -lat, roll]).translate([cx, cy]).scale(R).clipAngle(90).precision(moving ? 1.5 : 0.4);
  const path = d3.geoPath(proj, g);
  const disc = () => { g.beginPath(); g.arc(cx, cy, R, 0, 7); };
  const radial = (x, y, r0, r1, stops) => {
    const f = g.createRadialGradient(x, y, r0, x, y, r1);
    for (const [at, colour] of stops) f.addColorStop(at, colour);
    return f;
  };

  // Air around the edge, brightest to the upper right where the light comes from.
  g.fillStyle = radial(cx + R * 0.05, cy - R * 0.03, R * 0.94, R * 1.13, [[0, c('--glow')], [0.35, c('--glow-soft')], [1, c('--glow-none')]]);
  g.beginPath();
  g.arc(cx, cy, R * 1.2, 0, 7);
  g.fill();
  disc();
  g.fillStyle = radial(cx - R * 0.3, cy - R * 0.1, R * 0.1, R * 1.35, [[0, c('--sea-a')], [0.7, c('--sea-b')], [1, c('--sea-c')]]);
  g.fill();

  g.save();
  disc();
  g.clip();
  g.beginPath();
  path(graticule ??= d3.geoGraticule().step([15, 15])());
  g.lineWidth = 0.5;
  g.strokeStyle = c('--grid');
  g.stroke();
  const world = atlas(fine && !moving ? '50m' : '110m');
  if (world.land) {
    g.beginPath();
    path(world.land);
    g.fillStyle = c('--ground-land');
    g.fill();
    g.lineWidth = 0.7;
    g.strokeStyle = c('--shore');
    g.stroke();
    g.beginPath();
    path(world.borders);
    g.lineWidth = 0.5;
    g.strokeStyle = c('--border');
    g.stroke();
  } else world.ready.then(again, () => {});

  // Light along the upper right edge.
  const rim = () => {
    disc();
    g.fillStyle = radial(cx - R * 0.16, cy + R * 0.14, R * 0.86, R * 1.21, [[0, c('--glow-none')], [0.6, c('--glow-soft')], [1, c('--glow')]]);
    g.fill();
  };
  if (near) rim(); // close up it would turn the city lights grey, so they go on top
  if (dark) {
    if (!lights) loadLights().then(again, () => {});
    else {
      const [s0, c0, s1, c1] = [Math.sin(lat * RAD), Math.cos(lat * RAD), Math.sin(lon * RAD), Math.cos(lon * RAD)];
      const [sr, cr] = [Math.sin(roll * RAD), Math.cos(roll * RAD)];
      for (const [x, y, z, n] of lights) {
        if (moving && n === 1) continue;
        const ahead = x * c1 + y * s1;
        const up = s0 * z + c0 * ahead;
        if (up < 0.08) continue;
        const [right, high] = [y * c1 - x * s1, c0 * z - s0 * ahead];
        const px = cx + R * (right * cr - high * sr);
        const py = cy - R * (high * cr + right * sr);
        if (py > H) continue;
        const r = [0, 0.45, 0.6, 0.9, 1.25][n];
        if (near) {
          for (const [size, strength, colour] of [[2.7, 0.3, '#ff9f38'], [1.15, 1, n > 2 ? '#ffe3b0' : '#ffc061']]) {
            g.globalAlpha = strength * Math.min(1, up * 1.6);
            g.fillStyle = colour;
            g.beginPath();
            g.arc(px, py, r * size, 0, 7);
            g.fill();
          }
          continue;
        }
        if (n > 2) {
          g.globalAlpha = 0.16 * Math.min(1, up * 2);
          g.fillStyle = '#ffb657';
          g.beginPath();
          g.arc(px, py, r * 3.6, 0, 7);
          g.fill();
        }
        g.globalAlpha = Math.min(1, up * 2) * [0, 0.45, 0.65, 0.9, 1][n];
        g.fillStyle = n > 2 ? '#ffe2ae' : '#f5b25e';
        g.fillRect(px - r, py - r, r * 2, r * 2);
      }
      g.globalAlpha = 1;
    }
  }

  if (!near) rim();
  g.restore();

  const most = Math.max(1, ...routes.map((r) => r.count));
  g.strokeStyle = c('--route');
  g.lineCap = 'round';
  g.globalAlpha = routes.length > 60 ? 0.65 : 0.95;
  for (const r of routes) {
    g.beginPath();
    path({ type: 'LineString', coordinates: [[r.from.lon, r.from.lat], [r.to.lon, r.to.lat]] });
    g.lineWidth = 1.1 + 1.1 * Math.sqrt(r.count / most);
    g.stroke();
  }
  g.globalAlpha = 1;
  for (const a of [...airports].reverse()) {
    const up = Math.sin(lat * RAD) * Math.sin(a.lat * RAD) + Math.cos(lat * RAD) * Math.cos(a.lat * RAD) * Math.cos((a.lon - lon) * RAD);
    if (up <= 0) continue;
    const [x, y] = proj([a.lon, a.lat]);
    const hub = a === airports[0];
    const r = hub ? 5 : airports.length > 40 ? 2.2 : 3.2;
    g.fillStyle = c('--halo');
    g.beginPath();
    g.arc(x, y, r * 1.9, 0, 7);
    g.fill();
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fillStyle = c('--route');
    g.fill();
    g.lineWidth = 1.5;
    g.strokeStyle = c('--dot-edge');
    g.stroke();
  }

  if (!faded) return proj;
  // Let the page show through at the foot and behind the figure on the left.
  g.globalCompositeOperation = 'destination-out';
  const foot = g.createLinearGradient(0, H * 0.62, 0, H);
  foot.addColorStop(0, 'rgb(0 0 0 / 0)');
  foot.addColorStop(0.75, 'rgb(0 0 0 / .92)');
  foot.addColorStop(1, 'rgb(0 0 0 / 1)');
  g.fillStyle = foot;
  g.fillRect(0, H * 0.6, w, H * 0.4 + 1);
  const side = g.createLinearGradient(0, 0, w * 0.42, 0);
  side.addColorStop(0, 'rgb(0 0 0 / .85)');
  side.addColorStop(1, 'rgb(0 0 0 / 0)');
  g.fillStyle = side;
  g.fillRect(0, 0, w * 0.42, H);
  g.globalCompositeOperation = 'source-over';
  return proj;
}

export function globe({ routes, label }, ...over) {
  const canvas = h('canvas', { role: 'img', 'aria-label': label });
  const box = h('div', { class: 'globe' }, canvas, over);
  const airports = visited(routes);
  let [lon, lat] = viewpoint(airports);
  let moving = false;
  let fine = false; // the detailed outline waits until the page is up and the globe is still

  const draw = () => {
    const w = box.clientWidth;
    if (!w || !canvas.isConnected) return;
    const size = Math.min(w, 460);
    const R = size * 0.6;
    const H = Math.round(R * 1.66);
    const cx = w - size * 0.42;
    const cy = R + size * 0.1;
    const dpr = Math.min(moving ? 1.5 : 3, devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.setProperty('height', `${H}px`);
    }
    const css = getComputedStyle(document.documentElement);
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, H);
    paintGlobe(g, { w, H, R, cx, cy, lon, lat, routes, airports, c: (n) => css.getPropertyValue(n).trim(), dark: document.documentElement.dataset.theme === 'dark', moving, fine, again: draw });
  };

  // A sideways drag turns the globe; up and down still scrolls the page.
  let grip = null;
  let frame = 0;
  let settle;
  const redraw = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(draw); };
  canvas.addEventListener('pointerdown', (e) => { if (e.isPrimary && e.button === 0) grip = { x: e.clientX, lon }; });
  canvas.addEventListener('pointermove', (e) => {
    if (!grip || !e.isPrimary) return;
    const dx = e.clientX - grip.x;
    if (!moving && Math.abs(dx) < 4) return;
    if (!moving) canvas.setPointerCapture(e.pointerId);
    moving = true;
    clearTimeout(settle);
    lon = grip.lon - dx / (Math.min(box.clientWidth, 460) * 0.6) / RAD;
    redraw();
  });
  const release = () => {
    grip = null;
    if (moving) settle = setTimeout(() => { moving = false; redraw(); }, 160);
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  new ResizeObserver(draw).observe(box);
  setTimeout(() => {
    if (!canvas.isConnected) return;
    atlas('50m').ready.then(() => { fine = true; if (!moving) redraw(); }, () => {});
  }, 350);
  const onTheme = () => { if (canvas.isConnected) draw(); else removeEventListener('themechange', onTheme); };
  addEventListener('themechange', onTheme);
  return box;
}
