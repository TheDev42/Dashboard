// The dashboard's settings and layout, kept as one JSON file: data/dashboard.json
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export const DATA_DIR = process.env.DATA_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const FILE = path.join(DATA_DIR, 'dashboard.json');

export const BLOCK_TYPES = ['value', 'multi', 'bars', 'list', 'clock', 'text', 'status'];
const COLOURS = ['', 's1', 's2', 's3', 's4', 's5', 's6', 's7', 's8'];
// How a Big number tile is laid out (each key: allowed values, first = default)
export const STYLE_OPTIONS = {
  layout: ['number-top', 'name-top', 'side'],
  nameSize: ['s', 'm', 'l', 'xl'],
  numberSize: ['auto', 's', 'm', 'l', 'xl'],
  align: ['left', 'center'],
  wrap: ['wrap', 'one-line'],
};
const cleanStyle = (st) => {
  const out = {};
  for (const [k, allowed] of Object.entries(STYLE_OPTIONS)) out[k] = allowed.includes(st?.[k]) ? st[k] : allowed[0];
  out.hidePrefix = st?.hidePrefix === true;
  return out;
};
const MIN_REFRESH = 10;
const MAX_REFRESH = 3600;

const uid = () => crypto.randomBytes(5).toString('hex');

// "192.168.1.20/" -> "http://192.168.1.20"
const normUrl = (u) => {
  const s = String(u ?? '').trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(s) ? s : `http://${s}`;
};

function defaults() {
  const src = (id, name, envUrl, envKey, url) => ({ id, name, url: normUrl(process.env[envUrl] || url), apiKey: process.env[envKey] || '' });
  const b = (type, title, w, h, metrics = [], extra = {}) => ({ id: uid(), type, title, x: 0, y: 0, w, h, metrics, colour: '', ...extra });
  // A starter layout; everything here can be moved, resized, changed or deleted from Edit layout
  const blocks = [
    { ...b('clock', '', 3, 2), x: 0, y: 0 },
    { ...b('value', 'Active rentals', 3, 2, ['hire.rentals_active'], { colour: 's1' }), x: 3, y: 0 },
    { ...b('value', 'Overdue back', 3, 2, ['hire.rentals_overdue']), x: 6, y: 0 },
    { ...b('value', 'Outstanding', 3, 2, ['invoices.outstanding_total'], { colour: 's2' }), x: 9, y: 0 },
    { ...b('list', 'Active rentals', 4, 4, ['hire.rentals_active_list']), x: 0, y: 2 },
    { ...b('bars', 'Stock', 4, 2, ['hire.items_in_stock', 'hire.items_on_rental', 'hire.items_repair', 'hire.items_lost']), x: 4, y: 2 },
    { ...b('multi', 'Invoices', 4, 2, ['invoices.paid_this_month', 'invoices.overdue_count', 'invoices.overdue_total', 'invoices.due_this_week_count']), x: 8, y: 2 },
    { ...b('list', 'Low / out of stock', 4, 2, ['stock.low_stock_list']), x: 4, y: 4 },
    { ...b('list', 'Overdue invoices', 4, 2, ['invoices.overdue_list']), x: 8, y: 4 },
    { ...b('multi', 'PAT', 4, 2, ['hire.pat_overdue', 'hire.pat_due_soon', 'hire.pat_failed', 'hire.pat_compliance']), x: 0, y: 6 },
    { ...b('value', 'Orders today', 2, 2, ['stock.orders_today'], { colour: 's3' }), x: 4, y: 6 },
    { ...b('value', 'Bookings (7 days)', 2, 2, ['hire.bookings_7d'], { colour: 's7' }), x: 6, y: 6 },
    { ...b('status', 'Connections', 4, 2), x: 8, y: 6 },
  ];
  return {
    title: 'Dashboard',
    refreshSeconds: 60,
    grid: { columns: 12, rows: 8 },
    sources: [
      src('hire', 'Hire (Inventory Control)', 'HIRE_URL', 'HIRE_API_KEY', 'http://192.168.1.20'),
      src('invoices', 'Invoices', 'INVOICES_URL', 'INVOICES_API_KEY', 'http://192.168.1.21'),
      src('stock', 'Stock Management', 'STOCK_URL', 'STOCK_API_KEY', 'http://192.168.1.22'),
    ],
    blocks,
  };
}

let cache = null;
export function loadConfig() {
  if (cache) return cache;
  try {
    cache = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') console.error(`Could not read ${FILE}, starting from the default layout:`, err.message);
    cache = defaults();
    write(cache);
  }
  return cache;
}

function write(cfg) {
  const tmp = `${FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2));
  fs.renameSync(tmp, FILE);
}

// What the browser sees: everything except the keys themselves
export function publicConfig(cfg) {
  return { ...cfg, sources: cfg.sources.map(({ apiKey, ...s }) => ({ ...s, hasKey: !!apiKey })) };
}

const int = (v, lo, hi, label) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < lo || n > hi) throw new HttpError(400, `${label} must be a whole number from ${lo} to ${hi}`);
  return n;
};
const str = (v, max) => String(v ?? '').trim().slice(0, max);

function cleanSources(list, old) {
  if (!Array.isArray(list) || list.length > 20) throw new HttpError(400, 'Expected a list of apps');
  const ids = new Set();
  return list.map((s) => {
    const id = str(s.id, 30).toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (!id) throw new HttpError(400, 'Every app needs a short id (letters and numbers)');
    if (ids.has(id)) throw new HttpError(400, `Two apps have the id "${id}"`);
    ids.add(id);
    const url = normUrl(str(s.url, 300));
    try { new URL(url); } catch { throw new HttpError(400, `"${s.url}" is not a web address`); }
    const prev = old.find((o) => o.id === id);
    // apiKey left out = keep the saved one; "" = remove it
    const apiKey = typeof s.apiKey === 'string' ? s.apiKey.trim().slice(0, 300) : prev?.apiKey || '';
    return { id, name: str(s.name, 60) || id, url, apiKey };
  });
}

function cleanBlocks(list, columns) {
  if (!Array.isArray(list) || list.length > 200) throw new HttpError(400, 'Expected a list of blocks');
  return list.map((b) => {
    if (!BLOCK_TYPES.includes(b.type)) throw new HttpError(400, `Unknown block type "${b.type}"`);
    const w = int(b.w, 1, columns, 'Block width');
    const h = int(b.h, 1, 50, 'Block height');
    return {
      id: str(b.id, 20) || uid(),
      type: b.type,
      title: str(b.title, 80),
      x: Math.min(int(b.x, 0, columns - 1, 'Block position'), columns - w),
      y: int(b.y, 0, 500, 'Block position'),
      w, h,
      metrics: Array.isArray(b.metrics) ? b.metrics.slice(0, 30).map((m) => str(m, 200)).filter(Boolean) : [],
      colour: COLOURS.includes(b.colour) ? b.colour : '',
      text: str(b.text, 2000),
      style: cleanStyle(b.style),
    };
  });
}

export function saveConfig(body) {
  const old = loadConfig();
  const next = { ...old };
  if (body.title !== undefined) next.title = str(body.title, 80) || 'Dashboard';
  if (body.refreshSeconds !== undefined) next.refreshSeconds = int(body.refreshSeconds, MIN_REFRESH, MAX_REFRESH, 'Update interval (seconds)');
  if (body.grid !== undefined) next.grid = { columns: int(body.grid?.columns, 4, 24, 'Columns'), rows: int(body.grid?.rows, 2, 24, 'Rows on screen') };
  if (body.sources !== undefined) next.sources = cleanSources(body.sources, old.sources);
  if (body.blocks !== undefined || body.grid !== undefined) next.blocks = cleanBlocks(body.blocks ?? old.blocks, next.grid.columns);
  write(next);
  cache = next;
  return next;
}
