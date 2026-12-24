// The closed cloud layer in the real game (serve game/ at YR_URL, through the heavy gate):
//   node tools/cloudcover_shots.mjs --out <dir> [--only ground,up,gather,climb,down,horizon,clear] [--level high] [--weather rain] [--motion 1733] [--bench high,low [--at ground,inside,above,down]]
// 1440x900 pictures and one sheet per group. --motion: a climb through the layer at that speed (km/h), a strip of frames and
// the biggest change of brightness from one frame to the next. --bench: frame times with the layer on and off in turn.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { GAME_URL, startGame, watchErrors } from './lib/startgame.mjs';
const { values: v } = parseArgs({ options: { out: { type: 'string' }, only: { type: 'string', default: '' }, level: { type: 'string', default: 'high' }, weather: { type: 'string', default: 'rain' }, motion: { type: 'string' }, bench: { type: 'string' }, at: { type: 'string', default: 'ground,inside,above,down' }, prefix: { type: 'string', default: '' } } });
const out = v.out || '/tmp/yr-cover', only = v.only.split(',').filter(Boolean), errors = [], wait = ms => new Promise(r => setTimeout(r, ms));
await mkdir(out, { recursive: true });
const TIMES = { noon: 15, sunset: 29.6, night: 40, dawn: 48.5 }, HOME = [-542, 440], TOP = 1580;
// name: [weather, time, metres above the sea (0: standing at campus), pitch down in radians, season, seconds of gathering]
const GROUPS = {
  ground: ['cloudy', 'snow', 'rain', 'storm'].flatMap(w => ['noon', 'sunset', 'night'].map(t => [`${w}-${t}`, w, t, 0, 0])),
  up: ['cloudy', 'snow', 'rain', 'storm'].map(w => [`up-${w}`, w, 'noon', 420, -.7]),
  gather: [3, 6, 9, 12, 15, 18, 21, 25].map(s => [`gather-${String(s).padStart(2, '0')}`, 'cloudy', 'noon', 420, -.25, 'summer', s]),
  climb: [420, 1180, 1420, 1640, 2100, TOP + 1500].map((y, i) => [`climb-${i + 1}-${y}m`, v.weather, 'noon', y, y > 1500 ? .1 : -.1]),
  down: [['down-near', 'rain', 'noon', TOP + 400, 1.45], ['down-far', 'rain', 'noon', TOP + 3000, 1.45]],
  horizon: [['horizon-noon', 'cloudy', 'noon', TOP + 350, .06], ['horizon-sunset', 'cloudy', 'sunset', TOP + 350, .06], ['horizon-night', 'snow', 'night', TOP + 350, .06], ['horizon-dawn', 'rain', 'dawn', TOP + 350, .06], ['horizon-high', 'cloudy', 'noon', 6000, .15], ['horizon-top', 'cloudy', 'noon', 12000, .2]],
  clear: ['noon', 'sunset', 'night'].flatMap(t => [[`clear-${t}`, 'clear', t, 0, 0], [`clear-air-${t}`, 'clear', t, 2000, .15]]),
};
const uncapped = v.bench ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [];
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 300000, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal', ...uncapped] });
const stop = setTimeout(() => { console.log('TIME LIMIT'); browser.close(); }, 9 * 60000);
try {
  const page = await browser.newPage(); await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  watchErrors(page, 'cover', errors);
  page.on('console', m => { if (/GL_INVALID|THREE\.WebGLProgram|Shader Error/.test(m.text())) errors.push(m.text().slice(0, 900)); });
  await startGame(page, { url: GAME_URL, storage: { 'yr-graphics-2': JSON.stringify({ mode: v.level, auto: null, autoResolution: false }) } });
  await page.waitForFunction(() => game.warmup.done, { timeout: 120000 });
  await page.evaluate(() => { game.atmosphere.speed = 0; game.wind.setEnabled?.(false);
    // held in the air at a height and pitch, or free on the ground
    window.held = null; const tick = () => { requestAnimationFrame(tick); const h = window.held, j = game.vehicles.current; if (!h || j.kind !== 'jet') return;
      j.pos.set(h.x, h.y, h.z); j.quat.setFromAxisAngle(j.pos.clone().set(0, 1, 0), h.yaw); j.quat.multiply(j.quat.clone().setFromAxisAngle(j.pos.clone().set(1, 0, 0), h.pitch));
      j.vel.set(0, 0, 70).applyQuaternion(j.quat); j.ang.set(0, 0, 0); j.savePrev(); }; tick(); });
  const set = ([, weather, time, y, pitch, season = weather === 'snow' ? 'winter' : 'summer', gather = 0], [x, z]) => page.evaluate(async (weather, minutes, y, pitch, season, gather, x, z, yaw) => {
    const g = game, a = g.atmosphere;
    if (y) { if (g.vehicles.current.kind !== 'jet') { g.vehicles.choose('jet', 'prop'); g.vehicles.current.placeInAir(x, y, z, 1.8, 70); } window.held = { x, y, z, yaw, pitch }; }
    else { window.held = null; if (g.vehicles.current.kind !== 'car') { g.vehicles.switchTo('car'); g.teleport(x, z, 0); } }
    if (gather) { a.set({ cycle: true, weather: 'clear', season }, false); a.settle?.(); }
    a.set({ cycle: true, weather, season }, false); a.jump(minutes * 60); if (gather) for (let t = 0; t < gather; t += .05) a.cycle.update(.05); else a.settle?.();
    g.clouds.settle(); await new Promise(r => setTimeout(r, y ? 500 : 900)); if (!y) while (g.world.pendingTiles()) await new Promise(r => setTimeout(r, 100));
    return { cam: Math.round(g.camera.position.y), tris: g.renderer.info.render.triangles, calls: g.renderer.info.render.calls, programs: g.renderer.info.programs.length };
  }, weather, TIMES[time], y, pitch, season, gather, x, z, time === 'sunset' ? -1.7 : 1.8);
  const sheetOf = async (name, files, columns) => { const p = await browser.newPage(), w = columns < 3 ? 960 : 640;
    const cells = await Promise.all(files.map(async f => `<figure><img src="data:image/png;base64,${(await readFile(f)).toString('base64')}"><figcaption>${f.split('/').pop().replace('.png', '')}</figcaption></figure>`));
    await p.setViewport({ width: w * columns, height: 600 }); await p.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(${columns},1fr);background:#111;font:15px sans-serif;color:#eee}figure{margin:0}img{width:100%;display:block}figcaption{padding:3px 6px}</style>${cells.join('')}`);
    await p.screenshot({ path: `${out}/${v.prefix}sheet-${name}.jpg`, type: 'jpeg', quality: 88, fullPage: true }); await p.close(); };
  if (v.bench) {
    const table = [];
    for (const level of v.bench.split(',')) { await page.evaluate(l => game.graphics.set(l), level);
      for (const [where, y, pitch] of [['ground', 0, 0], ['inside', 1440, 0], ['above', 2000, .1], ['down', 2600, 1.4]].filter(p => v.at.split(',').includes(p[0]))) {
        await set([, 'cloudy', 'noon', y, pitch], HOME); await wait(1500);
        // 40 frames with, 40 without, and so on: whatever else the computer does falls on both alike
        const [on, off, pairs] = await page.evaluate(async () => { const a = game.atmosphere, gl = game.renderer.getContext(), px = new Uint8Array(4), sums = [[], []], mid = x => x.sort((p, q) => p - q)[x.length >> 1], frame = () => new Promise(r => requestAnimationFrame(() => { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); r(performance.now()); }));
          for (let k = 0; k < 44; k++) { const off = (k + (k >> 1)) & 1; a.set({ weather: off ? 'clear' : 'cloudy' }, false); a.settle(); game.clouds.settle(); for (let i = 0; i < 8; i++) await frame();
            const from = await frame(); let to = from; for (let i = 0; i < 40; i++) to = await frame(); sums[off].push((to - from) / 40); }
          return [mid([...sums[0]]), mid([...sums[1]]), mid(sums[0].map((v, i) => v - sums[1][i]))]; });
        const row = { level, where, on: +on.toFixed(2), off: +off.toFixed(2), more: +pairs.toFixed(2) }; table.push(row); console.log(JSON.stringify(row));
      } }
    await writeFile(`${out}/bench-${v.bench}-${v.at}.json`, JSON.stringify(table, null, 1));
  } else if (v.motion) {
    await set([, v.weather, 'noon', 700, -.6], HOME); const ms = +v.motion / 3.6 * Math.sin(.6), files = [];
    const bright = await page.evaluate(() => { window.small = Object.assign(document.createElement('canvas'), { width: 48, height: 30 }); window.sx = small.getContext('2d', { willReadFrequently: true }); return true; });
    let was = null, worst = [0, 0], y = 700, n = 0;
    const step = ms / 60;                               // exactly the frames of a 60 fps climb, however long each takes to save
    for (; y < 2300; y += step, n++) {
      const cells = await page.evaluate(async y => { window.held.y = y; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); await new Promise(r => requestAnimationFrame(() => { sx.drawImage(game.renderer.domElement, 0, 0, 48, 30); r(); })); const d = sx.getImageData(0, 0, 48, 30).data, o = []; for (let i = 0; i < d.length; i += 4) o.push((d[i] + d[i + 1] + d[i + 2]) / 3); return o; }, y);
      if (was) { const mean = cells.reduce((s, c, i) => s + Math.abs(c - was[i]), 0) / cells.length; if (mean > worst[0]) worst = [mean, Math.round(y)]; } was = cells;
      if (y > 1100 && y < 1850 && files.length < 15 && y > 1150 + files.length * 46) { files.push(`${out}/motion-${v.motion}-${String(Math.round(y))}m.png`); await page.screenshot({ path: files.at(-1) }); }
    }
    console.log(JSON.stringify({ kmh: +v.motion, frames: n, biggestChangeOf255: +worst[0].toFixed(1), atMetres: worst[1] })); await sheetOf(`motion-${v.motion}`, files, 3);
  } else for (const [group, shots] of Object.entries(GROUPS)) {
    if (only.length && !only.includes(group)) continue; const files = [];
    for (const shot of shots) { const s = await set(shot, HOME); files.push(`${out}/${v.prefix}${shot[0]}.png`); await page.screenshot({ path: files.at(-1) }); console.log(shot[0], JSON.stringify(s)); }
    await sheetOf(group, files, files.length > 4 ? 3 : 2);
  }
} catch (e) { errors.push(String(e.stack || e)); } finally { clearTimeout(stop); await browser.close().catch(() => {}); }
if (errors.length) { console.log('ERRORS', errors.slice(0, 4).join('\n')); process.exitCode = 1; }
