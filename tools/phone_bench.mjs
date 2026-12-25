// What one frame costs on a phone: triangles and draw calls per pass and per kind of thing, script time, new data sent to
// the graphics card, and its memory. Headless Chrome with an iPhone's name and screen: compare runs, it is not a phone.
//   YR_URL=http://127.0.0.1:<port>/ node tools/phone_bench.mjs [spot ...] [--cpu 4] [--level low] [--shots folder] [--desktop] [--json file]
// Spots: campus mcminnville salem trail road race. Heavy: ~/argus-runs/.heavy/heavy
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { launch, openPhone, drive, wait } from './lib/touchpage.mjs';
import { holdCar, startGame, watchErrors } from './lib/startgame.mjs';
const { values: v, positionals } = parseArgs({ allowPositionals: true, options: { cpu: { type: 'string', default: '4' }, level: { type: 'string' }, shots: { type: 'string' }, json: { type: 'string' }, desktop: { type: 'boolean' } } });
const PLACES = { campus: { x: -476, z: 146, yaw: 3.12 }, mcminnville: { x: 19451, z: -11032, yaw: -1.573 }, salem: { x: 36500, z: 22000, cls: 3 }, trail: { x: -900, z: 700, cls: 2 } };
const spots = positionals.length ? positionals : ['campus', 'mcminnville', 'salem', 'trail', 'road', 'race'];
if (v.shots) mkdirSync(v.shots, { recursive: true });

// counts everything the game draws and sends to the graphics card; runs in the page before the game does
function probe() {
  const P = window.__probe = { on: false, frames: [], passes: {}, buffers: 0, textures: 0, now: null };
  const raf = window.requestAnimationFrame.bind(window);
  let js = 0, last = 0, bytes = 0, gl = 0, calls = {}; P.long = []; P.cpu = 4;
  window.requestAnimationFrame = f => raf(t => { const a = performance.now(); try { f(t); } finally { js += performance.now() - a; } });
  const tick = t => { if (!P.on) return; if (last) { P.frames.push([t - last, js, bytes, gl]); if (js > 30 / P.cpu * 4 || gl > 8) { const s = window.game?.world.buildStep; P.long.push(`${Math.round(js)} ms: step ${s?.label} ${s?.ms.toFixed(0)}, ${Object.entries(calls).sort((a, b) => b[1][1] - a[1][1]).slice(0, 3).map(([k, c]) => `${k} ×${c[0]} ${c[1].toFixed(0)} ms`).join(', ')}, ${(bytes / 1e6).toFixed(1)} MB`); } } js = bytes = gl = 0; calls = {}; last = t; raf(tick); };
  P.start = () => { P.frames.length = 0; last = 0; if (!P.on) { P.on = true; raf(tick); } };
  const G = WebGL2RenderingContext.prototype, sizes = new WeakMap(), wrap = (name, fn) => { const real = G[name]; G[name] = function (...a) { const t = performance.now(); const r = real.apply(this, a); const d = performance.now() - t, c = calls[name] ||= [0, 0]; gl += d; c[0]++; c[1] += d; fn?.call(this, a); return r; }; };
  const bound = {}, bind = G.bindBuffer; G.bindBuffer = function (t, b) { bound[t] = b; return bind.call(this, t, b); };
  let texture = null; const bindT = G.bindTexture; G.bindTexture = function (t, x) { texture = x; return bindT.call(this, t, x); };
  const set = (kind, o, n) => { if (!o) return; P[kind] += n - (sizes.get(o) || 0); sizes.set(o, n); };
  wrap('bufferData', a => { const n = typeof a[1] === 'number' ? a[1] : a[1]?.byteLength || 0; bytes += n; set('buffers', bound[a[0]], n); });
  wrap('bufferSubData', a => { bytes += a[2]?.byteLength || 0; });
  const px = a => { const s = a.at(-1), w = typeof a[3] === 'number' && a.length > 6 ? a[3] : s?.width || 0, h = typeof a[4] === 'number' && a.length > 6 ? a[4] : s?.height || 0; return w * h * 4; };
  wrap('texImage2D', a => { bytes += px(a); if (a[1] === 0) set('textures', texture, px(a)); });
  wrap('texStorage2D', a => { set('textures', texture, a[3] * a[4] * 4 * (a[1] > 1 ? 4 / 3 : 1)); });
  wrap('texSubImage2D', a => { const s = a.at(-1), n = a.length > 7 ? a[4] * a[5] * 4 : (s?.width || 0) * (s?.height || 0) * 4; bytes += n; });
  wrap('generateMipmap'); wrap('getProgramParameter'); wrap('getShaderInfoLog'); wrap('getUniformLocation'); wrap('drawElements'); wrap('drawElementsInstanced'); wrap('drawArrays'); wrap('texParameteri'); wrap('compileShader'); wrap('linkProgram');
  for (const [name, kind] of [['deleteBuffer', 'buffers'], ['deleteTexture', 'textures']]) { const real = G[name]; G[name] = function (o) { if (o) { P[kind] -= sizes.get(o) || 0; sizes.delete(o); } return real.call(this, o); }; }
  P.count = async n => {
    const r = game.renderer, real = r.renderBufferDirect, out = {}; let k = 0;
    const kinds = new Map(), cars = new Set(); game.vehicles.current.mesh.traverse(o => cars.add(o));
    const chunks = new Set(), trees = new Set(), houses = new Set(), props = new Set(), campus = new Set();
    const all = (set, o) => o?.traverse(q => set.add(q));
    for (const w of game.world.views.values()) {
      for (const c of w.chunks) c.levels.forEach(m => chunks.add(m)); for (const l of w.treeLods) trees.add(l.near).add(l.far);
      for (const l of w.buildingLods) houses.add(l.near).add(l.far); for (const l of w.propLods) for (const q of Object.values(l)) if (q?.isObject3D) props.add(q);
      for (const l of [...w.campusLods, ...w.campusItemLods]) for (const q of Object.values(l)) if (q?.isObject3D) all(campus, q); if (w.scenery) all(props, w.scenery.group);
    }
    const kind = o => { let s = kinds.get(o); if (!s) { let up = o; while (up && !up.isLOD) up = up.parent;
      s = cars.has(o) ? 'vehicle' : chunks.has(o) ? 'ground' : trees.has(o) ? 'trees' : houses.has(o) ? 'houses' : props.has(o) ? 'props' : campus.has(o) || o.name === 'campus' ? 'campus' : o.name === 'far-terrain' ? 'far land' : o.name || (up || o.parent?.children?.length ? up ? 'roads' : o.isInstancedMesh ? 'instanced' : 'other' : 'other'); kinds.set(o, s); } return s; };
    r.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
      const pass = scene === null ? 'shadow' : camera === game.camera || camera.isPerspectiveCamera && !r.getRenderTarget() ? 'main' : 'other';
      const g = geometry.index || geometry.attributes.position, m = object.isMesh ? Math.min(g.count - geometry.drawRange.start, geometry.drawRange.count, group ? group.count : Infinity) / 3 : 0;
      const p = out[pass] ||= { calls: 0, tris: 0, by: {} }, b = p.by[kind(object)] ||= [0, 0], tris = m * (object.isInstancedMesh ? object.count : 1);
      p.calls++; p.tris += tris; b[0]++; b[1] += tris; return real.apply(this, arguments);
    };
    try { while (k++ < n) await new Promise(raf); } finally { r.renderBufferDirect = real; }
    for (const p of Object.values(out)) { p.calls = Math.round(p.calls / n); p.tris = Math.round(p.tris / n); for (const b of Object.values(p.by)) { b[0] = +(b[0] / n).toFixed(1); b[1] = Math.round(b[1] / n); } }
    return out;
  };
  P.take = () => { const at = (l, p) => l.length ? +l.slice().sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * p))].toFixed(1) : 0, f = P.frames.splice(0), col = i => f.map(x => x[i]);
    return { long: P.long.splice(0), frames: f.length, gap: [at(col(0), .5), at(col(0), .95), at(col(0), 1)], js: [at(col(1), .5), at(col(1), .95), at(col(1), 1)], uploadMB: +(Math.max(0, ...col(2)) / 1e6).toFixed(1), uploadMs: +Math.max(0, ...col(3)).toFixed(1), over8: col(3).filter(x => x > 8).length, slow: col(0).filter(x => x > 34).length }; };
}
const browser = await launch(), errors = [], report = { cpu: +v.cpu, spots: {} };
const stop = setTimeout(() => { console.error('FAIL: time limit'); browser.process()?.kill('SIGKILL'); process.exit(1); }, 540000);
const memory = () => {
  const list = execFileSync('ps', ['-axo', 'pid=,ppid=,command='], { maxBuffer: 1e8 }).toString().split('\n').map(l => l.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/)).filter(m => m && +m[2] === browser.process().pid);
  const of = re => Math.max(0, ...list.filter(m => re.test(m[3])).map(m => { try { const f = execFileSync('footprint', ['-p', m[1]], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().match(/Footprint:\s*([\d.]+)\s*(KB|MB|GB)/); return f[1] * { KB: .001, MB: 1, GB: 1000 }[f[2]]; } catch { return 0; } }));
  return { page: Math.round(of(/type=renderer/)), gpu: Math.round(of(/type=gpu-process/)) };
};
try {
  const storage = { 'yr-welcome-hidden-1': '1', ...(v.level && { 'yr-graphics-2': JSON.stringify({ mode: v.level, auto: null, autoResolution: false }) }) };
  let page;
  if (v.desktop) { page = await browser.newPage(); page.setDefaultTimeout(120000); await page.setViewport({ width: 1280, height: 760 }); watchErrors(page, 'desktop', errors); await page.evaluateOnNewDocument(probe); await startGame(page, { storage }); page.outer = page; }
  else { page = await openPhone(browser, { errors, storage, before: p => p.evaluateOnNewDocument(probe) }); await drive(page); }
  await wait(500);
  for (const spot of spots) {
    const place = PLACES[spot];
    if (place) {
      const at = place.yaw === undefined ? await page.evaluate(p => { const [x, z, yaw] = game.world.placeOn(p.x, p.z, p.cls); return { x, z, yaw }; }, place).catch(() => place) : place;
      await holdCar(page, at); await wait(1000);
    } else if (spot === 'race') {
      await page.evaluate(() => { const c = game.challenges; c.openMenu ? c.openMenu() : document.getElementById('races-button').click(); }); await wait(900);
      await page.evaluate(() => document.querySelector('.rm-start').click()); await page.waitForFunction(() => game.challenges.state === 'running', { timeout: 120000 }); await wait(1500);
    }
    const cdp = page.cdp || await page.createCDPSession(); await cdp.send('Emulation.setCPUThrottlingRate', { rate: +v.cpu }); await wait(400);
    await page.evaluate(() => { __probe.start(); });
    let late = 0;
    if (spot === 'road') late = await page.evaluate(async () => {      // along a line east of campus, 500 km/h, 12 s
      const c = game.car, x0 = -3000, z = 1400, speed = 500 / 3.6, real = c.step, t0 = performance.now(); let late = 0; c.step = () => {};
      c.pos.set(x0, c.pos.y, z); while (!game.world.loadedAt(x0, z) || game.world.pendingTiles()) await new Promise(requestAnimationFrame);
      __probe.start(); const t1 = performance.now(); void t0;
      for (;;) { await new Promise(requestAnimationFrame); const t = (performance.now() - t1) / 1000; if (t > 12) break; const x = x0 + speed * t, h = game.world.heightAt(x, z); if (!game.world.loadedAt(x, z)) late++; c.pos.set(x, (Number.isFinite(h) ? h : c.pos.y) + 1, z); c.vel.set(speed, 0, 0); c.savePrev(); c.interpolate(0); }
      c.step = real; c.vel.set(0, 0, 0); return late;
    }); else await wait(3000);
    const timing = await page.evaluate(() => { __probe.on = false; return __probe.take(); });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await cdp.send('HeapProfiler.collectGarbage');
    const passes = await page.evaluate(() => __probe.count(10)), info = await page.evaluate(() => ({ level: game.graphics.level, ratio: +game.renderer.getPixelRatio().toFixed(2), tiles: game.world.loadedTiles(), buffersMB: Math.round(__probe.buffers / 1e6), texturesMB: Math.round(__probe.textures / 1e6), heapMB: Math.round((performance.memory?.usedJSHeapSize || 0) / 1e6) })), mem = memory();
    const total = Object.values(passes).reduce((a, p) => [a[0] + p.calls, a[1] + p.tris], [0, 0]);
    report.spots[spot] = { total, passes, timing, late, ...info, ...mem };
    console.log(`${spot}: ${total[0]} calls, ${(total[1] / 1e3).toFixed(0)}k triangles (${Object.entries(passes).map(([k, p]) => `${k} ${p.calls}/${(p.tris / 1e3).toFixed(0)}k`).join(', ')}); ${info.level} x${info.ratio}, ${info.tiles} tiles`);
    for (const [name, p] of Object.entries(passes)) console.log(`   ${name}: ` + Object.entries(p.by).sort((a, b) => b[1][1] - a[1][1]).slice(0, 11).map(([k, b]) => `${k} ${b[0]}/${(b[1] / 1e3).toFixed(0)}k`).join(', '));
    console.log(`   cpu ${v.cpu}x: gap ${timing.gap.join('/')} js ${timing.js.join('/')} ms (50/95/100%), upload max ${timing.uploadMB} MB ${timing.uploadMs} ms, ${timing.over8} over 8 ms, slow frames ${timing.slow}/${timing.frames}, late ground ${late}; buffers ${info.buffersMB} MB, textures ${info.texturesMB} MB, heap ${info.heapMB} MB, page ${mem.page} MB, gpu process ${mem.gpu} MB`);
    for (const l of timing.long.slice(0, 8)) console.log('      long frame', l);
    if (v.shots) await page.screenshot({ path: `${v.shots}/${spot}.png` });
  }
  if (v.json) writeFileSync(v.json, JSON.stringify(report, null, 1));
} finally { clearTimeout(stop); await Promise.race([browser.close().catch(() => {}), wait(5000)]); browser.process()?.kill('SIGKILL'); }
console.log('page errors', errors.length); process.exit(errors.length ? 1 : 0);
