// Director: with game/ served at YR_URL (default http://127.0.0.1:8173/), run through the heavy gate:
// node tools/cloud_shots.mjs --out /tmp/yr-clouds
// For each look (puffy, ?clouds=layer): ground view at midday / golden hour / rain, and a prop plane at 1,800 m
// (chase cam, and looking down from above the deck). Review the PNGs; no server is started here.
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
try {
  for (const style of ['puffy', 'layer']) {
    const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 800 });
    const url = new URL(GAME_URL); if (style === 'layer') url.searchParams.set('clouds', 'layer');
    watchErrors(page, style, errors); await startGame(page, { url: url.href });
    await page.waitForFunction(() => game.warmup.done, { timeout: 60000 });
    const sky = look => page.evaluate(look => {
      const a = game.atmosphere; a.speed = 0;
      if (look === 'rain') { a.set({ cycle: true, weather: 'rain' }, false); a.jump('day'); for (let i = 0; i < 60; i++) a.update(1, game.camera); }
      else a.setPreset(look, false);
    }, look);
    const shot = async name => {
      const state = await page.evaluate(async () => {
        const frames = []; let last = performance.now();
        await new Promise(done => { const start = last; function tick(now) { frames.push(now - last); last = now; if (now - start < 1200) requestAnimationFrame(tick); else done(); } requestAnimationFrame(tick); });
        frames.sort((a, b) => a - b);
        const g = game, c = g.camera.position;
        return { style: g.clouds.style, clouds: g.clouds.count, visible: g.clouds.visible, camera: [c.x, c.y, c.z].map(Math.round),
          rain: g.atmosphere.rain, frameMedian: frames[frames.length >> 1], frameP95: frames[Math.floor(frames.length * .95)] };
      });
      report[`${style}-${name}`] = state; console.log(style, name, JSON.stringify(state));
      await page.screenshot({ path: `${out}/${style}-${name}.png` }); return state;
    };
    // ground: the car parked at the campus, chase cam (sky above the horizon)
    for (const look of ['midday', 'golden', 'rain']) {
      await sky(look); const s = await shot(`ground-${look}`);
      assert(s.style === style && s.visible && s.clouds > 0, `${style} ground ${look}: clouds shown`);
    }
    await sky('midday');
    await page.evaluate(() => {
      const g = game; g.keys.clear(); g.vehicles.choose('jet', 'prop');
      const v = g.vehicles.current, p = g.car.pos; v.placeInAir(p.x, 1800, p.z, 0, 70); v.savePrev(); g.setCam(0);
    });
    await shot('plane-1800');
    await page.evaluate(() => { const v = game.vehicles.current; v.placeInAir(v.pos.x, 2600, v.pos.z, 0, 70); v.savePrev(); });
    await shot('plane-2600');
    await page.close();
  }
  assert.deepEqual(errors, [], errors.join('\n'));
} finally {
  await writeFile(`${out}/report.json`, JSON.stringify({ report, errors }, null, 2));
  await browser.close();
}
console.log(`cloud shots: ${out}`);
