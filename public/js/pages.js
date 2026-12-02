import { api, esc, toast, everyLabel, timeOf } from './util.js';
import { state, metricIndex, sourceState } from './state.js';
import { dataTable } from './editor.js';

/* ---------- All data: every data name every app sends, with its value now ---------- */
let dataFilter = '';
let dataSource = '';
export function renderData(view) {
  view.className = 'view page';
  view.innerHTML = `<div class="page-head"><div><h1>All data</h1>
      <div class="sub">Every value the apps send, with its value right now. These are what blocks can show; updates every ${everyLabel(state.config.refreshSeconds)}.</div></div></div>
    <div class="card"><div class="data-tools">
      <input type="search" id="d-q" placeholder="Search data names…" value="${esc(dataFilter)}">
      <select id="d-src"><option value="">Every app</option>${state.config.sources.map((s) => `<option value="${esc(s.id)}"${s.id === dataSource ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
      <span class="muted small-text" id="d-count"></span></div>
      <div class="table-wrap" id="d-table"></div></div>`;
  view.querySelector('#d-q').addEventListener('input', (e) => { dataFilter = e.target.value; refreshData(view); });
  view.querySelector('#d-src').addEventListener('change', (e) => { dataSource = e.target.value; refreshData(view); });
  refreshData(view);
}
export function refreshData(view) {
  const el = view.querySelector('#d-table');
  if (!el) return;
  const idx = metricIndex();
  el.innerHTML = dataTable(idx, { filter: dataFilter, source: dataSource, expandLists: true });
  for (const tr of el.querySelectorAll('tr.pick')) tr.classList.remove('pick');
  view.querySelector('#d-count').textContent = `${idx.size} values from ${state.config.sources.length} apps · updated ${timeOf(state.data?.at)}`;
}

/* ---------- Settings ---------- */
const PRESETS = [15, 30, 60, 120, 300, 600, 1800];

export function renderSettings(view, { onSaved }) {
  const c = state.config;
  view.className = 'view page';
  const wall = `${location.origin}/?view=1`;
  view.innerHTML = `<div class="page-head"><div><h1>Settings</h1><div class="sub">How often figures update, the grid, and where each app is.</div></div></div>
    <form class="card" id="s-general"><div class="card-head"><h2>General</h2></div>
      <div class="form-grid">
        <div class="field"><label for="s-title">Dashboard name</label><input id="s-title" type="text" maxlength="80" value="${esc(c.title)}"></div>
        <div class="field"><label for="s-every">Update every</label>
          <select id="s-every">${PRESETS.map((s) => `<option value="${s}"${s === c.refreshSeconds ? ' selected' : ''}>${everyLabel(s)}</option>`).join('')}
            <option value="custom"${PRESETS.includes(c.refreshSeconds) ? '' : ' selected'}>Other…</option></select>
          <input id="s-secs" type="number" min="10" max="3600" value="${c.refreshSeconds}" ${PRESETS.includes(c.refreshSeconds) ? 'hidden' : ''} aria-label="Seconds">
          <span class="hint">Every block refreshes together. 10 seconds to 1 hour.</span></div>
        <div class="field"><label for="s-cols">Grid columns</label><input id="s-cols" type="number" min="4" max="24" value="${c.grid.columns}">
          <span class="hint">How many columns the screen is split into</span></div>
        <div class="field"><label for="s-rows">Rows on one screen</label><input id="s-rows" type="number" min="2" max="24" value="${c.grid.rows}">
          <span class="hint">Row height is set so this many fill the screen exactly</span></div>
      </div>
      <div class="form-actions"><button class="btn" type="submit">Save</button></div>
    </form>

    <form class="card" id="s-sources"><div class="card-head"><h2>Apps</h2><span class="muted small-text">Each one is read from <code>&lt;address&gt;/api/v1/dashboard</code></span></div>
      <div id="s-src-list"></div>
      <div class="form-actions"><button class="btn secondary" type="button" id="s-add-src">+ Add app</button><button class="btn" type="submit">Save apps</button></div>
      <p class="muted small-text" style="margin-top:12px">If an app has <code>API_KEY</code> set (in its docker-compose.yml or .env), type the same key here. Keys are kept on the dashboard server and never sent to the browser.</p>
    </form>

    <div class="card"><div class="card-head"><h2>Wall screen</h2></div>
      <p>Open <a href="${esc(wall)}">${esc(wall)}</a> on the monitor: it starts with the sidebar hidden. Press <b>H</b> to show or hide it, <b>F</b> for full screen. With the sidebar hidden, the buttons and mouse pointer fade away after a few seconds.</p></div>

    <div class="card"><div class="card-head"><h2>Layout file</h2></div>
      <p class="muted">Save the layout (blocks, sizes, grid) to a file, or load one, e.g. to copy it to another dashboard.</p>
      <div class="actions"><button class="btn secondary" type="button" id="s-export">Download layout</button>
        <label class="btn secondary">Load layout…<input type="file" id="s-import" accept="application/json,.json" hidden></label></div></div>`;

  /* general */
  const every = view.querySelector('#s-every');
  const secs = view.querySelector('#s-secs');
  every.addEventListener('change', () => { secs.hidden = every.value !== 'custom'; if (every.value !== 'custom') secs.value = every.value; });
  view.querySelector('#s-general').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const body = {
        title: view.querySelector('#s-title').value,
        refreshSeconds: Number(every.value === 'custom' ? secs.value : every.value),
        grid: { columns: Number(view.querySelector('#s-cols').value), rows: Number(view.querySelector('#s-rows').value) },
      };
      // fewer columns: pull blocks back inside the grid
      if (body.grid.columns !== c.grid.columns) {
        body.blocks = c.blocks.map((b) => { const w = Math.min(b.w, body.grid.columns); return { ...b, w, x: Math.min(b.x, body.grid.columns - w) }; });
      }
      state.config = await api('/api/config', { method: 'PUT', body });
      toast('Saved', 'ok');
      onSaved();
    } catch (err) { toast(err.message, 'error'); }
  });

  /* apps */
  let srcs = c.sources.map((s) => ({ ...s }));
  const list = view.querySelector('#s-src-list');
  const drawSrcs = () => {
    list.innerHTML = srcs.map((s, i) => {
      const st = sourceState(s.id);
      return `<div class="src-row" data-i="${i}">
        <div class="field"><label>Id</label><input type="text" name="id" value="${esc(s.id)}" maxlength="30" ${s.saved ? 'readonly title="Blocks use this id, so it cannot be changed"' : ''}></div>
        <div class="field"><label>Name</label><input type="text" name="name" value="${esc(s.name)}" maxlength="60"></div>
        <div class="field"><label>Address</label><input type="text" name="url" value="${esc(s.url)}" placeholder="http://192.168.1.20">
          ${s.saved ? `<div class="src-state"><span class="nav-dot ${st.cls}"></span><span class="muted">${esc(st.text)}</span></div>` : ''}</div>
        <div class="field"><label>API key</label><input type="password" name="apiKey" autocomplete="off" placeholder="${s.hasKey ? '•••••• saved (type to change)' : 'none'}" value="${esc(s.apiKey ?? '')}">
          ${s.hasKey ? `<label class="check small-text"><input type="checkbox" name="clearKey"${s.clearKey ? ' checked' : ''}> Remove saved key</label>` : ''}</div>
        <button class="btn danger small" type="button" data-rm="${i}">Remove</button></div>`;
    }).join('') || '<p class="empty">No apps.</p>';
  };
  srcs.forEach((s) => { s.saved = true; });
  drawSrcs();
  list.addEventListener('input', (e) => {
    const row = e.target.closest('.src-row');
    if (!row) return;
    const s = srcs[+row.dataset.i];
    if (e.target.name === 'clearKey') s.clearKey = e.target.checked;
    else s[e.target.name] = e.target.value;
  });
  list.addEventListener('click', (e) => {
    const i = e.target.dataset.rm;
    if (i === undefined) return;
    const s = srcs[+i];
    const used = c.blocks.filter((b) => b.metrics.some((r) => r.startsWith(`${s.id}.`))).length;
    if (used && !confirm(`${used} block${used === 1 ? ' uses' : 's use'} data from ${s.name}. Remove it anyway?`)) return;
    srcs.splice(+i, 1);
    drawSrcs();
  });
  view.querySelector('#s-add-src').addEventListener('click', () => { srcs.push({ id: '', name: '', url: 'http://' }); drawSrcs(); });
  view.querySelector('#s-sources').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const body = srcs.map((s) => ({
        id: s.id, name: s.name, url: s.url,
        // left out = keep the saved key
        ...(s.clearKey ? { apiKey: '' } : s.apiKey ? { apiKey: s.apiKey } : {}),
      }));
      state.config = await api('/api/config', { method: 'PUT', body: { sources: body } });
      toast('Apps saved, checking them now…', 'ok');
      await onSaved({ fresh: true });
      renderSettings(view, { onSaved });
    } catch (err) { toast(err.message, 'error'); }
  });

  /* layout file */
  view.querySelector('#s-export').addEventListener('click', () => {
    const { blocks, grid } = state.config;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ grid, blocks }, null, 2)], { type: 'application/json' }));
    a.download = `dashboard-layout-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  view.querySelector('#s-import').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const json = JSON.parse(await file.text());
      if (!Array.isArray(json.blocks)) throw new Error('That file has no layout in it');
      if (!confirm(`Replace the current layout with the ${json.blocks.length} blocks in ${file.name}?`)) return;
      state.config = await api('/api/config', { method: 'PUT', body: { blocks: json.blocks, ...(json.grid ? { grid: json.grid } : {}) } });
      toast('Layout loaded', 'ok');
      onSaved();
    } catch (err) { toast(err.message, 'error'); }
    e.target.value = '';
  });
}

export function refreshSettings(view) {
  for (const row of view.querySelectorAll('.src-row')) {
    const id = row.querySelector('[name="id"]').value;
    const box = row.querySelector('.src-state');
    if (!box) continue;
    const st = sourceState(id);
    box.innerHTML = `<span class="nav-dot ${st.cls}"></span><span class="muted">${esc(st.text)}</span>`;
  }
}
