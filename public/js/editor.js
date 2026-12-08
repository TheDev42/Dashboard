// The "edit block" dialog: what kind of block, its size (snapped presets or exact), colour, and which data it shows,
// picked from a table of every data name every app sends, with its value right now.
import { esc, fmtValue, isList } from './util.js';
import { state, metricIndex } from './state.js';
import { body, tileStyle } from './grid.js';

export const TYPES = [
  { id: 'value', name: 'Big number', about: 'One value, as large as fits', pick: 'one', lists: false },
  { id: 'multi', name: 'Several values', about: 'A few values, one per row', pick: 'many', lists: false },
  { id: 'bars', name: 'Bar chart', about: 'Numbers compared as bars', pick: 'many', lists: false },
  { id: 'list', name: 'List', about: 'A list, e.g. active rentals', pick: 'one', lists: true },
  { id: 'clock', name: 'Clock', about: 'Time and date', pick: 'none' },
  { id: 'text', name: 'Text', about: 'A heading or note', pick: 'none' },
  { id: 'status', name: 'Connections', about: 'Is each app answering?', pick: 'none' },
];
const SIZES = [[1, 1], [2, 1], [2, 2], [3, 2], [4, 2], [3, 3], [4, 3], [4, 4], [6, 2], [6, 3], [6, 4], [8, 4], [12, 1], [12, 2]];
const COLOURS = ['', 's1', 's2', 's3', 's4', 's5', 's6', 's7', 's8'];
// Big number tile layout choices: [setting, label, [[value, button text], ...]]
const STYLE_CHOICES = [
  ['layout', 'Arrangement', [['number-top', 'Number, then name'], ['name-top', 'Name, then number'], ['side', 'Name beside number']]],
  ['numberSize', 'Number size', [['s', 'S'], ['m', 'M'], ['auto', 'Normal'], ['l', 'L'], ['xl', 'XL']]],
  ['nameSize', 'Name size', [['s', 'S'], ['m', 'M'], ['l', 'L'], ['xl', 'XL']]],
  ['align', 'Line up', [['left', 'Left'], ['center', 'Centre']]],
  ['wrap', 'Long names', [['wrap', 'Wrap onto more lines'], ['one-line', 'One line, cut off']]],
];

// The block drawn at its real size on the grid, shrunk to fit the editor
function previewHtml(b) {
  const grid = document.querySelector('.dgrid');
  const { columns } = state.config.grid;
  const gap = 16;
  const width = grid ? grid.clientWidth : 1200;
  const colW = (width - gap * (columns - 1)) / columns;
  const rowH = parseFloat(grid ? getComputedStyle(grid).getPropertyValue('--rowh') : '') || 100;
  const w = b.w * colW + (b.w - 1) * gap;
  const h = b.h * rowH + (b.h - 1) * gap;
  const scale = Math.min(1, 280 / w, 220 / h); // the side panel has ~284px of room
  return `<div class="preview-wrap" style="width:${w * scale}px;height:${h * scale}px">
    <section class="block type-value preview" style="width:${w}px;height:${h}px;transform:scale(${scale});${b.colour ? `--c:var(--${b.colour})` : ''}">
      <div class="block-body">${body(b, metricIndex())}</div></section></div>`;
}

// Table of every metric: one group row per app + group, then a row per data name with its value
// (`allow`: rows it rejects are left out, e.g. lists when picking for a Big number)
export function dataTable(idx, { filter = '', source = '', allow = () => true, picked = new Set(), expandLists = false } = {}) {
  const q = filter.trim().toLowerCase();
  const groupKey = (m) => `${m.sourceLabel} › ${m.group || 'General'}`;
  const order = new Map();
  const rows = [...idx.values()].filter((m) => allow(m) && (!source || m.sourceId === source)
    && (!q || `${m.label} ${m.ref} ${m.group} ${m.sourceLabel}`.toLowerCase().includes(q)));
  // keep each app's groups together, in the order the app first sent them
  for (const m of rows) if (!order.has(groupKey(m))) order.set(groupKey(m), order.size);
  rows.sort((a, b) => order.get(groupKey(a)) - order.get(groupKey(b)));
  if (!rows.length) return `<p class="empty">${idx.size ? 'Nothing matches.' : 'No data yet: check the apps on the Settings page.'}</p>`;
  let html = '<table class="data"><thead><tr><th>Data name</th><th>Value now</th><th>Key</th></tr></thead><tbody>';
  let last = '';
  for (const m of rows) {
    const g = groupKey(m);
    if (g !== last) { html += `<tr class="grp"><td colspan="3">${esc(g)}</td></tr>`; last = g; }
    let val = esc(fmtValue(m));
    if (isList(m) && expandLists && Array.isArray(m.value) && m.value.length) {
      val += `<ul>${m.value.slice(0, 4).map((r) => `<li>${esc(r.title)}${r.value ? ` — ${esc(r.value)}` : ''}</li>`).join('')}${m.value.length > 4 ? '<li>…</li>' : ''}</ul>`;
    }
    html += `<tr class="pick${picked.has(m.ref) ? ' picked' : ''}" data-ref="${esc(m.ref)}">
      <td>${esc(m.label)} <span class="fmt">${esc(m.format)}</span></td><td class="val">${val}</td><td class="key">${esc(m.ref)}</td></tr>`;
  }
  return `${html}</tbody></table>`;
}

// Opens the dialog for `block` (a copy is edited). Resolves with the changed block, or null if cancelled.
export function editBlock(block, { isNew = false } = {}) {
  const columns = state.config.grid.columns;
  const b = structuredClone(block);
  const dlg = document.createElement('dialog');
  dlg.className = 'modal';
  document.body.append(dlg);
  let filter = '';
  let source = '';

  const type = () => TYPES.find((t) => t.id === b.type);
  const allow = (m) => (type().pick === 'none' ? false : type().lists ? isList(m) : !isList(m));

  const sideHtml = () => {
    const idx = metricIndex();
    const t = type();
    return `
      <div class="field"><span class="lbl">Kind of block</span><div class="types">${TYPES.map((x) => `
        <button type="button" class="type-btn" data-type="${x.id}" aria-pressed="${x.id === b.type}"><b>${esc(x.name)}</b><span>${esc(x.about)}</span></button>`).join('')}</div></div>
      <div class="field"><label for="be-title">Title</label>
        <input id="be-title" type="text" maxlength="80" value="${esc(b.title)}" placeholder="${t.pick === 'none' ? '(none)' : 'Leave empty to use the data name'}"></div>
      ${b.type === 'text' ? `<div class="field"><label for="be-text">Text</label><textarea id="be-text" rows="3" maxlength="2000">${esc(b.text || '')}</textarea></div>` : ''}
      <div class="field"><span class="lbl">Size (columns × rows)</span>
        <div class="sizes">${SIZES.filter(([w]) => w <= columns).map(([w, h]) => `<button type="button" class="size-btn" data-w="${w}" data-h="${h}" aria-pressed="${b.w === w && b.h === h}">${w}×${h}</button>`).join('')}</div>
        <div class="wh"><input id="be-w" type="number" min="1" max="${columns}" value="${b.w}" aria-label="Width in columns"> × <input id="be-h" type="number" min="1" max="50" value="${b.h}" aria-label="Height in rows"></div>
        <span class="hint">The grid is ${columns} columns wide. You can also resize by dragging the corner.</span></div>
      <div class="field"><span class="lbl">Colour</span><div class="swatches">${COLOURS.map((c) => `
        <button type="button" class="swatch${c ? '' : ' none'}" data-colour="${c}" style="${c ? `--c: var(--${c})` : ''}" aria-pressed="${b.colour === c}" title="${c ? c : 'None (red/amber/green from the data)'}"></button>`).join('')}</div></div>
      ${b.type === 'value' ? (() => {
        const st = tileStyle(b);
        return `<div class="field"><span class="lbl">Preview (real size, shrunk)</span>${previewHtml(b)}</div>
        <div class="field"><span class="lbl">Layout</span><div class="style-opts">${STYLE_CHOICES.map(([key, label, opts]) => `
          <div class="style-row"><span class="muted small-text">${esc(label)}</span><div class="sizes">${opts.map(([v, txt]) => `
            <button type="button" class="size-btn" data-style="${key}" data-val="${v}" aria-pressed="${st[key] === v}">${esc(txt)}</button>`).join('')}</div></div>`).join('')}
          <label class="check small-text"><input type="checkbox" id="be-prefix"${st.hidePrefix ? ' checked' : ''}> Hide the start of the name up to a colon (e.g. "In stock:")</label>
        </div></div>`;
      })() : ''}
      ${t.pick === 'none' ? '' : `<div class="field"><span class="lbl">Showing ${t.pick === 'one' ? (b.type === 'value' ? '(1, plus an optional 2nd shown small)' : '(1)') : `(${b.metrics.length})`}</span>
        <div class="chips">${b.metrics.length ? b.metrics.map((ref, i) => `<span class="chip"><span class="nm" title="${esc(ref)}">${esc(idx.get(ref)?.label || ref)}</span>
          ${t.pick === 'many' && i > 0 ? `<button type="button" class="x" data-up="${i}" title="Move up">↑</button>` : ''}
          <button type="button" class="x" data-rm="${i}" title="Remove">✕</button></span>`).join('') : '<span class="muted small-text">Click a row in the table to pick it.</span>'}</div></div>`}`;
  };

  const mainHtml = () => {
    const t = type();
    if (t.pick === 'none') return '<p class="empty">This kind of block needs no data.</p>';
    return `<div class="data-tools">
        <input type="search" id="be-q" placeholder="Search data names…" value="${esc(filter)}">
        <select id="be-src"><option value="">Every app</option>${state.config.sources.map((s) => `<option value="${esc(s.id)}"${s.id === source ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
        <span class="muted small-text">${t.lists ? 'Showing lists only (they go in a List block).' : 'Lists are hidden: pick the List kind to use them.'}</span>
      </div>
      <div class="table-wrap" id="be-table"></div>`;
  };
  const drawTable = () => {
    const el = dlg.querySelector('#be-table');
    if (el) el.innerHTML = dataTable(metricIndex(), { filter, source, allow, picked: new Set(b.metrics), expandLists: type().lists });
  };
  const draw = () => {
    dlg.querySelector('.modal-side').innerHTML = sideHtml();
    const main = dlg.querySelector('.modal-main');
    // only rebuilt when the kind changes, so typing in the search box keeps its focus
    if (main.dataset.type !== b.type) {
      main.innerHTML = mainHtml();
      main.dataset.type = b.type;
    }
    drawTable();
  };

  dlg.innerHTML = `<form method="dialog" class="modal-inner">
    <div class="modal-head"><h2>${isNew ? 'Add a block' : 'Edit block'}</h2><button type="button" class="btn ghost small" data-close>Close</button></div>
    <div class="modal-body"><div class="modal-side"></div><div class="modal-main"></div></div>
    <div class="modal-foot"><button type="button" class="btn secondary" data-close>Cancel</button><button type="submit" class="btn" value="ok">${isNew ? 'Add block' : 'Done'}</button></div>
  </form>`;
  draw();

  // just the preview, so typing in a box keeps its focus
  const refreshPreview = () => {
    const el = dlg.querySelector('.preview-wrap');
    if (el) el.outerHTML = previewHtml(b);
  };

  dlg.addEventListener('input', (e) => {
    if (e.target.id === 'be-title') { b.title = e.target.value; refreshPreview(); }
    if (e.target.id === 'be-text') b.text = e.target.value;
    if (e.target.id === 'be-q') { filter = e.target.value; drawTable(); }
    if (e.target.id === 'be-w' || e.target.id === 'be-h') {
      const w = Math.min(columns, Math.max(1, parseInt(dlg.querySelector('#be-w').value, 10) || 1));
      const h = Math.min(50, Math.max(1, parseInt(dlg.querySelector('#be-h').value, 10) || 1));
      Object.assign(b, { w, h });
      refreshPreview();
      for (const s of dlg.querySelectorAll('.size-btn[data-w]')) s.setAttribute('aria-pressed', String(+s.dataset.w === w && +s.dataset.h === h));
    }
  });
  dlg.addEventListener('change', (e) => {
    if (e.target.id === 'be-src') { source = e.target.value; drawTable(); }
    if (e.target.id === 'be-prefix') { b.style = { ...tileStyle(b), hidePrefix: e.target.checked }; draw(); }
  });
  dlg.addEventListener('click', (e) => {
    const el = e.target.closest('button, tr.pick');
    if (!el) return;
    if (el.dataset.type) {
      b.type = el.dataset.type;
      const now = type();
      // keep the picked data only where it still fits
      if (now.pick === 'none') b.metrics = [];
      else {
        const idx = metricIndex();
        b.metrics = b.metrics.filter((ref) => { const m = idx.get(ref); return !m || allow(m); });
        if (now.pick === 'one') b.metrics = b.metrics.slice(0, b.type === 'value' ? 2 : 1);
      }
      draw();
    } else if (el.dataset.style) {
      b.style = { ...tileStyle(b), [el.dataset.style]: el.dataset.val };
      draw();
    } else if (el.dataset.w) {
      Object.assign(b, { w: +el.dataset.w, h: +el.dataset.h });
      draw();
    } else if (el.dataset.colour !== undefined) {
      b.colour = el.dataset.colour;
      draw();
    } else if (el.dataset.rm !== undefined) {
      b.metrics.splice(+el.dataset.rm, 1);
      draw();
    } else if (el.dataset.up !== undefined) {
      const i = +el.dataset.up;
      [b.metrics[i - 1], b.metrics[i]] = [b.metrics[i], b.metrics[i - 1]];
      draw();
    } else if (el.matches('tr.pick')) {
      const ref = el.dataset.ref;
      const t = type();
      const at = b.metrics.indexOf(ref);
      if (at >= 0) b.metrics.splice(at, 1);
      else if (t.pick === 'many') b.metrics.push(ref);
      else if (b.type === 'value' && b.metrics.length === 1) b.metrics.push(ref); // 2nd = small line underneath
      else b.metrics = b.type === 'value' && b.metrics.length === 2 ? [ref, b.metrics[1]] : [ref];
      draw();
    }
  });

  return new Promise((resolve) => {
    let result = null;
    dlg.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) dlg.close(); });
    dlg.querySelector('form').addEventListener('submit', () => { result = b; });
    dlg.addEventListener('close', () => { dlg.remove(); resolve(result); });
    dlg.showModal();
  });
}
