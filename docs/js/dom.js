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
