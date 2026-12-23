// How far the map pieces for a starting point have come, for the start screen's bar. The tile loader (world.js) only
// says how many pieces are in the world; the bytes are counted here, around fetch, and only while a start is loading.
// The bar is 85% downloading, 15% building: it is full only when the world really has every piece.
const TILE = /assets\/tiles\/([^/]+)\//, FILES = 6;     // files in one piece (tilepack.js + ground.webp)
const LOST_MS = 3000, STALL_MS = 30000;
export const LOST = 'The internet connection dropped, so the map could not load.';
export const SLOW = 'The map is taking too long to load. Check your internet connection.';

export function createLoadProgress({ scope = globalThis, now = () => performance.now(), hidden = () => !!scope.document?.hidden } = {}) {
  const original = scope.fetch;
  let active = false, files = new Map(), bytes = 0, best = 0, startDone = 0, failedAt = null, movedAt = 0, seen = -1, last = 0;
  const failed = () => { failedAt ??= now(); };
  if (original) scope.fetch = function (input, options) {
    const url = typeof input === 'string' ? input : input?.url || '';
    const request = original.call(scope, input, options);      // fetch must be called on the window
    return active && TILE.test(url) ? request.then(r => counted(url, r), e => { failed(); throw e; }) : request;
  };
  function counted(url, response) {
    if (!response.ok || !response.body) { if (!response.ok) failed(); return response; }
    const file = { got: 0, size: Number(response.headers.get('content-length')) || 0, done: false };
    files.set(url, file);
    const reader = response.body.getReader();
    const body = new ReadableStream({
      async pull(out) {
        try {
          const { done, value } = await reader.read();
          if (done) { file.done = true; out.close(); return; }
          file.got += value.length; bytes += value.length; failedAt = null; out.enqueue(value);
        } catch (e) { failed(); out.error(e); }
      },
      cancel(reason) { return reader.cancel(reason); },
    });
    return new Response(body, { status: response.status, headers: response.headers });
  }
  return {
    start() { active = true; files = new Map(); bytes = best = startDone = 0; failedAt = null; seen = -1; movedAt = last = now(); },
    stop() { active = false; },
    // tiles: world.spawnProgress(x, z). → { fraction 0..1, done, total, bytes, problem: null | text }
    read(tiles) {
      const t = now(), gap = t - last; last = t;
      if (seen < 0) startDone = tiles.done;
      let got = 0;
      for (const f of files.values()) got += f.done ? 1 : f.size ? Math.min(1, f.got / f.size) : 0;
      const total = Math.max(1, tiles.total), built = tiles.done / total;
      const downloaded = Math.max(built, Math.min(1, startDone / total + got / (total * FILES)));
      best = Math.max(best, built === 1 ? 1 : 0.85 * downloaded + 0.15 * built);
      const mark = tiles.done * 1e12 + bytes;
      if (mark !== seen || hidden() || gap > 2000) { seen = mark; movedAt = t; }      // a hidden tab builds nothing: not a stall
      const offline = scope.navigator?.onLine === false && t - movedAt > LOST_MS;
      const problem = offline || (failedAt !== null && t - failedAt > LOST_MS) ? LOST : t - movedAt > STALL_MS ? SLOW : null;
      return { fraction: best, done: tiles.done, total: tiles.total, bytes, problem };
    },
  };
}

export const progressText = ({ done, total, bytes }) =>
  `${done} of ${total} map pieces` + (bytes ? ` · ${(bytes / 1e6).toFixed(1)} MB` : '');
