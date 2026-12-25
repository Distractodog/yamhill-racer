// Original-resolution overview patches avoid resubmitting a huge decoded image
// every frame. Zoomed out, the picture is drawn from smaller copies (levels).
import { handheld } from './device.js';
const caches = new WeakMap();
const TILE = 512, PAD = 4, LIMIT = 16, MAX_PATCHES = 96;
// A big picture can be given its file's bytes (prepareMapImage). Then a missing patch is cut off the main thread
// instead of from the <img>: for the 9600² minimap that meant decoding the whole picture again (the browser can't keep
// ~370 MB decoded), a freeze of a few hundred ms whenever the map needed a new patch: after every R reset, respawn or
// H, and every ~2 km of driving. Until its patch is ready (a fraction of a second) that square shows the finest level
// (or the background before the levels exist); the street imagery (minimapdetail.js) is drawn over it.
// (A quarter-size stand-in copy was tried on the main thread: drawing from it cost ~100 ms the first time and ~10 ms
// a frame after. The levels are cut into 1024 px tiles in a worker, so each draw only touches the tiles in view.)
// With a worker (mapimageworker.js) the picture is decoded once per batch of missing patches, and once at the start
// for the levels: ½, ¼ and ⅛ size, each from the one before. Without one, patches are cut one at a time with
// createImageBitmap(bytes, rect) and a zoomed-out view draws the whole <img> as before.
// Staged: the <img> and its bytes can be a small preview of the picture (options.size = the full picture's [w, h],
// options.full = its URL). Everything keeps using full-picture coordinates; the preview supplies the coarsest levels.
// The full file is downloaded only when a still view is drawn above UPGRADE_SCALE (or upgradeMapImage is called), and
// then adds the ½ level and the patches. Until then, or if that fails, zoomed-in views show the preview.
export const UPGRADE_SCALE = .3;       // above ¼, so a whole-map view on a 1440p-high canvas still fits the preview
const sources = new WeakMap(), mips = new WeakMap();
export const LEVEL_FACTORS = [.5, .25, .125], LEVEL_TILE = 1024, LEVEL_PAD = 2;
export function prepareMapImage(image, blob, { worker = makeWorker(), size = null, full = null } = {}) {
  if (!blob || typeof createImageBitmap !== 'function') return;
  const src = { blob, busy: false, failed: false, revision: 0, worker: null, jobs: new Map(), next: 0, size, full, retry: 0 };
  const share = size ? (image.naturalWidth || image.width) / size[0] : 1;         // preview size / full size
  // A capped preview can fall between mip levels. Keep all its pixels until
  // the full picture supplies the finer levels.
  const factors = LEVEL_FACTORS.filter(f => f < share).map(f => f / share);
  if (share < 1) factors.unshift(1);
  sources.set(image, src);
  if (!worker) return;
  let ready;
  const mip = { levels: [], ready: new Promise(r => { ready = r; }) };       // ready levels, finest first
  mips.set(image, mip);
  src.worker = worker;
  worker.onmessage = ({ data }) => {
    if (data.level) { mip.levels.push(data.level); mip.levels.sort((a, b) => b.width - a.width); src.revision++; if (mip.levels.length >= factors.length) ready(); return; }
    if (data.levelsDone) { ready(); return; }
    const job = src.jobs.get(data.id); src.jobs.delete(data.id); job?.(data);
  };
  worker.onerror = () => {          // no worker after all: patches one at a time (levels that came stay)
    src.worker = null; worker.terminate?.(); ready();
    for (const job of src.jobs.values()) job({ error: 'worker' });
    src.jobs.clear();
  };
  worker.postMessage({ type: 'init', blob, factors, tile: LEVEL_TILE, pad: LEVEL_PAD });
}
// fetch the full picture of a staged one (once; a failure is retried after 30 s at the earliest)
export function upgradeMapImage(image) {
  const src = sources.get(image);
  // taking the full picture apart needs about 340 MB: more than a phone's browser lets a page have
  if (handheld || !src?.full || src.upgrading || Date.now() < src.retry) return;
  src.upgrading = true;
  fetch(src.full).then(r => { if (!r.ok) throw Error('Map picture: ' + r.status); return r.blob(); }).then(blob => {
    src.blob = blob; src.full = null; src.revision++;
    const have = mips.get(image)?.levels.map(l => l.width / src.size[0]) || [];
    src.worker?.postMessage({ type: 'init', blob, factors: LEVEL_FACTORS.filter(f => !have.includes(f)), tile: LEVEL_TILE, pad: LEVEL_PAD });
  }).catch(() => { src.retry = Date.now() + 30000; }).finally(() => { src.upgrading = false; });
}
function makeWorker() {
  if (typeof Worker !== 'function') return null;
  try { return new Worker(new URL('./mapimageworker.js', import.meta.url), { type: 'module' }); } catch { return null; }
}
// Goes up (never down) whenever what drawMapImage would draw changes: a patch or level arrived, or cutting them off
// the main thread failed and patches are now cut the old way. Callers that cache what they drew (minimap.js full map)
// redraw.
export const mapImageRevision = image => sources.get(image)?.revision ?? 0;
// resolves once the worker has made all the levels (or gave up, or there is none): minimap.js waits for it, so the
// spawn map never draws the 9600² original
export const mapImageReady = image => mips.get(image)?.ready ?? Promise.resolve();
// A level tile's first draw uploads its pixels to the GPU (~4 MB each); in a zoom / drag frame that is a long frame.
// warmMapImage draws one level tile not drawn before, 1 px big at (0, 0) of ctx, coarsest levels first (the ones a
// moving map at pixel ratio 1 uses): minimap.js calls it in still frames, under the picture it then draws over it.
// Returns false once every tile has been drawn.
export function warmMapImage(ctx, image) {
  const levels = mips.get(image)?.levels;
  if (!levels) return false;
  for (let i = levels.length - 1; i >= 0; i--) for (const tile of levels[i].tiles) {
    if (tile.shown) continue;
    tile.shown = true; ctx.drawImage(tile.bitmap, 0, 0, 1, 1);
    return true;
  }
  return false;
}

// the tiles a width × height picture is cut into: core squares of `tile` px (x, y, w, h) and the rectangle cut for
// each (px, py, pw, ph): the core plus `pad` px of its neighbours, so filtering at the seams matches one big picture
export function levelTiles(width, height, tile = LEVEL_TILE, pad = LEVEL_PAD) {
  const out = [];
  for (let y = 0; y < height; y += tile) for (let x = 0; x < width; x += tile) {
    const w = Math.min(tile, width - x), h = Math.min(tile, height - y);
    const px = Math.max(0, x - pad), py = Math.max(0, y - pad);
    out.push({ x, y, w, h, px, py, pw: Math.min(width, x + w + pad) - px, ph: Math.min(height, y + h + pad) - py });
  }
  return out;
}
// Which level to draw at `scale` canvas px per original px, of the ready levels' factors (size / original size):
// the smallest one still at least as sharp as the original drawn at that scale; if none is, the sharpest ready one
// (softer until the right one arrives). No levels: null (draw the original).
export function pickMapLevel(factors, scale) {
  let best = null, finest = null;
  for (const f of factors) {
    if (f >= scale * (1 - 1e-9) && (best === null || f < best)) best = f;
    if (finest === null || f > finest) finest = f;
  }
  return best ?? finest;
}
const levelFor = (mip, width, scale) => {
  if (!mip?.levels.length) return null;
  const f = pickMapLevel(mip.levels.map(l => l.width / width), scale);
  return mip.levels.find(l => l.width / width === f);
};
// draw a level's tiles over original-picture rectangle [l, r) × [t, b), each clipped to its own core square
function drawLevel(ctx, level, width, height, ox, oy, scale, l, t, r, b) {
  const kx = width / level.width, ky = height / level.height;
  for (const tile of level.tiles) {
    const cx0 = Math.max(l, tile.x * kx), cy0 = Math.max(t, tile.y * ky);
    const cx1 = Math.min(r, (tile.x + tile.w) * kx), cy1 = Math.min(b, (tile.y + tile.h) * ky);
    if (cx1 <= cx0 || cy1 <= cy0) continue;
    tile.shown = true;
    ctx.save(); ctx.beginPath(); ctx.rect(ox + cx0 * scale, oy + cy0 * scale, (cx1 - cx0) * scale, (cy1 - cy0) * scale); ctx.clip();
    ctx.drawImage(tile.bitmap, ox + tile.px * kx * scale, oy + tile.py * ky * scale, tile.bitmap.width * kx * scale, tile.bitmap.height * ky * scale);
    ctx.restore();
  }
}

// evicted patches give their pixels back at once: an ImageBitmap is closed, a canvas shrunk to nothing
const release = patch => { const c = patch?.canvas; if (!c) return; if (typeof c.close === 'function') c.close(); else { c.width = 0; c.height = 0; } };
const keep = cache => { while (cache.size > cache.limit) { const k = cache.keys().next().value; release(cache.get(k)); cache.delete(k); } };
// cut missing patches off the main thread: with the worker all of them from one decode, else one at a time
function request(src, cache, missing) {
  if (src.busy) return;
  src.busy = true;
  const done = () => { src.busy = false; };
  const failed = () => { src.failed = true; src.revision++; };      // cut them on the main thread from now on
  if (src.worker) {
    const id = ++src.next;
    src.jobs.set(id, data => {
      done();
      if (data.error) { if (!src.worker) src.revision++; else failed(); return; }
      for (const p of data.patches) { release(cache.get(p.key)); cache.delete(p.key); cache.set(p.key, { canvas: p.bitmap, sx: p.sx, sy: p.sy }); }
      keep(cache); src.revision++;
    });
    src.worker.postMessage({ type: 'patches', id, rects: missing.slice(0, cache.limit) });
    return;
  }
  const { key, sx, sy, sw, sh } = missing[0];
  createImageBitmap(src.blob, sx, sy, sw, sh).then(canvas => { release(cache.get(key)); cache.set(key, { canvas, sx, sy }); keep(cache); src.revision++; },
    failed).finally(done);
}
// Cut rectangles [{ sx, sy, sw, sh }] (full-picture px) for a picture drawn once (the race cards), from one decode and
// apart from the patch cache, so they evict nothing. Resolves to their ImageBitmaps (the caller closes them), or null
// while only the preview is here; rejects if cutting fails.
export async function cutMapImage(image, rects) {
  const src = sources.get(image);
  if (!src || src.size && src.full) return null;
  if (!src.worker) {
    const out = [];
    for (const r of rects) out.push(await createImageBitmap(src.blob, r.sx, r.sy, r.sw, r.sh));
    return out;
  }
  const id = ++src.next, data = await new Promise(done => { src.jobs.set(id, done); src.worker.postMessage({ type: 'patches', id, rects }); });
  if (data.error) throw Error(data.error);
  return data.patches.map(p => p.bitmap);
}
// options.load = false: draw only what is already there and has been drawn before (no new patches cut, no first
// upload of a patch that arrived meanwhile: the level under it instead, nor the 9600² original while the levels are
// still being made): minimap.js while the full map moves
// options.upgrade = false: never start the full picture's download. options.patches = false: levels only.
export function drawMapImage(ctx, image, ox, oy, scale, { load = true, upgrade = true, patches = true } = {}) {
  if (!(scale > 0) || !Number.isFinite(scale)) return;
  const src = sources.get(image), staged = !!src?.size;
  const [width, height] = src?.size || [image.naturalWidth || image.width, image.naturalHeight || image.height];
  const left = Math.max(0, -ox / scale), top = Math.max(0, -oy / scale);
  const right = Math.min(width, (ctx.canvas.width - ox) / scale), bottom = Math.min(height, (ctx.canvas.height - oy) / scale);
  if (right <= left || bottom <= top) return;
  const x0 = Math.floor(left / TILE), y0 = Math.floor(top / TILE);
  const x1 = Math.ceil(right / TILE), y1 = Math.ceil(bottom / TILE), count = (x1 - x0) * (y1 - y0);
  const mip = mips.get(image);
  if (load && upgrade && scale > UPGRADE_SCALE) upgradeMapImage(image);
  // a preview has no full-size pixels to cut patches from
  if (scale < .5 || count > MAX_PATCHES || !patches || staged && (src.full || src.failed)) {
    const level = levelFor(mip, width, scale);
    if (level) drawLevel(ctx, level, width, height, ox, oy, scale, left, top, right, bottom);
    else if (load || staged || !src?.worker) ctx.drawImage(image, ox, oy, width * scale, height * scale);
    return;
  }
  let cache = caches.get(image);
  if (!cache) { cache = new Map(); caches.set(image, cache); }
  cache.limit = Math.max(LIMIT, count);    // the whole view stays cached (a big full map at ½ scale needs ~80)
  const under = levelFor(mip, width, Infinity), missing = [];
  if (staged && !under) ctx.drawImage(image, ox, oy, width * scale, height * scale);     // no levels: the preview under the patches
  for (let ty = y0; ty < y1; ty++) for (let tx = x0; tx < x1; tx++) {
    const key = `${tx},${ty}`, x = tx * TILE, y = ty * TILE;
    let patch = cache.get(key);
    if (patch && !load && !patch.shown && under) {      // arrived during the gesture: shown once it is still
      drawLevel(ctx, under, width, height, ox, oy, scale, x, y, Math.min(width, x + TILE), Math.min(height, y + TILE));
      continue;
    }
    if (!patch && (src && !src.failed || !load)) {
      const sx = Math.max(0, x - PAD), sy = Math.max(0, y - PAD);
      if (load) missing.push({ key, sx, sy, sw: Math.min(width, x + TILE + PAD) - sx, sh: Math.min(height, y + TILE + PAD) - sy });
      if (under) drawLevel(ctx, under, width, height, ox, oy, scale, x, y, Math.min(width, x + TILE), Math.min(height, y + TILE));
      continue;
    }
    if (!patch) {
      const sx = Math.max(0, x - PAD), sy = Math.max(0, y - PAD);
      const ex = Math.min(width, x + TILE + PAD), ey = Math.min(height, y + TILE + PAD);
      const canvas = document.createElement('canvas'); canvas.width = ex - sx; canvas.height = ey - sy;
      canvas.getContext('2d').drawImage(image, sx, sy, ex - sx, ey - sy, 0, 0, ex - sx, ey - sy);
      patch = { canvas, sx, sy };
    }
    cache.delete(key); cache.set(key, patch); keep(cache); patch.shown = true;
    // Padded source pixels supply filtering at chunk seams. Clip only output,
    // never the source sampling region, and retain fractional destination edges.
    ctx.save(); ctx.beginPath(); ctx.rect(ox + x * scale, oy + y * scale,
      Math.min(TILE, width - x) * scale, Math.min(TILE, height - y) * scale); ctx.clip();
    ctx.drawImage(patch.canvas, ox + patch.sx * scale, oy + patch.sy * scale,
      patch.canvas.width * scale, patch.canvas.height * scale);
    ctx.restore();
  }
  if (missing.length) request(src, cache, missing);
}
