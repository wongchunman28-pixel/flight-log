// Plays the flights of a map in the order they were flown.
import { h, icon } from './dom.js';
import { distance, monthYear, num } from './format.js';

const EACH = 900; // milliseconds for a flight,
const LONGEST = 30000; // unless that would take longer than this in all

/**
 * `flights` oldest first. `world.show(p)` draws the first p of them: 2.5 is two flights and half of the third.
 * `onclose` is called when the owner is done with it.
 */
export function replay({ flights, world, units, onclose }) {
  const n = flights.length;
  const pace = Math.min(EACH, LONGEST / n);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const before = [0]; // km flown before each flight
  for (const f of flights) before.push(before.at(-1) + (f.km ?? 0));
  let p = 0;
  let last = null; // the time of the last frame; null while paused

  const when = h('b');
  const count = h('small');
  const button = h('button', { type: 'button', class: 'round', onclick: () => (last === null ? play() : pause()) });
  const slider = h('input', { type: 'range', min: 0, max: n, step: 'any', 'aria-label': 'Flights so far', oninput: () => { pause(); go(+slider.value); } });
  slider.addEventListener('keydown', (e) => {
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!by) return;
    e.preventDefault(); // a flight at a time
    pause();
    go(by > 0 ? Math.floor(p + 1) : Math.ceil(p - 1));
  });
  const box = h('div', { class: 'panel replay', role: 'group', 'aria-label': 'Replay' },
    h('div', {}, when, count), h('button', { type: 'button', class: 'round', 'aria-label': 'Close replay', onclick: () => { pause(); onclose(); } }, icon('close')),
    button, slider);

  function go(to) {
    p = Math.max(0, Math.min(n, to));
    const shown = still ? Math.floor(p) : p;
    const i = Math.min(n - 1, Math.floor(shown)); // the flight in the air
    const done = Math.floor(shown);
    const km = before[done] + (shown - done) * (flights[done]?.km ?? 0);
    const text = [monthYear(flights[i].date), `Flight ${num(shown === 0 ? 0 : Math.min(n, Math.ceil(shown)))} of ${num(n)}, ${distance(km, units)}`];
    if (when.textContent !== text[0]) when.textContent = text[0];
    if (count.textContent !== text[1]) count.textContent = text[1];
    slider.value = p;
    slider.style.setProperty('--at', `${p / n * 100}%`);
    slider.setAttribute('aria-valuetext', text.join(', '));
    world.show(shown, { playing: last !== null, tail: Math.max(1, 700 / pace) });
  }
  const step = (now) => {
    if (last === null) return;
    if (!box.isConnected) { last = null; return; }
    const by = Math.min(100, now - last); // after a pause in the background it goes on where it was
    last = now;
    if (p + by / pace >= n) { pause(); go(n); return; }
    go(p + by / pace);
    requestAnimationFrame(step);
  };
  function face() {
    button.replaceChildren(icon(last === null ? 'play' : 'pause'));
    button.setAttribute('aria-label', last === null ? 'Play' : 'Pause');
  }
  function play() {
    if (p >= n) p = 0;
    last = performance.now();
    face();
    requestAnimationFrame(step);
  }
  function pause() {
    if (last === null) return;
    last = null;
    face();
    go(p);
  }
  face();
  return { box, play: () => { go(0); play(); } };
}
