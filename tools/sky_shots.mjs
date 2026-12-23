// Sky, seasons and weather in the real game. Serve game/ at YR_URL, then through the heavy gate:
//   node tools/sky_shots.mjs --out /tmp/yr-sky [--only noon,winter] [--level high] [--bench] [--flight 1733,2170]
// Pictures at campus, McMinnville and a forest road, and from the air at 400 m and 2000 m. --bench: frame times standing
// at campus and McMinnville on Low and High with the frame rate uncapped; --flight: straight runs at that speed (km/h)
// counting frames with no ground, slow frames. Seasons, snow and storms are skipped on a build without them.
import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { GAME_URL, startGame, holdCar, watchErrors } from './lib/startgame.mjs';
const { values: v } = parseArgs({ options: { out: { type: 'string' }, only: { type: 'string' }, level: { type: 'string' }, bench: { type: 'boolean' }, flight: { type: 'string' }, conditions: { type: 'string' } } });
const out = v.out || '/tmp/yr-sky', only = v.only?.split(',');
await mkdir(out, { recursive: true });
const uncapped = v.bench ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [];
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 600000,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal', ...uncapped] });
const stop = setTimeout(() => { console.log('TIME LIMIT'); browser.close(); }, 25 * 60000);
const errors = [], report = {}, wait = ms => new Promise(r => setTimeout(r, ms));
const PLACES = {
  campus: { x: -542, z: 440, yaw: 1.8 }, town: { x: 19451, z: -11032, yaw: -1.573 }, forest: { x: -4247, z: -9845, yaw: 0, road: 4 },
  west: { x: -542, z: 440, yaw: -1.35 }, field: { x: -760, z: 640, yaw: -1.3, road: 0 }, highwest: { x: 2500, z: -1500, yaw: -1.4, air: 260 },
  farm: { x: 13000, z: 2200, yaw: 1.2, road: 3 }, air400: { x: -2100, z: -9300, yaw: 2.6, air: 400 }, air2000: { x: -2100, z: -9300, yaw: 2.6, air: 2000 }, down2000: { x: -4247, z: -9845, yaw: 2.6, air: 2000, dive: .75 }, campusair: { x: -700, z: 1400, yaw: 2.9, air: 260 },
};
// name: [minutes into the cycle, weather, season, extra]
const LOOKS = { noon: [15, 'clear'], morning: [1.5, 'clear'], golden: [26, 'clear'], sunset: [29.6, 'clear'], night: [40, 'clear'], overcast: [15, 'clear', , 'overcast'], rain: [15, 'rain'],
  snow: [15, 'snow', 'winter'], storm: [15, 'storm'], bolt: [15, 'storm', , 'bolt'], spring: [15, 'clear', 'spring'], summer: [15, 'clear', 'summer'], autumn: [15, 'clear', 'autumn'], winter: [15, 'clear', 'winter'] };
const SHOTS = ['noon', 'golden', 'sunset', 'night', 'overcast', 'rain', 'snow', 'storm', 'spring', 'autumn', 'winter'].map(l => `${l}-campus`)
  .concat(['noon', 'sunset', 'snow', 'autumn', 'winter', 'spring'].flatMap(l => [`${l}-town`, `${l}-forest`]), ['noon-farm', 'autumn-farm', 'morning-campus'],
    ['noon-air400', 'noon-air2000', 'sunset-air400', 'autumn-air2000', 'noon-down2000', 'autumn-down2000', 'snow-down2000', 'snow-air400', 'snow-air2000', 'overcast-air400', 'winter-air400', 'noon-campusair', 'golden-west', 'sunset-west', 'noon-field', 'golden-field', 'golden-highwest', 'sunset-highwest', 'night-west']);
try {
  const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: v.bench ? 1.5 : 1 });
  watchErrors(page, 'sky', errors);
  page.on('console', m => { if ((m.type() === 'error' || /GL_INVALID/.test(m.text())) && !/404|cloudflare|ERR_FAILED/.test(m.text()) && errors.length < 6) errors.push(m.text().slice(0, 700)); });
  await startGame(page, { url: GAME_URL, storage: { 'yr-graphics-2': JSON.stringify({ mode: v.level || 'high', auto: null, autoResolution: false }) } });
  await page.waitForFunction(() => game.warmup.done, { timeout: 120000 });
  await page.evaluate(() => { game.atmosphere.speed = 0; });
  let at = null;
  const go = async place => {
    const p = PLACES[place]; if (at === place && !p.air) return; at = place;
    await page.evaluate(() => { if (game.vehicles.current.kind !== 'car') game.vehicles.switchTo('car'); });
    await holdCar(page, p);
    if (p.road) await page.evaluate(p => { game.teleport(p.x, p.z, p.road); }, p);
    if (p.air) { await page.evaluate(p => { const g = game; g.vehicles.choose('jet', 'prop'); const j = g.vehicles.current; j.placeInAir(p.x, g.world.terrainAt(p.x, p.z) + p.air, p.z, p.yaw, 70); j.savePrev(); g.setCam(0); }, p); }
    await page.waitForFunction(() => game.world.pendingTiles() === 0, { timeout: 60000 }); await wait(p.air ? 2500 : 2000);
    if (p.air) await page.evaluate(p => { const j = game.vehicles.current; j.placeInAir(p.x, game.world.terrainAt(p.x, p.z) + p.air, p.z, p.yaw, 70); j.savePrev(); }, p);
    if (p.dive) await page.evaluate(p => { const j = game.vehicles.current, at = j.pos.clone(), q = j.quat.clone(), a = q.clone().set(Math.sin(p.dive / 2), 0, 0, Math.cos(p.dive / 2)); q.multiply(a);
      const hold = () => { if (game.vehicles.current !== j || game.letGo) return; j.pos.copy(at); j.quat.copy(q); j.vel.set(0, 0, 20).applyQuaternion(q); j.ang.set(0, 0, 0); j.savePrev(); requestAnimationFrame(hold); }; hold(); }, p);
  };
  const look = name => page.evaluate(async ([minutes, weather, season, extra]) => { season ??= 'summer';
    const a = game.atmosphere, isNew = 'season' in a.settings, o = a.cycle.out;
    if (!isNew && (season !== 'summer' || ['snow', 'storm'].includes(weather))) return false;
    a.set(isNew ? { cycle: true, weather, season } : { cycle: true, weather }, false); a.jump(minutes * 60); a.settle?.();
    delete o.overcast; o.overcast = weather === 'clear' ? 0 : 1;
    if (extra === 'overcast') Object.defineProperty(o, 'overcast', { get: () => 1, set() {}, configurable: true, enumerable: true });
    game.clouds.settle(); await new Promise(r => setTimeout(r, 1200));
    if (extra === 'bolt') { a.lightning.strike(700); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); }
    return true;
  }, LOOKS[name]);
  if (v.bench) {
    const conditions = v.conditions?.split(',') || ['noon'];
    for (const place of ['campus', 'town']) { await go(place);
      for (const level of ['low', 'high']) for (const c of conditions) {
        await page.evaluate(l => game.graphics.set(l), level); if (!(await look(c))) continue; await wait(2500);
        const r = await page.evaluate(async () => {
          const g = game, gl = g.renderer.getContext(), px = new Uint8Array(4), dts = [], render = [], px4 = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          // the end of each frame waits for the graphics card, so an interval is one whole frame's work
          await new Promise(done => { let last = 0, n = 0; const tick = () => { px4(); const now = performance.now(); if (last) dts.push(now - last); last = now; if (++n < 300) requestAnimationFrame(tick); else done(); }; requestAnimationFrame(tick); });
          dts.sort((a, b) => a - b); const p = q => +dts[Math.floor(dts.length * q)].toFixed(2);
          return { median: p(.5), p25: p(.25), p95: p(.95), tris: g.renderer.info.render.triangles, calls: g.renderer.info.render.calls, programs: g.renderer.info.programs.length };
        });
        report[`${place}-${level}-${c}`] = r; console.log(place, level, c, JSON.stringify(r));
      } }
  } else if (v.flight) for (const kmh of v.flight.split(',').map(Number)) {
    await page.evaluate(() => { game.vehicles.choose('jet', 'fighter'); });
    const r = await page.evaluate(async kmh => {
      const g = game, j = g.vehicles.current, V = kmh / 3.6, z = -2000, x0 = -6000; let x = x0;
      j.placeInAir(x0, g.world.terrainAt(x0, z) || 300, z, Math.PI / 2, 300);
      while (!g.world.loadedAt(x0, z) || g.world.pendingTiles()) { j.pos.set(x0, 500, z); j.vel.set(0, 0, 0); j._lastLoaded = null; await new Promise(r => setTimeout(r, 100)); }
      const dts = []; let missing = 0, full = 0, last = performance.now(); const programs = g.renderer.info.programs.length;
      await new Promise(done => { const tick = now => {
        const dt = Math.min(.1, (now - last) / 1000); dts.push(now - last); last = now; x += V * dt;
        if (!g.world.loadedAt(x, z) && g.world.mapContains(x, z, 0)) missing++;
        if (g.world.views.get(g.world.key(Math.round(x / 2000), Math.round(z / 2000)))?.simple === false) full++;
        const y = Math.max(...[0, 200, 500].map(d => g.world.loadedAt(x + d, z) ? g.world.terrainAt(x + d, z) : 0)) + 130;
        j.pos.set(x, y, z); j.vel.set(V, 0, 0); j.savePrev?.();
        if (x < 16000) requestAnimationFrame(tick); else done(); }; requestAnimationFrame(tick); });
      dts.shift(); dts.sort((a, b) => a - b);
      return { kmh, frames: dts.length, missing, fullTilePct: +(100 * full / dts.length).toFixed(1), median: dts[dts.length >> 1].toFixed(1), p95: dts[Math.floor(dts.length * .95)].toFixed(1), worst: dts.at(-1).toFixed(0), over33: dts.filter(d => d > 33.4).length, over50: dts.filter(d => d > 50).length, newPrograms: g.renderer.info.programs.length - programs };
    }, kmh);
    report[kmh] = r; console.log(JSON.stringify(r));
  } else for (const shot of SHOTS.concat('bolt-campus').sort((a, b) => a.split('-')[1].localeCompare(b.split('-')[1]))) {
    const [name, place] = shot.split('-');
    if (only && !only.includes(shot) && !only.includes(name) && !only.includes(place)) continue;
    await go(place); if (!(await look(name))) { console.log('skipped', shot); continue; }
    await page.screenshot({ path: `${out}/${shot}.png` });
    const s = await page.evaluate(() => ({ y: Math.round(game.camera.position.y), tris: game.renderer.info.render.triangles, tiles: game.world.loadedTiles() }));
    console.log(shot, JSON.stringify(s));
  }
} catch (e) { errors.push(String(e.stack || e)); }
finally { clearTimeout(stop); await writeFile(`${out}/report.json`, JSON.stringify({ report, errors }, null, 1)); await browser.close().catch(() => {}); }
if (errors.length) { console.log('ERRORS', errors.slice(0, 5).join('\n')); process.exitCode = 1; }
