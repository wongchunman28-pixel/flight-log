// What the sun does outside the window during a flight.
import { h, s } from '../dom.js';
import { hm, clock } from '../format.js';
import { readSeat } from '../seat.js';
import { advice, skyOf, HORIZON, NIGHT } from '../sky.js';
import { utcToWall } from '../time.js';
import { cityOf } from '../trips.js';
import { facts, panel } from './parts.js';

const seatSide = (f) => { const side = readSeat(f.seat, f.aircraft, f.seatType)?.side; return side === 'left' || side === 'right' ? side : null; };
const WHERE = { left: 'on the left', right: 'on the right', ahead: 'straight ahead', behind: 'straight behind', overhead: 'overhead' };
const STEADY = 'Worked out for a straight line at a steady speed under a clear sky, so it’s an estimate.';

/** The time of something in the air, on the clock of the nearer airport. */
function told(f, sky, e) {
  const [ap, code] = e.minute * 2 < sky.minutes ? [f.fromAp, f.from] : [f.landedAp, f.landed];
  return `${clock(utcToWall(e.ms, ap.tz))} ${cityOf(code)} time`;
}

/** The flight from left to right: left windows above the middle, right windows below, and the sun as a line on its side. */
function chart(f, sky, mine) {
  const [W, H, mid] = [320, 128, 64];
  const { points, minutes, events } = sky;
  const x = (i) => i / minutes * W;
  const y = (p) => mid + p.across * (mid - 9);
  const share = (v, a, b) => Math.max(0, Math.min(1, (v - a) / (b - a)));
  const every = Math.max(1, Math.round(minutes / 60));
  const some = points.map((p, i) => ({ p, i })).filter(({ i }) => i % every === 0 || i === minutes);
  const blend = (id, name, strength) => s('linearGradient', { id }, some.map(({ p, i }) => s('stop', { offset: (i / minutes).toFixed(4), class: name, 'stop-opacity': strength(p.height).toFixed(3) })));
  // One line for each stretch with the sun up.
  const runs = [];
  points.forEach((p, i) => {
    if (p.height <= HORIZON) return;
    if (i === 0 || points[i - 1].height <= HORIZON) runs.push([]);
    runs.at(-1).push(`${x(i).toFixed(1)} ${y(p).toFixed(1)}`);
  });
  const sides = Object.entries(sky.sun).filter(([, m]) => m).map(([k, m]) => `${k} for ${hm(m)}`);
  const label = [sides.length ? `Sun on the ${sides.join(', on the ')}` : 'No sun to either side', ...events.map((e) => `${e.kind.toLowerCase()} ${WHERE[e.side]} ${hm(e.minute)} after take off`)].join('; ');
  const side = (k, name) => h('span', { class: mine === k ? 'mine' : null }, name, mine === k && ', your side');
  return h('div', { class: 'windows' },
    side('left', 'Left windows'),
    s('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', role: 'img', 'aria-label': `${label}.` },
      s('defs', {}, blend('w-dusk', 'dusk', (v) => share(v, NIGHT - 3, HORIZON)), blend('w-day', 'day', (v) => share(v, HORIZON, 10))),
      ['night', 'w-dusk', 'w-day'].map((fill, i) => s('rect', { width: W, height: H, ...(i ? { fill: `url(#${fill})` } : { class: fill }) })),
      s('line', { x1: 0, x2: W, y1: mid, y2: mid, class: 'cabin-line' }),
      events.map((e) => s('line', { x1: x(e.minute), x2: x(e.minute), y1: 0, y2: H, class: 'event' })),
      ['sun-edge', 'sun'].map((name) => runs.map((r) => s('path', { d: `M${r.length > 1 ? r.join('L') : `${r[0]}h.1`}`, class: name })))),
    side('right', 'Right windows'),
    h('span', { class: 'ends-of' }, h('span', {}, `${f.from} ${clock(utcToWall(sky.start, f.fromAp.tz))}`), h('span', {}, `${clock(utcToWall(sky.end, f.landedAp.tz))} ${f.landed}`)));
}

/** For the page of a flight. */
export function windowSection(f) {
  const sky = skyOf(f);
  if (!sky) return null;
  const mine = seatSide(f);
  const seen = (side) => `${WHERE[side][0].toUpperCase()}${WHERE[side].slice(1)}${side === mine ? ', your side' : ''}`;
  const { light, sun, events } = sky;
  return h('section', {}, h('h2', {}, 'Out of the window'),
    panel(chart(f, sky, mine), facts([
      ...events.map((e) => [e.kind, seen(e.side), `${told(f, sky, e)}\n${hm(e.minute)} after take off`]),
      ...['left', 'right'].map((k) => [`Sun on the ${k}`, sun[k] >= 5 && hm(sun[k]), k === mine && 'Your side']),
      ['Daylight', light.day > 0 && hm(light.day)], ['Twilight', light.dusk > 0 && hm(light.dusk)], ['Night', light.night > 0 && hm(light.night)],
    ])),
    h('p', { class: 'fine' }, `${light.day ? 'The yellow line is the sun: the further from the middle, the more it shines in on that side. ' : ''}${STEADY}${sky.planned ? ' It goes by the scheduled times.' : ''}${sky.minutes > 480 ? ' Long flights often take a detour, which can shift it a good deal.' : ''}`));
}

/** For the page of the next flight: where to sit. */
export function seatAdvice(f) {
  const sky = skyOf(f);
  if (!sky) return null;
  const { views, shade } = advice(sky);
  const mine = seatSide(f);
  const rows = [
    ...views.map((e) => [`For the ${e.kind.toLowerCase()}`, `Sit on the ${e.side}`, `${told(f, sky, e)}\n${hm(e.minute)} after take off`]),
    ...(shade ? [['For shade', `Sit on the ${shade.side}`, `Sun on the ${shade.sun}\nfor ${hm(shade.minutes)}`]] : []),
  ];
  return h('section', {}, h('h2', {}, 'Out of the window'),
    panel(rows.length ? facts(rows) : h('p', {}, sky.light.day ? 'Either side will do: the sun doesn’t favor one.' : 'Either side will do: the sun is down the whole way.'),
      mine && h('p', { class: 'fine your-seat' }, `Your seat, ${f.seat}, is on the ${mine}.`)),
    h('p', { class: 'fine' }, `${STEADY} Left and right are as you face forward.`));
}
