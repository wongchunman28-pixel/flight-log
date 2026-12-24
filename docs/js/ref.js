// Airport and airline lookups. The tables are loaded once, at start.
let airports = {};
let airlines = {};
let byIata = {};
let alliances = {};

export function setRef(a, l, x = null) {
  airports = a;
  airlines = l;
  byIata = {}; // the first with a code keeps it: the table is ordered by size
  alliances = x?.members ?? {};
  for (const [icao, [name, iata]] of Object.entries(l)) if (iata && !byIata[iata]) byIata[iata] = { icao, name, iata };
}

export async function loadRef() {
  const tables = await Promise.all(['airports', 'airlines', 'alliances'].map((f) => fetch(`data/${f}.json`).then((r) => {
    if (!r.ok) throw new Error(`Could not load ${f}`);
    return r.json();
  })));
  setRef(...tables);
}

const own = (o, k) => (k && Object.hasOwn(o, k) ? o[k] : null);

export function airport(code) {
  const a = own(airports, code);
  if (!a) return null;
  const [name, city, country, lat, lon, tz, place] = a;
  return { code, name, city: city || name, place: place || city || name, country, lat, lon, tz }; // place: “Tokyo (Narita)”
}

/** Accepts an ICAO code (what Flighty exports) or an IATA code. */
export function airline(code) {
  if (!code) return null;
  const l = own(airlines, code);
  if (l) return { icao: code, name: l[0], iata: l[1] };
  return own(byIata, code) ?? { icao: code, name: code, iata: '', unknown: true };
}

export const NO_ALLIANCE = 'No alliance';
/** The alliance an airline belonged to on the day of the flight. Null if the flight has no airline. */
export function allianceOf(f) {
  if (!f.line) return null;
  const spell = own(alliances, f.line.icao)?.find(([, from, to]) => f.date >= from && (!to || f.date <= to));
  return spell ? spell[0] : NO_ALLIANCE;
}

const regions = new Intl.DisplayNames(['en'], { type: 'region' });
export function countryName(code) {
  try { return regions.of(code) ?? code; } catch { return code; }
}
