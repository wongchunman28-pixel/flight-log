// Airport and airline lookups. The tables are loaded once, at start.
let airports = {};
let airlines = {};
let byIata = {};

export function setRef(a, l) {
  airports = a;
  airlines = l;
  byIata = {};
  for (const [icao, [name, iata]] of Object.entries(l)) if (iata && !byIata[iata]) byIata[iata] = { icao, name, iata };
}

export async function loadRef() {
  const [a, l] = await Promise.all(['airports', 'airlines'].map((f) => fetch(`data/${f}.json`).then((r) => {
    if (!r.ok) throw new Error(`Could not load ${f}`);
    return r.json();
  })));
  setRef(a, l);
}

const own = (o, k) => (k && Object.hasOwn(o, k) ? o[k] : null);

export function airport(code) {
  const a = own(airports, code);
  if (!a) return null;
  const [name, city, country, lat, lon, tz] = a;
  return { code, name, city: city || name, country, lat, lon, tz };
}

/** Accepts an ICAO code (what Flighty exports) or an IATA code. */
export function airline(code) {
  if (!code) return null;
  const l = own(airlines, code);
  if (l) return { icao: code, name: l[0], iata: l[1] };
  return own(byIata, code) ?? { icao: code, name: code, iata: '', unknown: true };
}

const regions = new Intl.DisplayNames(['en'], { type: 'region' });
export function countryName(code) {
  try { return regions.of(code) ?? code; } catch { return code; }
}
