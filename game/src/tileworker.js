// Module workers have their own module graph. No scene, renderer or physics state lives here.
import { aerialPaint, AERIAL_PX } from './aerialpaint.js';
import { decodeTileSteps } from './tilepack.js';
import { tileMeshes, simpleChunks } from './tilemeshes.js';

function drain(steps) {
  let result;
  do { result = steps.next(); } while (!result.done);
  return result.value;
}

// Render-only sampler for the transferred padded mesh grid. Match the b-c diagonal,
// clamp and operation order of the tile query, including points outside the core.
export function meshGround({ H, NN, gx0, gz0, hs }) {
  return (x, z) => {
    const u = Math.min(Math.max((x - gx0) / hs, 0), NN - 1.001);
    const v = Math.min(Math.max((z - gz0) / hs, 0), NN - 1.001);
    const j = u | 0, i = v | 0, fx = u - j, fz = v - i, k = i * NN + j;
    const a = H[k], b = H[k + 1], c = H[k + NN], d = H[k + NN + 1];
    return fx + fz <= 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
  };
}

function buffers(value, out) {
  if (ArrayBuffer.isView(value)) out.add(value.buffer);
  else if (value && typeof value === 'object') for (const k in value) buffers(value[k], out);
}

self.onmessage = async ({ data: { id, raw, td, W, view } }) => {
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
      self.postMessage({ id, value }, [...transfer]);
    }
  } catch (e) { self.postMessage({ id, error: String(e) }); }
};
