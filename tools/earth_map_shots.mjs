// Earth map screenshots (earth/earthmap.js): the full map's Earth tab at world zoom, Oregon (~z7) and Portland street
// zoom (~z13), then the corner map in Earth mode at Paris. Needs a server and the network (OpenFreeMap tiles).
// Controller: YR_URL=http://127.0.0.1:8173/ ~/argus-runs/.heavy/heavy node tools/earth_map_shots.mjs [--out dir]
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
import { startGame, watchErrors } from './lib/startgame.mjs';

const out = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : '/tmp/yr-earth-map';
fs.mkdirSync(out, { recursive: true });
const errors = [];
let browser, failed = false;
// tiles settle: nothing pending for 3 polls in a row (or the timeout)
const quiet = async (page, which, timeout = 30000) => (await page.evaluate(() => { window.__quiet = 0; }), page.waitForFunction(which => {
  const map = which === 'corner' ? game.minimap.earthCornerMap : game.minimap.earthPicker?.map;
  const s = map?.stats; if (!s) return false;
  window.__quiet = s.pending === 0 && s.frames > 0 ? (window.__quiet || 0) + 1 : 0;
  return window.__quiet >= 3;
}, { timeout, polling: 300 }, which).catch(() => console.log(`${which}: tiles still loading after ${timeout / 1000} s`)));
async function shot(page, name, clip = null) {
  const info = await page.evaluate(which => {
    const map = which ? game.minimap.earthCornerMap : game.minimap.earthPicker.map, v = map.view;
    return { zoom: v.zoom.toFixed(2), km: (v.metresAcross / 1000).toFixed(1), labels: map.labels.map(l => l.name).slice(0, 12), stats: map.stats };
  }, !!clip);
  await page.screenshot({ path: `${out}/${name}.png`, ...(clip ? { clip } : {}) });
  console.log(`${name}.png: zoom ${info.zoom}, ${info.km} km across, ${info.stats.cached} tiles cached, labels: ${info.labels.join(', ') || '-'}`);
}
try {
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true, args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 2 });
  watchErrors(page, 'earthmap', errors);
  await startGame(page, { storage: { 'yr-wider-earth-1': '1' } });

  // full map → Earth tab
  await page.evaluate(() => { game.minimap.toggle(true); [...document.querySelectorAll('#fullmap .fm-tabs button')].find(b => b.textContent === 'Earth').click(); });
  for (const [name, lat, lon, zoom] of [['earth-tab-world', 20, 0, 0], ['earth-tab-oregon', 44.0, -120.5, 7], ['earth-tab-portland', 45.5203, -122.6750, 13]]) {
    await page.evaluate((lat, lon, zoom) => game.minimap.earthPicker.map.setView(lat, lon, zoom), lat, lon, zoom);
    await quiet(page, 'full');
    await shot(page, name);
  }
  // a label click on the Portland view picks that place
  const picked = await page.evaluate(() => {
    const map = game.minimap.earthPicker.map, l = map.labels[0]; if (!l) return null;
    const r = map.view, canvas = document.querySelector('#fullmap .pp-map'), b = canvas.getBoundingClientRect();
    const at = { clientX: b.left + (l.box[0] + l.box[2]) / 2, clientY: b.top + l.box[1] + 3, pointerId: 1, button: 0, bubbles: true };
    canvas.dispatchEvent(new PointerEvent('pointerdown', at)); canvas.dispatchEvent(new PointerEvent('pointerup', at));
    return { label: l.name, bar: document.querySelector('#fullmap .pp-go span').textContent, zoom: r.zoom };
  });
  console.log(`label click: ${JSON.stringify(picked)}`);
  await page.evaluate(() => game.minimap.toggle(false));

  // Earth mode at Paris: the corner map around the player
  await page.evaluate(() => { game.earth.go(48.8566, 2.3522, 'Paris'); });
  await page.waitForFunction(() => game.earth.mode === 'earth', { timeout: 120000, polling: 250 });
  await quiet(page, 'corner');
  await new Promise(r => setTimeout(r, 600));                     // one more 4 Hz redraw with every tile in
  const box = await page.evaluate(() => { const r = document.getElementById('minimap').getBoundingClientRect(); return { x: r.left - 4, y: r.top - 4, width: r.width + 8, height: r.height + 40 }; });
  await shot(page, 'earth-corner-paris', box);
  await page.screenshot({ path: `${out}/earth-mode-paris.png` });
  // M in Earth mode: the full map on the player
  await page.keyboard.press('KeyM');
  await quiet(page, 'full');
  await shot(page, 'earth-mode-full-paris');
} catch (e) { failed = true; console.log('FAIL', e.message); }
finally { await browser?.close(); }
if (errors.length) { failed = true; console.log(`page errors (${errors.length}):\n${errors.slice(0, 8).join('\n')}`); }
console.log(failed ? 'FAIL earth map shots' : `PASS earth map shots → ${out} (review the PNGs)`);
process.exit(failed ? 1 : 0);
