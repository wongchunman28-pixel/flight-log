// Flights put together into trips: away from home and back. What the rules get wrong can be split or joined by hand.
import { airport } from './ref.js';
import { distanceKm } from './geo.js';
import { dayShift, minutesBetween } from './time.js';
import { rank } from './stats.js';

export const NEAR_KM = 100; // an airport this close to home is home too
const CHANGE_MIN = 12 * 60; // on the ground for less than this is changing planes,
const AT_HOME_MIN = 6 * 60; // and at home for less than this
export const LONG_DAYS = 45; // after longer than this in one place, the next flight out is another trip

export const near = (a, b) => a === b || (!!airport(a) && !!airport(b) && distanceKm(airport(a), airport(b)) <= NEAR_KM);
/** “Tokyo” for both NRT and HND. */
export const cityOf = (code) => airport(code)?.place.replace(/ \(.*\)$/, '') ?? code;

const landedAt = (f) => f.utc.gateInActual ?? f.utc.gateInSched ?? f.utc.landingActual ?? f.utc.landingSched ?? null;
const leftOn = (f) => (f.depWall ?? f.date).slice(0, 10);
const cameOn = (f) => (f.arrWall ?? f.date).slice(0, 10);
const daysApart = (a, b) => dayShift(cameOn(a), leftOn(b));

/** The airport trips start from: the one chosen in Settings, or else the one used most. */
export function homeOf(flights, chosen = null) {
  if (chosen) return chosen;
  const real = flights.filter((f) => f.status !== 'canceled');
  const past = real.filter((f) => f.status === 'flown');
  const list = past.length ? past : real;
  const ranks = rank(list, (f) => [f.from, f.landed]);
  const most = ranks.filter((r) => r.count === ranks[0].count).map((r) => r.key);
  return list.findLast((f) => most.includes(f.from))?.from ?? most[0] ?? null; // of several, the one set out from first
}

/** What lies between two flights of a trip: a stay, or only a change of planes. */
function pause(a, b, home) {
  const between = landedAt(a) == null || b.depUtc == null ? null : minutesBetween(landedAt(a), b.depUtc);
  const minutes = between >= 0 ? between : null;
  const nights = minutes != null && minutes < CHANGE_MIN ? 0 : Math.max(0, daysApart(a, b));
  return { at: a.landed, next: b.from, minutes, nights, stay: minutes == null ? nights > 0 : minutes >= CHANGE_MIN, home: near(a.landed, home) && near(b.from, home) };
}

function describe(flights, home) {
  const [first, last] = [flights[0], flights.at(-1)];
  const pauses = flights.slice(1).map((f, i) => pause(flights[i], f, home));
  const returns = near(last.landed, first.from);
  const far = (f) => (first.fromAp && f.landedAp ? distanceKm(first.fromAp, f.landedAp) : 0);
  const furthest = flights.reduce((a, b) => (far(b) > far(a) ? b : a));
  // There and back in a day: the furthest point is where it went, however short the time there.
  const turn = pauses[flights.indexOf(furthest)];
  if (returns && turn && !pauses.some((p) => p.stay)) turn.stay = true;
  // Named after where the time was spent. A trip that doesn't return is also named after its far end.
  const places = [!returns && first.from, ...pauses.flatMap((p) => (p.stay ? [p.at, p.next] : [])), !returns && last.landed].filter((c) => c && !near(c, home));
  const cities = [...new Set((places.length ? places : [furthest.landed]).map(cityOf))];
  const sum = (k) => flights.reduce((t, f) => t + (f[k] ?? 0), 0);
  return {
    id: first.id, flights, pauses, cities, returns,
    title: cities.length > 3 ? `${cities.slice(0, 2).join(', ')} and ${cities.length - 2} more` : cities.join(', '),
    from: leftOn(first), to: cameOn(last), days: Math.max(0, dayShift(leftOn(first), cameOn(last))) + 1,
    km: sum('km'), minutes: sum('duration'),
    status: first.status === 'upcoming' ? 'upcoming' : last.status === 'upcoming' ? 'now' : 'past',
  };
}

/** The flights that weren't canceled, oldest first. Where one of a day has no time, that day goes in the order that makes a route. */
function inOrder(flights, home) {
  const left = flights.filter((f) => f.status !== 'canceled').reverse();
  const out = [];
  while (left.length) {
    let n = 1;
    while (left[n]?.date === left[0].date) n++;
    const day = left.slice(0, n);
    let first = day[0];
    if (n > 1 && day.some((f) => f.depUtc == null)) {
      first = (out.length && day.find((f) => near(f.from, out.at(-1).landed))) || day.find((f) => near(f.from, home)) || day.find((f) => !day.some((x) => x !== f && near(x.landed, f.from))) || first;
    }
    left.splice(left.indexOf(first), 1);
    out.push(first);
  }
  return out;
}

/**
 * Trips, newest first, from flights newest first. A flight can carry a mark set by hand:
 * 'start' makes it the first of a trip, 'join' puts it with the flight before it.
 */
export function tripsOf(flights, home) {
  const list = inOrder(flights, home);
  const trips = [];
  let open = false; // whether the last trip can still go on
  let passing = false; // through home, on the way to somewhere else
  list.forEach((f, i) => {
    const last = trips.at(-1)?.at(-1);
    const moved = () => daysApart(last, f) > LONG_DAYS && !near(f.landed, home);
    if (last && (f.trip === 'join' || (f.trip !== 'start' && open && (passing || !(near(f.from, home) || moved()))))) trips.at(-1).push(f);
    else trips.push([f]);
    const next = list[i + 1];
    const back = near(f.landed, home);
    const wait = back && next?.depUtc != null && landedAt(f) != null && near(next.from, home) && !near(next.landed, home) ? minutesBetween(landedAt(f), next.depUtc) : null;
    passing = wait != null && wait >= 0 && wait < AT_HOME_MIN;
    open = passing || !(back || near(f.landed, trips.at(-1)[0].from));
  });
  return trips.map((t) => describe(t, home)).reverse();
}
