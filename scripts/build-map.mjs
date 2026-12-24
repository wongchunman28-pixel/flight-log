// Builds the map files in docs/data/.
//
//   node scripts/build-map.mjs <dir>
//
// <dir> must hold these downloads:
//   countries-110m.json, countries-50m.json   from the world-atlas 2.0.2 npm package
//   places.geojson   https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_populated_places_simple.geojson
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const dir = resolve(process.argv[2] ?? '.');
const out = new URL('../docs/data/', import.meta.url);

// Names and ids aren't used, and are most of what isn't outline.
for (const f of ['countries-110m.json', 'countries-50m.json']) {
  const t = JSON.parse(readFileSync(join(dir, f)));
  t.objects.countries.geometries = t.objects.countries.geometries.map(({ type, arcs }) => ({ type, arcs }));
  writeFileSync(new URL(f, out), JSON.stringify(t));
}

// City lights for the globe at night: [longitude, latitude, size 1 to 4] for places over 50,000 people.
const lights = JSON.parse(readFileSync(join(dir, 'places.geojson'))).features.map((f) => f.properties)
  .filter((p) => p.pop_max > 5e4).sort((a, b) => a.pop_max - b.pop_max)
  .map((p) => [+p.longitude.toFixed(1), +p.latitude.toFixed(1), p.pop_max > 5e6 ? 4 : p.pop_max > 1e6 ? 3 : p.pop_max > 2.5e5 ? 2 : 1]);
writeFileSync(new URL('cities.json', out), JSON.stringify(lights));
console.log(`${lights.length} city lights`);
