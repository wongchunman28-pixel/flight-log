// The picture of one flight, seen before it goes out. What could tell someone your plans starts off hidden, every time.
import { h, toast, shareFile } from '../dom.js';
import { flightCard } from '../flightcard.js';
import { backBar } from './parts.js';

export function share(app, id) {
  const f = app.flights.find((x) => x.id === id);
  if (!f) return h('div', {}, backBar(app, 'flights'), h('div', { class: 'page' }, h('h1', {}, 'Flight not found'), h('p', {}, 'It may have been deleted. You can bring deleted flights back in Settings.')));
  const card = flightCard(f, app.units);
  const shown = { date: false, seat: false };
  const choice = (key, label) => {
    const box = h('input', { type: 'checkbox', role: 'switch', onchange: () => { shown[key] = box.checked; card.show(shown); } });
    return h('label', {}, label, box);
  };
  const send = async () => {
    try { await shareFile(await card.file()); } catch (e) { toast(e.message); }
  };
  return h('div', {},
    backBar(app, `flight-${encodeURIComponent(id)}`, h('h1', { class: 'bar-title' }, 'Share this flight')),
    h('div', { class: 'page' },
      card.box,
      h('div', { class: 'panel choices' }, choice('date', 'Show the date'), (f.seat || f.seatType) && choice('seat', 'Show the seat')),
      h('div', { class: 'stack' }, h('button', { type: 'button', class: 'btn primary', onclick: send }, 'Share picture')),
      h('p', { class: 'fine' }, 'What you see is exactly what you share. The booking reference is never on it.')));
}
