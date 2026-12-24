// Pictures of the town buildings from fixed cameras, for comparing looks. Serve game/ at YR_URL, through the heavy gate:
//   node tools/town_looks_shots.mjs --out <dir> [--look now,a,b] [--only main,farm]
import { mkdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { GAME_URL, startGame, holdCar, watchErrors } from './lib/startgame.mjs';
const { values: v } = parseArgs({ options: { out: { type: 'string' }, look: { type: 'string', default: 'now,a,b' }, only: { type: 'string' }, level: { type: 'string', default: 'high' }, extra: { type: 'string' } } });
const out = v.out || '/tmp/yr-town-looks', only = v.only?.split(',');
await mkdir(out, { recursive: true });
// eye: x, height over the ground there, z, then the point looked at the same way; t: minute of the day cycle
const VIEWS = {
  main: { eye: [19424, 3, -11037, 19392, 4.5, -11016] },
  sheridan: { eye: [3492, 3, 1573, 3530, 3.5, 1556] },
  homes: { eye: [19383, 3, -11588, 19440, 4, -11591] },
  farm: { eye: [9898, 4.5, -822, 9935, 4, -797] },
  flight: { eye: [19590, 60, -11130, 19420, 0, -11010] },
  night: { eye: [19440, 3, -11034, 19392, 4.5, -11022], t: 40 },
  ...(v.extra ? JSON.parse(v.extra) : {}),
};
const errors = [], wait = ms => new Promise(r => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 300000,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const stop = setTimeout(() => { console.log('TIME LIMIT'); browser.close(); }, 8 * 60000);
try {
  for (const look of v.look.split(',')) {
    const page = await browser.newPage(); await page.setViewport({ width: 1600, height: 900 }); await page.bringToFront();
    watchErrors(page, look, errors);
    const url = new URL(GAME_URL); url.searchParams.set('nostats', ''); if (look !== 'now') url.searchParams.set('town', look);
    await startGame(page, { url: url.href, storage: { 'yr-graphics-2': JSON.stringify({ mode: v.level, auto: null, autoResolution: false }) } });
    await page.waitForFunction(() => game.warmup.done, { timeout: 120000 });
    await page.addStyleTag({ content: 'body > *:not(canvas) { visibility: hidden !important } canvas { visibility: visible } #hud, #minimap, #map { display: none !important }' });
    await page.evaluate(() => {
      const g = game; g.atmosphere.speed = 0;
      const draw = g.renderer.render, y = (x, z, h) => g.world.terrainAt(x, z) + h;
      g.renderer.render = function (scene, camera) { const q = g.eyeAt; if (q && camera === g.camera) { g.vehicles.current.mesh.visible = false; camera.position.set(q[0], y(q[0], q[2], q[1]), q[2]); camera.lookAt(q[3], y(q[3], q[5], q[4]), q[5]); camera.updateMatrixWorld(); } return draw.call(this, scene, camera); };
    });
    for (const [name, { eye, t = 15 }] of Object.entries(VIEWS)) {
      if (only && !only.includes(name)) continue;
      await page.evaluate(() => { game.eyeAt = null; });
      await holdCar(page, { x: eye[0], z: eye[2], yaw: Math.atan2(eye[3] - eye[0], eye[5] - eye[2]) });
      await page.evaluate((q, m) => { game.eyeAt = q; const a = game.atmosphere; a.set({ cycle: true, weather: 'clear', season: 'summer' }, false); a.jump(m * 60); a.settle?.(); game.clouds.settle(); }, eye, t);
      await wait(500); await page.waitForFunction(() => game.world.pendingTiles() === 0, { timeout: 60000 }); await wait(600);
      await page.screenshot({ path: `${out}/${name}-${look}.jpg`, type: 'jpeg', quality: 90 });
      console.log(name, look, await page.evaluate(() => game.renderer.info.render.triangles));
    }
    await page.close();
  }
} catch (e) { errors.push(String(e.stack || e)); }
finally { clearTimeout(stop); await browser.close().catch(() => {}); }
if (errors.length) { console.log('ERRORS', errors.slice(0, 5).join('\n')); process.exitCode = 1; }
