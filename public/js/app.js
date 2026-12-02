import { $, api, esc, toast, store, timeOf, everyLabel } from './util.js';
import { state, sourceState } from './state.js';
import { renderGrid, refreshGrid, resizeGrid, tickClocks, settle, freeSpot, unmountGrid } from './grid.js';
import { editBlock } from './editor.js';
import { renderData, refreshData, renderSettings, refreshSettings } from './pages.js';

const view = $('#view');
const root = document.documentElement;
const route = () => location.hash.replace(/^#\/?/, '').split('?')[0];

/* ---------- figures, on a timer ---------- */
let timer = null;
let loading = false;
async function loadData({ fresh = false } = {}) {
  if (loading) return;
  loading = true;
  try {
    state.data = await api(`/api/data${fresh ? '?fresh=1' : ''}`);
  } catch (err) {
    // the dashboard server itself is unreachable: keep the last figures on screen
    if (state.data) for (const s of Object.values(state.data.sources)) { s.ok = false; s.stale = true; s.error = 'Dashboard server not answering'; }
    console.warn(err);
  } finally {
    loading = false;
  }
  afterData();
}
function startTimer() {
  clearInterval(timer);
  timer = setInterval(() => loadData(), state.config.refreshSeconds * 1000);
}

function afterData() {
  drawStatus();
  drawNavSources();
  const r = route();
  if (r === '') refreshGrid(view);
  else if (r === 'data') refreshData(view);
  else if (r === 'settings') refreshSettings(view);
}

/* ---------- top bar + sidebar ---------- */
function drawStatus() {
  const pills = state.config.sources.map((s) => {
    const st = sourceState(s.id);
    return `<span class="src-pill" title="${esc(`${s.name}: ${st.text}`)}"><span class="nav-dot ${st.cls}"></span>${esc(s.name)}</span>`;
  }).join('');
  $('#topbar-status').innerHTML = `${pills}<span title="Updates every ${everyLabel(state.config.refreshSeconds)}">Updated ${timeOf(state.data?.at)}</span>`;
}
function drawNavSources() {
  $('#nav-sources').innerHTML = state.config.sources.map((s) => {
    const st = sourceState(s.id);
    return `<a href="${esc(s.url)}" target="_blank" rel="noopener" title="${esc(st.text)}"><span class="src-name">${esc(s.name)}</span><span class="nav-dot ${st.cls}"></span></a>`;
  }).join('');
}
function drawActions() {
  const r = route();
  const el = $('#topbar-actions');
  if (r === '' && !state.editing) {
    el.innerHTML = `<button class="btn ghost small" data-act="refresh" type="button" title="Fetch every app now">Refresh</button>
      <button class="btn secondary small" data-act="edit" type="button">Edit layout</button>
      <button class="btn ghost small" data-act="full" type="button" title="Full screen (F)">Full screen</button>`;
  } else el.innerHTML = '';
}
$('#topbar-actions').addEventListener('click', (e) => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'refresh') loadData({ fresh: true }).then(() => toast('Updated', 'ok'));
  if (act === 'edit') startEditing();
  if (act === 'full') toggleFull();
});

function setSidebar(hidden) {
  root.classList.toggle('sidebar-hidden', hidden);
  store.set('sidebar', hidden ? 'hidden' : 'shown');
  $('#hide-btn').textContent = hidden ? 'Show sidebar' : 'Hide sidebar';
  requestAnimationFrame(() => resizeGrid(view));
}
$('#sidebar-btn').addEventListener('click', () => setSidebar(!root.classList.contains('sidebar-hidden')));
$('#hide-btn').addEventListener('click', () => setSidebar(true));
$('#theme-btn').addEventListener('click', () => {
  const next = root.dataset.theme === 'light' ? 'dark' : 'light';
  root.dataset.theme = next;
  store.set('theme', next);
});
const toggleFull = () => (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen?.())?.catch?.(() => {});

// Wall-screen mode: with the sidebar hidden, buttons and pointer fade out after 4 idle seconds
let idleT = null;
const wake = () => { root.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => root.classList.add('idle'), 4000); };
for (const ev of ['mousemove', 'pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, wake, { passive: true });
wake();

document.addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea, select, dialog') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'h' || e.key === 'H') setSidebar(!root.classList.contains('sidebar-hidden'));
  if (e.key === 'f' || e.key === 'F') toggleFull();
  if (e.key === 'Escape' && state.editing) cancelEditing();
});
let resizeT = null;
window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => route() === '' && resizeGrid(view), 100); });
setInterval(() => tickClocks(view), 1000);

/* ---------- editing the layout ---------- */
function startEditing() {
  state.editing = true;
  state.draft = structuredClone(state.config.blocks);
  render();
}
function cancelEditing() {
  state.editing = false;
  state.draft = null;
  render();
}
const gridHandlers = {
  rerender: () => renderGrid(view, gridHandlers),
  cancel: cancelEditing,
  async save() {
    try {
      state.config = await api('/api/config', { method: 'PUT', body: { blocks: state.draft } });
      state.editing = false;
      state.draft = null;
      toast('Layout saved', 'ok');
      render();
    } catch (err) { toast(err.message, 'error'); }
  },
  async add() {
    const { columns } = state.config.grid;
    const b = { id: Math.random().toString(36).slice(2, 10), type: 'value', title: '', x: 0, y: 0, w: Math.min(3, columns), h: 2, metrics: [], colour: '', text: '' };
    const done = await editBlock(b, { isNew: true });
    if (!done) return;
    Object.assign(done, freeSpot(state.draft, done.w, done.h, columns));
    state.draft.push(done);
    renderGrid(view, gridHandlers);
    view.querySelector(`.block[data-id="${CSS.escape(done.id)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  },
  async edit(id) {
    const i = state.draft.findIndex((b) => b.id === id);
    if (i < 0) return;
    const done = await editBlock(state.draft[i]);
    if (!done) return;
    const { columns } = state.config.grid;
    done.x = Math.min(done.x, columns - done.w);
    state.draft[i] = done;
    settle(state.draft, done.id); // a bigger block pushes its neighbours down
    renderGrid(view, gridHandlers);
  },
  remove(id) {
    state.draft = state.draft.filter((b) => b.id !== id);
    renderGrid(view, gridHandlers);
  },
  duplicate(id) {
    const src = state.draft.find((b) => b.id === id);
    if (!src) return;
    const copy = { ...structuredClone(src), id: Math.random().toString(36).slice(2, 10) };
    Object.assign(copy, freeSpot(state.draft, copy.w, copy.h, state.config.grid.columns));
    state.draft.push(copy);
    renderGrid(view, gridHandlers);
  },
};

/* ---------- pages ---------- */
function render() {
  const r = route();
  if (r !== '' && state.editing) { state.editing = false; state.draft = null; }
  unmountGrid();
  for (const a of document.querySelectorAll('#nav a[data-route]')) { if (a.dataset.route === r) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  $('#page-title').textContent = r === 'data' ? 'All data' : r === 'settings' ? 'Settings' : state.editing ? `${state.config.title} · editing` : state.config.title;
  $('#brand-name').textContent = state.config.title;
  document.title = state.config.title;
  drawActions();
  if (r === 'data') renderData(view);
  else if (r === 'settings') renderSettings(view, { onSaved: async (opts) => { startTimer(); drawStatus(); drawNavSources(); $('#brand-name').textContent = state.config.title; document.title = state.config.title; await loadData(opts); } });
  else renderGrid(view, gridHandlers);
}
window.addEventListener('hashchange', render);
window.addEventListener('beforeunload', (e) => { if (state.editing) e.preventDefault(); });

/* ---------- start ---------- */
(async function init() {
  $('#hide-btn').textContent = root.classList.contains('sidebar-hidden') ? 'Show sidebar' : 'Hide sidebar';
  try {
    state.config = await api('/api/config');
  } catch (err) {
    view.innerHTML = `<div class="error-box">Could not load the dashboard settings: ${esc(err.message)}. Retrying in 10 seconds…</div>`;
    setTimeout(init, 10000);
    return;
  }
  render();
  await loadData();
  startTimer();
})();
