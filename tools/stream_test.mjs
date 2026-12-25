// Streaming test: carries a vehicle along a line at a set speed and counts frames where the ground under it had not
// loaded yet, frames where a tile close by still had no roads and houses, and slow frames.
//   node tools/stream_test.mjs [km/h, default 1000]              west → east near the campus, as always
//   node tools/stream_test.mjs 1000,1733,2170 --line salem       a dense line (LINES below), several speeds in one go
//   node tools/stream_test.mjs 2170 --line 27200,19000,36800,19000 --kind jet:stealth --height 60 [--fly] [--trace] [--json]
// --height: metres over the ground (0.6). --fly: the aircraft's own engine and physics set the speed, only its line is
// held. --trace: every tile's times. --phone: an iPhone's name, so its own graphics, meshes and memory rules.
// --slow 1.7: a slower computer, the tile workers take that many times as long. Needs the preview server (YR_URL); heavy
// gate. Exits 1 if ground was missing, a tile next to the vehicle was late, or the page had an error.
// The dense lines go over the tiles tools/tile_cost.mjs measured as slowest.
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { holdCar, startGame, watchErrors } from './lib/startgame.mjs';

export const LINES = {
  campus: [-4800, 1500, 4800, 1500],
  salem: [27200, 19000, 36800, 19000],            // 14..18_9 and _10, on the border of two rows
  'salem-mid': [27200, 18000, 36800, 18000],      // the middle of row 9: three rows are in reach
  'south-salem': [28200, 25000, 34700, 25000],    // 15..17_12 and _13
  keizer: [35000, 11000, 35000, 17500],           // north → south, 17_ and 18_6 .. _8
  mcminnville: [15800, -11000, 22300, -11000],    // 9_-6, 10_-6, 9_-5
  woodburn: [41800, -3000, 48300, -3000],         // 22_-2, 23_-2
  'forest-grove': [22800, -45000, 29300, -45000], // 13_-23
  canby: [43800, -28000, 50300, -28000],          // 23_-14, 24_-14
};
const { values: v, positionals } = parseArgs({ allowPositionals: true, options: { line: { type: 'string', default: 'campus' },
  height: { type: 'string', default: '0.6' }, kind: { type: 'string', default: 'car' }, fly: { type: 'boolean' },
  trace: { type: 'boolean' }, json: { type: 'boolean' }, phone: { type: 'boolean' }, slow: { type: 'string', default: '1' } } });
const speeds = (positionals[0] || '1000').split(',').map(Number), line = LINES[v.line] || v.line.split(',').map(Number);
if (line.length !== 4 || ![...line, ...speeds, +v.height].every(Number.isFinite)) { console.error('unknown --line or speed; lines:', Object.keys(LINES).join(', ')); process.exit(2); }

const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new', args: ['--window-size=1280,760', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal', '--enable-precise-memory-info'] });
const stop = setTimeout(() => { console.error('FAIL: time limit'); browser.close().finally(() => process.exit(1)); }, 420000);
let bad = false;
try {
  const page = await browser.newPage(), errors = [];
  await page.setViewport({ width: 1280, height: 760 });
  watchErrors(page, 'page', errors);
  if (v.phone) await page.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1');
  if (+v.slow > 1) await page.evaluateOnNewDocument(slowWorkers, +v.slow);
  if (v.trace) await page.evaluateOnNewDocument(tileTimes);
  await startGame(page);
  const [kind, type] = v.kind.split(':');
  if (type) await page.evaluate((kind, type) => { game.vehicles.choose(kind, type); }, kind, type);
  const cdp = await page.createCDPSession();
  for (const kmh of speeds) {
    const [x0, z0, x1, z1] = line;
    await holdCar(page, { x: x0, z: z0, yaw: Math.atan2(x1 - x0, z1 - z0), kind });
    await page.evaluate(() => { window.tileLog?.clear(); });
    const r = await page.evaluate(carry, { kmh, line, height: +v.height, fly: !!v.fly });
    await cdp.send('HeapProfiler.collectGarbage');
    r.heapMB = await page.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1e6));
    // once more when everything around the end has loaded: the same tiles, whatever was still on its way
    await holdCar(page, { x: x1, z: z1, yaw: 0, kind });
    await cdp.send('HeapProfiler.collectGarbage');
    Object.assign(r, await page.evaluate(() => ({ settledMB: Math.round(performance.memory.usedJSHeapSize / 1e6), settledTiles: game.world.loadedTiles() })));
    const { at, trace, ...sum } = r, ok = !sum.framesWithNoGroundUnderCar && !sum.framesWithLateRoads;
    if (!ok) bad = true;
    if (v.json) console.log(JSON.stringify({ line: v.line, kmh, ...sum, at }));
    else console.log(kmh, 'km/h', v.line, sum, at.length ? 'no ground at ' + at.join(', ') : '');
    if (trace) { console.log('tile      asked at   ms after being asked:  files  decode sent/back  meshes sent/back  ground  full   m ahead at ground/full'); for (const t of trace) console.log(t); }
  }
  if (errors.length) bad = true;
} finally { clearTimeout(stop); await browser.close(); }
process.exitCode = bad ? 1 : 0;

// in the page: moves the vehicle and watches the tiles
function carry({ kmh, line: [x0, z0, x1, z1], height, fly }) {
  return new Promise(done => {
    const g = game, c = g.vehicles.current, W = g.world, V = kmh / 3.6, L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L;
    const T = 2000, yaw = Math.atan2(ux, uz), LATE = 300, air = c.kind !== 'car' && c.kind !== 'bike';
    const views = [...(W.views?.values() || [])], dts = [], missed = [], late = new Set();
    let last = performance.now(), frames = 0, slow = 0, worst = 0, missing = 0, knocked = 0, longest = 0, knockedAt = performance.now(), lateRoads = 0, most = views.length, s = 0;
    const seen = new Map(), began = last;
    if (air) { c.placeInAir(x0, W.heightAt(x0, z0) + height, z0, yaw, kmh); if (fly) g.keys.add('KeyW'); }
    const tick = now => {
      const dt = Math.min(0.1, (now - last) / 1000); if (frames) dts.push(now - last); last = now; frames++;
      if (dt > 1 / 30) slow++; worst = Math.max(worst, dt);
      if (fly) s = Math.max(s, (c.pos.x - x0) * ux + (c.pos.z - z0) * uz); else s += V * dt;
      const x = x0 + ux * s, z = z0 + uz * s;
      // the game's own physics ran since the last tick: a crash into a house turned or stopped the vehicle, and the
      // streaming looked ahead along that
      if (frames > 1 && !fly && Math.hypot(c.vel.x - ux * V, c.vel.z - uz * V) > V * .2) { knocked++; longest = Math.max(longest, now - knockedAt); } else { knockedAt = now; }
      if (!W.loadedAt(x, z)) { missing++; missed.push(Math.round(s)); }
      // a tile whose square is within LATE m and is not there, or has no roads and houses yet, although they are due
      let isLate = false;
      if (height < 150) for (const [dx, dz] of [[0, 0], [LATE * ux, LATE * uz], [LATE * uz, -LATE * ux], [-LATE * uz, LATE * ux]]) {
        const [tx, tz] = W.tileIndex(x + dx, z + dz), k = W.key(tx, tz);
        if (W.mapContains(x + dx, z + dz, 0) && W.views.get(k)?.simple !== false) { isLate = true; late.add(`${tx}_${tz}`); }
      }
      if (isLate) lateRoads++;
      most = Math.max(most, W.loadedTiles());
      if (window.tileLog) for (const [k, view] of W.views) {
        const { tx, tz } = view.td, name = `${tx}_${tz}`, e = seen.get(name) || {}; seen.set(name, e);
        const ahead = Math.round(ux || uz ? (tx * T - x) * ux + (tz * T - z) * uz - T / 2 : 0);
        if (e.ground === undefined) { e.ground = now; e.groundAhead = ahead; }
        if (!view.simple && e.full === undefined) { e.full = now; e.fullAhead = ahead; }
      }
      const y = (W.loadedAt(x, z) ? W.heightAt(x, z) : c.pos.y - height) + height;
      if (fly) { c.pos.x = x; c.pos.z = z; c.pos.y = y; c.vel.y = 0; const h = Math.hypot(c.vel.x, c.vel.z); c.vel.x = ux * h; c.vel.z = uz * h; c.quat.setFromAxisAngle({ x: 0, y: 1, z: 0 }, yaw); }
      else { c.pos.set(x, y, z); c.vel.set(ux * V, 0, uz * V); if (air) c.quat.setFromAxisAngle({ x: 0, y: 1, z: 0 }, yaw); }
      if (s < L && now - began < 200000) return requestAnimationFrame(tick);
      g.keys.delete('KeyW');
      dts.sort((a, b) => a - b);
      const secs = (now - began) / 1000, at = missed.length ? [`${missed.length} frames, ${missed[0]} to ${missed.at(-1)} m along`] : [];
      const trace = window.tileLog && [...window.tileLog].filter(([, e]) => e.asked !== undefined).sort((a, b) => a[1].asked - b[1].asked).map(([k, e]) => {
        const q = seen.get(k) || {}, d = t => t === undefined ? '    -' : String(Math.round(t - e.asked)).padStart(5);
        return `${k.padEnd(9)} ${String(Math.round((e.asked - began) / 1000 * V)).padStart(6)} m   ${d(e.files)}  ${d(e.decodeSent)} ${d(e.decodeBack)}  ${d(e.meshSent)} ${d(e.meshBack)} w${e.lane ?? '-'}  ${d(q.ground)} ${d(q.full)}   ${q.groundAhead ?? '-'} / ${q.fullAhead ?? '-'}   asked ${e.asks} x`;
      });
      if (window.tileLog) trace.push('   file                                 at     sent  first   last byte'); if (window.tileLog) for (const e of performance.getEntriesByType('resource')) {
        if (e.startTime < began) continue;
        trace.push(`   ${e.name.split('/').slice(-2).join(' ')}`.padEnd(34) + `${Math.round(e.startTime - began)} ms`.padStart(9) + [e.requestStart - e.startTime, e.responseStart - e.startTime, e.responseEnd - e.startTime].map(t => String(Math.round(t)).padStart(6)).join('') + `  ${Math.round(e.encodedBodySize / 1024)} KB`);
      }
      done({ frames, slow, worstMs: Math.round(worst * 1000), framesWithNoGroundUnderCar: missing, framesWithLateRoads: lateRoads,
        lateTiles: [...late].join(' '), knockedFrames: knocked, longestKnockMs: Math.round(longest), secs: +secs.toFixed(1), realKmh: Math.round(s / secs * 3.6), medianMs: +dts[dts.length >> 1].toFixed(1), p95Ms: +dts[Math.floor(dts.length * .95)].toFixed(1),
        mostTiles: most, geometries: g.renderer.info.memory.geometries, textures: g.renderer.info.memory.textures, at, trace });
    };
    requestAnimationFrame(tick);
  });
}

// in the page, before the game: every tile worker reply comes `slow` times as late as it was ready
function slowWorkers(slow) {
  const Real = window.Worker;
  window.Worker = class extends Real {
    constructor(...a) {
      super(...a); if (!String(a[0]).includes('tileworker')) return;
      let sent = 0, held = false; const post = this.postMessage.bind(this);
      this.postMessage = (...m) => { sent = performance.now(); post(...m); };
      this.addEventListener('message', e => {
        if (held) { held = false; return; }
        e.stopImmediatePropagation(); const data = e.data;
        setTimeout(() => { held = true; this.dispatchEvent(new MessageEvent('message', { data })); }, (performance.now() - sent) * (slow - 1));
      });
    }
  };
}

// in the page, before the game: notes when each tile's files and worker replies came
function tileTimes() {
  performance.setResourceTimingBufferSize(20000);
  const log = window.tileLog = new Map(), of = k => { let e = log.get(k); if (!e) log.set(k, e = {}); return e; };
  const get = window.fetch.bind(window), Real = window.Worker;
  window.fetch = async (url, options) => {
    const m = /tiles\/(-?\d+_-?\d+)\//.exec(String(url)); if (!m) return get(url, options);
    const e = of(m[1]); e.asked ??= performance.now(); if (String(url).includes('ground')) e.asks = (e.asks || 0) + 1;
    const r = await get(url, options); e.files = performance.now(); return r;
  };
  let lanes = 0;
  window.Worker = class extends Real {
    constructor(...a) {
      super(...a); if (!String(a[0]).includes('tileworker')) return;
      const lane = lanes++, sent = new Map(), post = this.postMessage.bind(this);
      this.postMessage = (m, ...rest) => { const at = m.view?.tx !== undefined ? m.view : m.td; if (at) { const e = of(`${at.tx}_${at.tz}`), kind = m.raw ? 'decode' : 'mesh'; e[kind + 'Sent'] = performance.now(); if (!m.raw) e.lane = lane; sent.set(m.id, [e, kind]); } post(m, ...rest); };
      this.addEventListener('message', ({ data }) => { const s = sent.get(data.id); if (s) { s[0][s[1] + 'Back'] = performance.now(); sent.delete(data.id); } });
    }
  };
}
