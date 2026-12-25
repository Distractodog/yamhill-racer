// Draw time of two builds of the game in alternating bursts in one browser, so other work on the machine hits both alike.
//   node tools/render_ab.mjs <before url> <after url> [--place campus,town,newberg,grove,sheridan,carlton,yamhill,dayton,amity,woods] [--level low,high] [--parts]
// --parts: also with one kind of thing hidden at a time, to see what a difference comes from. Run through the heavy gate.
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { startGame, holdCar } from './lib/startgame.mjs';
const { values: v, positionals: urls } = parseArgs({ allowPositionals: true, options: { place: { type: 'string', default: 'campus,town' }, level: { type: 'string', default: 'low,high' }, parts: { type: 'boolean' } } });
const PLACES = { campus: { x: -542, z: 440, yaw: 1.8 }, town: { x: 19451, z: -11032, yaw: -1.573 }, newberg: { x: 36640, z: -21107, yaw: 1.571 }, grove: { x: 25844, z: -45690, yaw: 0 }, sheridan: { x: 3582, z: 1452, yaw: 0 }, carlton: { x: 20735, z: -20428, yaw: -1.571 }, yamhill: { x: 19889, z: -25600, yaw: 3.142 }, dayton: { x: 28735, z: -12257, yaw: -.67 }, amity: { x: 18448, z: -405, yaw: 3.142 }, woods: { x: -2270, z: 15252, yaw: -3.07 } };
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 180000,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', `--use-angle=${process.platform === 'darwin' ? 'metal' : 'd3d11'}`, '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const stop = setTimeout(() => { console.log('TIME LIMIT'); browser.close(); }, 5 * 60000);
try {
  const pages = [];
  for (const url of urls) { const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 800 }); pages.push(page);
    page.on('pageerror', e => console.log('PAGE ERROR', e.message));
    await startGame(page, { url, storage: { 'yr-graphics-2': JSON.stringify({ mode: 'low', auto: null, autoResolution: false }) } }); }
  for (const place of v.place.split(',')) for (const level of v.level.split(',')) {
    for (const page of pages) { await page.bringToFront(); await page.evaluate(l => { game.atmosphere.speed = 0; game.graphics.set(l); }, level);
      await holdCar(page, PLACES[place]); await page.waitForFunction(() => game.world.pendingTiles() === 0, { timeout: 90000 }); await new Promise(r => setTimeout(r, 2500)); }
    const burst = (page, part) => page.evaluate(part => {
      const g = game, gl = g.renderer.getContext(), px = new Uint8Array(4), off = [], hide = o => { if (o?.visible) { o.visible = false; off.push(o); } };
      for (const t of g.world.views.values()) {
        if (part === 'trees') for (const l of t.treeLods) { hide(l.near); hide(l.far); }
        if (part === 'houses') for (const l of t.buildingLods) { hide(l.near); hide(l.far); }
        if (part === 'ground') for (const c of t.chunks) (c.levels || []).forEach(hide);
        if (part === 'signs') for (const s of t.signBlocks || []) hide(s.mesh);
        if (part === 'roads') t.group.traverse(o => { if (o.isLOD) hide(o); });
        if (part === 'props') { for (const l of t.propLods) (l.meshes || [l.mesh]).forEach(hide); }
      }
      const ts = []; for (let i = 0; i < 12; i++) { const t0 = performance.now(); g.renderer.render(g.scene, g.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i > 1) ts.push(performance.now() - t0); }
      off.forEach(o => { o.visible = true; }); return { ts, tris: g.renderer.info.render.triangles };
    }, part);
    for (const part of v.parts ? ['', 'trees', 'houses', 'ground', 'roads', 'signs'] : ['']) {
      const all = pages.map(() => []), tris = [];
      for (let k = 0; k < 12; k++) for (let i = 0; i < pages.length; i++) { await pages[i].bringToFront(); const r = await burst(pages[i], part); all[i].push(...r.ts); tris[i] = r.tris; }
      const q = (a, f) => a.sort((x, y) => x - y)[Math.floor(a.length * f)].toFixed(2);
      console.log(place, level, part ? `without ${part}` : 'everything', all.map((a, i) => `${['before', 'after'][i]} p10 ${q(a, .1)} median ${q(a, .5)} ms ${tris[i]} tris`).join(' | '));
    }
  }
} finally { clearTimeout(stop); await browser.close().catch(() => {}); }
