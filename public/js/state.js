// What the page knows: the saved config (layout, apps, refresh interval) and the latest figures from every app.
export const state = {
  config: null, // { title, refreshSeconds, grid: { columns, rows }, sources: [...], blocks: [...] }
  data: null, // { at, sources: { id: { ok, stale, error, label, name, metrics, fetchedAt, ms } } }
  editing: false,
  draft: null, // a copy of config.blocks while the layout is being edited
};

// Every metric from every app, by its reference "appId.key"
export function metricIndex() {
  const map = new Map();
  if (!state.data) return map;
  for (const src of state.config?.sources || []) {
    const d = state.data.sources[src.id];
    for (const m of d?.metrics || []) map.set(`${src.id}.${m.key}`, { ...m, ref: `${src.id}.${m.key}`, sourceId: src.id, sourceLabel: src.name });
  }
  return map;
}

export function sourceState(id) {
  const d = state.data?.sources?.[id];
  if (!d) return { cls: '', text: 'Waiting…' };
  if (d.ok) return { cls: 'ok', text: `Connected · ${d.metrics.length} values · ${d.ms} ms` };
  return { cls: d.stale ? 'stale' : 'down', text: d.stale ? `Showing last figures · ${d.error}` : d.error };
}

// Is the app a block reads from currently failing?
export const blockStale = (b) => b.metrics.some((ref) => {
  const d = state.data?.sources?.[ref.split('.')[0]];
  return d && !d.ok;
});
