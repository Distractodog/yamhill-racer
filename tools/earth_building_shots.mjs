// Earth building looks side by side (game/src/earth/buildings.js, ?bstyle=A|B|C): for each look the game goes to
// downtown Portland, residential Newberg and Paris (game.earth.go), waits for the cells, stops the car and the
// clock, and screenshots a street-level view and a view from 120 m up looking down at 45°, by day and by night:
//   /tmp/yr-earth-bld/{A|B|C}-{portland|newberg|paris}-{street|air}-{day|night}.png  (+ report.json)
// Needs the game served (tools/serve.py 8173 game, or YR_URL) and network for the map data. Review the PNGs.
//   ~/argus-runs/.heavy/heavy node tools/earth_building_shots.mjs [--out /tmp/yr-earth-bld] [--styles A,B,C]
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { GAME_URL, startGame, watchErrors } from './lib/startgame.mjs';

const { values } = parseArgs({ options: { out: { type: 'string' }, styles: { type: 'string' } } });
const out = values.out || '/tmp/yr-earth-bld', styles = (values.styles || 'A,B,C').split(',');
const PLACES = [['portland', 45.5152, -122.6784, 'Portland'], ['newberg', 45.3007, -122.9732, 'Newberg'], ['paris', 48.8566, 2.3522, 'Paris']];
const TIMES = [['day', 15], ['night', 40]];          // minutes into the day cycle (tools/daynight_shots.mjs)
mkdirSync(out, { recursive: true });
const wait = ms => new Promise(r => setTimeout(r, ms));
const report = { url: GAME_URL, shots: {}, errors: [] };

const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true, args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
try {
  for (const style of styles) {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    const errors = watchErrors(page, style, []);
    const url = new URL(GAME_URL); url.searchParams.set('bstyle', style);
    await startGame(page, { url: url.href, storage: { 'yr-wider-earth-1': '1' } });
    // the camera is posed just before each render (the game's own camera code runs first)
    await page.evaluate(() => {
      const r = game.renderer.render.bind(game.renderer);
      game.renderer.render = (scene, cam) => {
        const p = window.__pose;
        if (p && cam === game.camera) { cam.position.set(...p.pos); cam.lookAt(...p.look); cam.updateMatrixWorld(); }
        r(scene, cam);
      };
    });
    for (const [place, lat, lon, name] of PLACES) {
      await page.evaluate((lat, lon, name) => { window.__pose = null; game.earth.go(lat, lon, name); }, lat, lon, name);
      await page.waitForFunction(n => game.earth.mode === 'earth' && game.earth.world?.name === n && game.earth.world.pendingTiles() === 0,
        { timeout: 180000, polling: 500 }, name);
      await wait(3000);                                  // fine rebuilds and view parts attach
      // the car stopped; forward = from the chase camera to the car
      const at = await page.evaluate(() => {
        const c = game.vehicles?.current || game.car; c.vel?.set(0, 0, 0); game.keys?.clear?.();
        const dx = c.pos.x - game.camera.position.x, dz = c.pos.z - game.camera.position.z, L = Math.hypot(dx, dz) || 1;
        const w = game.earth.world;
        return { x: c.pos.x, z: c.pos.z, y: w.terrainAt(c.pos.x, c.pos.z), fx: dx / L, fz: dz / L };
      });
      const poses = {
        street: { pos: [at.x - at.fx * 6, at.y + 1.7, at.z - at.fz * 6], look: [at.x + at.fx * 60, at.y + 8, at.z + at.fz * 60] },
        air: { pos: [at.x - at.fx * 120, at.y + 120, at.z - at.fz * 120], look: [at.x, at.y, at.z] },
      };
      for (const [time, minutes] of TIMES) {
        await page.evaluate(m => { const a = game.atmosphere; a.speed = 0; a.set({ weather: 'clear' }, false); a.jump(m * 60); a.update(0, game.camera); }, minutes);
        for (const [view, pose] of Object.entries(poses)) {
          await page.evaluate(p => { window.__pose = p; }, pose);
          await wait(1500);
          const file = `${out}/${style}-${place}-${view}-${time}.png`;
          await page.screenshot({ path: file });
          const info = await page.evaluate(() => ({ triangles: game.renderer.info.render.triangles, calls: game.renderer.info.render.calls,
            night: +game.atmosphere.night.toFixed(2), pending: game.earth.world.pendingTiles() }));
          report.shots[`${style}-${place}-${view}-${time}`] = info;
          console.log(file, JSON.stringify(info));
        }
      }
    }
    report.errors.push(...errors);
    await page.close();
  }
} finally {
  await browser.close();
  writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 1));
}
console.log(report.errors.length ? `FAIL: ${report.errors.length} page errors` : `earth building shots: ${Object.keys(report.shots).length} PNGs in ${out}; review them`);
process.exit(report.errors.length ? 1 : 0);
