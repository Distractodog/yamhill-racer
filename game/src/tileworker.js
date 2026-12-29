// Module workers have their own module graph. No scene, renderer or physics state lives here.
import { aerialPaint, AERIAL_PX } from './aerialpaint.js';
import { decodeTileSteps } from './tilepack.js';
import { tileMeshes, simpleChunks } from './tilemeshes.js';
import { meshGround } from './meshground.js';
export { meshGround };

function drain(steps) {
  let result;
  do { result = steps.next(); } while (!result.done);
  return result.value;
}

// What the nearest houses of this tile are drawn from, without the page having to send it
const tileContext = ({ tx, tz, H, NN, gx0, gz0, hs, buildings, renderRoads }) => ({ tile: { key: tx + ',' + tz, H, NN, gx0, gz0, hs, buildings, roads: renderRoads.map(({ kind, osm, sw, hw, n, x, z }) => ({ kind, osm, sw, hw, n, x, z })) } });

function buffers(value, out) {
  if (ArrayBuffer.isView(value)) out.add(value.buffer);
  else if (value && typeof value === 'object') for (const k in value) buffers(value[k], out);
}

// The detailed look: the way to the worker of the nearest houses (look/closetown.js), and the last tiles, sent only when
// it asks for one: a tile flown over costs nothing.
let close = null; const last = new Map();
function keep(context) { const { key } = context.tile; last.delete(key); last.set(key, context); if (last.size > 14) last.delete(last.keys().next().value); }
self.onmessage = async ({ data: { id, raw, td, W, view, port } }) => {
  if (port) { close = port; port.onmessage = ({ data: { want } }) => { const c = last.get(want); if (c) port.postMessage(c); }; return; }
  try {
    if (raw) {
      const value = drain(decodeTileSteps(raw));
      const transfer = new Set([value.hbuf, value.tbuf, value.sbuf, value.pbuf]);
      if (view) {
        const ground = await createImageBitmap(view.ground, { resizeWidth: AERIAL_PX, resizeHeight: AERIAL_PX, resizeQuality: 'medium' });
        value.aerial = drain(aerialPaint(W, view.tx, view.tz, value, [ground]));
        ground.close();
        if (value.aerial) transfer.add(value.aerial.buffer);
      }
      if (view?.simple) {
        value.simple = drain(simpleChunks(W, view.tx, view.tz, value.hbuf));
        buffers(value.simple, transfer);
      }
      self.postMessage({ id, value }, [...transfer]);
    } else {
      td.terrainAt = meshGround(td);
      const value = drain(tileMeshes(td, W, view)), transfer = new Set();
      buffers(value, transfer);
      self.postMessage({ id, value }, [...transfer]); if (close) keep(tileContext(td));
    }
  } catch (e) { self.postMessage({ id, error: String(e) }); }
};
