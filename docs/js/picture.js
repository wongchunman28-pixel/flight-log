// A picture to share, drawn on a canvas so that what you see is exactly what goes out. It wears the dark colours in either theme.
import { h } from './dom.js';
import { loadLights } from './globe.js';
import { atlas } from './map.js';

const SCALE = 3;

export function picture({ w, kind, fonts }) {
  const canvas = h('canvas', { role: 'img', width: w * SCALE });
  const box = h('div', { class: `picture ${kind}`, 'data-theme': 'dark' }, canvas);
  let now = null;
  let file = null;
  let ready = false;
  let fine = false;

  const draw = () => {
    if (!ready || !canvas.isConnected) return;
    file = null;
    const css = getComputedStyle(box);
    const g = canvas.getContext('2d');
    g.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    g.clearRect(0, 0, w, now.height);
    /** One line of text. It gets smaller where there isn't room for it. */
    const text = (s, x, y, size, weight, colour, room = w - 22 - x) => {
      const font = (px) => `${weight} ${px}px Inter, sans-serif`;
      g.font = font(size);
      const wide = g.measureText(s).width;
      if (wide > room) g.font = font(size * room / wide);
      g.fillStyle = colour;
      g.fillText(s, x, y);
    };
    now.paint({ g, c: (n) => css.getPropertyValue(n).trim(), text, fine });
  };
  // Drawing it is heavy, so wait for the parts: once with the light outline, then once with the detailed one.
  const first = Promise.allSettled([...fonts.map((f) => document.fonts.load(f)), loadLights(), atlas('110m').ready]).then(() => {
    ready = true;
    draw();
    setTimeout(() => { if (canvas.isConnected) atlas('50m').ready.then(() => { fine = true; draw(); }, () => {}); }, 500);
  });

  return {
    box,
    /** What it shows from now on. `label` says it in words, `name` is for the file, and `paint` draws it. */
    show({ height, label, name, paint }) {
      now = { height, name, paint };
      canvas.height = height * SCALE;
      canvas.style.setProperty('aspect-ratio', `${w} / ${height}`);
      canvas.setAttribute('aria-label', label);
      draw();
    },
    /** The picture as a PNG file, 1,080 pixels wide. */
    file: () => first.then(() => (file ??= new Promise((ok, fail) => {
      canvas.toBlob((b) => (b ? ok(new File([b], now.name, { type: 'image/png' })) : fail(new Error('The picture couldn’t be made. Try again.'))), 'image/png');
    }))),
  };
}

/** Another canvas to draw a part on that is used again, at the same scale: [canvas, context]. */
export function layer(w, height) {
  const canvas = h('canvas', { width: w * SCALE, height: height * SCALE });
  const g = canvas.getContext('2d');
  g.scale(SCALE, SCALE);
  return [canvas, g];
}

/** The night behind a picture of this size. It goes in last, behind everything: into the current path, or all over. */
export function night(g, w, height, inPath = false) {
  g.globalCompositeOperation = 'destination-over';
  const sky = g.createLinearGradient(0, 0, w * 0.5, height);
  sky.addColorStop(0, '#0d1730');
  sky.addColorStop(0.6, '#11214a');
  sky.addColorStop(1, '#1b3778');
  g.fillStyle = sky;
  if (inPath) g.fill();
  else g.fillRect(0, 0, w, height);
  g.globalCompositeOperation = 'source-over';
}
