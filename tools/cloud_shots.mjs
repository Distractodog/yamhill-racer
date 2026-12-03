// Director: with game/ served at YR_URL (default http://127.0.0.1:8173/), run through the heavy gate:
// node tools/cloud_shots.mjs --out /tmp/yr-clouds
// For clear, rain and misty morning (the hidden ?weather= param): the ground view, and a prop plane at 1,800 m and
// 6,000 m (chase cam). Prints the cloud counts per layer and frame times; review the PNGs. No server is started here.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { GAME_URL, startGame, watchErrors } from './lib/startgame.mjs';
const { values } = parseArgs({ options: { out: { type: 'string' } } });
const out = values.out || '/tmp/yr-clouds';
await mkdir(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const errors = [], report = {};
const expect = { clear: ['cirrus', 'cumulus'], rain: ['stratus', 'towers'], morning: ['mist'] };
try {
  for (const weather of ['clear', 'rain', 'morning']) {
    const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 800 });
    const url = new URL(GAME_URL); url.searchParams.set('weather', weather);
    watchErrors(page, weather, errors); await startGame(page, { url: url.href });
    await page.waitForFunction(() => game.warmup.done, { timeout: 60000 });
    await page.evaluate(() => { game.atmosphere.speed = 0; game.clouds.settle(); });   // hold the clock, clouds at once
    const shot = async name => {
      const state = await page.evaluate(async () => {
        const frames = []; let last = performance.now();
        await new Promise(done => { const start = last; function tick(now) { frames.push(now - last); last = now; if (now - start < 1200) requestAnimationFrame(tick); else done(); } requestAnimationFrame(tick); });
        frames.sort((a, b) => a - b);
        const g = game, c = g.camera.position;
        return { counts: { ...g.clouds.counts }, total: g.clouds.count, visible: g.clouds.visible, camera: [c.x, c.y, c.z].map(Math.round),
          rain: g.atmosphere.rain, phase: g.atmosphere.phase, frameMedian: frames[frames.length >> 1], frameP95: frames[Math.floor(frames.length * .95)] };
      });
      report[`${weather}-${name}`] = state; console.log(weather, name, JSON.stringify(state));
      await page.screenshot({ path: `${out}/${weather}-${name}.png` }); return state;
    };
    // ground: the car parked at the campus, chase cam (sky above the horizon)
    const s = await shot('ground');
    assert(s.visible && expect[weather].every(id => s.counts[id] > 0), `${weather}: ${expect[weather].join(', ')} shown`);
    await page.evaluate(() => {
      const g = game; g.keys.clear(); g.vehicles.choose('jet', 'prop');
      const v = g.vehicles.current, p = g.car.pos; v.placeInAir(p.x, 1800, p.z, 0, 70); v.savePrev(); g.setCam(0);
    });
    await shot('plane-1800');
    await page.evaluate(() => { const v = game.vehicles.current; v.placeInAir(v.pos.x, 6000, v.pos.z, 0, 70); v.savePrev(); });
    await shot('plane-6000');
    await page.close();
  }
  assert.deepEqual(errors, [], errors.join('\n'));
} finally {
  await writeFile(`${out}/report.json`, JSON.stringify({ report, errors }, null, 2));
  await browser.close();
}
console.log(`cloud shots: ${out}`);
