// Where the sun stands along a flight: a straight line at a steady speed under a clear sky, so an estimate.
import { bearing, distanceKm, greatCircle } from './geo.js';

const RAD = Math.PI / 180;
const MIN = 60000;
const sin = (deg) => Math.sin(deg * RAD);
const cos = (deg) => Math.cos(deg * RAD);
const turn = (deg) => ((deg % 360) + 540) % 360 - 180; // into -180 to 180

export const HORIZON = -4; // from cruising height the horizon lies lower, so the sun is seen for longer than on the ground
export const NIGHT = -12; // the last light has gone
const HIGH = 65; // above this the sun is overhead, not to one side
const FACING = sin(15); // this close to straight ahead or behind is not to one side either

/** The point of the earth that has the sun straight above it. Good to a fiftieth of a degree for a century around 2000. */
export function sunPoint(ms) {
  const d = (ms - Date.UTC(2000, 0, 1, 12)) / 86400000;
  const g = 357.529 + 0.98560028 * d;
  const l = 280.459 + 0.98564736 * d + 1.915 * sin(g) + 0.02 * sin(2 * g);
  const tilt = 23.439 - 0.00000036 * d;
  const ascension = Math.atan2(cos(tilt) * sin(l), cos(l)) / RAD;
  return { lat: Math.asin(sin(tilt) * sin(l)) / RAD, lon: turn(ascension - 15 * (18.697374558 + 24.06570982441908 * d)) };
}

/** Degrees above the horizon, and the way to look, clockwise from north. */
export function sunFrom(place, ms) {
  const under = sunPoint(ms);
  return { height: 90 - distanceKm(place, under) / 6371.0088 / RAD, way: bearing(place, under) };
}

/** 'left', 'right', 'ahead', 'behind' or 'overhead', for a sun `off` degrees to the right of the nose. */
export function sideOf(height, off) {
  if (height > HIGH) return 'overhead';
  if (Math.abs(sin(off)) < FACING) return cos(off) > 0 ? 'ahead' : 'behind';
  return sin(off) > 0 ? 'right' : 'left';
}

/** When it left the ground and touched it again: as it happened if both are known, else as planned. */
function airborne({ utc: u, divertedTo }) {
  const [out, off] = ['gateOut', 'takeoff'].map((k) => (kind) => u[k + kind]);
  const ends = (kind) => [off(kind) ?? (out(kind) == null ? null : out(kind) + 15 * MIN), u[`landing${kind}`] ?? (u[`gateIn${kind}`] == null ? null : u[`gateIn${kind}`] - 8 * MIN)];
  const actual = ends('Actual');
  if (actual.every((x) => x != null)) return { start: actual[0], end: actual[1], planned: false };
  const sched = ends('Sched');
  return !divertedTo && sched.every((x) => x != null) ? { start: sched[0], end: sched[1], planned: true } : null;
}

/**
 * The sun over a flight, or null if its times or airports don't allow it: `points` once a minute,
 * minutes of each light, minutes of sun on each side, and every sunrise and sunset.
 */
export function skyOf(f) {
  if (f.status === 'canceled' || !f.fromAp || !f.landedAp || f.issues.some((i) => i.startsWith('Check')) || !(f.km > 30)) return null;
  const air = airborne(f);
  const minutes = air && Math.round((air.end - air.start) / MIN);
  // Too short or too long for the distance: the times can't be right.
  if (!(minutes >= 10) || minutes > 1440 || f.km / minutes > 40 || f.km / minutes < 1.5) return null;

  const line = greatCircle(f.fromAp, f.landedAp, minutes).map(([lon, lat]) => ({ lon, lat }));
  let nose = 0;
  const points = line.map((p, i) => {
    if (i < minutes) nose = bearing(p, line[i + 1]);
    const ms = air.start + (air.end - air.start) * i / minutes;
    const { height, way } = sunFrom(p, ms);
    const off = turn(way - nose);
    // How squarely it shines in from one side: 1 is straight in from the right, -1 from the left.
    return { ms, height, off, across: sin(off) * cos(height), side: sideOf(height, off) };
  });

  const light = { day: 0, dusk: 0, night: 0 };
  const sun = { left: 0, right: 0 };
  for (const p of points.slice(0, -1)) {
    light[p.height > HORIZON ? 'day' : p.height > NIGHT ? 'dusk' : 'night']++;
    if (p.height > HORIZON && p.side in sun) sun[p.side]++;
  }
  let events = [];
  for (let i = 1; i < points.length; i++) {
    const up = points[i].height > HORIZON;
    if (up !== points[i - 1].height > HORIZON) events.push({ kind: up ? 'Sunrise' : 'Sunset', minute: i, ms: points[i].ms, side: points[i].side });
  }
  // Near the poles the sun can brush the horizon: down and up again within minutes is neither.
  events = events.filter((e, i) => !(events[i + 1]?.minute - e.minute < 5 || e.minute - events[i - 1]?.minute < 5));
  return { ...air, minutes, points, light, sun, events };
}

/** The side to sit on for each sunrise and sunset, and the one to sit on for shade. Null where it makes no difference. */
export function advice(sky) {
  const { left, right } = sky.sun;
  const [most, least] = [Math.max(left, right), Math.min(left, right)];
  return {
    views: sky.events.filter((e) => e.side === 'left' || e.side === 'right'),
    shade: most >= 20 && most >= 3 * least ? { side: left > right ? 'right' : 'left', sun: left > right ? 'left' : 'right', minutes: most } : null,
  };
}
