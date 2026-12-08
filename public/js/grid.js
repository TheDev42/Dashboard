// The main page: a grid of blocks. In edit mode blocks can be dragged (snaps to cells), resized from the
// corner (snaps to whole cells), edited, deleted and added.
import { esc, fmtValue, timeOf } from './util.js';
import { state, metricIndex, blockStale, sourceState } from './state.js';

const GAP = 16;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/* ---------- geometry ---------- */
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// Put `fixed` where it is and push anything it now overlaps further down, cascading
export function settle(blocks, fixedId) {
  const fixed = blocks.find((b) => b.id === fixedId);
  const placed = fixed ? [fixed] : [];
  const rest = blocks.filter((b) => b !== fixed).sort((a, b) => a.y - b.y || a.x - b.x);
  for (const b of rest) {
    while (placed.some((p) => overlap(p, b))) b.y++;
    placed.push(b);
  }
}

// The first free spot (top-left first) for a block of this size
export function freeSpot(blocks, w, h, columns) {
  for (let y = 0; y < 500; y++) {
    for (let x = 0; x + w <= columns; x++) {
      const c = { x, y, w, h };
      if (!blocks.some((b) => overlap(b, c))) return { x, y };
    }
  }
  return { x: 0, y: Math.max(0, ...blocks.map((b) => b.y + b.h)) };
}

/* ---------- one block's contents ---------- */
// Big number tile layout, with defaults for blocks saved before it existed
export const tileStyle = (b) => ({ layout: 'number-top', nameSize: 's', numberSize: 'auto', align: 'left', wrap: 'wrap', hidePrefix: false, ...(b.style || {}) });
// "In stock: 20m cable" -> "20m cable"
const dropPrefix = (s) => String(s).replace(/^[^:]{1,30}:\s*/, '');

export function body(b, idx) {
  const ms = b.metrics.map((ref) => idx.get(ref) || { ref, label: ref.split('.').slice(1).join('.'), value: null, missing: true });
  const tone = (m) => (m?.tone ? ` tone-${m.tone}` : '');
  switch (b.type) {
    case 'value': {
      // the Inventory Control KPI tile: number, label with a coloured dot, optional note underneath
      const m = ms[0];
      if (!m) return '<div class="block-empty">No data picked</div>';
      const v = fmtValue(m, { big: true });
      const dot = b.colour ? `var(--${b.colour})` : m.tone && m.tone !== 'good' ? `var(--${m.tone})` : 'var(--muted)';
      const st = tileStyle(b);
      const name = b.title || (st.hidePrefix ? dropPrefix(m.label) : m.label);
      const noteLabel = st.hidePrefix ? dropPrefix(ms[1]?.label || '') : ms[1]?.label;
      const note = ms[1] ? `<span class="note">${esc(noteLabel)}: ${esc(fmtValue(ms[1]))}</span>` : '';
      const cls = `kpi-body lay-${st.layout} name-${st.nameSize} num-${st.numberSize} align-${st.align} ${st.wrap}${ms[1] ? '' : ' no-note'}`;
      return `<div class="${cls}"><span class="value${tone(m)}" style="--chars:${Math.max(3, v.length)}">${esc(v)}</span>
        <span class="label"><span class="dot" style="--c:${dot}"></span><span class="name">${esc(name)}</span></span>${note}</div>`;
    }
    case 'multi':
      if (!ms.length) return '<div class="block-empty">No data picked</div>';
      return `<div class="rows" style="--n:${ms.length}">${ms.map((m) => `<div class="row"><span class="k">${esc(m.label)}</span>
        <span class="v${tone(m)}">${esc(fmtValue(m))}</span></div>`).join('')}</div>`;
    case 'bars': {
      if (!ms.length) return '<div class="block-empty">No data picked</div>';
      const max = Math.max(1, ...ms.map((m) => Math.abs(Number(m.value) || 0)));
      return `<div class="bars" style="--n:${ms.length}">${ms.map((m, i) => `<div class="bar" style="${b.colour ? '' : `--c: var(--s${(i % 8) + 1})`}">
        <span class="k">${esc(m.label)}</span>
        <span class="track"><span class="fill" style="width:${(Math.abs(Number(m.value) || 0) / max) * 100}%"></span></span>
        <span class="v${tone(m)}">${esc(fmtValue(m))}</span></div>`).join('')}</div>`;
    }
    case 'list': {
      const m = ms[0];
      if (!m) return '<div class="block-empty">No data picked</div>';
      const rows = Array.isArray(m.value) ? m.value : [];
      if (!rows.length) return `<div class="block-empty">${m.missing ? 'Waiting for data…' : 'Nothing here'}</div>`;
      return `<ul class="dlist">${rows.map((r) => `<li class="${r.tone ? `tone-${r.tone}-row` : ''}"><div class="t">
          <div class="t1">${esc(r.title)}</div>${r.sub ? `<div class="t2">${esc(r.sub)}</div>` : ''}</div>
          ${r.value != null && r.value !== '' ? `<span class="v${r.tone ? ` tone-${r.tone}` : ''}">${esc(r.value)}</span>` : ''}</li>`).join('')}</ul>
        <div class="list-more" hidden></div>`;
    }
    case 'clock': return '<div class="clock"><div class="time"></div><div class="date"></div></div>';
    case 'text': return `<div class="text-body">${esc(b.text || '')}</div>`;
    case 'status': {
      const srcs = state.config.sources;
      return `<div class="conns" style="--n:${srcs.length}">${srcs.map((s) => {
        const st = sourceState(s.id);
        return `<div class="conn" title="${esc(st.text)}"><span class="nav-dot ${st.cls}"></span><span class="n">${esc(s.name)}</span><span class="s">${esc(st.cls === 'ok' ? `updated ${timeOf(state.data?.sources?.[s.id]?.fetchedAt)}` : st.text)}</span></div>`;
      }).join('')}</div>`;
    }
    default: return '';
  }
}

function defaultTitle(b, idx) {
  if (b.type === 'value') return ''; // a KPI tile: its name is the label under the number
  if (b.title) return b.title;
  if (b.type === 'clock' || b.type === 'text') return '';
  if (b.type === 'status') return 'Connections';
  const m = idx.get(b.metrics[0]);
  return b.metrics.length === 1 && m ? m.label : '';
}

function blockEl(b, idx) {
  const el = document.createElement('section');
  el.className = `block type-${b.type}${blockStale(b) ? ' stale' : ''}`;
  el.dataset.id = b.id;
  if (b.colour) el.style.setProperty('--c', `var(--${b.colour})`);
  place(el, b);
  const title = defaultTitle(b, idx);
  el.innerHTML = `${title ? `<div class="block-title">${esc(title)}</div>` : ''}<div class="block-body">${body(b, idx)}</div>
    <div class="tools"><button class="tool" data-act="edit" title="Edit this block">✎</button><button class="tool" data-act="dup" title="Duplicate">⧉</button><button class="tool del" data-act="del" title="Delete">✕</button></div>
    <div class="resize" title="Drag to resize"></div><div class="size-tag">${b.w} × ${b.h}</div>`;
  return el;
}

const place = (el, b) => { el.style.gridColumn = `${b.x + 1} / span ${b.w}`; el.style.gridRow = `${b.y + 1} / span ${b.h}`; };

/* ---------- after layout: "+N more" on lists, the clock ---------- */
function fitLists(root) {
  for (const ul of root.querySelectorAll('.dlist')) {
    const more = ul.nextElementSibling;
    const limit = ul.clientHeight;
    let hidden = 0;
    for (const li of ul.children) {
      const over = li.offsetTop - ul.offsetTop + li.offsetHeight > limit + 1;
      li.style.visibility = over ? 'hidden' : '';
      if (over) hidden++;
    }
    if (more) { more.hidden = !hidden; more.textContent = `+ ${plural(hidden, 'more row')}`; }
  }
}

export function tickClocks(root = document) {
  const now = new Date();
  for (const c of root.querySelectorAll('.clock')) {
    c.querySelector('.time').textContent = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    c.querySelector('.date').textContent = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }
}

/* ---------- the page ---------- */
let gridEl = null;
let dragging = false;
let handlers = {};

// Row height: the chosen number of rows fills the screen exactly
function sizeGrid(view) {
  if (!gridEl) return;
  const { rows } = state.config.grid;
  const bar = view.querySelector('.edit-bar');
  const avail = view.clientHeight - 32 - (bar ? bar.offsetHeight + 12 : 0);
  const rowH = Math.max(40, Math.floor((avail - GAP * (rows - 1)) / rows));
  gridEl.style.setProperty('--rowh', `${rowH}px`);
}

export function renderGrid(view, h) {
  handlers = h;
  const { columns, rows } = state.config.grid;
  const blocks = state.editing ? state.draft : state.config.blocks;
  const idx = metricIndex();
  view.className = 'view dash';
  view.innerHTML = `${state.editing ? `<div class="edit-bar">
      <span class="hint">Drag a block to move it, drag its bottom-right corner to resize. Everything snaps to the ${columns} × ${rows} grid.</span>
      <button class="btn small" data-act="add" type="button">+ Add block</button>
      <button class="btn secondary small" data-act="cancel" type="button">Cancel</button>
      <button class="btn small" data-act="save" type="button">Save layout</button></div>` : ''}
    <div class="dgrid${state.editing ? ' editing' : ''}" style="--cols:${columns}"></div>`;
  gridEl = view.querySelector('.dgrid');
  if (state.editing) {
    // faint cell outlines to snap to, covering the screen plus whatever is below it
    const h2 = Math.max(rows, ...blocks.map((b) => b.y + b.h)) + 1;
    const frag = document.createDocumentFragment();
    for (let y = 0; y < h2; y++) for (let x = 0; x < columns; x++) {
      const c = document.createElement('div');
      c.className = 'cell';
      c.style.gridColumn = `${x + 1}`; c.style.gridRow = `${y + 1}`;
      frag.append(c);
    }
    gridEl.append(frag);
  }
  if (!blocks.length && !state.editing) {
    gridEl.insertAdjacentHTML('beforeend', `<div class="block" style="grid-column:1 / -1;grid-row:1 / span 2"><div class="block-empty">
      No blocks yet. Press <b>Edit layout</b> at the top to add some.</div></div>`);
  }
  for (const b of blocks) gridEl.append(blockEl(b, idx));
  sizeGrid(view);
  tickClocks(gridEl);
  requestAnimationFrame(() => fitLists(gridEl));
  if (state.editing) wireEditing(view);
}

// New figures arrived: redraw the blocks in place (skipped mid-drag; the next refresh catches up)
export function refreshGrid(view) {
  if (!gridEl || dragging || !view.contains(gridEl)) return;
  const idx = metricIndex();
  const blocks = state.editing ? state.draft : state.config.blocks;
  for (const b of blocks) {
    const old = gridEl.querySelector(`.block[data-id="${CSS.escape(b.id)}"]`);
    if (old) old.replaceWith(blockEl(b, idx));
  }
  tickClocks(gridEl);
  requestAnimationFrame(() => fitLists(gridEl));
}

export function resizeGrid(view) {
  sizeGrid(view);
  if (gridEl) requestAnimationFrame(() => fitLists(gridEl));
}

/* ---------- editing ---------- */
function wireEditing(view) {
  view.querySelector('.edit-bar').addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act) handlers[act]?.();
  });
  gridEl.addEventListener('click', (e) => {
    const t = e.target.closest('.tool');
    if (!t) return;
    const id = t.closest('.block').dataset.id;
    if (t.dataset.act === 'edit') handlers.edit(id);
    if (t.dataset.act === 'del') handlers.remove(id);
    if (t.dataset.act === 'dup') handlers.duplicate(id);
  });
  gridEl.addEventListener('dblclick', (e) => {
    const blk = e.target.closest('.block[data-id]');
    if (blk && !e.target.closest('.tool')) handlers.edit(blk.dataset.id);
  });
  gridEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const blk = e.target.closest('.block[data-id]');
    if (!blk || e.target.closest('.tool')) return;
    const b = state.draft.find((x) => x.id === blk.dataset.id);
    if (!b) return;
    startDrag(e, blk, b, e.target.classList.contains('resize') ? 'resize' : 'move');
  });
}

function startDrag(e, blk, b, mode) {
  e.preventDefault();
  const { columns } = state.config.grid;
  const rect = gridEl.getBoundingClientRect();
  const colW = (rect.width - GAP * (columns - 1)) / columns;
  const rowH = parseFloat(getComputedStyle(gridEl).getPropertyValue('--rowh'));
  const pitchX = colW + GAP;
  const pitchY = rowH + GAP;
  const start = { px: e.clientX, py: e.clientY, x: b.x, y: b.y, w: b.w, h: b.h };
  let next = { ...start };
  let moved = false;
  const ghost = document.createElement('div');
  ghost.className = 'drop-ghost';
  place(ghost, b);
  gridEl.append(ghost);
  const tag = blk.querySelector('.size-tag');
  blk.setPointerCapture(e.pointerId);
  dragging = true;

  const onMove = (ev) => {
    const dx = Math.round((ev.clientX - start.px) / pitchX);
    const dy = Math.round((ev.clientY - start.py) / pitchY);
    if (!moved && Math.abs(ev.clientX - start.px) + Math.abs(ev.clientY - start.py) < 4) return;
    moved = true;
    blk.classList.add('dragging');
    if (mode === 'move') {
      next = { ...start, x: Math.min(Math.max(0, start.x + dx), columns - start.w), y: Math.max(0, start.y + dy) };
    } else {
      next = { ...start, w: Math.min(Math.max(1, start.w + dx), columns - start.x), h: Math.max(1, start.h + dy) };
      if (tag) tag.textContent = `${next.w} × ${next.h}`;
    }
    place(ghost, next);
  };
  const onUp = () => {
    blk.removeEventListener('pointermove', onMove);
    blk.removeEventListener('pointerup', onUp);
    blk.removeEventListener('pointercancel', onUp);
    dragging = false;
    ghost.remove();
    blk.classList.remove('dragging');
    if (!moved) return;
    Object.assign(b, { x: next.x, y: next.y, w: next.w, h: next.h });
    settle(state.draft, b.id);
    handlers.rerender();
  };
  blk.addEventListener('pointermove', onMove);
  blk.addEventListener('pointerup', onUp);
  blk.addEventListener('pointercancel', onUp);
}

export const gridMounted = () => !!gridEl && document.contains(gridEl);
export const unmountGrid = () => { gridEl = null; };
