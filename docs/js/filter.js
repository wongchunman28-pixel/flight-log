// What the Flights page is showing, and the way there from a number elsewhere.
import { ON_TIME_MIN } from './flight.js';
import { allianceOf } from './ref.js';
import { routeKey } from './stats.js';

export const WHEN = { all: 'All', past: 'Past', upcoming: 'Upcoming', delayed: 'Delayed' };
export const blankFilter = () => ({ q: '', airline: '', airport: '', year: '', when: 'all', month: '', country: '', alliance: '', route: '' });

/** Go to the flights behind a number. */
export function openFlights(app, conditions) {
  app.filter = { ...blankFilter(), ...conditions };
  app.listShown = 0;
  app.go('flights');
}

/** Everything but the search words. */
export function matches(f, x) {
  return (!x.airline || f.airline === x.airline)
    && (!x.airport || [f.from, f.to, f.landed].includes(x.airport))
    && (!x.year || f.date.startsWith(x.year))
    && (!x.month || f.date.startsWith(x.month))
    && (!x.country || [f.fromAp?.country, f.landedAp?.country].includes(x.country))
    && (!x.alliance || allianceOf(f) === x.alliance)
    && (!x.route || routeKey(f) === x.route)
    && (x.when === 'all' || (x.when === 'upcoming' ? f.status === 'upcoming' : x.when === 'past' ? f.status !== 'upcoming' : f.arrDelay > ON_TIME_MIN));
}
