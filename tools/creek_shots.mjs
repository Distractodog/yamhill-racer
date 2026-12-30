// YR_URL=... node tools/creek_shots.mjs output-directory [now,a] [real,plain] [--bench]
import puppeteer from 'puppeteer-core';
import { GAME_URL, startGame, holdCar, watchErrors } from './lib/startgame.mjs';
const [, , dir, variants = 'now,a', looks = 'real,plain'] = process.argv;
const views = {
  bank: [-5424.1, 91.85, -768, -5429, 90.9, -784, 42],
  pipe: [-5419.6, 93.45, -715.55, -5414.0, 91.42, -711.65, 39],
  air: [-5480, 185, -669, -5416, 91, -731, 50],
  street: [-5409.9, 94.3, -707, -5426, 91.6, -723, 55],
};
if (process.argv.includes('--extra')) {
  views.outlet = [-5391,93.55,-705,-5397.6,91.36,-708.2,38];
  views.steep = [-5465,93.4,-839,-5446,91.2,-815,45];
  views.shoulder = [-5409,96,-693,-5407,93,-718,42];
}
const errors = [], wait = ms => new Promise(r => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const limit = setTimeout(() => { console.error('Time limit'); process.exitCode = 1; browser.close(); }, 360000);
try {
  for (const look of looks.split(',')) for (const variant of variants.split(',')) {
    const label = look + '-' + variant, url = new URL(GAME_URL);
    if (look === 'real') url.searchParams.set('look', 'real');
    if (variant !== 'now') url.searchParams.set('creek', variant);
    url.searchParams.set('nostats', '');
    const page = await browser.newPage();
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
      await page.screenshot({ path: dir + '/' + label + '-' + name + '.jpg', quality: 95 });
    }
    await page.close();
    console.log(label, 'done');
  }
} finally { clearTimeout(limit); await browser.close(); }
console.log(errors.length, 'errors');
if (errors.length) process.exitCode = 1;
