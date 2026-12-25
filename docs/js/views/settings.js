import { h, toast, confirmDialog, shareFile } from '../dom.js';
import { makeBackup, readBackup } from '../store.js';
import { merged } from '../flight.js';
import { airline, airport } from '../ref.js';
import { rank } from '../stats.js';
import { homeOf, NEAR_KM, LONG_DAYS } from '../trips.js';
import { flightCode } from '../flight.js';
import { shortDate, stamp, plural } from '../format.js';
import { today } from '../time.js';
import { backBar, panel } from './parts.js';

export function settings(app) {
  const live = app.flights.length;
  const deleted = app.records.filter((r) => r.deleted);
  const error = h('p', { class: 'error', role: 'alert' });

  const backup = async () => {
    const made = Date.now();
    if (!await shareFile(new File([makeBackup(app.records, app)], `flight-log-${today()}.json`, { type: 'application/json' }))) return;
    await app.setMeta('backupAt', made);
    app.refresh();
    toast('Backup made. Check that you can find it in Files.');
  };
  const restore = h('input', { type: 'file', id: 'restore', class: 'file', accept: '.json,application/json,text/plain' });
  restore.addEventListener('change', async () => {
    const file = restore.files[0];
    restore.value = '';
    if (!file) return;
    error.textContent = '';
    try {
      const b = readBackup(await file.text());
      const n = b.records.filter((r) => !r.deleted).length;
      const when = b.savedAt && !Number.isNaN(Date.parse(b.savedAt)) ? ` from ${stamp(Date.parse(b.savedAt))}` : '';
      if (app.records.length && !await confirmDialog({ title: 'Replace your flight log?', body: `This backup${when} has ${plural(n, 'flight')}. It replaces the ${plural(live, 'flight')} here now.`, yes: 'Replace', danger: true })) return;
      await app.replaceAll(b.records, b);
      app.refresh();
      toast(`Restored ${plural(n, 'flight')}.`);
    } catch (e) { error.textContent = e.message; }
  });
  const erase = async () => {
    if (!await confirmDialog({ title: 'Erase everything?', body: `This removes ${plural(live, 'flight')} and all your changes from this device. Without a backup you can’t get them back.`, yes: 'Erase everything', danger: true })) return;
    await app.replaceAll([], { units: app.units });
    app.refresh();
    toast('Everything was erased.');
  };
  const unit = (u, label) => h('button', { type: 'button', 'aria-pressed': String(app.units === u), onclick: async () => { await app.setMeta('units', u); app.refresh(); } }, label);

  const look = (k, label) => h('button', { type: 'button', 'aria-pressed': String(window.theme.choice === k), onclick: () => { window.theme.set(k); app.refresh(); } }, label);

  const section = (title, ...body) => h('section', {}, h('h2', {}, title), panel(body));
  const ext = (href, text) => h('a', { href }, text);

  return h('div', {}, backBar(app, 'overview'), h('div', { class: 'page' }, h('h1', {}, 'Settings'),
    section('Appearance', h('div', { class: 'segmented', role: 'group', 'aria-label': 'Appearance' }, look('auto', 'Automatic'), look('light', 'Light'), look('dark', 'Dark')), h('p', { class: 'fine' }, 'Automatic follows your iPhone.')),
    section('Flights', h('p', {}, `${plural(live, 'flight')} on this device.`), h('div', { class: 'stack' }, h('a', { class: 'btn primary', href: '#import' }, 'Import from Flighty'), h('a', { class: 'btn', href: '#new' }, 'Add a flight by hand'))),
    section('Backup',
      h('p', {}, 'Your flights are only on this device. Deleting the app deletes them, and iOS can clear them if space runs low, so keep a copy in Files.'),
      h('p', { class: 'fine' }, app.backupAt ? `Last backup: ${stamp(app.backupAt)}.${app.needsBackup ? ' You’ve made changes since.' : ''}` : 'No backup yet.', ' A backup includes notes and booking references.'),
      h('div', { class: 'stack' }, app.records.length > 0 && h('button', { type: 'button', class: 'btn', onclick: backup }, 'Back up'), h('label', { class: 'btn', for: 'restore' }, 'Restore a backup'), restore), error),
    section('Distances', h('div', { class: 'segmented', role: 'group', 'aria-label': 'Units' }, unit('km', 'Kilometres'), unit('mi', 'Miles'))),
    live > 0 && homeSection(app, section),
    deleted.length > 0 && section('Deleted flights', h('ul', { class: 'deleted' }, deleted.map((r) => {
      const f = merged(r);
      return h('li', {}, h('span', {}, `${flightCode(airline(f.airline, f.date, f.number), f.number)} ${f.from} to ${f.to}, ${shortDate(f.date)}`), h('button', { type: 'button', class: 'btn small', onclick: async () => { await app.save([{ ...r, deleted: false }]); app.refresh(); toast('Flight restored.'); } }, 'Restore'));
    }))),
    versionSection(app, section),
    section('How things are counted', h('p', {}, 'Distance is the great circle between airports. Time on board runs gate to gate, using actual times where both are known. On time means arriving no more than 15 minutes late. Canceled and upcoming flights are left out of every total. A diverted flight counts to where it landed. An airline counts towards the alliance it was in on the day; regional partners flying under their own code may show as no alliance. An airline goes by the name it had on the day, and in rankings by its name on your latest flight. Which side you sat on is worked out from the seat letter and the aircraft type.')),
    section('Data sources', h('p', {}, 'Airports from ', ext('https://ourairports.com/data/', 'OurAirports'), ' (public domain) and ', ext('https://github.com/mwgg/Airports', 'mwgg/Airports'), ' (MIT). Airlines and tail number formats from ', ext('https://github.com/vradarserver/standing-data', 'VRS standing data'), ' (CC0), as of 23 December 2026, and closed airlines from ', ext('https://openflights.org/data', 'OpenFlights'), ' (ODbL). Alliance members and former airline names as of 24 December 2026, updated by hand. Maps and city lights from ', ext('https://www.naturalearthdata.com/', 'Natural Earth'), '. Type: Inter (OFL). Not affiliated with Flighty.')),
    app.records.length > 0 && h('button', { type: 'button', class: 'btn danger-text', onclick: erase }, 'Erase everything')));
}

/** Where trips begin and end. */
function homeSection(app, section) {
  const auto = homeOf(app.flights);
  const used = rank(app.flights.filter((f) => f.status !== 'canceled'), (f) => [f.from, f.landed]).map((r) => r.key);
  const name = (code) => [code, airport(code)?.place].filter(Boolean).join(' ');
  const select = h('select', { id: 'home', onchange: async () => { await app.setMeta('home', select.value || null); app.refresh(); toast('Home airport changed.'); } },
    h('option', { value: '' }, auto ? `Automatic: ${name(auto)}` : 'Automatic'), [...new Set([app.home, ...used])].filter(Boolean).map((code) => h('option', { value: code }, name(code))));
  select.value = app.home ?? '';
  return section('Trips', h('div', { class: 'field' }, h('label', { for: 'home' }, 'Home airport'), select),
    h('p', { class: 'fine' }, `A trip runs from home until you’re back. Any airport within ${NEAR_KM} km of home counts as home. After more than ${LONG_DAYS} days in one place, a flight to anywhere but home starts another trip. Automatic is the airport you use most.`));
}

/** Which version this is, and a way to ask for the next one instead of waiting for the notice. */
function versionSection(app, section) {
  const say = h('p', { role: 'status' }, 'Version …');
  const button = h('button', { type: 'button', class: 'btn' });
  const show = (text, label, run) => { say.textContent = text; button.textContent = label; button.onclick = run; button.disabled = false; };
  const found = () => show('A new version has been downloaded. Your flights stay as they are.', 'Update now', () => { button.disabled = true; app.updates.apply(); });
  const check = async () => {
    button.disabled = true;
    say.textContent = 'Looking for a new version…';
    try {
      if (await app.updates.check()) found();
      else {
        const v = await app.updates.version();
        show(`You have the latest version${v ? `, ${v.slice(0, 6)}` : ''}.`, 'Check again', check);
      }
    } catch { show('Couldn’t check. Make sure you’re online, then try again.', 'Try again', check); }
  };
  const box = section('App version', say, h('div', { class: 'stack' }, button));
  if (app.updates.ready()) found();
  else {
    show('Version …', 'Check for updates', check);
    app.updates.version().then((v) => { if (v === null) box.remove(); else if (say.textContent === 'Version …') say.textContent = v ? `Version ${v.slice(0, 6)}` : 'See whether there’s a newer version.'; });
  }
  return box;
}
