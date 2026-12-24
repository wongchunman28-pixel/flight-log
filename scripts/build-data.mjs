// Builds docs/data/airports.json and docs/data/airlines.json.
//
//   node scripts/build-data.mjs <dir>
//
// <dir> must hold these downloads:
//   oa.csv            https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/airports.csv
//   mwgg.json         https://raw.githubusercontent.com/mwgg/Airports/master/airports.json
//   standing-data/    https://codeload.github.com/vradarserver/standing-data/tar.gz/refs/heads/main, unpacked
//   of_airlines.dat   https://raw.githubusercontent.com/jpatokal/openflights/master/data/airlines.dat
//   tz.cjs            the tz-lookup 6.1.25 npm package's tz.js, renamed
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { parseCsv } from '../docs/js/csv.js';

const dir = resolve(process.argv[2] ?? '.');
const read = (f) => readFileSync(join(dir, f), 'utf8');
const tzLookup = createRequire(import.meta.url)(join(dir, 'tz.cjs'));
const out = new URL('../docs/data/', import.meta.url);

const validTz = new Map();
function isTz(tz) {
  if (!validTz.has(tz)) {
    try { new Intl.DateTimeFormat('en', { timeZone: tz }); validTz.set(tz, true); } catch { validTz.set(tz, false); }
  }
  return validTz.get(tz);
}
// UTC offset at a fixed instant, to compare two zone names.
const offset = (tz, at) => new Intl.DateTimeFormat('en', { timeZone: tz, timeZoneName: 'longOffset' })
  .formatToParts(at).find((p) => p.type === 'timeZoneName').value;
const sameClock = (a, b) => [Date.UTC(2025, 0, 15), Date.UTC(2025, 6, 15)].every((t) => offset(a, t) === offset(b, t));

// ---- airports
const oa = parseCsv(read('oa.csv'));
const col = Object.fromEntries(oa[0].map((h, i) => [h, i]));
const rank = { large_airport: 5, medium_airport: 4, small_airport: 3, seaplane_base: 2, heliport: 1, closed: -10 };
const best = new Map();
for (const r of oa.slice(1)) {
  const iata = r[col.iata_code];
  if (!/^[A-Z0-9]{3}$/.test(iata ?? '')) continue;
  const score = (rank[r[col.type]] ?? 0) + (r[col.scheduled_service] === 'yes' ? 10 : 0);
  if ((best.get(iata)?.score ?? -99) >= score) continue;
  best.set(iata, { score, name: r[col.name], city: r[col.municipality], country: r[col.iso_country], lat: +r[col.latitude_deg], lon: +r[col.longitude_deg] });
}
const mwgg = new Map();
for (const a of Object.values(JSON.parse(read('mwgg.json')))) {
  if (/^[A-Z0-9]{3}$/.test(a.iata ?? '') && !mwgg.has(a.iata)) mwgg.set(a.iata, a);
}
for (const [iata, a] of mwgg) {
  if (!best.has(iata) && a.lat && a.lon) best.set(iata, { name: a.name, city: a.city, country: a.country, lat: a.lat, lon: a.lon });
}
// Both sources are approximate near borders; these are known corrections to mwgg.
const TZ_FIX = { LSF: 'America/New_York', IXH: 'Asia/Kolkata' };
const airports = {};
const disagreements = [];
for (const [iata, a] of [...best].sort(([x], [y]) => (x < y ? -1 : 1))) {
  const m = mwgg.get(iata);
  const near = m && Math.abs(m.lat - a.lat) < 0.5 && Math.abs(m.lon - a.lon) < 0.5;
  const looked = tzLookup(a.lat, a.lon);
  const tz = TZ_FIX[iata] ?? (near && isTz(m.tz) ? m.tz : looked);
  if (tz !== looked && isTz(looked) && !sameClock(tz, looked)) disagreements.push(`${iata} ${tz} / ${looked}`);
  airports[iata] = [a.name, (a.city || '').replace(/\s*\(.*\)$/, ''), a.country, +a.lat.toFixed(4), +a.lon.toFixed(4), tz];
}
writeFileSync(new URL('airports.json', out), `{\n${Object.entries(airports).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n')}\n}\n`);

// ---- airlines: ICAO code -> [name, IATA code]
// Standing data is kept up to date, so it decides. OpenFlights stopped in the 2010s and only adds
// airlines that have since closed.
const airlines = {};
const standing = parseCsv(read('standing-data/airlines/schema-01/airlines.csv').replace(/^\uFEFF/, ''));
const at = Object.fromEntries(standing[0].map((name, i) => [name, i]));
for (const r of standing.slice(1)) {
  if (/^[A-Z]{3}$/.test(r[at.ICAO] ?? '')) airlines[r[at.ICAO]] = [r[at.Name], /^[A-Z0-9]{2}$/.test(r[at.IATA]) ? r[at.IATA] : ''];
}
const current = new Set(Object.keys(airlines));
for (const r of parseCsv(read('of_airlines.dat').replaceAll('\\N', ''))) {
  const [, name, , iata, icao, , , active] = r;
  if (!/^[A-Z]{3}$/.test(icao ?? '') || icao === 'N/A') continue;
  if (current.has(icao) || (airlines[icao] && active !== 'Y')) continue;
  airlines[icao] = [name, /^[A-Z0-9]{2}$/.test(iata ?? '') ? iata : ''];
}
// Corrections, and closed airlines whose code now belongs to someone obscure.
const extra = JSON.parse(readFileSync(new URL('./airlines-extra.json', import.meta.url), 'utf8'));
Object.assign(airlines, extra);
// Several airlines can share a two-letter code, and ref.js takes the first: our corrections, then whoever flies the most routes.
const routes = (icao) => {
  const file = join(dir, `standing-data/routes/schema-01/${icao[0]}/${icao}-all.csv`);
  return existsSync(file) ? readFileSync(file, 'utf8').split('\n').length : 0;
};
const size = Object.fromEntries(Object.keys(airlines).map((k) => [k, routes(k)]));
const order = Object.keys(airlines).sort((a, b) => (b in extra) - (a in extra) || size[b] - size[a] || current.has(b) - current.has(a) || (a < b ? -1 : 1));
writeFileSync(new URL('airlines.json', out), `{\n${order.map((k) => `${JSON.stringify(k)}:${JSON.stringify(airlines[k])}`).join(',\n')}\n}\n`);

console.log(`${Object.keys(airports).length} airports, ${Object.keys(airlines).length} airlines`);
console.log(`${disagreements.length} airports where the two time zone sources disagree:`, disagreements.join('; '));
