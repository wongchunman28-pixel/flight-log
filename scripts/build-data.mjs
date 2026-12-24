// Builds airports.json, airlines.json and registrations.json in docs/data/.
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
  best.set(iata, { score, served: r[col.scheduled_service] === 'yes', name: r[col.name], city: r[col.municipality], country: r[col.iso_country], lat: +r[col.latitude_deg], lon: +r[col.longitude_deg] });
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
// How an airport is written under its code: the city it serves, then its own name if that says more.
// The sources give the town an airport stands in (Narita for Tokyo), so the main ones are set by hand.
const PLACES = JSON.parse(readFileSync(new URL('./places.json', import.meta.url), 'utf8'));
const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[ıøłđ]/g, (c) => ({ ı: 'i', ø: 'o', ł: 'l', đ: 'd' })[c]).replace(/['’.]/g, '');
function place(iata, a, city) {
  if (PLACES[iata]) return PLACES[iata];
  const town = city.split(/[,/]/)[0].trim();
  if (!a.served || !town) return town;
  const known = new Set(plain(town).split(/[^a-z0-9]+/));
  const own = a.name.split(' / ')[0].replace(/\(.*?\)|".*?"/g, '').replace(/\b(International|Intl|Regional|Municipal|Domestic|Airport|Airfield|Airstrip|Aerodrome|Aeropuerto|Air Base|Air Force Base|County|City)\b\.?/gi, '')
    .split(/[\s,–-]+/).filter((w) => w && !known.has(plain(w)));
  while (/^(of|de|del|da|do|the|and|at|&|-)$/i.test(own.at(-1) ?? '')) own.pop();
  while (/^(of|the|and|at|&|-)$/i.test(own[0] ?? '')) own.shift();
  const said = own.join(' ');
  return said.length > 2 && said.length <= 20 ? `${town} (${said})` : town; // full names of people say less than they take up
}
const airports = {};
const disagreements = [];
for (const [iata, a] of [...best].sort(([x], [y]) => (x < y ? -1 : 1))) {
  const m = mwgg.get(iata);
  const near = m && Math.abs(m.lat - a.lat) < 0.5 && Math.abs(m.lon - a.lon) < 0.5;
  const looked = tzLookup(a.lat, a.lon);
  const tz = TZ_FIX[iata] ?? (near && isTz(m.tz) ? m.tz : looked);
  if (tz !== looked && isTz(looked) && !sameClock(tz, looked)) disagreements.push(`${iata} ${tz} / ${looked}`);
  const city = (a.city || '').replace(/\s*\(.*\)$/, '');
  const where = place(iata, a, city);
  airports[iata] = [a.name, city, a.country, +a.lat.toFixed(4), +a.lon.toFixed(4), tz, ...(where && where !== city ? [where] : [])];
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

// ---- aircraft registrations: country prefix -> what may follow its hyphen
// Prefixes written without one, like N and JA, are left out.
const registrations = {};
const marks = parseCsv(read('standing-data/registration-prefixes/schema-01/reg-prefixes.csv').replace(/^\uFEFF/, ''));
const mark = Object.fromEntries(marks[0].map((name, i) => [name, i]));
const rows = marks.slice(1).filter((r) => r[mark.Prefix]);
const bare = new Set(rows.filter((r) => !r[mark.FormatTemplate].includes('-')).map((r) => r[mark.Prefix]));
for (const r of rows) {
  const prefix = r[mark.Prefix];
  const rule = r[mark.DecodeFullRegex].replace('?<code>', '?:');
  if (bare.has(prefix)) continue;
  if (!rule.startsWith(`${prefix}-`)) throw new Error(`Unexpected registration rule: ${rule}`);
  (registrations[prefix] ??= []).push(rule.slice(prefix.length + 1));
}
writeFileSync(new URL('registrations.json', out), `{\n${Object.entries(registrations).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v.join('|'))}`).join(',\n')}\n}\n`);

console.log(`${Object.keys(registrations).length} registration prefixes, without a hyphen: ${[...bare].join(' ')}`);
console.log(`${Object.keys(airports).length} airports, ${Object.keys(airlines).length} airlines`);
console.log(`${disagreements.length} airports where the two time zone sources disagree:`, disagreements.join('; '));
