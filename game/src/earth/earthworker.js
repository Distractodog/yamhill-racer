// Module worker: fetches, decodes and builds Earth cells off the main thread (no three.js here; import maps don't
// reach workers). Messages: {type:'init', lat, lon, imagery, region, bstyle} then {type:'build', id, ci, cj, fine, far, z, high} → {type:'cell'|'error'}.
import { makeFrame } from './geo.js';
import { createEarthSource } from './earthsource.js';
import { cellTransfers } from './cellbuild.js';

let source = null;
self.onmessage = async ({ data: m }) => {
  if (m.type === 'init') {
    source = createEarthSource({ concurrency: 3, frame: makeFrame(m.lat, m.lon), fetchImpl: globalThis.fetch.bind(globalThis), imagery: m.imagery, region: m.region, bstyle: m.bstyle, log: console.warn });
    return;
  }
  if (m.type !== 'build') return;
  try {
    const { cell, texture, fineTexture } = await source.buildCellData(m.ci, m.cj, { fine: m.fine, far: m.far, z: m.z, high: m.high });
    const transfer = cellTransfers(cell); if (texture) transfer.push(texture); if (fineTexture) transfer.push(fineTexture);
    self.postMessage({ type: 'cell', id: m.id, cell, texture, fineTexture }, transfer);
  } catch (e) {
    self.postMessage({ type: 'error', id: m.id, message: String(e?.message || e) });
  }
};
