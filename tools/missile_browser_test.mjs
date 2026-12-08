// Guided missile + flares in the real game (single player, practice drone). Needs a server (YR_URL) and the heavy gate:
//   ~/argus-runs/.heavy/heavy node tools/missile_browser_test.mjs [--out /tmp/yr-missiles]
// Fighter placed in the air 2.4 km behind practice drone 0 (drone held still), LOCK, Q fires a guided missile, the drone
// explodes, X releases a flare salvo. Screenshots: 01-locked, 02-inflight, 03-hit, 04-flares; review the PNGs.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { startGame, holdCar, watchErrors } from './lib/startgame.mjs';

const out = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : '/tmp/yr-missiles';
await mkdir(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const errors = [], sleep = ms => new Promise(r => setTimeout(r, ms));
try {
  const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 800 });
  watchErrors(page, 'game', errors);
  await startGame(page);
  await page.evaluate(() => { game.challenges.quit(); game.vehicles.choose('jet', 'fighter'); game.setCam(0); });
  // Launch point 2.4 km behind drone 0, level with it, heading straight at it.
  const start = await page.evaluate(() => {
    const d = game.weapons.guided.drones.list[0]; game.weapons.guided.drones.update = () => {};   // test only: hold the drones still
    const yaw = Math.atan2(d.vel.x, d.vel.z);
    return { x: d.pos.x - Math.sin(yaw) * 2400, z: d.pos.z - Math.cos(yaw) * 2400, y: d.pos.y, yaw };
  });
  await holdCar(page, { x: start.x, z: start.z, yaw: start.yaw });
  await page.evaluate(s => {
    const j = game.vehicles.current, d = game.weapons.guided.drones.list[0];
    j.placeInAir(s.x, s.y, s.z, s.yaw, 600); j.safe = [[s.x, s.z, s.yaw]];
    window.missileTest = { d };
  }, start);
  await page.waitForFunction(() => game.weapons.guided.practice && game.weapons.guided.lock.locked, { timeout: 15000 });
  const locked = await page.evaluate(() => ({ box: !document.querySelector('.weapons-lock').hidden, solid: document.querySelector('.weapons-lock').classList.contains('locked'),
    id: game.weapons.guided.lock.id, hud: document.querySelector('.weapons-ready').textContent }));
  assert.ok(locked.box && locked.solid && locked.id === 'drone0', `lock box solid on drone0: ${JSON.stringify(locked)}`);
  await page.screenshot({ path: join(out, '01-locked.png') });
  await page.keyboard.down('KeyQ'); await sleep(120); await page.keyboard.up('KeyQ');
  await sleep(500);
  const inflight = await page.evaluate(() => ({ guided: game.weapons.guided.stores.guided, flying: game.weapons.core.pool.filter(p => p.active && p.kind === 'guided').length }));
  assert.equal(inflight.guided, 3, 'one guided missile spent'); assert.equal(inflight.flying, 1, 'guided missile in flight');
  await page.screenshot({ path: join(out, '02-inflight.png') });
  await page.waitForFunction(() => !missileTest.d.alive, { timeout: 9000 });
  await sleep(250);
  await page.screenshot({ path: join(out, '03-hit.png') });
  await page.keyboard.down('KeyX'); await sleep(120); await page.keyboard.up('KeyX');
  await sleep(600);
  const flares = await page.evaluate(() => ({ left: game.weapons.guided.stores.flares, salvos: game.weapons.guided.salvos.filter(s => s.active).length }));
  assert.ok(flares.left === 5 && flares.salvos === 1, `one flare salvo released: ${JSON.stringify(flares)}`);
  await page.screenshot({ path: join(out, '04-flares.png') });
  assert.deepEqual(errors, [], 'no page errors');
  console.log(`missile_browser_test: OK; screenshots in ${out} (01-locked, 02-inflight, 03-hit, 04-flares)`);
} finally { await browser.close(); }
