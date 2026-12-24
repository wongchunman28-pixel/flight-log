// Light or dark. A plain script in the head, so the choice is in place before the first paint.
(() => {
  const system = matchMedia('(prefers-color-scheme: dark)');
  const root = document.documentElement;
  let choice = 'auto';
  try { choice = localStorage.getItem('theme') ?? 'auto'; } catch { /* storage is off: follow the system */ }
  const apply = () => {
    const now = choice === 'light' || choice === 'dark' ? choice : system.matches ? 'dark' : 'light';
    const changed = root.dataset.theme !== now;
    root.dataset.theme = now;
    document.querySelector('meta[name=theme-color]').content = now === 'dark' ? '#0b111d' : '#f3f6fb';
    if (changed) dispatchEvent(new Event('themechange'));
  };
  window.theme = {
    get choice() { return choice; },
    set(next) {
      choice = next;
      try { localStorage.setItem('theme', next); } catch { /* lasts until the app closes */ }
      apply();
    },
  };
  system.addEventListener('change', apply);
  apply();
})();
