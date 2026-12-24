// Winter in the real game: Settings → Winter, tyre tracks and powder. Serve game/ at YR_URL, then through the heavy gate:
//   node tools/winter_shots.mjs --out <dir> [--only settings,loops,road,slide,bike,tank,trail,slope,night,melt,summer] [--level high]
//   node tools/winter_shots.mjs --out <dir> --bench high,medium     frame times driving with every track quad in use
import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { GAME_URL, startGame, holdCar, watchErrors } from './lib/startgame.mjs';
const { values: v } = parseArgs({ options: { out: { type: 'string' }, only: { type: 'string' }, level: { type: 'string' }, bench: { type: 'string' } } });
const out = v.out || '/tmp/yr-winter', only = v.only?.split(','), wants = n => !only || only.includes(n);
await mkdir(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 300000,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal', ...(v.bench ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])] });
const stop = setTimeout(() => { console.log('TIME LIMIT'); browser.close(); }, 8 * 60000);
const errors = [], report = {}, wait = ms => new Promise(r => setTimeout(r, ms));
const FARM = { x: -1950, z: 3400, yaw: 1.2 }, HILL = { x: -2800, z: -2700, yaw: 0.6 };      // flat and steep open fields
const ROAD = { x: 4648.6, z: 1988.4, yaw: -1.219 }, TRAIL = { x: -270.6, z: -573.1, yaw: 0.746 };
try {
  const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: v.bench ? 1.5 : 1 });
  watchErrors(page, 'winter', errors);
  page.on('console', m => { if ((m.type() === 'error' || /GL_INVALID|WebGLProgram/.test(m.text())) && !/404|cloudflare|ERR_FAILED/.test(m.text()) && errors.length < 6) errors.push(m.text().slice(0, 900)); });
  await startGame(page, { url: GAME_URL, storage: { 'yr-graphics-2': JSON.stringify({ mode: v.level || 'high', auto: null, autoResolution: false }) } });
  await page.waitForFunction(() => game.warmup.done, { timeout: 120000 });
  const shot = async name => { await page.screenshot({ path: `${out}/${name}.png` }); console.log(name, JSON.stringify(await page.evaluate(() => { const T = game.effects.tracksBuf, c = game.vehicles.current;
    return { cover: game.atmosphere.snowCover, tracks: T ? [T.total, Math.round(T.length)] : null, kmh: Math.round(c.vel.length() * 3.6), surf: c.surface, at: [Math.round(c.pos.x), Math.round(c.pos.z)] }; }))); };
  const sky = (minutes, set, settle = true) => page.evaluate(([m, set, settle]) => { const a = game.atmosphere; a.speed = 0; a.set({ cycle: true, ...set }, false); a.jump(m * 60); if (settle) a.settle(); }, [minutes, set, settle]);
  // legs: [seconds, keys held]; the throttle lets go above cap km/h
  await page.evaluate(() => { game.held = []; game.cap = 60; const tick = () => { requestAnimationFrame(tick); if (!game.held) return; const c = game.vehicles.current, fast = c.vel.length() * 3.6 > game.cap;
    game.keys.clear(); for (const k of game.held) if (k !== 'KeyW' || !fast) game.keys.add(k); }; tick(); });
  const drive = async (legs, cap = 60) => { for (const [s, ...codes] of legs) { await page.evaluate((c, cap) => { game.held = c; game.cap = cap; }, codes, cap); await wait(s * 1000); } };
  const still = () => page.evaluate(() => { game.held = []; const c = game.vehicles.current; c.vel.set(0, 0, 0); });
  // look from (dx, dy, dz) beside the vehicle at it, or null for the game's own camera
  const eye = at => page.evaluate(at => { const r = game.renderer; r._draw ||= r.render; if (!at) { r.render = r._draw; return; }
    r.render = function (s, c) { if (c === game.camera) { const p = game.vehicles.current.pos; c.position.set(p.x + at[0], p.y + at[1], p.z + at[2]); c.up.set(0, 1, 0); c.lookAt(p.x + (at[3] || 0), p.y, p.z + (at[4] || 0)); c.updateMatrixWorld(); } return r._draw.call(this, s, c); }; }, at);
  const place = async (p, kind = 'car') => { await holdCar(page, { ...p, kind }); await wait(700); };
  const LOOPS = [[1.6, 'KeyW'], [3.6, 'KeyW', 'KeyA'], [0.7, 'KeyW'], [3.6, 'KeyW', 'KeyD'], [1, 'KeyW'], [1.5, 'KeyW', 'KeyA'], [.5]];
  if (v.bench) {
    await sky(15, { season: 'winter', weather: 'snow' });
    for (const level of v.bench.split(',')) {
      await page.evaluate(l => game.graphics.set(l), level); await place(FARM); await wait(1500);
      report[level] = await page.evaluate(async () => {
        const g = game, e = g.effects, K = e.tracksBuf, c = g.vehicles.current, gl = g.renderer.getContext(), px = new Uint8Array(4), dts = [];
        if (K) {                                              // every quad in use: rows of tracks over the land ahead and around
          const M = K.constructor.trail(), x = c.pos.x, z = c.pos.z;
          for (let i = 0; K.total < K.max; i++) { const a = i * .02, r = 5 + i * .012, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r;
            K.lay(M, X, g.world.heightAt(X, Z) + .03, Z, 0, 0, .3, .5, .6, .76, 0, 0, 0, 9); }
        }
        g.held = null; g.keys.clear(); g.keys.add('KeyW'); let n = 0;
        await new Promise(done => { let last = 0; const tick = () => { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const now = performance.now(); if (last && n > 60) dts.push(now - last); last = now;
          n % 240 < 120 ? g.keys.add('KeyA') : g.keys.delete('KeyA'); if (++n < 900) requestAnimationFrame(tick); else done(); }; requestAnimationFrame(tick); });
        g.keys.clear(); dts.sort((a, b) => a - b); const p = q => +dts[Math.floor(dts.length * q)].toFixed(2);
        return { median: p(.5), p95: p(.95), mean: +(dts.reduce((a, b) => a + b) / dts.length).toFixed(2), tracks: K ? Math.min(K.total, K.max) : null, tris: g.renderer.info.render.triangles };
      });
      console.log(level, JSON.stringify(report[level]));
    }
  } else {
    if (wants('settings')) {
      await place({ x: -542, z: 440, yaw: 1.8 }); await sky(15, { season: 'summer', weather: 'clear' });
      await page.click('#menu-button'); await wait(300);
      await page.evaluate(() => [...document.querySelectorAll('#menu-panel button')].find(b => /settings/i.test(b.textContent)).click()); await wait(500);
      const centre = () => page.evaluate(() => document.getElementById('atmo-season').scrollIntoView({ block: 'center' }));
      const on = () => page.evaluate(() => ['atmo-weather', 'atmo-season'].map(id => document.querySelector(`#${id} [aria-pressed=true]`)?.textContent).join(' + '));
      await centre(); await shot('settings-1-before'); report.before = await on();
      await page.click('#atmo-season [data-season=winter]'); await wait(150); await shot('settings-2-clicked'); report.clicked = await on();
      await wait(5000); await shot('settings-3-after-5s');
      await page.click('#atmo-weather [data-weather=clear]'); await wait(1500); await shot('settings-4-always-clear'); report.clear = await on();
      await page.click('#atmo-season [data-season=summer]'); await wait(300); report.left = await on(); console.log(JSON.stringify(report));
      await page.keyboard.press('Escape'); await wait(400);
    }
    await sky(15, { season: 'winter', weather: 'snow' });
    if (wants('loops')) { await place(FARM); await drive(LOOPS); await shot('field-chase'); await eye([-15, 48, 14, -14, 0]); await wait(300); await shot('field-above'); await eye([-3, 1.6, -4]); await wait(300); await shot('field-close'); await eye(null); }
    if (wants('road')) { await place(ROAD); await drive([[4, 'KeyW']], 300); await shot('road-speed'); await still(); await eye([6, 5, 6]); await wait(400); await shot('road-close'); await eye(null); }
    if (wants('slide')) { await place(FARM); await drive([[2.2, 'KeyW'], [1.3, 'KeyW', 'KeyA', 'Space']], 110); await shot('slide'); await still(); await eye([12, 14, 12]); await wait(300); await shot('slide-above'); await eye(null); }
    if (wants('bike')) { await place(FARM, 'bike'); await drive([[3, 'KeyW'], [1.6, 'KeyW', 'KeyA'], [1.5, 'KeyW']]); await shot('bike'); await still(); await eye([3, 3, 4]); await wait(300); await shot('bike-close'); await eye(null); }
    if (wants('tank')) { await place(FARM); await page.evaluate(() => game.vehicles.choose('car', 'tank')); await wait(500); await drive([[4, 'KeyW'], [2, 'KeyW', 'KeyA']]); await shot('tank'); await page.evaluate(() => game.vehicles.choose('car', 'race')); }
    if (wants('trail')) { await place(TRAIL); await drive([[1.8, 'KeyW']], 25); await still(); await shot('dirt-trail'); await eye([5, 5, 5]); await wait(300); await shot('dirt-trail-close'); await eye(null); }
    if (wants('slope')) { await place(HILL); await drive([[2.5, 'KeyW'], [1.2, 'KeyW', 'KeyD'], [1.2, 'KeyW']]); await still(); await shot('slope'); await eye([-22, 14, 10]); await wait(300); await shot('slope-side'); await eye(null); }
    if (wants('night')) { await sky(40, { season: 'winter', weather: 'clear' }); await place(FARM); await drive([[2.5, 'KeyW'], [5.5, 'KeyW', 'KeyA'], [.6]]); await still(); await wait(500); await shot('night-headlights'); }
    if (wants('melt')) { await sky(15, { season: 'winter', weather: 'snow' }); await place(FARM); await drive(LOOPS); await still();
      await sky(15, { season: 'summer', weather: 'clear' }, false); await page.waitForFunction(() => game.atmosphere.snowCover < .55, { timeout: 120000 }); await drive([[2, 'KeyW'], [.3]]); await shot('half-melted'); await eye([12, 20, 12]); await wait(300); await shot('half-melted-above'); await eye(null); }
    if (wants('summer')) { await sky(15, { season: 'summer', weather: 'clear' }); await place(FARM); await drive([[3, 'KeyW'], [2, 'KeyW', 'KeyA', 'Space']]); await shot('summer'); }
  }
} catch (e) { errors.push(String(e.stack || e)); }
finally { clearTimeout(stop); await writeFile(`${out}/report${v.bench ? '-bench' : ''}.json`, JSON.stringify({ report, errors }, null, 1)); await browser.close().catch(() => {}); }
if (errors.length) { console.log('ERRORS', errors.slice(0, 5).join('\n')); process.exitCode = 1; }
