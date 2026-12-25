// The trees in the real game, next to an older build: the same spots, camera and light.
//   YR_URL=http://127.0.0.1:8173/ node tools/tree_styles_shots.mjs --out <dir> [--before <url of the older build>] [--only road,oaks] [--level high]
// --bench: frame times standing in the densest woods and driving through them, and what is drawn, builds in turn for
// --rounds; --flight 1733,2170: across the map, counting frames without ground; --switch: how much of the picture changes
// when blocks of trees change level. CHROME: the browser. Heavy gate; review the pictures.
import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { GAME_URL, startGame, holdCar, watchErrors } from './lib/startgame.mjs';
const { values: v } = parseArgs({ options: { out: { type: 'string', default: '/tmp/yr-tree-styles' }, before: { type: 'string' }, rounds: { type: 'string', default: '1' }, only: { type: 'string' }, level: { type: 'string', default: 'high' }, bench: { type: 'boolean' }, benchlevels: { type: 'string', default: 'high,low' }, switch: { type: 'boolean' }, flight: { type: 'string' }, angle: { type: 'string', default: process.platform === 'darwin' ? 'metal' : 'd3d11' } } });
const BUILDS = { ...(v.before && { before: v.before }), now: GAME_URL };
const only = v.only?.split(','), wait = ms => new Promise(r => setTimeout(r, ms));
// air: a plane held that high (m) above the ground; crop: middle x, y and width of the part of that picture that is drawn, as shares
const VIEWS = {
  road: { x: -2270, z: 15252, yaw: -3.07 }, oaks: { x: 32211, z: 3408, yaw: 2.05 }, low: { x: -633, z: 13800, yaw: -2.6, air: 60 },
  far: { x: -633, z: 13800, yaw: -2.6, air: 60, crop: [.72, .70, .3] }, snow: { x: -2270, z: 15252, yaw: -3.07, snow: true },
  autumn1: { x: -2270, z: 15252, yaw: 1.2, season: 'autumn', air: 50 }, high1: { x: -633, z: 13800, yaw: -2.6, air: 1250 },
  dusk: { x: -2270, z: 15252, yaw: -3.07, hour: 27.5 }, night: { x: -2270, z: 15252, yaw: -3.07, hour: 40 }, rain: { x: -2270, z: 15252, yaw: -3.07, weather: 'rain' },
  autumn: { x: 32211, z: 3408, yaw: 2.05, season: 'autumn' },
  edge: { x: -3710, z: 25522, yaw: -2.11 }, oaks2: { x: 25327, z: 15148, yaw: 2.94 },
};
await mkdir(v.out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 300000,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', `--use-angle=${v.angle}`, ...(v.bench ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])] });
const stop = setTimeout(() => { console.log('TIME LIMIT'); browser.close(); }, 9 * 60000), errors = [], report = {};

const place = (page, p) => page.evaluate(async p => {
  const g = game, wait = ms => new Promise(r => setTimeout(r, ms)); g.letGo = (g.letGo || 0) + 1; const me = g.letGo;
  g.vehicles.choose('jet', 'prop'); const j = g.vehicles.current; let y = 400;
  const hold = () => { if (g.letGo !== me) return; if (g.world.loadedAt(p.x, p.z)) y = g.world.terrainAt(p.x, p.z) + p.air; else j._lastLoaded = null;
    j.placeInAir(p.x, y, p.z, p.yaw, 70); j.savePrev(); requestAnimationFrame(hold); }; hold(); g.setCam(0);
  const end = performance.now() + 90000; await wait(1000); while ((!g.world.loadedAt(p.x, p.z) || g.world.pendingTiles()) && performance.now() < end) await wait(100);
}, p);
try {
  for (let round = 0; round < +v.rounds; round++) for (const style of round % 2 ? Object.keys(BUILDS).reverse() : Object.keys(BUILDS)) {
    const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: v.bench ? 1.5 : 1 });
    watchErrors(page, style, errors);
    page.on('console', m => { if ((m.type() === 'error' || /GL_INVALID|shader/i.test(m.text())) && !/404|cloudflare|ERR_/.test(m.text()) && errors.length < 6) errors.push(m.text().slice(0, 900)); });
    await startGame(page, { url: BUILDS[style], storage: { 'yr-graphics-2': JSON.stringify({ mode: v.level, auto: null, autoResolution: false }) } });
    await page.waitForFunction(() => game.warmup.done, { timeout: 120000 });
    await page.evaluate(() => { const a = game.atmosphere; a.speed = 0; a.set({ cycle: true, weather: 'clear', season: 'summer' }, false); a.jump(15 * 60); a.settle?.(); a.cycle.out.overcast = 0; });
    const programs = await page.evaluate(() => game.renderer.info.programs.length);
    if (v.bench) (report[style] ||= []).push(await bench(page, style));
    else if (v.switch) { report[style] = await levels(page); console.log(style, JSON.stringify(report[style])); }
    else if (v.flight) { report[style] ||= []; for (const kmh of v.flight.split(',').map(Number)) { const r = await flight(page, kmh); report[style].push(r); console.log(style, JSON.stringify(r)); } }
    else {
      await page.addStyleTag({ content: 'body *{visibility:hidden!important} canvas{visibility:visible!important} #minimap,#minimap *,#fullmap,#fullmap *{visibility:hidden!important}' });
      await page.evaluate(() => { const r = game.renderer, draw = r.render.bind(r); r.render = (s, c) => { const k = game.cropTo; if (c !== game.camera || !k) return draw(s, c); const w = innerWidth, h = innerHeight; c.setViewOffset(w, h, (k[0] - k[2] / 2) * w, (k[1] - k[2] / 2) * h, w * k[2], h * k[2]); draw(s, c); c.clearViewOffset(); }; });
      for (const [name, p] of Object.entries(VIEWS)) {
        if (only ? !only.includes(name) : /\d/.test(name)) continue;
        await page.evaluate((snow, crop, season, weather, hour) => { const a = game.atmosphere; a.jump((hour || 15) * 60); a.set({ season: snow ? 'winter' : season || 'summer', weather: snow ? 'snow' : weather || 'clear' }, false); a.settle?.(); if (!weather) a.cycle.out.overcast = 0; game.cropTo = crop; }, p.snow, p.crop, p.season, p.weather, p.hour);
        if (p.air) await place(page, p);
        else { await page.evaluate(() => { game.letGo = (game.letGo || 0) + 1; if (game.vehicles.current.kind !== 'car') game.vehicles.switchTo('car'); }); await holdCar(page, p); await page.evaluate(() => game.setCam(0)); }
        await wait(p.snow ? 7000 : 3000); await page.screenshot({ path: `${v.out}/${name}-${style}.png` });
        console.log(style, name, JSON.stringify(await page.evaluate(() => ({ tris: game.renderer.info.render.triangles, calls: game.renderer.info.render.calls }))));
      }
    }
    console.log(style, 'new shader programs', await page.evaluate(n => game.renderer.info.programs.length - n, programs)); await page.close();
  }
} catch (e) { errors.push(String(e.stack || e)); }
finally { clearTimeout(stop); await writeFile(`${v.out}/report${v.bench ? '-bench' : v.flight ? '-flight' : ''}-${v.level}.json`, JSON.stringify({ report, errors }, null, 1)); await browser.close().catch(() => {}); }
if (errors.length) { console.log('ERRORS', errors.slice(0, 5).join('\n')); process.exitCode = 1; } else console.log('page errors 0');

async function bench(page, style) {
  const out = {};
  for (const level of v.benchlevels.split(',')) {
    await page.evaluate(l => game.graphics.set(l), level);
    await holdCar(page, VIEWS.road); await page.evaluate(() => game.setCam(0)); await wait(1500);
    // each frame waits for the graphics card, so an interval is one whole frame's work; the car is then carried along
    // the forest road at 100 km/h
    for (const drive of [false, true]) {
      const r = await page.evaluate(async (drive, road) => {
        const g = game, gl = g.renderer.getContext(), px = new Uint8Array(4), dts = [], info = g.renderer.info.render, tris = [], calls = [], car = g.vehicles.current;
        const tile = g.world.tiles.get(g.world.key(Math.round(road.x / 2000), Math.round(road.z / 2000)));
        const path = tile.sourcePaths.filter(p => p.kind !== 'trail').map(p => ({ p, d: Math.min(...p.pts.map(q => Math.hypot(q[0] - road.x, q[1] - road.z))) })).sort((a, b) => a.d - b.d)[0].p.pts;
        const at = [0]; for (let i = 1; i < path.length; i++) at.push(at[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
        const start = performance.now(), T = drive ? 6000 : 3000; let last = 0, s = 0, dir = 1;
        await new Promise(done => { const tick = () => {
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const now = performance.now(), dt = last ? now - last : 0; if (last) { dts.push(dt); tris.push(info.triangles); calls.push(info.calls); } last = now;
          if (drive) { s += dir * dt / 1000 * 27.8; if (s > at.at(-1) - 1) { s = at.at(-1) - 1; dir = -1; } if (s < 0) { s = 0; dir = 1; }
            let i = 1; while (at[i] < s) i++; const t = (s - at[i - 1]) / (at[i] - at[i - 1] || 1), a = path[i - 1], b = path[i], x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
            car.reset(x, z, Math.atan2((b[0] - a[0]) * dir, (b[1] - a[1]) * dir)); car.savePrev?.(); }
          if (now - start < T) requestAnimationFrame(tick); else done(); }; requestAnimationFrame(tick); });
        dts.sort((a, b) => a - b); const mid = a => [...a].sort((x, y) => x - y)[a.length >> 1], p = q => +dts[Math.floor(dts.length * q)].toFixed(2);
        return { median: p(.5), p25: p(.25), p95: p(.95), slow: +(100 * dts.filter(d => d > 33.4).length / dts.length).toFixed(1), tris: mid(tris), calls: mid(calls), length: Math.round(at.at(-1)) };
      }, drive, VIEWS.road);
      out[`${level}-${drive ? 'drive' : 'stand'}`] = r; console.log(style, level, drive ? 'drive' : 'stand', JSON.stringify(r));
    }
  }
  return out;
}
// a straight run over the western forests, 130 m above the ground
function flight(page, kmh) {
  return page.evaluate(async kmh => {
    const g = game; g.vehicles.choose('jet', 'fighter'); const j = g.vehicles.current, V = kmh / 3.6, z = -4000, x0 = -21000, x1 = -8000; let x = x0;
    j.placeInAir(x0, 700, z, Math.PI / 2, 300);
    do { j.placeInAir(x0, 700, z, Math.PI / 2, 300); j._lastLoaded = null; await new Promise(r => setTimeout(r, 100)); } while (!g.world.loadedAt(x0, z) || g.world.pendingTiles());
    const dts = []; let missing = 0, last = performance.now(); const programs = g.renderer.info.programs.length;
    await new Promise(done => { const tick = now => {
      const dt = Math.min(.1, (now - last) / 1000); dts.push(now - last); last = now; x += V * dt;
      if (!g.world.loadedAt(x, z) && g.world.mapContains(x, z, 0)) missing++;
      const y = Math.max(...[0, 200, 500].map(d => g.world.loadedAt(x + d, z) ? g.world.terrainAt(x + d, z) : 0)) + 130;
      j.pos.set(x, y, z); j.vel.set(V, 0, 0); j.savePrev?.(); if (x < x1) requestAnimationFrame(tick); else done(); }; requestAnimationFrame(tick); });
    dts.shift(); dts.sort((a, b) => a - b); const n = dts.length;
    return { kmh, frames: n, missing, median: +dts[n >> 1].toFixed(1), p95: +dts[Math.floor(n * .95)].toFixed(1), worst: Math.round(dts.at(-1)), over33pct: +(100 * dts.filter(d => d > 33.4).length / n).toFixed(1), newPrograms: g.renderer.info.programs.length - programs };
  }, kmh);
}
// The same moment drawn twice, just before and just after the nearest blocks at the near range change level: the share
// of pixels that change, and by how much (0..255) on average over the picture
async function levels(page) {
  await place(page, VIEWS.low); await wait(2000);
  return page.evaluate(() => {
    const g = game, gl = g.renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, cam = g.camera.position, was = g.world.graphicsDetail().treeNear, out = [];
    const picture = near => { g.world.setDetail({ treeNear: near }); g.world.updateLOD(cam); g.renderer.render(g.scene, g.camera); const p = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, p); return p; };
    const ahead = g.camera.getWorldDirection(cam.clone()), all = [...g.world.views.values()].flatMap(v => v.treeLods).filter(l => (l.cx - cam.x) * ahead.x + (l.cz - cam.z) * ahead.z > 250 && l.near.count > 300).map(l => Math.hypot(l.cx - cam.x, l.cz - cam.z)).filter(d => d > 380 && d < 560).sort((a, b) => a - b).slice(0, 6);
    for (const d of all) { const a = picture(d + .5), b = picture(d - .5); let n = 0, sum = 0; for (let i = 0; i < a.length; i += 4) { const e = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); sum += e; if (e > 24) n++; } out.push([Math.round(d), +(100 * n / (w * h)).toFixed(2), +(sum / (w * h)).toFixed(2)]); }
    g.world.setDetail({ treeNear: was });
    return { blocks: out, changedPct: +(out.reduce((a, o) => a + o[1], 0) / out.length).toFixed(2), mean: +(out.reduce((a, o) => a + o[2], 0) / out.length).toFixed(2) };
  });
}
