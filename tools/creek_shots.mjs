// YR_URL=... node tools/creek_shots.mjs output-directory [now,a] [real,plain] [--bench]
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
import { GAME_URL, startGame, holdCar, watchErrors } from './lib/startgame.mjs';
const [, , dir, variants = 'now,a', looks = 'real,plain'] = process.argv;
const views = {
  bank: [-5424.1, 91.85, -768, -5429, 90.9, -784, 42],
  pipe: [-5419.6, 93.45, -715.55, -5414.0, 91.42, -711.65, 39],
  air: [-5480, 185, -669, -5416, 91, -731, 50],
  road: [-5409,96,-693,-5407,93,-718,42],
  campus: [-840,337,387,-661,155,208,49],
  mill: [-165,183,2367,-260,59,2232,50],
  river: [3752,62,1358,3680,52,1347,49],
  bridge: [3655,71,1360,3594,55,1344,48],
  town: [5226,137,1865,5150,53,1810,52],
  fork: [23427,231,-12656,23290,24,-12787,53],
  seam: [-4804,307,-38923,-4844,203,-39000,45],
  salem: [32195,141,18390,32134,47,18304,49],
  wide: [20735,412,29896,20488,41,29676,54],
};
const only=process.argv.find(a=>a.startsWith('--only='))?.slice(7).split(',');
const original=fs.readFileSync(new URL('../game/src/data.js',import.meta.url),'utf8')
  .replace('yield* shape(td, W, tile.rivers);','');
const errors = [], wait = ms => new Promise(r => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const limit = setTimeout(() => { console.error('Time limit'); process.exitCode = 1; browser.close(); }, 720000);
try {
  for (const look of looks.split(',')) for (const variant of variants.split(',')) {
    const label = look + '-' + variant, url = new URL(GAME_URL);
    url.searchParams.set('look', look);
    url.searchParams.set('nostats', '');
    const page = await browser.newPage();
    // Keep the game free of debug switches. The control uses the identical
    // build with only the call to shape the river skipped.
    if (variant==='now') {
      await page.setRequestInterception(true);
      page.on('request',r=>new URL(r.url()).pathname.endsWith('/src/data.js') ?
        r.respond({contentType:'application/javascript',body:original}) : r.continue());
    }
    if (look==='plain') await page.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1');
    await page.setViewport({ width: 1200, height: 750 });
    watchErrors(page, label, errors);
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|cloudflareinsights/i.test(m.text())) { errors.push(m.text()); console.log(m.text().slice(0, 240)); } });
    await startGame(page, { url: url.href, spawn: { x: -5406, z: -710 },
      storage: { 'yr-graphics-2': JSON.stringify({ mode: 'high', auto: null, autoResolution: false }) } });
    await page.waitForFunction(() => game.warmup.done, { timeout: 60000 });
    await page.addStyleTag({ content: 'body > *:not(canvas) { visibility:hidden!important } canvas { visibility:visible } #hud,#minimap,#map { display:none!important }' });
    await page.evaluate(() => {
      const g = game, draw = g.renderer.render;
      g.atmosphere.speed = 0;
      g.atmosphere.set({ cycle: true, weather: 'clear', season: 'summer' }, false);
      g.atmosphere.jump(900); g.atmosphere.settle?.(); g.clouds.settle();
      g.renderer.render = function (scene, camera) {
        const q = g.eyeAt;
        if (q && camera === g.camera) {
          if (!g.seat) {
            g.vehicles.current.mesh.visible = false;
            camera.position.set(q[0], q[1], q[2]);
          }
          camera.lookAt(q[3], q[4], q[5]); camera.fov = q[6];
          camera.updateProjectionMatrix(); camera.updateMatrixWorld();
        }
        return draw.call(this, scene, camera);
      };
    });
    for (const [name, eye] of Object.entries(views)) {
      if (only && !only.includes(name)) continue;
      if (!only && look==='plain' && !['bank','pipe','bridge'].includes(name)) continue;
      await page.evaluate(() => { game.eyeAt = null; game.vehicles.current.mesh.visible = true; });
      await holdCar(page, { x: eye[0], z: eye[2], yaw: name === "street" ? 3.06 : Math.atan2(eye[3]-eye[0], eye[5]-eye[2]) });
      await page.evaluate((q, seat) => { game.eyeAt = q; game.seat = seat; game.setCam(seat ? 2 : 0); }, eye, name === 'street');
      await wait(850);
      await page.waitForFunction(() => !game.world.pendingTiles(), { timeout: 45000 });
      await wait(400);
      if (name === 'air' && process.argv.includes('--bench')) console.log(label, await page.evaluate(async () => {
        const g = game, gl = g.renderer.getContext(), pixel = new Uint8Array(4), times = [], info = g.renderer.info;
        const raf = window.requestAnimationFrame, reset = info.autoReset;
        info.autoReset = false;
        await new Promise(resolve => {
          window.requestAnimationFrame = fn => raf(t => {
            info.reset(); const then = performance.now(); fn(t);
            if (!info.render.calls) return;
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
            times.push(performance.now() - then);
            if (times.length === 90) resolve();
          });
        });
        window.requestAnimationFrame = raf; info.autoReset = reset;
        times.sort((a,b) => a-b);
        return { median: times[45], p95: times[85], calls: info.render.calls, triangles: info.render.triangles };
      }));
      console.log(label,name);
      await page.screenshot({ path: dir + '/' + label + '-' + name + '.jpg', quality: 95 });
    }
    await page.close();
    console.log(label, 'done');
  }
} finally { clearTimeout(limit); await browser.close(); }
console.log(errors.length, 'errors');
if (errors.length) process.exitCode = 1;
