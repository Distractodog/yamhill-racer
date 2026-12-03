// Module worker: fetches, decodes and builds Earth cells off the main thread (no three.js here; import maps don't
// reach workers). Messages: {type:'init', lat, lon, imagery} then {type:'build', id, ci, cj} → {type:'cell'|'error'}.
import { makeFrame } from './geo.js';
import { createEarthSource } from './earthsource.js';
import { cellTransfers } from './cellbuild.js';

let source = null;
self.onmessage = async ({ data: m }) => {
  if (m.type === 'init') {
    source = createEarthSource({ frame: makeFrame(m.lat, m.lon), fetchImpl: globalThis.fetch.bind(globalThis), imagery: m.imagery, log: console.warn });
    return;
  }
  if (m.type !== 'build') return;
  try {
    const { cell, texture } = await source.buildCellData(m.ci, m.cj);
    const transfer = cellTransfers(cell); if (texture) transfer.push(texture);
    self.postMessage({ type: 'cell', id: m.id, cell, texture }, transfer);
  } catch (e) {
    self.postMessage({ type: 'error', id: m.id, message: String(e?.message || e) });
  }
};
