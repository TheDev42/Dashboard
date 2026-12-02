export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export function toast(msg, kind = '') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  $('#toasts').append(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, kind === 'error' ? 6000 : 3000);
}

export const store = {
  get(k, d) { try { const v = localStorage.getItem(`dash.${k}`); return v == null ? d : v; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(`dash.${k}`, v); } catch { /* private mode */ } },
};

const nf = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });
const money0 = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 });
const money2 = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', minimumFractionDigits: 2, maximumFractionDigits: 2 });

// One metric's value as display text. `big`: drop pence on large sums so the number fits a tile.
export function fmtValue(m, { big = false } = {}) {
  if (!m) return '—';
  const v = m.value;
  if (v === null || v === undefined || v === '') return '—';
  switch (m.format) {
    case 'money': {
      const n = Number(v);
      return (big && Math.abs(n) >= 1000) || Number.isInteger(n) ? money0.format(n) : money2.format(n);
    }
    case 'percent': return `${Number(v).toFixed(Number(v) < 10 && Number(v) % 1 ? 1 : 0)}%`;
    case 'number': return typeof v === 'number' ? nf.format(v) : String(v);
    case 'list': return Array.isArray(v) ? `${v.length} row${v.length === 1 ? '' : 's'}` : '—';
    default: return String(v);
  }
}

export const isList = (m) => m?.format === 'list';

export const timeOf = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—');

export function everyLabel(s) {
  if (s % 3600 === 0) return `${s / 3600} hour${s === 3600 ? '' : 's'}`;
  if (s % 60 === 0) return `${s / 60} minute${s === 60 ? '' : 's'}`;
  return `${s} seconds`;
}
