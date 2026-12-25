import { h, confirmDialog } from '../dom.js';
import { airport, airline } from '../ref.js';
import { merged, FIELDS } from '../flight.js';
import { pruneEdits } from '../import.js';
import { today } from '../time.js';
import { backBar } from './parts.js';

// An unfinished form survives switching apps, a swipe back, or iOS closing the app.
const DRAFT = 'flight-log-draft';
const readDraft = (id) => { try { const d = JSON.parse(localStorage.getItem(DRAFT)); return d?.id === id ? d.values : null; } catch { return null; } };
const writeDraft = (id, values) => { try { localStorage.setItem(DRAFT, JSON.stringify({ id, values })); } catch { /* the form still works */ } };
const dropDraft = () => { try { localStorage.removeItem(DRAFT); } catch { /* nothing to drop */ } };

const CODES = new Set(['airline', 'number', 'from', 'to', 'divertedTo', 'tail', 'seat', 'pnr']);

/** Lets “BR198” or “BR 198” in the number box stand for airline BR, flight 198. */
export function tidy(v) {
  const m = /^([A-Z]{3}|[A-Z0-9]{2})\s*(\d{1,4}[A-Z]?)$/.exec(v.number ?? '');
  const line = m && /[A-Z]/.test(m[1]) ? airline(m[1], v.date) : null;
  if (line && !line.unknown && (!v.airline || airline(v.airline, v.date).icao === line.icao)) { v.airline = line.icao; v.number = m[2]; }
  if (v.airline) v.airline = airline(v.airline, v.date).icao;
  return v;
}

export function edit(app, id) {
  const rec = id ? app.records.find((r) => r.id === id) : null;
  if (id && !rec) return h('div', {}, backBar(app, 'flights'), h('div', { class: 'page' }, h('h1', {}, 'Flight not found')));
  const start = rec ? merged(rec) : { date: today() };
  const key = id ?? 'new';
  const draft = readDraft(key);
  const values = draft ?? start;
  const inputs = {};
  const hints = [];

  const field = (name, label, props = {}, hint) => {
    const { tag = 'input', options, ...rest } = props;
    const el = h(tag, { id: `f-${name}`, name, autocomplete: 'off', ...(tag === 'input' ? { type: 'text' } : {}), ...(CODES.has(name) ? { autocapitalize: 'characters', autocorrect: 'off', spellcheck: 'false' } : {}), ...rest });
    if (options) {
      const cur = values[name];
      el.append(...['', ...options, ...(cur && !options.includes(cur) ? [cur] : [])].map((o) => h('option', { value: o }, o || 'Not set')));
    }
    if (rest.type === 'checkbox') el.checked = values[name] === true;
    else el.value = values[name] ?? '';
    inputs[name] = el;
    const info = h('small', { id: `h-${name}` });
    if (hint) {
      el.setAttribute('aria-describedby', info.id);
      const say = () => { info.textContent = el.value.trim() ? hint(el.value.trim().toUpperCase()) : ''; };
      hints.push(say);
      say();
    }
    return h('div', { class: rest.type === 'checkbox' ? 'field check' : 'field' }, h('label', { for: el.id }, label), el, hint && info);
  };
  const code3 = { maxlength: 3, placeholder: 'TPE' };
  const place = (c) => (c.length < 3 ? '' : airport(c) ? `${airport(c).place}, ${airport(c).name}` : 'Not in the airport list. Distance and duration can’t be worked out.');
  const carrier = (c) => { const line = airline(c, inputs.date.value, inputs.number?.value ?? values.number); return c.length < 2 ? '' : line.unknown ? 'Not in the airline list' : line.name; };
  const when = (name, label) => field(name, label, { type: 'datetime-local' });
  const group = (title, open, ...body) => h('details', { class: 'panel', open }, h('summary', {}, title), h('div', { class: 'grid' }, body));

  const error = h('p', { class: 'error', role: 'alert' });
  const form = h('form', { novalidate: true, autocomplete: 'off' },
    h('div', { class: 'panel grid' },
      field('date', 'Departure date', { type: 'date' }), field('canceled', 'Canceled', { type: 'checkbox' }),
      field('airline', 'Airline code', { maxlength: 3, placeholder: 'BR' }, carrier), field('number', 'Flight number', { maxlength: 8, placeholder: '198' }),
      field('from', 'From', code3, place), field('to', 'To', { ...code3, placeholder: 'NRT' }, place)),
    group('Gate times', true, h('p', { class: 'fine wide' }, 'Local time at each airport.'), when('gateOutSched', 'Departure, scheduled'), when('gateOutActual', 'Departure, actual'), when('gateInSched', 'Arrival, scheduled'), when('gateInActual', 'Arrival, actual')),
    group('Runway times', false, when('takeoffSched', 'Take off, scheduled'), when('takeoffActual', 'Take off, actual'), when('landingSched', 'Landing, scheduled'), when('landingActual', 'Landing, actual')),
    group('Seat and purpose', true, field('seat', 'Seat', { maxlength: 5, placeholder: '23K' }), field('seatType', 'Seat type', { tag: 'select', options: ['Window', 'Middle', 'Aisle'] }),
      field('cabin', 'Cabin', { tag: 'select', options: ['Economy', 'Premium Economy', 'Business', 'First'] }), field('reason', 'Purpose', { tag: 'select', options: ['Leisure', 'Business', 'Crew'] })),
    group('Aircraft, gates and booking', false, field('aircraft', 'Aircraft', { maxlength: 60 }), field('tail', 'Tail number', { maxlength: 12 }),
      field('depTerminal', 'Departure terminal', { maxlength: 12 }), field('depGate', 'Departure gate', { maxlength: 12 }), field('arrTerminal', 'Arrival terminal', { maxlength: 12 }), field('arrGate', 'Arrival gate', { maxlength: 12 }),
      field('divertedTo', 'Diverted to', { ...code3, placeholder: '' }, place), field('pnr', 'Booking reference', { maxlength: 12 })),
    h('div', { class: 'panel field' }, h('label', { for: 'f-notes' }, 'Notes'), inputs.notes = h('textarea', { id: 'f-notes', name: 'notes', rows: 4, value: values.notes ?? '' })),
    error,
    h('div', { class: 'stack' }, h('button', { type: 'submit', class: 'btn primary' }, id ? 'Save changes' : 'Add flight'),
      rec?.imported && Object.keys(rec.edits).length > 0 && h('button', { type: 'button', class: 'btn plain', onclick: reset }, 'Go back to Flighty’s version')));

  const collect = () => {
    const v = {};
    for (const [k, el] of Object.entries(inputs)) {
      const x = el.type === 'checkbox' ? el.checked || null : el.value.trim() || null;
      v[k] = typeof x === 'string' && CODES.has(k) ? x.toUpperCase() : x;
    }
    return v;
  };
  const changed = () => { const v = collect(); return FIELDS.some((k) => (v[k] ?? null) !== (start[k] ?? null)); };
  form.addEventListener('input', () => {
    for (const say of hints) say(); // the airline behind a code can depend on the date
    if (changed()) writeDraft(key, collect());
    else dropDraft();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = tidy(collect());
    const bad = [['from', /^[A-Z0-9]{3}$/, 'Enter the three-letter code of the departure airport, such as TPE.'], ['to', /^[A-Z0-9]{3}$/, 'Enter the three-letter code of the arrival airport, such as NRT.'], ['date', /./, 'Enter the departure date.'], ['divertedTo', /^([A-Z0-9]{3})?$/, 'Enter a three-letter airport code for the diversion, or leave it empty.']]
      .find(([k, re]) => !re.test(v[k] ?? ''));
    if (bad) {
      error.textContent = bad[2];
      inputs[bad[0]].closest('details')?.setAttribute('open', '');
      inputs[bad[0]].focus();
      return;
    }
    const next = rec
      ? { ...rec, edits: rec.imported ? pruneEdits(rec.imported, v) : Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null)) }
      : { id: crypto.randomUUID(), imported: null, edits: Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null)), deleted: false };
    try {
      await app.save([next]);
    } catch (err) {
      error.textContent = `Not saved: ${err.message}`;
      return;
    }
    dropDraft();
    if (rec) app.back(`flight-${encodeURIComponent(id)}`, 'Changes saved.');
    else app.replace(`flight-${encodeURIComponent(next.id)}`, 'Flight added.');
  });

  async function reset() {
    if (!await confirmDialog({ title: 'Go back to Flighty’s version?', body: 'Every change you made to this flight is removed.', yes: 'Remove my changes', danger: true })) return;
    await app.save([{ ...rec, edits: {} }]);
    dropDraft();
    app.back(`flight-${encodeURIComponent(id)}`);
  }
  const cancel = async () => {
    if (changed() && !await confirmDialog({ title: 'Discard your changes?', body: 'What you typed here won’t be saved.', yes: 'Discard', danger: true })) return;
    dropDraft();
    app.back(id ? `flight-${encodeURIComponent(id)}` : 'flights');
  };
  return h('div', {}, h('header', { class: 'bar' }, h('button', { type: 'button', class: 'btn small', onclick: cancel }, 'Cancel')),
    h('div', { class: 'page' }, h('h1', {}, id ? 'Edit flight' : 'Add flight'), draft && h('p', { class: 'fine' }, 'Picked up where you left off.'), form));
}
