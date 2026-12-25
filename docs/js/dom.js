/** Build an element. Children that are strings become text, never markup. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  setProps(el, props);
  append(el, children);
  return el;
}
export function s(tag, props = {}, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  setProps(el, props);
  append(el, children);
  return el;
}
function setProps(el, props) {
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
}
function append(el, children) {
  for (const c of children.flat(Infinity)) if (c != null && c !== false) el.append(c);
}

const ICONS = {
  map: 'M4 6.5 9.5 4l5 2.5L20 4v13.5L14.5 20l-5-2.5L4 20zM9.5 4v13.5M14.5 6.5V20',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  play: 'M8.5 6v12l9.5-6z',
  pause: 'M9 6.5v11M15 6.5v11',
  close: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  share: 'M12 15V4M8 7.5 12 3.5l4 4M7 11H5.5v9h13v-9H17',
  back: 'M14.5 5.5 8 12l6.5 6.5',
  edit: 'M5 19l1-4L16 5l3 3L9 18z',
  settings: 'M4 8h9M19 8h1M4 16h1M11 16h9M13 8a3 3 0 1 0 6 0 3 3 0 1 0-6 0M5 16a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
};
export const icon = (name) => s('svg', { class: 'icon', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { d: ICONS[name] }));

/** Hand a file to the share sheet, or download it. False if the owner backed out. */
export async function shareFile(file) {
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) {
      if (e.name === 'AbortError') return false;
      // Sharing isn't allowed here after all; fall through to a download.
    }
  }
  const url = URL.createObjectURL(file);
  h('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}

const toastEl = () => document.getElementById('toast');
let timer;
export function toast(text, action, ms = 5000) {
  clearTimeout(timer);
  const el = toastEl();
  el.replaceChildren(h('span', {}, text), ...(action ? [h('button', { type: 'button', onclick: () => { hideToast(); action.run(); } }, action.label)] : []));
  el.classList.add('on');
  if (ms) timer = setTimeout(hideToast, ms);
}
export function hideToast() {
  clearTimeout(timer);
  toastEl().classList.remove('on');
  toastEl().replaceChildren();
}

/** Resolves true if confirmed. */
export function confirmDialog({ title, body, yes, danger }) {
  return new Promise((done) => {
    const d = h('dialog', { 'aria-labelledby': 'dlg-title' },
      h('h2', { id: 'dlg-title' }, title), h('p', {}, body),
      h('div', { class: 'actions' },
        h('button', { type: 'button', onclick: () => d.close() }, 'Cancel'),
        h('button', { type: 'button', class: danger ? 'danger' : 'primary', onclick: () => d.close('yes') }, yes)));
    d.addEventListener('close', () => { done(d.returnValue === 'yes'); d.remove(); });
    document.body.append(d);
    d.showModal();
  });
}
