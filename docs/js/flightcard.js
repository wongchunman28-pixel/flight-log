// One flight as a boarding pass, as a picture to share. The drawing sees only what `cardText` hands over and where
// the airports are, so the date and the seat stay off unless asked for, and the booking reference always does.
import { aircraft } from './aircraft.js';
import { distance, hm, weekday } from './format.js';
import { bearing, greatCircle, onward } from './geo.js';
import { paintGlobe } from './globe.js';
import { layer, night, picture } from './picture.js';

const W = 360;
const EDGE = 14; // the dark around the pass
const LEFT = EDGE + 20;
const RIGHT = W - LEFT;
const SECOND = 230; // where the second column starts
const VIEW = { x: 180, y: 166, w: 236, h: 104, horizon: 90, foot: 250 }; // the box the route has to fit in, and how far down the globe goes
const [LEAST, MOST] = [112, 620]; // how small and how large the globe can be

export function cardText(f, units, { date = false, seat = false } = {}) {
  const names = [[f.from, f.fromAp], [f.landed, f.landedAp]].map(([code, ap]) => {
    const [, city, own] = /^(.*?) \((.*)\)$/.exec(ap?.place ?? '') ?? [null, ap?.place ?? '', ''];
    return { code, city, own };
  });
  const plane = f.aircraft?.length > 18 ? aircraft(f.aircraft).type : f.aircraft; // without its maker if that gets too long
  return {
    airline: f.line && f.line.name !== f.code ? f.line.name : '', code: f.code || 'Flight', names,
    date: date ? weekday(f.date) : '',
    facts: [
      [['Distance', f.km > 0 && distance(f.km, units)], ['On board', f.duration && hm(f.duration)]],
      [['Aircraft', plane], ['Seat', seat && (f.seat || f.seatType)]],
    ].map((row) => row.filter(([, v]) => v)).filter((row) => row.length),
  };
}

const RAD = Math.PI / 180;
const onSphere = ({ lon, lat }) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Turn and size the globe so that the route fills the box and the horizon shows above it. North is up,
 * unless the route is so long and runs so near the pole that it only fits lying down.
 */
export function aim(a, b) {
  const line = greatCircle(a, b);
  const [lon, lat] = line[line.length >> 1];
  const mid = { lon, lat };
  const [M, ...route] = [mid, ...line.map(([x, y]) => ({ lon: x, lat: y }))].map(onSphere);
  let best = null;
  for (const up of [0, 20, -20, 40, -40, 60, -60, 80, -80]) {
    for (let tilt = 1; tilt <= 66; tilt += 3) {
      // The eye is over a point on the near side of the route, and the middle of the route is straight up from there.
      const eye = onward(mid, up + 180, tilt);
      const E = onSphere(eye);
      if (Math.min(dot(E, route[0]), dot(E, route.at(-1))) < 0.17) break; // an end is about to go over the edge
      const U = M.map((v, i) => (v - dot(M, E) * E[i]) / Math.sin(tilt * RAD));
      const right = [U[1] * E[2] - U[2] * E[1], U[2] * E[0] - U[0] * E[2], U[0] * E[1] - U[1] * E[0]];
      const [xs, ys] = [route.map((p) => dot(p, right)), route.map((p) => -dot(p, U))];
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const R = Math.min(MOST, Math.max(LEAST, Math.min(VIEW.w / (x1 - x0), VIEW.h / (y1 - y0))));
      const [cx, cy] = [VIEW.x - R * (x0 + x1) / 2, VIEW.y - R * (y0 + y1) / 2];
      const over = Math.max(0, R * (y1 - y0) - VIEW.h, R * (x1 - x0) - VIEW.w);
      const off = Math.abs(cy - R - VIEW.horizon) + 9 * over + Math.abs(up) / 2;
      if (!best || off < best.off) best = { lon: eye.lon, lat: eye.lat, roll: bearing(eye, mid), R, cx, cy, over, off };
    }
    if (best && best.over < 12) break;
  }
  return best;
}

export function flightCard(f, units) {
  const card = picture({ w: W, kind: 'flight-card', fonts: ['200 52px Inter', '300 24px Inter', '400 13px Inter', '500 14px Inter'] });
  const known = [f.fromAp, f.landedAp].filter(Boolean);
  const eye = known.length ? aim(known[0], known.at(-1)) : { lon: 0, lat: 10, roll: 0, R: 150, cx: VIEW.x, cy: VIEW.horizon + 150 };

  /** The globe with the route on it. It stays the same whatever else is shown, so it is drawn only once. */
  let globe = null;
  const world = (c, fine) => {
    if (globe?.fine === fine) return globe.canvas;
    const [canvas, g] = layer(W, VIEW.foot + 12);
    const proj = paintGlobe(g, { w: W, H: VIEW.foot + 40, ...eye, routes: [], airports: [], c, dark: true, fine, faded: false, near: eye.R > 260, again: () => {} });
    const foot = g.createLinearGradient(0, VIEW.foot - 44, 0, VIEW.foot + 12);
    foot.addColorStop(0, 'rgb(0 0 0 / 0)');
    foot.addColorStop(1, 'rgb(0 0 0 / 1)');
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = foot;
    g.fillRect(0, VIEW.foot - 44, W, 56);
    g.globalCompositeOperation = 'source-over';
    const spots = known.map((a) => proj([a.lon, a.lat]));
    if (spots.length > 1) {
      const run = g.createLinearGradient(...spots[0], ...spots[1]);
      run.addColorStop(0, c('--route-start'));
      run.addColorStop(1, c('--route'));
      g.beginPath();
      d3.geoPath(proj, g)({ type: 'LineString', coordinates: known.map((a) => [a.lon, a.lat]) });
      g.lineWidth = 2.2;
      g.lineCap = 'round';
      g.strokeStyle = run;
      g.stroke();
    }
    for (const [x, y] of spots) {
      for (const [r, colour] of [[7.5, c('--halo')], [4, c('--route')]]) {
        g.beginPath();
        g.arc(x, y, r, 0, 7);
        g.fillStyle = colour;
        g.fill();
      }
      g.lineWidth = 1.5;
      g.strokeStyle = c('--dot-edge');
      g.stroke();
    }
    globe = { canvas, fine };
    return canvas;
  };

  /** Draw it with or without the date and the seat. */
  const show = (extras) => {
    const t = cardText(f, units, extras);
    const own = t.names.some((n) => n.own);
    const tear = own ? 356 : 338;
    const stub = t.facts.length * 50; // below the tear line, if there is anything to put there
    const bottom = tear + (stub ? 22 + stub : 0);
    const outline = (g) => {
      const [r, corner, notch] = [W - EDGE, 24, 8];
      g.beginPath();
      g.moveTo(EDGE + corner, EDGE);
      g.arcTo(r, EDGE, r, EDGE + corner, corner);
      if (stub) g.arc(r, tear, notch, -Math.PI / 2, Math.PI / 2, true);
      g.arcTo(r, bottom, r - corner, bottom, corner);
      g.arcTo(EDGE, bottom, EDGE, bottom - corner, corner);
      if (stub) g.arc(EDGE, tear, notch, Math.PI / 2, -Math.PI / 2, true);
      g.arcTo(EDGE, EDGE, EDGE + corner, EDGE, corner);
      g.closePath();
    };

    const paint = ({ g, c, text, fine }) => {
      const [ink, soft] = [c('--ink'), c('--sky-soft')];
      g.save();
      outline(g);
      g.clip();
      g.drawImage(world(c, fine), 0, 0, W, VIEW.foot + 12);
      g.restore();

      const right = (...line) => { g.textAlign = 'right'; text(...line); g.textAlign = 'left'; };
      if (t.airline) text(t.airline, LEFT, 45, 14, 500, soft, t.date ? 166 : 292);
      text(t.code, LEFT, t.airline ? 72 : 58, 24, 300, ink, 150);
      if (t.date) right(t.date, RIGHT, 45, 14, 500, soft, 120);

      const [from, to] = t.names;
      text(from.code, LEFT - 3, 301, 52, 200, ink, 130);
      const x0 = LEFT + g.measureText(from.code).width + 12;
      right(to.code, RIGHT + 3, 301, 52, 200, ink, 130);
      const x1 = RIGHT - g.measureText(to.code).width - 12;
      const leg = g.createLinearGradient(x0, 0, x1, 0);
      leg.addColorStop(0, 'rgb(134 171 255 / 0)');
      leg.addColorStop(0.35, c('--route'));
      g.beginPath();
      g.moveTo(x0, 283);
      g.lineTo(x1, 283);
      g.lineWidth = 1.5;
      g.strokeStyle = leg;
      g.stroke();
      g.beginPath();
      g.arc(x1 - 3.5, 283, 3.5, 0, 7);
      g.fillStyle = c('--route');
      g.fill();
      [[from, LEFT, text], [to, RIGHT, right]].forEach(([n, x, put]) => {
        if (n.city) put(n.city, x, 324, 14, 500, ink, 140);
        if (n.own) put(n.own, x, 341, 13, 400, soft, 140);
      });

      if (stub) {
        g.setLineDash([3.5, 4]);
        g.beginPath();
        g.moveTo(EDGE + 13, tear);
        g.lineTo(W - EDGE - 13, tear);
        g.lineWidth = 1;
        g.strokeStyle = 'rgb(211 224 255 / .4)';
        g.stroke();
        g.setLineDash([]);
      }
      t.facts.forEach((row, i) => row.forEach(([k, v], j) => {
        const [x, y] = [j ? SECOND : LEFT, tear + 30 + i * 50];
        const room = (j === row.length - 1 ? RIGHT : SECOND - 12) - x;
        text(k, x, y, 13, 400, soft, room);
        text(v, x, y + 24, 22, 300, ink, room);
      }));

      outline(g);
      night(g, W, bottom, true);
      outline(g);
      g.lineWidth = 1;
      g.strokeStyle = 'rgb(150 188 255 / .3)';
      g.stroke();
      g.globalCompositeOperation = 'destination-over';
      const dark = g.createLinearGradient(0, 0, 0, bottom + EDGE);
      dark.addColorStop(0, '#070d1d');
      dark.addColorStop(1, '#0b1735');
      g.fillStyle = dark;
      g.fillRect(0, 0, W, bottom + EDGE);
      g.globalCompositeOperation = 'source-over';
    };
    card.show({
      height: bottom + EDGE, paint, name: `flight-${f.from}-${f.landed}.png`,
      label: [`${t.airline} ${t.code}`.trim(), `${from(t)} to ${to(t)}`, t.date, ...t.facts.flat().map(([k, v]) => `${k}: ${v}`)].filter(Boolean).join('. '),
    });
  };
  const said = ({ code, city, own }) => [code, city && `${city}${own ? ` (${own})` : ''}`].filter(Boolean).join(' ');
  const from = (t) => said(t.names[0]);
  const to = (t) => said(t.names[1]);
  show({});
  return { ...card, show };
}
