// Pictures of roads, signs and buildings at driving distance, and how much distant roads flicker from the air.
// Serve game/ at YR_URL, then through the heavy gate:
//   node tools/scenery_shots.mjs --out <dir> [--only town-noon,farm] [--level high] [--roads]
// --roads: no pictures; from 400 m and 1000 m counts road pixels that flicker as the plane glides on.
import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { GAME_URL, startGame, holdCar, watchErrors } from './lib/startgame.mjs';
const { values: v } = parseArgs({ options: { out: { type: 'string' }, only: { type: 'string' }, level: { type: 'string' }, roads: { type: 'boolean' } } });
const out = v.out || '/tmp/yr-scenery', only = v.only?.split(',');
await mkdir(out, { recursive: true });
const PLACES = {
  town: { x: 19451, z: -11032, yaw: -1.573 }, sheridan: { x: 3794, z: 1288, yaw: -1.834 }, willamina: { x: -3306, z: 3499, yaw: 2.008 },
  farm: { x: 14400, z: 2698, yaw: 2.4 }, highway18: { x: 7199, z: 1331, yaw: 1.81 }, junction: { x: 19410, z: -11270, yaw: -1.56 },
  homes: { x: 3613, z: 1091, yaw: 1.65 }, gravel: { x: 13401, z: 2215, yaw: 1.67 }, campus: { x: -542, z: 440, yaw: 1.8 },
  trail: { x: -670, z: -802, yaw: 0.72 }, bridge: { x: 20325, z: -10553, yaw: -2.59 }, crossing: { x: 19366.4, z: -11269.9, yaw: -1.56 },
  // look: the camera itself, [x, height over the ground there, z, towards x, height, z]; the car waits near it
  corner: { x: 19410, z: -11270, yaw: -1.56, look: [19385, 2.2, -11268, 19360, 2.6, -11276] },
  shops: { x: 19451, z: -11032, yaw: -1.573, look: [19415, 2.5, -11036, 19385, 3.5, -11016] },
  porches: { x: 3613, z: 1091, yaw: 1.65, look: [3655, 3, 1092, 3690, 2.5, 1072] },
  air400: { x: 14400, z: 2698, yaw: 2.4, air: 400 }, air1000: { x: 14400, z: 2698, yaw: 2.4, air: 1000 }, townair400: { x: 20400, z: -10300, yaw: -2.2, air: 400 },
};
const LOOKS = { noon: [15, 'clear', 'summer'], night: [40, 'clear', 'summer'], snow: [15, 'snow', 'winter'], autumn: [15, 'clear', 'autumn'], rain: [15, 'rain', 'summer'] };
const SHOTS = [...Object.keys(PLACES).map(p => `${p}-noon`), 'town-night', 'town-snow', 'campus-night', 'junction-night', 'highway18-snow', 'junction-rain', 'homes-autumn'];
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 300000,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const stop = setTimeout(() => { console.log('TIME LIMIT'); browser.close(); }, 6 * 60000);
const errors = [], report = {}, wait = ms => new Promise(r => setTimeout(r, ms));
try {
  const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 800 });
  watchErrors(page, 'scenery', errors);
  await startGame(page, { url: GAME_URL, storage: { 'yr-graphics-2': JSON.stringify({ mode: v.level || 'high', auto: null, autoResolution: false }) } });
  await page.waitForFunction(() => game.warmup.done, { timeout: 120000 });
  await page.evaluate(() => { game.atmosphere.speed = 0; });
  let at = null, look = null;
  const go = async place => {
    const p = PLACES[place]; if (at === place) return; at = place;
    await page.evaluate(() => { if (game.vehicles.current.kind !== 'car') game.vehicles.switchTo('car'); });
    await holdCar(page, p);
    if (p.air) await page.evaluate(p => { const g = game; g.vehicles.choose('jet', 'prop'); const j = g.vehicles.current, y = g.world.terrainAt(p.x, p.z) + p.air; g.setCam(0);
      j.placeInAir(p.x, y, p.z, p.yaw, 70); const q = j.quat.clone(); q.multiply(q.clone().set(Math.sin(.12), 0, 0, Math.cos(.12)));
      const hold = () => { if (g.vehicles.current !== j) return; j.pos.set(p.x + Math.sin(p.yaw) * (g.airStep || 0), y, p.z + Math.cos(p.yaw) * (g.airStep || 0)); j.quat.copy(q); j.vel.set(0, 0, 20).applyQuaternion(q); j.ang.set(0, 0, 0); j.savePrev(); requestAnimationFrame(hold); }; hold(); }, p);
    await wait(500); await page.waitForFunction(() => game.world.pendingTiles() === 0, { timeout: 60000 }); await wait(1200);
  };
  const dress = async name => { if (look === name) return; look = name;
    await page.evaluate(([m, weather, season]) => { const a = game.atmosphere; a.set({ cycle: true, weather, season }, false); a.jump(m * 60); a.settle?.(); game.clouds.settle(); }, LOOKS[name]); await wait(700); };
  if (v.roads) for (const place of ['air400', 'air1000', 'townair400']) {
    await go(place); await dress('noon');
    report[place] = await page.evaluate(async () => {
      // roads flat magenta, houses, trees and the plane out of the way
      const g = game, T = g.scene, roads = []; let material;
      T.traverse(o => { if (o.isLOD) for (const l of o.levels) if (l.object.isMesh) material ??= l.object.material; });
      T.traverse(o => { if (o.isMesh && o.material === material && o.material) roads.push(o); });
      const gl = g.renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const keep = { e: material.emissive.clone(), i: material.emissiveIntensity };
      material.emissive.setRGB(40, 0, 40);
      const shot = () => new Promise(r => requestAnimationFrame(() => { const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); const a = new Uint8Array(w * h); for (let k = 0; k < a.length; k++) a[k] = px[k * 4] > 190 && px[k * 4 + 1] < 120 && px[k * 4 + 2] > 190 ? 1 : 0; r(a); }));
      const count = a => a.reduce((s, b) => s + b, 0), two = async () => { await shot(); return shot(); };
      // a pixel that is road, then ground, then road (or the other way) while the plane glides on: flicker
      const off = [], hide = o => { if (o && o.visible) { o.visible = false; off.push(o); } };
      hide(g.vehicles.current.mesh);
      const update = g.world.updateLOD; g.world.updateLOD = (...q) => { update(...q);
        for (const t of g.world.views.values()) for (const l of [...t.treeLods, ...t.buildingLods]) l.near.visible = l.far.visible = false; };
      const frames = []; await two();
      for (let k = 0; k < 24; k++) { g.airStep = k * 0.05; await shot(); frames.push(await shot()); }
      let flicker = 0, drawn = 0;
      for (let f = 1; f < frames.length - 1; f++) for (let k = 0; k < frames[f].length; k++) {
        if (frames[f][k]) drawn++;
        if (frames[f][k] !== frames[f - 1][k] && frames[f][k] !== frames[f + 1][k]) flicker++;
      }
      g.world.updateLOD = update; off.forEach(o => { o.visible = true; }); material.emissive.copy(keep.e); g.airStep = 0;
      return { drawn: Math.round(drawn / 22), flickerPerFrame: +(flicker / 22).toFixed(1), perMille: +(1000 * flicker / drawn).toFixed(2), meshes: roads.length };
    });
    console.log(place, JSON.stringify(report[place]));
  } else for (const shot of SHOTS) {
    const [place, name] = shot.split('-');
    if (only && !only.includes(shot) && !only.includes(place) && !only.includes(name)) continue;
    await go(place); await dress(name);
    const { look } = PLACES[place];
    await page.evaluate(q => { const g = game; g.eye?.(); if (!q) return;       // our own view, put in just before each frame is drawn
      const draw = g.renderer.render, y = (x, z, h) => g.world.terrainAt(x, z) + h;
      g.renderer.render = function (scene, camera) { if (camera === g.camera) { camera.position.set(q[0], y(q[0], q[2], q[1]), q[2]); camera.lookAt(q[3], y(q[3], q[5], q[4]), q[5]); camera.updateMatrixWorld(); } return draw.call(this, scene, camera); };
      g.eye = () => { g.renderer.render = draw; g.eye = null; }; }, look); if (look) await wait(300);
    await page.screenshot({ path: `${out}/${shot}.png` });
    report[shot] = await page.evaluate(() => ({ tris: game.renderer.info.render.triangles, calls: game.renderer.info.render.calls }));
    console.log(shot, JSON.stringify(report[shot]));
  }
} catch (e) { errors.push(String(e.stack || e)); }
finally { clearTimeout(stop); await writeFile(`${out}/report.json`, JSON.stringify({ report, errors }, null, 1)); await browser.close().catch(() => {}); }
if (errors.length) { console.log('ERRORS', errors.slice(0, 5).join('\n')); process.exitCode = 1; }
