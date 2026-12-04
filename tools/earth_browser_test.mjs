// Controller: YR_URL=http://127.0.0.1:8173/ ~/argus-runs/.heavy/heavy node tools/earth_browser_test.mjs
// Earth mode with the real free data over the network: Paris (drive 10 s, /tmp/yr-earth-paris.png), Portland and
// Newberg (USGS + 3DEP: street level /tmp/yr-earth-portland.png, /tmp/yr-earth-newberg.png and 300 m up, *-300m.png), then Mount Hood
// with the fighter placed in the air 2,500 m up at 1,733 km/h and the stealth at 2,170 km/h, 20 s level flight each
// (frames, slow frames, frames over unbuilt ground, distance; /tmp/yr-earth-hood.png), then H home.
// Uses an existing server only; owns/closes its Chrome instance. Fails on page errors or missing ground under a jet.
// The page runs with ?earthdebug: each flight also reports frame times (median, after the first 3 s: worst and
// > 150 ms) and the main-thread ms per frame spent in Earth code (world.takePerf) and in renderer.render.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { GAME_URL, startGame, watchErrors } from './lib/startgame.mjs';

const errors = [];
let browser;
// placed = the new place's world is active and the vehicle is out of the spawn hold (not the previous place)
const settle = (page, name, timeout = 90000) => page.waitForFunction(n => game.earth.mode === 'earth' && game.earth.world?.name === n,
  { timeout, polling: 250 }, name)
  .catch(async () => { throw new Error(`${name}: earth world not placed (mode ${await page.evaluate(() => game.earth.mode)})`); });
try {
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true, args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  watchErrors(page, 'earth', errors);
  const url = new URL(GAME_URL); url.searchParams.set('earthdebug', '1');
  await startGame(page, { url: url.href });

  // Paris: load, wait for the spawn hold, drive 10 s
  let t0 = Date.now();
  await page.evaluate(() => { game.earth.go(48.8584, 2.2945, 'Paris'); });
  await settle(page, 'Paris');
  const paris = await page.evaluate(() => ({ name: game.earth.world.name, pending: game.earth.world.pendingTiles(),
    yamhillVisible: game.world.group.visible, credits: document.getElementById('earth-credits')?.textContent || '',
    surface: game.earth.world.surfaceAt(game.car.pos.x, game.car.pos.z) }));
  console.log(`Paris placed in ${((Date.now() - t0) / 1000).toFixed(1)} s, pending ${paris.pending}, surface ${paris.surface}`);
  assert.equal(paris.yamhillVisible, false); assert.match(paris.credits, /OpenStreetMap/);
  const start = await page.evaluate(() => [game.car.pos.x, game.car.pos.z]);
  await page.keyboard.down('KeyW'); await new Promise(r => setTimeout(r, 10000)); await page.keyboard.up('KeyW');
  const end = await page.evaluate(() => ({ x: game.car.pos.x, z: game.car.pos.z, y: game.car.pos.y, ground: game.earth.world.heightAt(game.car.pos.x, game.car.pos.z, game.car.pos.y) }));
  console.log(`Paris drive: ${Math.hypot(end.x - start[0], end.z - start[1]).toFixed(0)} m, height above ground ${(end.y - end.ground).toFixed(1)} m`);
  await page.screenshot({ path: '/tmp/yr-earth-paris.png' });

  // Portland and Newberg (United States: USGS photo + 3DEP heights, the 3 × 3 fine): street level in the car
  // (/tmp/yr-earth-<place>.png), then 300 m up in the helicopter (/tmp/yr-earth-<place>-300m.png)
  for (const [name, lat, lon, file] of [['Portland', 45.5152, -122.6784, 'portland'], ['Newberg', 45.3007, -122.9732, 'newberg']]) {
    await page.evaluate(() => game.vehicles.choose('car'));
    t0 = Date.now();
    await page.evaluate((lat, lon, name) => { game.earth.go(lat, lon, name); }, lat, lon, name);
    await settle(page, name);
    const placed = (Date.now() - t0) / 1000;
    const fine = await page.waitForFunction(() => {
      const w = game.earth.world; if (!w) return false;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (!w.cellInfo(i, j)?.fine) return false;
      return w.pendingViews() === 0;
    }, { timeout: 120000, polling: 500 }).then(() => true, () => false);
    const s = await page.evaluate(() => {
      const w = game.earth.world, c = w.cellInfo(0, 0);
      return { credits: document.getElementById('earth-credits')?.textContent || '', c, gpu: w.gpuBytes(), pending: w.pendingTiles() };
    });
    console.log(`${name} placed in ${placed.toFixed(1)} s, 3 × 3 fine ${fine ? 'in' : 'NOT in'} ${((Date.now() - t0) / 1000).toFixed(1)} s; centre cell ` +
      `${s.c.region} ${s.c.S} m grid, 3DEP ${s.c.sources?.dem}/${s.c.missing?.of} tiles, USGS photo ${s.c.sources?.usgs}, ` +
      `build ${s.c.buildMs?.toFixed(0)} ms; Earth GPU ${(s.gpu / 1e6).toFixed(0)} MB; pending ${s.pending}`);
    assert.match(s.credits, /USGS The National Map/);
    assert.equal(s.c.region, 'us');
    await new Promise(r => setTimeout(r, 1500));
    await page.screenshot({ path: `/tmp/yr-earth-${file}.png` });
    await page.evaluate(() => {
      const g = game; g.vehicles.choose('heli');
      const h = g.vehicles.current, w = g.earth.world;
      h.placeInAir(h.pos.x, w.heightAt(h.pos.x, h.pos.z) + 300, h.pos.z, 0, 0);
    });
    await new Promise(r => setTimeout(r, 2500));
    await page.screenshot({ path: `/tmp/yr-earth-${file}-300m.png` });
  }

  // Mount Hood: each jet placed in the air 2,500 m above the spawn, level, speed held for 20 s
  t0 = Date.now();
  await page.evaluate(() => { game.earth.go(45.3735, -121.6959, 'Mount Hood'); });
  await settle(page, 'Mount Hood');
  console.log(`Mount Hood placed in ${((Date.now() - t0) / 1000).toFixed(1)} s, pending ${await page.evaluate(() => game.earth.world.pendingTiles())}`);
  let missingTotal = 0;
  for (const [type, kmh, yaw] of [['fighter', 1733, 0], ['stealth', 2170, Math.PI / 2]]) {
    const flight = await page.evaluate((type, kmh, yaw) => new Promise(resolve => {
      const g = game, w0 = g.earth.world;
      g.vehicles.choose('jet', type);
      const jet = g.vehicles.current, x = jet.pos.x, z = jet.pos.z, y = w0.heightAt(x, z) + 2500, v = kmh / 3.6;
      jet.placeInAir(x, y, z, yaw, kmh);
      let frames = 0, missing = 0, worst = 0, slow = 0, last = performance.now(), low = Infinity;
      const end = last + 20000, settled = last + 3000, dts = [], late = { worst: 0, over150: 0 };
      // main-thread time per frame: Earth code (world.takePerf, ?earthdebug) and renderer.render
      const r = g.renderer, render0 = r.render, ms = { earth: 0, earthWorst: 0, what: '', render: 0, renderWorst: 0, parts: 0, mb: 0 };
      let rms = 0;
      r.render = function (...a) { const t = performance.now(); try { return render0.apply(this, a); } finally { rms += performance.now() - t; } };
      w0.takePerf?.();
      (function tick(now) {
        const w = g.earth.world;                                 // the live world (never a disposed one)
        if (now > end || w !== w0) {
          r.render = render0;
          dts.sort((a, b) => a - b);
          return resolve({ type: jet.type, frames, missing, worst, slow, flown: Math.hypot(jet.pos.x - x, jet.pos.z - z), speed: jet.vel.length() * 3.6,
            pending: w.pendingTiles(), low, sameWorld: w === w0, kind: g.vehicles.current.kind,
            median: dts[dts.length >> 1] || 0, late, ms });
        }
        frames++; const dt = now - last; last = now; worst = Math.max(worst, dt); if (dt > 50) slow++;
        dts.push(dt); if (now > settled) { late.worst = Math.max(late.worst, dt); if (dt > 150) late.over150++; }
        const p = w.takePerf?.();
        if (p) { ms.earth += p.ms; ms.parts += p.parts; ms.mb += p.bytes / 1e6; if (p.worst > ms.earthWorst) { ms.earthWorst = p.worst; ms.what = p.what; } }
        ms.render += rms; ms.renderWorst = Math.max(ms.renderWorst, rms); rms = 0;
        jet.vel.setLength(v);                                    // hold the speed (test harness, not physics)
        if (!w.loadedAt(jet.pos.x, jet.pos.z)) missing++;
        low = Math.min(low, jet.pos.y - w.heightAt(jet.pos.x, jet.pos.z));
        requestAnimationFrame(tick);
      })(last);
    }), type, kmh, yaw);
    console.log(`Mount Hood ${flight.type} ${kmh} km/h 20 s: ${flight.frames} frames, ${flight.slow} > 50 ms (worst ${flight.worst.toFixed(0)} ms), ` +
      `${flight.missing} over unbuilt ground, flew ${(flight.flown / 1000).toFixed(1)} km at ${flight.speed.toFixed(0)} km/h, ` +
      `lowest ${flight.low.toFixed(0)} m above ground, pending ${flight.pending}`);
    const f = flight, m = f.ms;
    console.log(`  frames: median ${f.median.toFixed(1)} ms; after 3 s worst ${f.late.worst.toFixed(0)} ms, ${f.late.over150} > 150 ms. ` +
      `Main thread per frame: Earth ${(m.earth / f.frames).toFixed(2)} ms avg (worst span ${m.earthWorst.toFixed(1)} ms: ${m.what || '-'}; ` +
      `${m.parts} view parts, ${m.mb.toFixed(0)} MB), render ${(m.render / f.frames).toFixed(1)} ms avg (worst ${m.renderWorst.toFixed(0)} ms)`);
    assert.ok(flight.sameWorld && flight.kind === 'jet', `${type}: flew in the Mount Hood world`);
    assert.ok(flight.flown > 0.8 * kmh / 3.6 * 20, `${type}: actually flew`);
    missingTotal += flight.missing;
    if (type === 'fighter') await page.screenshot({ path: '/tmp/yr-earth-hood.png' });
  }
  assert.equal(missingTotal, 0, 'the ground under the jets was always built');

  // H: home to Yamhill
  await page.keyboard.press('KeyH');
  await page.waitForFunction(() => game.earth.mode === 'yamhill' && game.world.group.visible && !game.sessionSpawn.loading, { timeout: 60000 });
  console.log('H: back in Yamhill');
  if (errors.length) throw new Error(`page errors:\n${errors.join('\n')}`);
  console.log('PASS earth browser test');
} catch (e) {
  console.log(`FAIL ${e.message}`); if (errors.length) console.log(errors.join('\n'));
  process.exitCode = 1;
} finally { await browser?.close(); }
