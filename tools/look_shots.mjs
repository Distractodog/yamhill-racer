// Pictures of the old look and the detailed one (?look=real) from the same fixed cameras. Serve game/ at YR_URL, through the heavy gate:
//   node tools/look_shots.mjs --out <dir> [--only main,side] [--look real|old] [--level high] [--measure]
// Page errors and shader errors are printed; --measure adds draw calls, triangles and the time to draw a frame (GPU waited for).
import { mkdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { GAME_URL, startGame, holdCar, watchErrors } from './lib/startgame.mjs';
const { values: v } = parseArgs({ options: { out: { type: 'string', default: '/tmp/yr-look' }, only: { type: 'string' }, look: { type: 'string', default: 'real' }, level: { type: 'string', default: 'high' }, extra: { type: 'string' }, measure: { type: 'boolean', default: false }, size: { type: 'string', default: '1600x900' } } });
await mkdir(v.out, { recursive: true });
const MAIN = [3835, 1.5, 1301, 3755, 2.4, 1279];
// eye: x, height over the ground there, z, then the point looked at the same way; t: minute of the day cycle
const VIEWS = {
  main: { eye: MAIN }, evening: { eye: MAIN, t: 27 }, night: { eye: MAIN, t: 40 }, snow: { eye: MAIN, sky: { season: 'winter', weather: 'clear' } }, rain: { eye: MAIN, sky: { weather: 'rain' } },
  side: { eye: [3930, 1.5, 2064, 3850, 2, 2065] }, bridge: { eye: [3560, 5, 1392, 3598, 2, 1335] }, out: { eye: [2420, 1.5, 1376.5, 2300, 1.6, 1383] },
  dusksnow: { eye: [2420, 1.5, 1376.5, 2300, 1.6, 1383], t: 25.5, sky: { season: 'winter', weather: 'clear' } }, nightrain: { eye: MAIN, t: 40, sky: { weather: 'rain' } }, field: { eye: [2300, 1.4, 1420, 2200, 1, 1480] },
  close: { eye: [3905, .9, 2061, 3890, .1, 2066] }, wall: { eye: [3893, 1.6, 2064, 3880, 2.6, 2050] }, low: { eye: MAIN, t: 28.5 },
  shops: { eye: [3492, 2, 1573, 3530, 2.6, 1556] },
  ...(v.extra ? JSON.parse(v.extra) : {}),
};
const win = process.platform === 'win32', errors = [], only = v.only?.split(','), wait = ms => new Promise(r => setTimeout(r, ms)), [width, height] = v.size.split('x').map(Number);
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || (win ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: true, protocolTimeout: 120000,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', win ? '--use-angle=d3d11' : '--use-angle=metal'] });
const stop = setTimeout(() => { console.log('TIME LIMIT'); browser.close(); }, 5 * 60000);
try {
  const page = await browser.newPage(); await page.setViewport({ width, height }); await page.bringToFront();
  watchErrors(page, v.look, errors);
  let started = false; page.on('pageerror', e => { if (!started) { console.log('PAGE ERROR while starting:', e.message); browser.close(); } });
  let shown = 0; page.on('console', m => { const t = m.text(); if (/THREE|shader|ERROR:/i.test(t) && shown++ < 4) { errors.push(t); console.log(t.slice(0, 1500)); } });
  const url = new URL(GAME_URL); url.searchParams.set('nostats', ''); url.searchParams.set('look', v.look === 'real' ? 'real' : 'plain');
  const first = Object.entries(VIEWS).find(([n]) => !only || only.includes(n))[1].eye;
  await startGame(page, { url: url.href, spawn: { x: first[0], z: first[2] }, storage: { 'yr-graphics-2': JSON.stringify({ mode: v.level, auto: null, autoResolution: false }) } });
  await page.waitForFunction(() => game.warmup.done && game.scene.getObjectByName('sky-backdrop'), { timeout: 60000 });
  started = true;
  await page.addStyleTag({ content: 'body > *:not(canvas) { visibility: hidden !important } canvas { visibility: visible } #hud, #minimap, #map { display: none !important }' });
  await page.evaluate(() => {
    const g = game; g.atmosphere.speed = 0;
    const draw = g.renderer.render, y = (x, z, h) => g.world.terrainAt(x, z) + h;
    g.renderer.render = function (scene, camera) { const q = g.eyeAt; if (q && camera === g.camera) { g.vehicles.current.mesh.visible = false; camera.position.set(q[0], y(q[0], q[2], q[1]), q[2]); camera.lookAt(q[3], y(q[3], q[5], q[4]), q[5]); camera.updateMatrixWorld(); } return draw.call(this, scene, camera); };
  });
  for (const [name, { eye, t = 15, sky = {} }] of Object.entries(VIEWS)) {
    if (only && !only.includes(name)) continue;
    await page.evaluate(() => { game.eyeAt = null; });
    await holdCar(page, { x: eye[0], z: eye[2], yaw: Math.atan2(eye[3] - eye[0], eye[5] - eye[2]) });
    await page.evaluate((q, m, sky) => { game.eyeAt = q; const a = game.atmosphere; a.set({ cycle: true, weather: 'clear', season: 'summer', ...sky }, false); a.jump(m * 60); a.settle?.(); game.clouds.settle(); }, eye, t, sky);
    await wait(500); await page.waitForFunction(() => game.world.pendingTiles() === 0, { timeout: 60000 }); await wait(900);
    if (v.measure) console.log(v.look, v.level, name, JSON.stringify(await page.evaluate(async () => {
      // at the screen's own rhythm (uncapped it floods the computer): each frame's work from its start until the GPU has drawn it
      const { renderer } = game, gl = renderer.getContext(), px = new Uint8Array(4), times = [], info = renderer.info, ask = window.requestAnimationFrame; let calls = 0, tris = 0;
      const auto = info.autoReset; info.autoReset = false;
      await new Promise(done => { window.requestAnimationFrame = f => ask(now => { info.reset(); const a = performance.now(); f(now); if (!info.render.calls) return; gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        times.push(performance.now() - a); calls = info.render.calls; tris = info.render.triangles; if (times.length === 70) done(); }); });
      window.requestAnimationFrame = ask; info.autoReset = auto; times.sort((a, b) => a - b); return { ms: +times[35].toFixed(1), p95: +times[66].toFixed(1), calls, tris, textures: info.memory.textures };
    })));
    await page.screenshot({ path: `${v.out}/${name}.${v.look}.jpg`, quality: 90, type: 'jpeg' });
  }
} catch (e) { errors.push(e.message); console.log('FAILED', e.message); } finally { clearTimeout(stop); await browser.close(); }
console.log(`${errors.length} errors`); process.exitCode = errors.length ? 1 : 0;
