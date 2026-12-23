// Streaming test: carries the car west → east across the whole map at a set speed and counts frames where the
// ground under it hadn't loaded yet, plus slow frames. node tools/stream_test.mjs [km/h, default 1000] (needs the preview server)
import puppeteer from 'puppeteer-core';
import { holdCar, startGame } from './lib/startgame.mjs';
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new', args: ['--window-size=1280,760', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 760 });
page.on('pageerror', e => console.log('PAGE ERROR', e.message));
await startGame(page);
// carry the car west → east across the whole map at 1000 km/h (278 m/s), z = 1500, and watch the streaming keep up
const KMH = +(process.argv[2] || 1000);
await holdCar(page, { x: -4800, z: 1500, yaw: Math.PI / 2, kind: 'car' });
const r = await page.evaluate(KMH => new Promise(done => {
  const g = game, c = g.car, V = KMH / 3.6;
  let last = performance.now(), frames = 0, slow = 0, worst = 0, missing = 0, bounced = 0, x = -4800;
  const tick = now => {
    const dt = Math.min(0.1, (now - last) / 1000); last = now; frames++;
    if (dt > 1 / 30) slow++; worst = Math.max(worst, dt);
    x += V * dt;
    if (!g.world.loadedAt(x, 1500)) { missing++; if (!window._m) window._m = []; window._m.push([Math.round(x), g.world.pendingTiles(), g.world.loadedTiles()]); }
    if (frames % 30 === 0) (window._log ||= []).push([Math.round(x), g.world.pendingTiles(), g.world.loadedTiles(), Math.round(1/dt)]);
    c.pos.set(x, g.world.heightAt(x, 1500) + 0.6, 1500); c.vel.set(V, 0, 0);
    if (Math.abs(c.pos.x - x) > 1) bounced++;
    if (x < 4800) requestAnimationFrame(tick);
    else done({ frames, slow, worstMs: Math.round(worst * 1000), framesWithNoGroundUnderCar: missing, secs: 9600 / V });
  };
  requestAnimationFrame(tick);
}), KMH);
console.log(KMH, 'km/h', r);
await browser.close();
