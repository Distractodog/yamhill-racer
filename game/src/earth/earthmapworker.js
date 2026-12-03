// Module worker for earthmap.js: fetches, decodes and packs map tiles off the main thread.
// {type:'tile', id, url, z, x, y} → {type:'tile', id, tile} (tile null on a failed request, status = HTTP status);
// {type:'cancel', id} aborts that request (no answer).
import { loadTile } from './earthmapdata.js';

const running = new Map();
self.onmessage = async ({ data: m }) => {
  if (m.type === 'cancel') { running.get(m.id)?.abort(); running.delete(m.id); return; }
  if (m.type !== 'tile') return;
  const ctrl = new AbortController(); running.set(m.id, ctrl);
  try {
    const { tile, status, transfer } = await loadTile(globalThis.fetch.bind(globalThis), m.url, m.z, m.x, m.y, ctrl.signal);
    if (!ctrl.signal.aborted) self.postMessage({ type: 'tile', id: m.id, tile, status }, transfer);
  } catch (e) {
    if (!ctrl.signal.aborted) self.postMessage({ type: 'tile', id: m.id, tile: null, status: 0, error: String(e?.message || e) });
  } finally { running.delete(m.id); }
};
