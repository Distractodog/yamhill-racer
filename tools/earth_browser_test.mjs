// Controller: YR_URL=http://127.0.0.1:8173/ ~/argus-runs/.heavy/heavy node tools/earth_browser_test.mjs
// Earth mode with the real free data over the network: Paris (drive 10 s, /tmp/yr-earth-paris.png), then Mount Hood
// with a jet held at 1,733 km/h for 20 s (frames, frames over unloaded ground, /tmp/yr-earth-hood.png), then H home.
// Uses an existing server only; owns/closes its Chrome instance. Fails on page errors.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { startGame, watchErrors } from './lib/startgame.mjs';

const errors = [];
let browser;
const settle = (page, label, timeout = 90000) => page.waitForFunction(() => game.earth.mode === 'earth', { timeout, polling: 250 })
  .catch(async () => { throw new Error(`${label}: earth world not placed (mode ${await page.evaluate(() => game.earth.mode)})`); });
try {
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true, args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  watchErrors(page, 'earth', errors);
  await startGame(page);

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
  const end = await page.evaluate(() => ({ x: game.car.pos.x, z: game.car.pos.z, y: game.car.pos.y, ground: game.earth.world.heightAt(game.car.pos.x, game.car.pos.z) }));
  console.log(`Paris drive: ${Math.hypot(end.x - start[0], end.z - start[1]).toFixed(0)} m, height above ground ${(end.y - end.ground).toFixed(1)} m`);
  await page.screenshot({ path: '/tmp/yr-earth-paris.png' });

  // Mount Hood: jet at 1,733 km/h (481 m/s) for 20 s, ~300 m above the summit's height
  t0 = Date.now();
  await page.evaluate(() => { game.earth.go(45.3735, -121.6959, 'Mount Hood'); });
  await settle(page, 'Mount Hood');
  console.log(`Mount Hood placed in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const flight = await page.evaluate(() => new Promise(resolve => {
    const g = game, w = g.earth.world;
    g.vehicles.choose('jet');
    const jet = g.vehicles.current, x = jet.pos.x, z = jet.pos.z;
    jet.placeInAir(x, w.heightAt(x, z) + 1200, z, 0, 1733);
    let frames = 0, missing = 0, worst = 0, last = performance.now(), slow = 0;
    const end = performance.now() + 20000;
    (function tick(now) {
      if (now > end) return resolve({ frames, missing, worst, slow, x: jet.pos.x, z: jet.pos.z, pending: w.pendingTiles() });
      frames++; const dt = now - last; last = now; worst = Math.max(worst, dt); if (dt > 50) slow++;
      jet.vel.setLength(481);                                  // hold the speed (test harness, not physics)
      if (!w.loadedAt(jet.pos.x, jet.pos.z)) missing++;
      requestAnimationFrame(tick);
    })(last);
  }));
  console.log(`Mount Hood jet 20 s: ${flight.frames} frames, ${flight.missing} over unloaded ground, ${flight.slow} > 50 ms, worst ${flight.worst.toFixed(0)} ms, ` +
    `flew to (${flight.x.toFixed(0)}, ${flight.z.toFixed(0)}), pending ${flight.pending}`);
  await page.screenshot({ path: '/tmp/yr-earth-hood.png' });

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
