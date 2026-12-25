// Walks through the whole app at iPhone size: node tests/browser.mjs
// Needs Playwright with Chromium. This is not Safari; see the README for what to check on a phone.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { SAMPLE, toCsv, many, flight } from './fixture.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const { serve } = require('./server.cjs');
const csv = (rows) => ({ name: 'FlightyExport-2026-12-24.csv', mimeType: 'text/csv', buffer: Buffer.from(toCsv(rows)) });
const phone = devices['iPhone 13'];
const problems = [];
const browser = await chromium.launch();

async function start(name, options = {}, overrides = {}) {
  const site = await serve(0, overrides);
  const context = await browser.newContext({ ...phone, deviceScaleFactor: 1, ...options });
  context.setDefaultTimeout(10000);
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && problems.push(`${name}: ${m.text()}`));
  context.on('request', (r) => { if (!r.url().startsWith(site.url) && !/^(data|blob):/.test(r.url())) problems.push(`${name}: outside request ${r.url()}`); });
  await page.goto(site.url);
  await page.waitForSelector('h1');
  return { site, context, page };
}
const importFile = async (page, rows) => {
  await page.evaluate(() => { location.hash = 'import'; });
  await page.setInputFiles('#csv', csv(rows));
};
const headline = (page) => page.locator('.headline').first().innerText();
const go = async (page, hash, h1) => { await page.evaluate((x) => { location.hash = x; }, hash); await page.getByRole('heading', { level: 1, name: h1 }).waitFor(); };

async function main() {
  const { site, page, context } = await start('main');
  assert.match(await headline(page), /Bring in your flights/);

  // A wrong file is refused and changes nothing.
  await page.evaluate(() => { location.hash = 'import'; });
  await page.setInputFiles('#csv', { name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\n1,2') });
  await page.getByText('doesn’t look like a Flighty export').waitFor();

  await importFile(page, SAMPLE);
  await page.getByRole('button', { name: 'Import 26 flights' }).click();
  await page.getByText('Imported 26 flights.').waitFor();
  assert.match(await headline(page), /^24\s+flights/);
  await page.getByRole('button', { name: '2023', exact: true }).click();
  assert.match(await headline(page), /^9\s+flights/);
  await page.getByRole('link', { name: 'Stats' }).click();
  await page.getByRole('heading', { name: '2023 by month' }).waitFor();
  await page.getByRole('button', { name: 'All time' }).click();
  assert.match(await headline(page), /^65%\s+on time/);

  // The globe turns with a sideways drag.
  await go(page, 'overview', 'Flight log');
  await page.waitForTimeout(900);
  const picture = () => page.locator('.globe canvas').evaluate((c) => c.toDataURL().length + c.toDataURL().slice(-4000));
  const before = await picture();
  await page.mouse.move(300, 250);
  await page.mouse.down();
  await page.mouse.move(200, 255, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  assert.notEqual(await picture(), before);
  await go(page, 'stats', 'Stats');

  // A ranking leads to its flights.
  await page.getByRole('button', { name: /^Cathay Pacific/ }).click();
  await page.getByText('4 flights found.').waitFor();
  assert.equal(await page.locator('.strip').count(), 4);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.getByRole('searchbox').fill('narita b-17811');
  await page.getByText('3 flights found.').waitFor();
  await page.getByRole('searchbox').fill('br198 23k');
  await page.getByText('1 flight found.').waitFor();
  await page.getByRole('button', { name: 'Clear filters' }).click();

  // An airport leads to its page, and from there to its routes, airlines and flights.
  await go(page, 'stats', 'Stats');
  await page.getByRole('button', { name: /^HKG\s*Hong Kong/ }).click();
  await page.getByRole('heading', { level: 1, name: 'HKG Hong Kong' }).waitFor();
  assert.match(await page.locator('.figures').innerText(), /^Flights\s+4\s+Departures\s+2\s+Arrivals\s+2$/);
  assert.match(await page.locator('.facts').first().innerText(), /First flight\s+11 Jun 2022\s+CX 465, TPE to HKG\s+Latest flight\s+6 Oct 2025\s+CX 408, HKG to TPE\s+Among your airports\s+\d+(st|nd|rd|th) of \d+/);
  assert.match(await page.locator('.facts').last().innerText(), /Departures\s+0%\s+0 of 2 flights\s+Arrivals\s+100%\s+2 of 2 flights/);
  assert.equal(await page.locator('.map canvas').count(), 1);
  await page.getByRole('button', { name: /^TPE\s*Taipei/ }).click();
  await page.getByText('3 flights found.').waitFor();
  await page.getByRole('button', { name: 'Remove filter HKG–TPE' }).click();
  assert.equal(await page.locator('.strip').count(), 26);
  await page.goBack();
  const cathay = page.getByRole('button', { name: /^Cathay Pacific/ });
  await cathay.scrollIntoViewIfNeeded();
  const place = await page.evaluate(() => scrollY);
  assert.ok(place > 0);
  await cathay.click();
  await page.getByText('4 flights found.').waitFor();
  await page.goBack();
  await page.getByRole('heading', { level: 1, name: 'HKG Hong Kong' }).waitFor();
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => scrollY), place); // where it was left
  await page.getByRole('link', { name: '6 Oct 2025' }).click();
  await page.getByRole('heading', { level: 1, name: 'CX 408' }).waitFor();
  await page.locator('.history').getByRole('button', { name: /^HKG\s*4/ }).click();
  await page.getByRole('heading', { level: 1, name: 'HKG Hong Kong' }).waitFor();
  await page.getByRole('button', { name: 'View flights' }).click();
  await page.getByText('4 flights found.').waitFor();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await go(page, 'airport-ZRH', 'ZRH Zurich');
  await page.getByText('You haven’t flown from or to this airport yet.').waitFor();
  await go(page, 'flights', 'Flights');
  await page.getByRole('searchbox').fill('br198 23k');
  await page.getByText('1 flight found.').waitFor();

  // Details, and text from the file is shown as text.
  await page.locator('.strip').click();
  await page.getByRole('heading', { level: 1, name: 'BR 198' }).waitFor();
  assert.match(await page.locator('.notes').innerText(), /"clear", first snow\nof the season/);
  // The booking reference is covered until asked for.
  assert.equal(await page.getByText('ZZTEST').count(), 0);
  await page.getByRole('button', { name: 'Show booking reference' }).click();
  await page.getByText('ZZTEST').waitFor();
  await page.getByRole('button', { name: 'Hide booking reference' }).click();
  assert.equal(await page.getByText('ZZTEST').count(), 0);

  // Edit; an unfinished edit survives leaving; then save.
  await page.getByRole('link', { name: 'Edit' }).click();
  await page.getByLabel('Seat', { exact: true }).fill('1a');
  await page.goBack();
  await page.getByRole('link', { name: 'Edit' }).click();
  await page.getByText('Picked up where you left off.').waitFor();
  assert.equal(await page.getByLabel('Seat', { exact: true }).inputValue(), '1A');
  await page.getByLabel('Notes').fill('<img src=x onerror=alert(1)>');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByText('Changes saved.').waitFor();
  assert.match(await page.locator('.pass').innerText(), /Seat\s+1A\s+Window/);
  assert.equal(await page.locator('.notes img').count(), 0);
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByText('1 flight found.').or(page.getByText('0 flights found.')).waitFor();
  await page.getByRole('button', { name: 'Clear filters' }).click();

  // Delete, undo, delete again.
  const first = page.locator('.strip', { hasText: 'CI 52' });
  await first.click();
  for (const undo of [true, false]) {
    await page.getByRole('button', { name: 'Delete flight' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete flight' }).click();
    await page.getByText('Flight deleted.').waitFor();
    assert.equal(await first.count(), 0);
    if (undo) { await page.getByRole('button', { name: 'Undo' }).click(); await first.click(); }
  }

  // Add by hand, with the airline typed into the flight number.
  await page.getByRole('link', { name: 'Add flight' }).click();
  await page.getByRole('button', { name: 'Add flight' }).click();
  await page.getByText('three-letter code of the departure airport').waitFor();
  await page.getByLabel('Departure date').fill('2021-05-05');
  await page.getByLabel('Flight number').fill('jl802');
  await page.getByLabel('From', { exact: true }).fill('tpe');
  await page.getByLabel('To', { exact: true }).fill('nrt');
  await page.getByRole('button', { name: 'Add flight' }).click();
  await page.getByRole('heading', { level: 1, name: 'JL 802' }).waitFor();
  await page.getByText('Added by hand.').waitFor();

  // Import again: the edit, the deletion and the added flight all hold.
  await importFile(page, SAMPLE.map((r) => (r['Flight Flighty ID'] === 'a01' ? { ...r, 'Dep Gate': 'D9' } : r)));
  await page.getByText('Deleted by you, staying deleted').waitFor();
  await page.getByRole('button', { name: 'Import 1 flight' }).click();
  await page.getByText('Imported 1 flight.').waitFor();
  assert.match(await headline(page), /^24\s+flights/);
  await go(page, 'flights', 'Flights');
  await page.getByRole('searchbox').fill('1a br198');
  await page.getByText('1 flight found.').waitFor();
  await page.locator('.strip').first().click();
  // City and airport under the codes, the clock under the time, and nothing under the map.
  assert.match(await page.locator('.pass').innerText(), /Taipei \(Taoyuan\)\s+[A-Z][\s\S]*Scheduled\s+\d\d:\d\d\s+UTC\+08:00/);
  assert.doesNotMatch(await page.locator('.pass').innerText(), /Great-circle|behind|ahead/);
  assert.match(await page.locator('.pass').innerText(), /6m late[\s\S]*Terminal\s+2\s+Gate\s+D9[\s\S]*12m early[\s\S]*Seat\s+1A\s+Window\s+Cabin\s+Economy/);
  assert.match(await page.locator('#view').innerText(), /Tail number\s+B-17811/); // B17811 in the file
  assert.match(await page.locator('.times').first().innerText(), /Gate out\s+08:50\s+08:56\s+6m late\s+Taxi out\s+15m\s+18m\s+\+3m\s+Take off/);
  await page.getByRole('button', { name: /^TPE to NRT/ }).click();
  await page.getByText('5 flights found.').waitFor();

  // A year in review, and the picture to share.
  await go(page, 'overview', 'Flight log');
  await page.getByRole('button', { name: '2023', exact: true }).click();
  await page.getByRole('link', { name: /^2023\s*Year in review/ }).click();
  await page.getByRole('heading', { level: 1, name: '2023 in review' }).waitFor();
  const label = await page.locator('.year-card canvas').getAttribute('aria-label');
  assert.match(label, /^2023, year in review\. Distance: [\d,]+ km\. Flights: \d+\. On board: \d+ h\. Countries & regions: \d+\./);
  await page.waitForTimeout(900);
  const [shared] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Share this page' }).click()]);
  const png = readFileSync(await shared.path());
  assert.equal(shared.suggestedFilename(), 'flight-log-2023.png');
  assert.deepEqual([png.toString('latin1', 1, 4), png.readUInt32BE(16), png.readUInt32BE(20)], ['PNG', 1080, 1500]);
  await page.getByRole('button', { name: '2022', exact: true }).click();
  await page.getByRole('heading', { level: 1, name: '2022 in review' }).waitFor();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('heading', { level: 1, name: 'Flight log' }).waitFor();
  await page.getByRole('button', { name: 'All time' }).click();

  // Light or dark, whatever the phone says, and kept after a reload.
  await go(page, 'settings', 'Settings');
  const ground = () => page.evaluate(() => [document.documentElement.dataset.theme, getComputedStyle(document.body).backgroundColor, document.querySelector('meta[name=theme-color]').content, localStorage.getItem('theme')]);
  const DARK = ['dark', 'rgb(11, 17, 29)', '#0b111d'];
  const LIGHT = ['light', 'rgb(243, 246, 251)', '#f3f6fb'];
  await page.getByRole('button', { name: 'Dark', exact: true }).click();
  assert.deepEqual(await ground(), [...DARK, 'dark']);
  await page.reload();
  await page.getByRole('button', { name: 'Dark', exact: true, pressed: true }).waitFor();
  assert.deepEqual(await ground(), [...DARK, 'dark']);
  await page.getByRole('button', { name: 'Light', exact: true }).click();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(100);
  assert.deepEqual(await ground(), [...LIGHT, 'light']);
  await page.getByRole('button', { name: 'Automatic' }).click();
  assert.deepEqual(await ground(), [...DARK, 'auto']);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light'); // the news arrives with the next frame
  assert.deepEqual(await ground(), [...LIGHT, 'auto']);

  // Units.
  await page.getByRole('button', { name: 'Miles' }).click();

  // Back up, erase, restore.
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Back up' }).click()]);
  const backup = readFileSync(await download.path());
  await page.getByText(/Last backup:/).waitFor();
  await page.getByRole('button', { name: 'Erase everything' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Erase everything' }).click();
  await page.getByText('0 flights on this device.').waitFor();
  await page.setInputFiles('#restore', { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await page.getByText('isn’t a Flight log backup').waitFor();
  await page.setInputFiles('#restore', { name: 'b.json', mimeType: 'application/json', buffer: backup });
  await page.getByText('Restored 26 flights.').waitFor();
  await page.getByText('CI 52 SYD to TPE').waitFor(); // still listed as deleted
  await go(page, 'overview', 'Flight log');
  assert.match(await headline(page), /^24\s+flights/);
  await page.getByText(' mi').first().waitFor();

  // Offline, after a full reload.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  site.close();
  await context.setOffline(true);
  await page.reload();
  await page.locator('.headline').waitFor();
  assert.match(await headline(page), /^24\s+flights/);
  await go(page, 'trips', 'Trips');
  await page.locator('.outing').first().click();
  await page.locator('.strip').first().click();
  await page.getByRole('link', { name: 'Share picture' }).click();
  await page.getByRole('heading', { level: 1, name: 'Share this flight' }).waitFor();
  await page.waitForTimeout(1200);
  assert.ok(await page.locator('.flight-card canvas').evaluate((c) => c.toDataURL().length) > 200000); // the globe is on it
  await go(page, 'next', 'Next flight');
  await page.getByText('For the sunrise').waitFor();
  await go(page, 'map', 'Map');
  await page.getByRole('button', { name: 'Replay flights' }).click();
  await page.getByText(/^Flight 2 of/).waitFor();
  await context.close();
  console.log('ok  import, stats, search, edit, delete, add, re-import, backup, restore, offline');
}

/** The countdown runs on the airport's clock, and the page moves on when the flight leaves. */
async function upcoming() {
  const { page, site, context } = await start('upcoming', { serviceWorkers: 'block', timezoneId: 'America/New_York' });
  await page.clock.install({ time: new Date('2030-04-30T23:59:30Z') });
  await page.reload();
  await go(page, 'next', 'Next flight');
  await page.getByText('Nothing coming up.').waitFor();
  const soon = flight('n1', 'EVA', '198', 'TPE', 'NRT', '2030-05-02T08:50', '2030-05-02T13:15', { future: true, 'Dep Gate': 'C6', 'Seat': '23K' });
  const after = flight('n2', 'EVA', '197', 'NRT', 'TPE', '2030-05-09T14:15', '2030-05-09T17:10', { future: true });
  const noTime = { 'Date': '2030-05-20', 'Airline': 'EVA', 'Flight': '11', 'From': 'TPE', 'To': 'LAX', 'Flight Flighty ID': 'n3' };
  await importFile(page, [noTime, after, soon]);
  await page.getByRole('button', { name: 'Import 3 flights' }).click();
  await page.getByRole('link', { name: /^BR 198/ }).first().click();
  await page.getByRole('heading', { level: 1, name: 'Next flight' }).waitFor();
  // 08:50 in Taipei is 00:50 UTC.
  assert.equal(await page.getByRole('timer').getAttribute('aria-label'), '1 day, 50 minutes');
  assert.match(await page.locator('.timeline').innerText(), /08:50\s+Gate departure\s+TPE, Gate\s+C6\s+09:05\s+Take off\s+13:05\s+Landing\s+13:15\s+Gate arrival\s+NRT/);
  assert.equal(await page.locator('.strip').count(), 2);
  await page.clock.runFor(61000);
  assert.equal(await page.getByRole('timer').getAttribute('aria-label'), '1 day, 49 minutes');
  await page.clock.fastForward((24 * 60 + 51) * 60000);
  await page.locator('.pass', { hasText: 'BR 197' }).waitFor();
  await page.clock.fastForward(9 * 86400000);
  await page.locator('.pass', { hasText: 'BR 11' }).waitFor();
  assert.match(await page.getByRole('timer').innerText(), /^\d+\s+days$/);
  await context.close();
  site.close();
  console.log('ok  countdown to the next flight, across time zones and past departure');
}

/** What was flown on this day in other years, also after a night with the app left open. Old flights carry the airline's old name. */
async function anniversary() {
  const { page, site, context } = await start('anniversary', { serviceWorkers: 'block', timezoneId: 'Asia/Taipei' });
  await page.clock.install({ time: new Date('2030-05-01T23:00:00+08:00') });
  await page.reload();
  await importFile(page, [...SAMPLE, flight('ka', 'HDA', '488', 'HKG', 'TPE', '2015-05-02T09:15', '2015-05-02T11:00')]);
  await page.getByRole('button', { name: 'Import 27 flights' }).click();
  await page.locator('.headline').waitFor();
  const day = page.locator('section', { has: page.getByRole('heading', { name: /^On this day/ }) });
  assert.deepEqual([await day.getByRole('heading').innerText(), await day.locator('.strip-top b').allTextContents()], ['On this day in 2026', ['BR 192']]);
  await page.getByRole('button', { name: '2026', exact: true }).click(); // a year has no use for it
  assert.equal(await day.count(), 0);
  await page.getByRole('button', { name: 'All time' }).click();
  await page.clock.fastForward(2 * 3600000);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.getByRole('heading', { name: 'On this day', exact: true }).waitFor();
  assert.deepEqual(await day.locator('.strip-top b').allTextContents(), ['NH 993', 'KA 488']);
  await day.locator('.strip').last().click();
  await page.getByRole('heading', { level: 1, name: 'KA 488' }).waitFor();
  assert.match(await page.locator('.pass-head').innerText(), /^Dragonair/);
  assert.match(await page.locator('#view').innerText(), /Airline\s+Dragonair\s+Later Cathay Dragon/);
  await go(page, 'flights', 'Flights');
  assert.ok((await page.getByLabel('airline', { exact: true }).locator('option').allTextContents()).includes('Dragonair'));
  for (const words of ['dragonair', 'cathay dragon']) {
    await page.getByRole('searchbox').fill(words);
    await page.getByText('1 flight found.').waitFor();
    await page.getByRole('button', { name: 'Clear filters' }).click();
  }
  await context.close();
  site.close();
  console.log('ok  on this day, a new day, former airline names');
}

async function update() {
  const sw = readFileSync(new URL('../docs/sw.js', import.meta.url), 'utf8');
  const files = {};
  const { page, site, context } = await start('update', {}, files);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  files['/sw.js'] = sw.replace(/VERSION = '\w+'/, "VERSION = 'next'");
  await page.reload();
  const notice = page.getByText('An update is ready.');
  await notice.waitFor();
  // Moving on hides the notice, coming home brings it back.
  await go(page, 'import', 'Import from Flighty');
  assert.equal(await notice.isVisible(), false);
  await page.evaluate(() => { location.hash = 'overview'; });
  await notice.waitFor();
  await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Update now' }).click()]);
  await page.waitForSelector('h1');
  await page.waitForFunction(async () => (await caches.keys()).join() === 'flight-log-next');

  // Settings names the version and finds the next one when asked.
  await go(page, 'settings', 'Settings');
  await page.getByText('Version next').waitFor();
  await page.getByRole('button', { name: 'Check for updates' }).click();
  await page.getByText('You have the latest version, next.').waitFor();
  files['/sw.js'] = sw.replace(/VERSION = '\w+'/, "VERSION = 'third'");
  await page.getByRole('button', { name: 'Check again' }).click();
  await page.getByText('A new version has been downloaded.').waitFor();
  await Promise.all([page.waitForEvent('load'), page.locator('#view').getByRole('button', { name: 'Update now' }).click()]);
  await page.getByText('Version third').waitFor();

  // Coming back to an app that was left open looks for a new version too.
  await page.waitForTimeout(3000); // the browser's own check after loading is over by now
  files['/sw.js'] = sw.replace(/VERSION = '\w+'/, "VERSION = 'fourth'");
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await notice.waitFor();
  await context.close();
  site.close();
  console.log('ok  update offered and applied');
}

async function extras() {
  const { page, site, context } = await start('extras', { serviceWorkers: 'block' });
  await importFile(page, SAMPLE);
  await page.getByRole('button', { name: /^Import 26/ }).click();
  await page.locator('.headline').waitFor();

  // Map: open, drag, zoom, choose an airport, see its flights, come back to the same place.
  await page.getByRole('link', { name: 'Open map' }).click();
  await page.getByRole('heading', { level: 1, name: 'Map' }).waitFor();
  await page.waitForTimeout(900);
  const picture = () => page.locator('.world canvas').evaluate((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let t = 7; for (let i = 0; i < d.length; i += 404) t = (t * 31 + d[i]) >>> 0; return t; });
  const a = await picture();
  await page.mouse.move(200, 400);
  await page.mouse.down();
  await page.mouse.move(120, 430, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  const b = await picture();
  assert.notEqual(a, b);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.waitForTimeout(900);
  assert.notEqual(await picture(), b);
  assert.equal(await page.locator('.sheet').isVisible(), false);
  // Two fingers: pinching out brings the map closer.
  const cdp = await context.newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const beforePinch = await picture();
  await touch('touchStart', [[170, 400], [220, 400]]);
  for (let i = 1; i <= 5; i++) await touch('touchMove', [[170 - i * 12, 400], [220 + i * 12, 400]]);
  await touch('touchEnd', []);
  await page.waitForTimeout(300);
  assert.notEqual(await picture(), beforePinch);
  assert.equal(await page.locator('.sheet').isVisible(), false); // a pinch chooses nothing
  // With one year chosen the map fits it, so its airports are on screen: tap around until one answers. Taps closer than 30 px would zoom.
  await page.getByRole('button', { name: '2025', exact: true }).click();
  await page.waitForTimeout(900);
  let hit = false;
  for (let y = 160; y < 540 && !hit; y += 30) for (let x = 25; x < 380 && !hit; x += 30) { await page.mouse.click(x, y); await page.waitForTimeout(5); hit = await page.locator('.sheet a').isVisible(); }
  assert.ok(hit, 'no airport on the map could be chosen');
  assert.match(await page.locator('.sheet').innerText(), /^(HKG Hong Kong|TPE Taipei \(Taoyuan\))\s+2 flights/);
  // Its name leads to the airport's page.
  await page.locator('.sheet a').click();
  await page.getByRole('heading', { level: 1, name: /^(HKG Hong Kong|TPE Taipei \(Taoyuan\))$/ }).waitFor();
  await page.goBack();
  await page.getByRole('button', { name: 'View flights' }).click();
  await page.getByText('2 flights found.').waitFor();
  await page.goBack();
  await page.locator('.sheet').waitFor(); // still chosen
  await page.getByRole('button', { name: 'Close' }).click();
  await page.locator('.sheet').waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'All time' }).click();

  // An airport has the same name on every page as on the flight's card.
  await go(page, 'stats', 'Stats');
  await page.getByRole('button', { name: /^TPE\s*Taipei \(Taoyuan\)/ }).waitFor();
  await go(page, 'flights', 'Flights');
  const menu = await page.getByLabel('airport', { exact: true }).locator('option').allTextContents();
  for (const name of ['HND Tokyo (Haneda)', 'NRT Tokyo (Narita)', 'TSA Taipei (Songshan)', 'HKG Hong Kong']) assert.ok(menu.includes(name), `${name} not in ${menu}`);
  await page.evaluate(() => { location.hash = 'year-2023'; });
  await page.locator('.v-year').getByText(/^Taipei \(Taoyuan\)/).waitFor();
  await page.evaluate(() => { location.hash = 'new'; });
  await page.getByLabel('From', { exact: true }).fill('nrt');
  await page.getByText('Tokyo (Narita), Narita International Airport').waitFor();
  await page.goBack();

  // Month by month.
  await go(page, 'stats', 'Stats');
  await page.getByRole('button', { name: 'May 2023: 2 flights' }).click();
  await page.locator('.readout').getByRole('button', { name: 'View flights' }).click();
  await page.getByText('2 flights found.').waitFor();
  await page.getByRole('button', { name: 'Remove filter May 2023' }).click();
  assert.equal(await page.locator('.strip').count(), 26);

  // Quick groups, alone and with a search.
  // The middle of each strip is the time on board, but for the flights that never got there.
  const middles = () => page.locator('.strip .mid').allTextContents();
  assert.deepEqual((await middles()).filter((t) => !/^(\d+h )?\d+m$/.test(t)).sort(), ['Canceled', 'Diverted to LGW']);
  await page.getByRole('button', { name: 'Upcoming', exact: true }).click();
  assert.equal(await page.locator('.strip').count(), await page.locator('.strip.upcoming').count());
  await page.getByRole('button', { name: 'Delayed', exact: true }).click();
  const late = await page.locator('.strip').count();
  assert.ok((await middles()).every((t) => / late$/.test(t)));
  assert.match((await page.locator('.strip .plane').allTextContents()).join(), /B789,/);
  await page.getByRole('searchbox').fill('eva');
  await page.waitForFunction((n) => document.querySelectorAll('.strip').length < n, late);
  assert.ok(await page.locator('.strip').count() > 0);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  assert.equal(await page.getByRole('button', { name: 'All', exact: true }).getAttribute('aria-pressed'), 'true');

  // Alliance and country lead to as many flights as they say.
  await go(page, 'stats', 'Stats');
  await page.getByRole('button', { name: /^oneworld\s*6 flights, 25%/ }).click();
  await page.getByText('6 flights found.').waitFor();

  // Milestones.
  await go(page, 'stats', 'Stats');
  await page.getByRole('link', { name: /Milestones/ }).click();
  await page.getByRole('heading', { level: 1, name: 'Milestones' }).waitFor();
  assert.match(await page.locator('.moon-card').innerText(), /27%\s+of the way to the Moon[\s\S]*3 times around the Earth/);
  await page.getByRole('link', { name: /^100,000 km/ }).click();
  await page.getByRole('heading', { level: 1, name: 'BR 192' }).waitFor();
  await context.close();
  site.close();
  console.log('ok  map, months, quick groups, alliances, milestones');
}

/** Flights as trips: the list, one trip, splitting and joining by hand, the home airport, and all of it in a backup. */
async function trips() {
  const { page, site, context } = await start('trips', { serviceWorkers: 'block' });
  await importFile(page, SAMPLE);
  await page.getByRole('button', { name: /^Import 26/ }).click();
  await page.locator('.headline').waitFor();
  await go(page, 'flights', 'Flights');
  await page.getByRole('link', { name: 'Trips', exact: true }).click();
  await page.getByRole('heading', { level: 1, name: 'Trips' }).waitFor();
  assert.equal(await page.locator('.tabs a[aria-current=true]').innerText(), 'Flights');
  const titles = () => page.locator('.outing strong').allTextContents();
  const all = await titles();
  assert.deepEqual(all, ['Los Angeles', 'Tokyo', 'Hong Kong', 'Tokyo', 'London', 'Singapore, Sydney', 'Tokyo, Okinawa', 'San Francisco, New York', 'London, Paris', 'Tokyo']);
  assert.match(await page.locator('.outing').first().innerText(), /^Los Angeles\s+One way\s+TPE\s+LAX\s+1 Feb 2099\s+10,922 km$/);

  // One trip: its figures, its map, and the days between its flights.
  const london = page.locator('.outing').nth(4);
  await london.scrollIntoViewIfNeeded();
  const place = await page.evaluate(() => scrollY);
  await london.click();
  await page.getByRole('heading', { level: 1, name: 'London' }).waitFor();
  assert.match(await page.locator('.figures').innerText(), /^Days\s+12\s+Distance\s+20,641 km\s+On board\s+\d+ h$/);
  const pauses = () => page.locator('.pause > span').allTextContents();
  assert.deepEqual(await pauses(), ['Connection in Istanbul, 2h 36m', '9 nights in London']);
  assert.equal(await page.locator('.map canvas').count(), 1);

  // Split it, take that back, split it again. It holds after a reload.
  const split = async () => { await page.getByRole('button', { name: 'Split or join trips' }).click(); await page.getByRole('button', { name: /^Split before/ }).last().click(); await page.getByText('Trip split.').waitFor(); };
  await split();
  assert.equal(await page.locator('.strip').count(), 2);
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.waitForFunction(() => document.querySelectorAll('.strip').length === 3);
  await split();
  await page.reload();
  await page.getByText('one way', { exact: false }).first().waitFor();
  assert.deepEqual(await pauses(), ['Connection in Istanbul, 2h 36m']);
  await page.goBack();
  await page.getByRole('heading', { level: 1, name: 'Trips' }).waitFor();
  assert.equal((await titles()).length, all.length + 1);

  // Join it again, starting from the later flight. A flight leads to its trip.
  await page.locator('.outing').nth(4).click();
  await page.locator('.strip').click();
  await page.getByRole('heading', { level: 1, name: /^BR / }).waitFor();
  assert.match(await page.locator('.trip-link').innerText(), /^Trip: London\s+One way, 20–21 Feb 2024, 1 flight$/);
  await page.locator('.trip-link').click();
  await page.getByRole('button', { name: 'Split or join trips' }).click();
  await page.getByRole('button', { name: 'Join the trip before' }).click();
  await page.getByText('Trips joined.').waitFor();
  assert.deepEqual(await pauses(), ['Connection in Istanbul, 2h 36m', '9 nights in London']);

  // Deleting the flight that the address names still leads back to the trip.
  await page.locator('.strip').last().click();
  await page.getByRole('button', { name: 'Delete flight' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete flight' }).click();
  await page.getByText('Flight deleted.').waitFor();
  assert.equal(await page.locator('.strip').count(), 2);
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.waitForFunction(() => document.querySelectorAll('.strip').length === 3);

  // Seen from another home, the same flights make other trips. The choice and the marks are in the backup.
  await go(page, 'settings', 'Settings');
  assert.match(await page.getByLabel('Home airport').locator('option').first().innerText(), /^Automatic: TPE Taipei \(Taoyuan\)$/);
  await page.getByLabel('Home airport').selectOption('LHR');
  await page.getByText('Home airport changed.').waitFor();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Back up' }).click()]);
  const backup = readFileSync(await download.path());
  assert.deepEqual([JSON.parse(backup).home, JSON.parse(backup).flights.filter((r) => r.trip).map((r) => r.trip)], ['LHR', ['join']]);
  await go(page, 'trips', 'Trips');
  const elsewhere = await titles();
  assert.notDeepEqual(elsewhere, all);
  await go(page, 'settings', 'Settings');
  await page.getByRole('button', { name: 'Erase everything' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Erase everything' }).click();
  await page.getByText('0 flights on this device.').waitFor();
  assert.equal(await page.getByLabel('Home airport').count(), 0);
  await go(page, 'trips', 'Trips');
  await page.getByText('No trips yet.').waitFor();
  await go(page, 'settings', 'Settings');
  await page.setInputFiles('#restore', { name: 'b.json', mimeType: 'application/json', buffer: backup });
  await page.getByText('Restored 26 flights.').waitFor();
  assert.equal(await page.getByLabel('Home airport').inputValue(), 'LHR');
  await go(page, 'trips', 'Trips');
  assert.deepEqual(await titles(), elsewhere);
  await go(page, 'settings', 'Settings');
  await page.getByLabel('Home airport').selectOption('');
  await go(page, 'trips', 'Trips');
  assert.deepEqual(await titles(), all);
  assert.ok(place > 0);
  await context.close();
  site.close();
  console.log('ok  trips: list, split, join, home airport, backup');
}

/** The picture of one flight: what is on it, what stays off, and the file that goes out. */
async function sharing() {
  const { page, site, context } = await start('sharing', { serviceWorkers: 'block' });
  await importFile(page, SAMPLE);
  await page.getByRole('button', { name: /^Import 26/ }).click();
  await page.locator('.headline').waitFor();
  await go(page, 'flights', 'Flights');
  await page.getByRole('searchbox').fill('br198 23k');
  await page.getByText('1 flight found.').waitFor();
  await page.locator('.strip').click();
  await page.getByRole('link', { name: 'Share picture' }).click();
  await page.getByRole('heading', { level: 1, name: 'Share this flight' }).waitFor();
  const canvas = page.locator('.flight-card canvas');
  const label = () => canvas.getAttribute('aria-label');
  const plain = 'EVA Air BR 198. TPE Taipei (Taoyuan) to NRT Tokyo (Narita). Distance: 2,181 km. On board: 3h 7m. Aircraft: Boeing 787-10';
  assert.equal(await label(), plain);
  await page.waitForTimeout(1200);
  const pixels = () => canvas.evaluate((c) => c.toDataURL().length + c.toDataURL().slice(-3000));
  const seen = new Set([await pixels()]);
  await page.getByText('Show the date').click(); // anywhere on the line
  assert.match(await label(), /\. (Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d+ [A-Z][a-z]+ \d{4}\. Distance/);
  seen.add(await pixels());
  await page.getByRole('switch', { name: 'Show the seat' }).check();
  assert.match(await label(), /Seat: 23K$/);
  seen.add(await pixels());
  assert.equal(seen.size, 3); // each choice shows in the picture itself
  for (const never of ['ZZTEST', '08:50', '17811', 'snow']) assert.ok(!(await label()).includes(never), never);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Share picture' }).click()]);
  assert.equal(file.suggestedFilename(), 'flight-TPE-NRT.png');
  const png = readFileSync(await file.path());
  assert.deepEqual([png.toString('latin1', 1, 4), png.readUInt32BE(16)], ['PNG', 1080]);
  // Hidden again the next time.
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('heading', { level: 1, name: 'BR 198' }).waitFor();
  await page.getByRole('link', { name: 'Share picture' }).click();
  await canvas.waitFor();
  assert.equal(await label(), plain);
  assert.equal(await page.getByRole('switch', { checked: true }).count(), 0);
  // A canceled flight has nothing to show.
  await go(page, 'flights', 'Flights');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.locator('.strip.canceled').first().click();
  await page.getByRole('link', { name: 'Edit' }).waitFor();
  assert.equal(await page.getByRole('link', { name: 'Share picture' }).count(), 0);
  await context.close();
  site.close();
  console.log('ok  the picture of one flight, with the date and seat hidden until asked for');
}

/** The sun on the page of a flight, and where to sit on the next one. */
async function outside() {
  const { page, site, context } = await start('outside', { serviceWorkers: 'block' });
  await importFile(page, SAMPLE);
  await page.getByRole('button', { name: /^Import 26/ }).click();
  await page.locator('.headline').waitFor();
  const part = page.locator('section', { has: page.getByRole('heading', { name: 'Out of the window' }) });
  const open = async (code) => { await go(page, 'flights', 'Flights'); await page.getByRole('searchbox').fill(code); await page.waitForFunction((x) => { const all = document.querySelectorAll('.strip'); return all.length === 1 && all[0].textContent.startsWith(x); }, code); await page.locator('.strip').click(); await page.getByRole('heading', { level: 1, name: code }).waitFor(); };
  await open('BR 68');
  assert.match(await part.innerText(), /Right windows, your side\s+LHR 22:01\s+21:23 TPE\s+Sunrise\s+Straight ahead\s+\d\d:\d\d London time\s+\d+h \d+m after take off\s+Sunset\s+On the right, your side\s+\d\d:\d\d Taipei time[\s\S]*Sun on the right[\s\S]*Daylight[\s\S]*Night[\s\S]*estimate/);
  assert.match(await part.locator('svg').getAttribute('aria-label'), /^Sun on the right for .*; sunrise straight ahead .*; sunset on the right .* after take off\.$/);
  assert.equal(await part.locator('.sun').count(), 1);
  await open('CX 408'); // all in the dark
  assert.match(await part.innerText(), /Night\s+1h/);
  assert.ok(!/yellow|Daylight|Sunset/.test(await part.innerText()));
  await go(page, 'flights', 'Flights');
  await page.getByRole('searchbox').fill('');
  await page.locator('.strip.canceled').first().click();
  await page.getByRole('link', { name: 'Edit' }).waitFor();
  assert.equal(await part.count(), 0); // canceled
  await go(page, 'next', 'Next flight');
  assert.match(await part.innerText(), /For the sunrise\s+Sit on the right\s+\d\d:\d\d Los Angeles time[\s\S]*For shade\s+Sit on the left\s+Sun on the right[\s\S]*Your seat, 9A, is on the left\./);
  await context.close();
  site.close();
  console.log('ok  sunrise, sunset and seat advice');
}

/** Playing the flights on the map: it runs, stops, goes where the slider says, and leaves the map as it was. */
async function replaying() {
  const { page, site, context } = await start('replaying', { serviceWorkers: 'block' });
  await importFile(page, SAMPLE);
  await page.getByRole('button', { name: /^Import 26/ }).click();
  await page.locator('.headline').waitFor();
  await go(page, 'map', 'Map');
  await page.waitForTimeout(700);
  const picture = () => page.locator('.world canvas').evaluate((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let t = 7; for (let i = 0; i < d.length; i += 404) t = (t * 31 + d[i]) >>> 0; return t; });
  const says = () => page.locator('.replay small').innerText();
  const slider = page.getByRole('slider', { name: 'Flights so far' });
  await page.getByRole('button', { name: 'Replay flights' }).click();
  await page.waitForFunction(() => /^Flight 2 of 24/.test(document.querySelector('.replay small').textContent));
  await page.getByRole('button', { name: 'Pause' }).click();
  const [words, seen] = [await says(), await picture()];
  await page.waitForTimeout(400);
  assert.deepEqual([await says(), await picture()], [words, seen]); // stands still
  // The arrow keys go a flight at a time, and the distance adds up to the same as on Overview.
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  assert.match(await slider.getAttribute('aria-valuetext'), /^June 2022, Flight 2 of 24, 4,363 km$/);
  await page.waitForTimeout(100);
  assert.notEqual(await picture(), seen);
  // The map still moves, and a tap chooses nothing.
  const still = await picture();
  await page.mouse.move(200, 300);
  await page.mouse.down();
  await page.mouse.move(130, 330, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(100);
  assert.notEqual(await picture(), still);
  for (let x = 40; x < 380; x += 35) await page.mouse.click(x, 330);
  assert.equal(await page.locator('.sheet').isVisible(), false);
  await slider.evaluate((e) => { e.value = 23.2; e.dispatchEvent(new Event('input')); });
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'Play', exact: true }).waitFor(); // stops by itself at the end
  assert.match(await page.locator('.replay').innerText(), /^May 2026\s+Flight 24 of 24, 103,939 km$/);
  await page.getByRole('button', { name: 'Close replay' }).click();
  await page.getByRole('button', { name: 'Replay flights' }).waitFor();
  assert.equal(await page.locator('.replay').isVisible(), false);
  // One year plays that year only, and leaving in the middle is no trouble.
  await page.getByRole('button', { name: '2025', exact: true }).click();
  await page.getByRole('button', { name: 'Replay flights' }).click();
  await page.waitForFunction(() => /^October 2025Flight \d of 2,/.test(document.querySelector('.replay div').textContent));
  await go(page, 'flights', 'Flights');
  await page.waitForTimeout(200);
  // With reduced motion there is no line on its way: whole flights only.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await go(page, 'map', 'Map');
  await page.getByRole('button', { name: 'All time' }).click();
  await page.getByRole('button', { name: 'Replay flights' }).click();
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.waitForTimeout(300);
  await slider.evaluate((e) => { e.value = 6; e.dispatchEvent(new Event('input')); });
  await page.waitForTimeout(100);
  const six = [await says(), await picture()];
  await slider.evaluate((e) => { e.value = 6.7; e.dispatchEvent(new Event('input')); });
  await page.waitForTimeout(100);
  assert.deepEqual([await says(), await picture()], six);
  await context.close();
  site.close();
  console.log('ok  replay: play, pause, slider, one year, reduced motion');
}

async function layout() {
  for (const width of [320, 390, 430]) {
    const { page, site, context } = await start(`layout ${width}`, { viewport: { width, height: 700 }, serviceWorkers: 'block' });
    const long = { ...SAMPLE[0], 'Flight Flighty ID': 'long', 'Airline': 'ZQX', 'Flight': 'ZQX9999X', 'From': 'QQX', 'Notes': 'x'.repeat(300), 'Aircraft Type Name': 'A very long aircraft type name that goes on and on', 'Seat Type': 'Jumpseat' };
    await importFile(page, [...SAMPLE, long]);
    await page.getByRole('button', { name: /^Import 27/ }).click();
    await page.locator('.headline').waitFor();
    const id = await page.evaluate(() => new Promise((ok) => { indexedDB.open('flight-log').onsuccess = (e) => { e.target.result.transaction('flights').objectStore('flights').getAll().onsuccess = (r) => ok(r.target.result.find((x) => x.imported.flightyId === 'long').id); }; }));
    const plain = await page.evaluate(() => new Promise((ok) => { indexedDB.open('flight-log').onsuccess = (e) => { e.target.result.transaction('flights').objectStore('flights').getAll().onsuccess = (r) => ok(r.target.result.find((x) => x.imported.flightyId === 'b03').id); }; }));
    for (const hash of [`flight-${plain}`, 'overview', 'next', 'flights', 'stats', 'map', 'milestones', 'year-2023', 'year-2022', 'airport-TPE', 'airport-LGW', 'airport-QQX', 'settings', 'import', 'new', `flight-${id}`, `edit-${id}`, 'trips', `trip-${plain}`, `trip-${id}`, `share-${plain}`, `share-${id}`]) {
      await page.evaluate((x) => { location.hash = x; }, hash);
      await page.waitForTimeout(120);
      if (hash === 'map') await page.getByRole('button', { name: 'Replay flights' }).click();
      if (hash.startsWith('trip-')) await page.getByRole('button', { name: 'Split or join trips' }).click(); // the busiest it gets
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      const small = await page.evaluate(() => [...document.querySelectorAll('button, a.btn, select, input:not([type=file]), summary')].filter((e) => e.offsetParent && (e.closest('label') ?? e).getBoundingClientRect().height < 40).map((e) => e.textContent || e.name));
      const split = await page.evaluate(() => [...document.querySelectorAll('.times td, .times thead th, .ends b, .clocks strong, .port header span, .pnr, .countdown span, .timeline time, .cabin th, .cabin td span, .ap, .strip-times > span:not(.mid), .figures dd, .stamp span, .when button, .reached time, .outing-top > span, .outing-foot > span, .chain b, .pause .btn, .replay b, .replay small, .ends-of span, .begin')].filter((e) => e.offsetParent && e.textContent && e.getClientRects().length && new Set([...(() => { const r = document.createRange(); r.selectNodeContents(e.firstChild); return r.getClientRects(); })()].map((r) => Math.round(r.top))).size > 1).map((e) => e.textContent));
      if (split.length) problems.push(`${hash} at ${width}px breaks a value across lines: ${split.join(', ')}`);
      const spill = await page.evaluate(() => [...document.querySelectorAll('.panel, .pass, .stamp')].filter((e) => [...e.querySelectorAll('td, th, dd, b, strong, small')].some((x) => x.offsetParent && x.getBoundingClientRect().right > e.getBoundingClientRect().right - 4)).map((e) => e.textContent.slice(0, 40)));
      if (spill.length) problems.push(`${hash} at ${width}px spills out of its panel: ${spill.join(' | ')}`);
      if (over > 0) problems.push(`${hash} at ${width}px is ${over}px too wide`);
      if (small.length) problems.push(`${hash}: small targets ${small.join(', ')}`);
    }
    await context.close();
    site.close();
  }
  console.log('ok  no sideways scrolling at 320, 390 and 430 px');
}

async function speed() {
  const { page, site, context } = await start('speed', { serviceWorkers: 'block' });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await importFile(page, many(1000));
  await page.getByRole('button', { name: 'Import 1,000 flights' }).click();
  await page.locator('.headline').waitFor();
  const times = {};
  const t0 = Date.now();
  await page.reload();
  await page.locator('.headline').waitFor();
  times.open = Date.now() - t0;
  for (const hash of ['flights', 'stats', 'milestones', 'map', 'year-2023', 'airport-TPE', 'trips', 'overview']) {
    times[hash] = await page.evaluate((x) => new Promise((ok) => { const t = performance.now(); location.hash = x; requestAnimationFrame(() => setTimeout(() => ok(Math.round(performance.now() - t)))); }), hash);
  }
  // A replay of them all: every frame in time.
  await go(page, 'map', 'Map');
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Replay flights' }).click();
  await page.waitForTimeout(300);
  times.replayFrame = await page.evaluate(() => new Promise((ok) => { const g = []; let l = performance.now(); const f = (t) => { g.push(t - l); l = t; if (g.length < 60) requestAnimationFrame(f); else ok(Math.round(g.sort((a, b) => a - b)[30])); }; requestAnimationFrame(f); }));
  if (times.replayFrame > 50) problems.push(`the replay of 1,000 flights takes ${times.replayFrame} ms a frame`);
  for (const [k, v] of Object.entries(times)) if (v > (k === 'open' ? 3000 : 600)) problems.push(`slow with 1,000 flights: ${k} took ${v} ms`);
  await context.close();
  site.close();
  console.log('ok  1,000 flights at a quarter of this CPU, ms:', JSON.stringify(times));
}

const results = await Promise.allSettled([main(), upcoming(), anniversary(), update(), extras(), trips(), sharing(), outside(), replaying(), layout()]);
results.push(...await Promise.allSettled([speed()])); // by itself, or it would measure the other tests
await browser.close();
for (const r of results) if (r.status === 'rejected') problems.push(r.reason.stack);
if (problems.length) { console.error(problems.join('\n\n')); process.exit(1); }
console.log('All browser checks passed.');
process.exit(0);
