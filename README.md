# Flight log

A private flight log for iPhone. It is a small web app that you add to your Home Screen: it works offline, keeps your flights on the device only, and starts from a CSV export of Flighty.

This repository holds the app and public reference data. **Never commit a flight export or a backup here**; `.gitignore` blocks the usual file names.

## Put it on your phone

1. On GitHub: Settings, Pages, "Deploy from a branch", branch `main`, folder `/docs`.
2. Open the Pages address in Safari, tap Share, then Add to Home Screen.
3. Open Flight log **from its icon**, then import. Safari and the installed app keep separate data.
4. In Settings, make a backup and save it to Files. Deleting the app deletes its flights.

Things to check once on the phone, since the automated tests use Chromium, not Safari: import a real export, open the app in airplane mode, and make and restore a backup.

## How it works

Plain HTML, CSS and JavaScript modules in `docs/`, with no build step.

| File | Job |
|---|---|
| `js/csv.js`, `js/import.js` | Read a Flighty CSV by column name; work out what an import changes |
| `js/store.js` | IndexedDB. Each record keeps Flighty's values, your edits, and where you split or joined a trip apart, so an import never overwrites them or brings back a deleted flight |
| `js/flight.js`, `js/timetable.js`, `js/time.js`, `js/geo.js` | Durations, delays and distances from local airport times |
| `js/stats.js` | Every number on Overview, Stats, the airport pages and the year in review |
| `js/trips.js` | Puts flights together into trips, by rules that can be overruled by hand |
| `js/globe.js`, `js/map.js`, `js/charts.js`, `js/views/` | What you see |
| `js/picture.js`, `js/yearcard.js`, `js/flightcard.js` | The year and a single flight as pictures, so that sharing them needs no server |
| `js/milestones.js`, `js/filter.js` | Which flight passed each mark; which flights a list shows |
| `js/worldmap.js`, `js/replay.js` | The full-screen map, and playing your flights on it in order |
| `js/sky.js` | Where the sun stands along a flight, as an estimate |
| `js/theme.js` | Light, dark or automatic |
| `sw.js` | Offline copy |

After changing anything in `docs/`, run `node scripts/stamp-sw.mjs`, or phones won't notice the update.

```bash
npm test                        # logic
npm run test:browser            # whole app in Chromium, needs Playwright
node tests/server.cjs           # try it at http://127.0.0.1:8080/flight-log/
node tests/fixture.mjs          # write a made-up export to tests/
```

`scripts/build-data.mjs` rebuilds the airport and airline lists; its header says what to download first. `scripts/build-map.mjs` does the same for the maps.

## Sources

Airports: [OurAirports](https://ourairports.com/data/) (public domain) and [mwgg/Airports](https://github.com/mwgg/Airports) (MIT), with [tz-lookup](https://www.npmjs.com/package/tz-lookup) (CC0) for missing time zones; the city names under the airport codes are set by hand in `scripts/places.json` for the main airports and worked out from the airport’s name for the rest. Airlines and tail number formats: [VRS standing data](https://github.com/vradarserver/standing-data) (CC0) of 23 December 2026, with closed airlines from [OpenFlights](https://openflights.org/data) (ODbL 1.0; `docs/data/airlines.json` is under the same licence). Alliances: `docs/data/alliances.json` is kept by hand, with the first and last day of each membership; add a line when an airline joins or leaves. Former airline names: `docs/data/airline-names.json` is kept by hand too, with the last day of each name; when an airline is renamed, add its old name there and put the new one in `scripts/airlines-extra.json`. Maps and city lights: [Natural Earth](https://www.naturalearthdata.com/) through [world-atlas](https://github.com/topojson/world-atlas) (ISC). Libraries: d3-geo, d3-array and topojson-client (ISC). Typeface: [Inter](https://github.com/rsms/inter) (OFL 1.1). Licence texts are beside the files.

Not affiliated with Flighty.
