// Pictures of the campus from fixed cameras. Serve game/ at YR_URL, then through the heavy gate:
//   node tools/campus_look_shots.mjs --out <dir> [--views front,entrance,...] [--level high]
import { mkdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { GAME_URL, startGame, holdCar, watchErrors } from './lib/startgame.mjs';
const { values: v } = parseArgs({ options: { out: { type: 'string', default: '/tmp/yr-campus-look' }, views: { type: 'string' }, level: { type: 'string', default: 'high' }, limit: { type: 'string', default: '100' } } });
await mkdir(v.out, { recursive: true });
const DAY = { m: 13, season: 'summer', weather: 'clear' }, DUSK = { m: 25.6, season: 'summer', weather: 'clear' };
const NIGHT = { m: 38, season: 'summer', weather: 'clear' }, SNOW = { m: 13, season: 'winter', weather: 'snow' };
// eye / look: [metres east along the front, metres out from the doors, metres above the entrance floor], or world: [x, z, metres above the ground]
const VIEWS = {
  front: { eye: [27, 56, 1.5], look: [1, 0, 7.5], fov: 52, sky: DAY },
  entrance: { eye: [2.2, 18.5, 1.0], look: [-0.3, 0, 3.9], fov: 62, sky: DAY },
  drive: { eyeW: [-479, 150, 2.2], lookW: [-486, 230, 2.4], fov: 60, sky: DAY },
  gym: { eyeW: [-508, 224, 2.2], lookW: [-516.5, 200, 4.4], fov: 60, sky: DAY },
  larsonup: { eyeW: [-468, 404, 2.6], lookW: [-463.5, 432, 2.4], fov: 56, sky: DAY },
  larsonvalley: { eyeW: [-492, 478, 7], lookW: [-462, 440, 5.5], fov: 48, sky: DAY },
  sunset: { eye: [27, 56, 1.5], look: [1, 0, 7.5], fov: 52, sky: DUSK },
  night: { eye: [13, 30, 1.2], look: [0, 0, 7.4], fov: 60, sky: NIGHT },
  snow: { eye: [27, 56, 1.5], look: [1, 0, 7.5], fov: 52, sky: SNOW },
  planting: { eye: [12, 21, 2.6], look: [7, 5, 0.2], fov: 60, sky: DAY },
  hedge: { eye: [30, 9, 2.4], look: [36, -5, 1], fov: 60, sky: DAY },
  stairs: { eyeW: [-484, 420, 2.4], lookW: [-476, 407, 2.6], fov: 60, sky: DAY },
  larsonabove: { eyeW: [-486, 402, 16], lookW: [-464, 428, 0], fov: 55, sky: DAY },
  banksteps: { eyeW: [-487, 424, 2.2], lookW: [-477, 411, 0.6], fov: 50, sky: DAY },
  bankstepsclose: { eyeW: [-478.5, 417, 1.7], lookW: [-473, 407.5, 0.4], fov: 60, sky: DAY },
  stepsdusk: { eyeW: [-487, 424, 2.2], lookW: [-477, 411, 0.6], fov: 50, sky: DUSK },
  stepssnow: { eyeW: [-487, 424, 2.2], lookW: [-477, 411, 0.6], fov: 50, sky: SNOW },
  upperdrive: { eyeW: [-455, 397, 3], lookW: [-520, 412, 0], fov: 60, sky: DAY },
  lowerdrive: { eyeW: [-450, 416, 3], lookW: [-520, 432, 0], fov: 60, sky: DAY },
  upperwest: { eyeW: [-556, 421, 3], lookW: [-500, 405, 0], fov: 60, sky: DAY },
  lowerwest: { eyeW: [-548, 442, 3], lookW: [-490, 420, 0], fov: 60, sky: DAY },
  bank: { eyeW: [-500, 452, 9], lookW: [-507, 414, 0], fov: 65, sky: DAY },
  bankdusk: { eyeW: [-500, 452, 9], lookW: [-507, 414, 0], fov: 65, sky: DUSK },
  banksnow: { eyeW: [-500, 452, 9], lookW: [-507, 414, 0], fov: 65, sky: SNOW },
  walkend: { eyeW: [-478, 400, 7], lookW: [-484, 392, 0], fov: 60, sky: DAY },
  larsonpath: { eyeW: [-478, 413, 4], lookW: [-467, 420, 0], fov: 60, sky: DAY },
  driveedge: { eyeW: [-530, 424, 3], lookW: [-515, 411.5, 0], fov: 50, sky: DAY },
  westedge: { eyeW: [-545, 420, 4], lookW: [-556, 418, 0], fov: 70, sky: DAY },
  far: { eye: [70, 290, 25], look: [0, 0, 8], fov: 20, sky: DAY },
  above: { eye: [34, 74, 34], look: [0, 6, 2], fov: 50, sky: DAY },
};
const names = v.views ? v.views.split(',') : Object.keys(VIEWS).slice(0, 9);
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: true, protocolTimeout: 180000,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', process.platform === 'win32' ? '--use-angle=d3d11' : '--use-angle=metal'] });
const stop = setTimeout(() => { console.log('TIME LIMIT'); browser.close(); }, +v.limit * 1000);
const errors = [], began = Date.now(), clock = () => ((Date.now() - began) / 1000).toFixed(0) + 's';
try {
  {
    const context = await browser.createBrowserContext(), page = await context.newPage(); await page.setViewport({ width: 1280, height: 760, deviceScaleFactor: 1 });
    watchErrors(page, 'campus', errors);
    page.on('console', m => { if (/GL_INVALID|WebGLProgram/.test(m.text())) errors.push(m.text().slice(0, 300)); });
    await startGame(page, { url: GAME_URL, storage: { 'yr-graphics-2': JSON.stringify({ mode: v.level, auto: null, autoResolution: false }) } });
    await holdCar(page, { x: -505, z: 404, yaw: 1.8 });
    await page.waitForFunction(() => game.world.pendingTiles() === 0, { timeout: 60000 });
    await page.addStyleTag({ content: 'body * { visibility: hidden !important } #game, #c, body > canvas { visibility: visible !important }' });
    await page.evaluate(() => {
      const r = game.renderer, draw = r.render, V = { eye: null };
      window.campusEye = V;
      r.render = function (s, c) {
        if (c === game.camera && V.eye) { c.position.set(...V.eye); c.up.set(0, 1, 0); c.lookAt(...V.look); c.fov = V.fov; c.updateProjectionMatrix(); c.updateMatrixWorld(); }
        return draw.call(this, s, c);
      };
    });
    await page.evaluate(() => { game.scene.getObjectByName('race-markers')?.removeFromParent(); });      // the race start ring is not campus
    console.log(clock(), 'ready'); let sky = null;
    for (const name of names) {
      const view = VIEWS[name];
      if (sky !== view.sky) { sky = view.sky; await page.evaluate(({ m, season, weather }) => { const a = game.atmosphere; a.speed = 0; a.set({ cycle: true, season, weather }, false); a.jump(m * 60); a.settle(); }, sky); }
      // park the car out of the picture but close enough that the near models, shadows and trees are the ones a driver sees
      const car = view.eyeW ? [view.eyeW[0], view.eyeW[1]] : null;
      await page.evaluate(async (view, car) => {
        const { ENTRANCE, CAMPUS } = await import('./src/campus.js'), { at, N, U } = ENTRANCE, floor = CAMPUS[0].floor;
        const W = p => [at[0] + U[0] * p[0] + N[0] * p[1], floor + p[2], at[1] + U[1] * p[0] + N[1] * p[1]];
        const G = p => [p[0], game.world.heightAt(p[0], p[1]) + p[2], p[1]];
        const eye = view.eye ? W(view.eye) : G(view.eyeW), look = view.look ? W(view.look) : G(view.lookW);
        campusEye.eye = eye; campusEye.look = look; campusEye.fov = view.fov;
        const c = game.vehicles.current, d = Math.hypot(look[0] - eye[0], look[2] - eye[2]);
        const x = eye[0] - (look[0] - eye[0]) / d * 9, z = eye[2] - (look[2] - eye[2]) / d * 9;
        c.reset(Math.abs(d) > 200 ? x : x, z, 0); c.vel.set(0, 0, 0); game.keys.clear(); game.keys.add('Space');
      }, view, car);
      await new Promise(r => setTimeout(r, 1100));
      await page.screenshot({ path: `${v.out}/${name}.png` });
      console.log(clock(), name, await page.evaluate(() => game.renderer.info.render.triangles));
    }
    await context.close();
  }
} catch (e) { errors.push(String(e.stack || e)); }
finally { clearTimeout(stop); await browser.close().catch(() => {}); }
console.log(errors.length ? 'ERRORS ' + errors.slice(0, 5).join('\n') : 'no page errors');
