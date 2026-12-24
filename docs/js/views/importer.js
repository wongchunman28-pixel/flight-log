import { h } from '../dom.js';
import { readFlighty, planImport } from '../import.js';
import { num, plural } from '../format.js';
import { backBar, installNote, panel } from './parts.js';

const listed = (title, items, open = false) => items.length > 0 && h('details', { class: 'panel', open }, h('summary', {}, title),
  h('ul', { class: 'issues' }, items.slice(0, 200).map((i) => h('li', {}, typeof i === 'string' ? i : [h('b', {}, `Row ${i.row}`), ` ${i.why}`])), items.length > 200 && h('li', {}, `And ${num(items.length - 200)} more.`)));

export function importer(app) {
  const out = h('div', { 'aria-live': 'polite' });
  const input = h('input', { type: 'file', id: 'csv', class: 'file', accept: '.csv,text/csv,text/comma-separated-values,text/plain' });
  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      if (file.size > 20e6) throw new Error('This file is over 20 MB, far larger than a Flighty export.');
      preview(file.name, readFlighty(await file.text()));
    } catch (e) {
      out.replaceChildren(h('p', { class: 'error' }, e.message), h('p', {}, 'Nothing was imported. Choose the CSV file that Flighty exported.'));
    }
    input.value = '';
  });

  function preview(name, parsed) {
    const plan = planImport(parsed.flights, app.records);
    const lines = [
      ['New', plan.added], ['Updated from Flighty', plan.updated], ['No change', plan.unchanged],
      ['Deleted by you, staying deleted', plan.stillDeleted], ['In your log but not in this file, kept', plan.notInFile], ['Rows left out', parsed.skipped.length],
    ].filter(([k, n]) => n || k === 'New');
    const work = plan.added + plan.updated;
    const go = h('button', { type: 'button', class: 'btn primary', onclick: async () => {
      go.disabled = true;
      try {
        await app.save(plan.put);
      } catch (e) {
        go.disabled = false;
        out.prepend(h('p', { class: 'error' }, `Nothing was imported: ${e.message}`));
        return;
      }
      app.year = null;
      app.replace('overview', `Imported ${plural(work, 'flight')}.`);
    } }, `Import ${plural(work, 'flight')}`);
    out.replaceChildren(h('h2', {}, 'Check before importing'), h('p', { class: 'fine' }, name),
      panel(h('dl', { class: 'facts' }, lines.map(([k, n]) => h('div', {}, h('dt', {}, k), h('dd', {}, num(n)))))),
      plan.updated > 0 ? h('p', { class: 'fine' }, 'Changes you made yourself are kept.') : '',
      listed(`${plural(parsed.skipped.length, 'row')} left out`, parsed.skipped, true) || '',
      listed(`${plural(parsed.warnings.length, 'thing')} to know about`, parsed.warnings) || '',
      listed(`${plural(parsed.missingColumns.length, 'column')} not in this file`, parsed.missingColumns) || '',
      listed(`${plural(parsed.unknownColumns.length, 'column')} not used`, parsed.unknownColumns) || '',
      work ? go : h('p', {}, parsed.flights.length ? 'Your log already has everything in this file.' : 'There are no flights to import in this file.'));
  }

  return h('div', {}, backBar(app, 'overview'), h('div', { class: 'page' }, h('h1', {}, 'Import from Flighty'),
    app.needsInstall && installNote(),
    h('p', {}, 'Choose the CSV file you exported from Flighty. You’ll see what changes before anything is saved, and the file stays on this device.'),
    h('div', { class: 'stack' }, h('label', { class: 'btn primary', for: 'csv' }, 'Choose CSV file'), input), out));
}
