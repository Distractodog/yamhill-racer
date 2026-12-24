// Pictures of the town buildings from fixed cameras, for comparing looks. Serve game/ at YR_URL, through the heavy gate:
//   node tools/town_looks_shots.mjs --out <dir> [--look now,a,b] [--only main,farm]
//   --flicker   instead of pictures: `fight` = pixels that change when only the depth rounding does (faces lying in each
//               other), `jumps` = pixels that jump and jump back while the camera creeps 1 cm at a time
import { mkdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { GAME_URL, startGame, holdCar, watchErrors } from './lib/startgame.mjs';
const { values: v } = parseArgs({ options: { out: { type: 'string' }, look: { type: 'string', default: 'now,a,b' }, only: { type: 'string' }, level: { type: 'string', default: 'high' }, extra: { type: 'string' }, flicker: { type: 'boolean', default: false } } });
const out = v.out || '/tmp/yr-town-looks', only = v.only?.split(',');
await mkdir(out, { recursive: true });
// eye: x, height over the ground there, z, then the point looked at the same way; t: minute of the day cycle
const VIEWS = {
  main: { eye: [19424, 3, -11037, 19392, 4.5, -11016] },
  sheridan: { eye: [3492, 3, 1573, 3530, 3.5, 1556] },
  homes: { eye: [19383, 3, -11588, 19440, 4, -11591] },
  farm: { eye: [9898, 4.5, -822, 9935, 4, -797] },
  flight: { eye: [19590, 60, -11130, 19420, 0, -11010] },
  night: { eye: [19440, 3, -11034, 19392, 4.5, -11022], t: 40 },
  snow: { eye: [19383, 7, -11588, 19440, 4, -11591], sky: { season: 'winter', weather: 'snow' } },
  snowmain: { eye: [19424, 7, -11037, 19392, 4.5, -11016], sky: { season: 'winter', weather: 'snow' } },
  snowfarm: { eye: [9898, 7, -822, 9935, 4, -797], sky: { season: 'winter', weather: 'snow' } },
  rain: { eye: [19424, 3, -11037, 19392, 4.5, -11016], sky: { weather: 'rain' } },
  sunset: { eye: [19383, 3, -11588, 19440, 4, -11591], t: 27 },
  sunsetmain: { eye: [19424, 3, -11037, 19392, 4.5, -11016], t: 27 },
  nighthomes: { eye: [19383, 3, -11588, 19440, 4, -11591], t: 40 },
  side: { eye: [19560, 3, -11150, 19535, 4, -11168] },
  // stand: a vehicle let down on the roof at x, z, and the largest gap between its wheels and the faces drawn there
  car: { eye: [19366, 8, -11554, 19341, 4, -11567], stand: ['car', 19338.7, -11567.1, 1.575] },
  carbarn: { eye: [9916, 7, -775, 9937, 7, -796], stand: ['car', 9936.5, -793, .88] },
  heli: { eye: [9916, 7, -775, 9933, 7, -797], stand: ['jet', 9930.8, -798.4, .88] },
  low: { eye: [19640, 28, -11160, 19420, 4, -11010] },
  ...(v.extra ? JSON.parse(v.extra) : {}),
};
const errors = [], wait = ms => new Promise(r => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 300000,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const stop = setTimeout(() => { console.log('TIME LIMIT'); browser.close(); }, 8 * 60000);
try {
  for (const look of v.look.split(',')) {
    const page = await browser.newPage(); await page.setViewport({ width: 1600, height: 900 }); await page.bringToFront();
    watchErrors(page, look, errors);
    const url = new URL(GAME_URL); url.searchParams.set('nostats', ''); if (look !== 'now') url.searchParams.set('town', look);
    await startGame(page, { url: url.href, storage: { 'yr-graphics-2': JSON.stringify({ mode: v.level, auto: null, autoResolution: false }) } });
    await page.waitForFunction(() => game.warmup.done, { timeout: 120000 });
    await page.addStyleTag({ content: 'body > *:not(canvas) { visibility: hidden !important } canvas { visibility: visible } #hud, #minimap, #map { display: none !important }' });
    await page.evaluate(() => {
      const g = game; g.atmosphere.speed = 0;
      const draw = g.renderer.render, y = (x, z, h) => g.world.terrainAt(x, z) + h;
      g.renderer.render = function (scene, camera) { const q = g.eyeAt; if (q && camera === g.camera) { g.vehicles.current.mesh.visible = !!g.standing; camera.position.set(q[0], y(q[0], q[2], q[1]), q[2]); camera.lookAt(q[3], y(q[3], q[5], q[4]), q[5]); camera.updateMatrixWorld(); } return draw.call(this, scene, camera); };
    });
    for (const [name, { eye, t = 15, sky = {}, stand }] of Object.entries(VIEWS)) {
      if (only && !only.includes(name)) continue;
      await page.evaluate(() => { game.eyeAt = null; });
      await holdCar(page, { x: eye[0], z: eye[2], yaw: Math.atan2(eye[3] - eye[0], eye[5] - eye[2]) });
      await page.evaluate((q, m, sky) => { game.eyeAt = q; const a = game.atmosphere; a.set({ cycle: true, weather: 'clear', season: 'summer', ...sky }, false); a.jump(m * 60); a.settle?.(); game.clouds.settle(); }, eye, t, sky);
      await page.evaluate(() => { game.standing = false; });
      await wait(500); await page.waitForFunction(() => game.world.pendingTiles() === 0, { timeout: 60000 }); await wait(600);
      if (stand) {
        await page.evaluate(([kind, x, z, yaw]) => {
          if (kind === 'jet') game.vehicles.setType('jet', 'heli'); game.vehicles.switchTo(kind);
          const c = game.vehicles.current, roof = c.world.roofUnder(x, z, 1e5); c.pos.set(x, roof + 3, z); c.vel.set(0, 0, 0); c.reset(x, z, yaw); c.pos.y = roof + (kind === 'jet' ? 3 : 1.2);
          if (kind === 'jet') { c.toAir(); c.rotor = 1; c.throttle = 1; } c.safe = []; c._lastLoaded = null; c.savePrev(); game.standing = true; if (kind === 'jet') game.keys.add('KeyS');
        }, stand);
        await wait(5000);
        console.log(name, look, JSON.stringify(await page.evaluate(async () => {
          const { Raycaster, Vector3 } = await import(new URL('vendor/three/three.module.js', location.href)), g = game, c = g.vehicles.current, ray = new Raycaster(); c.mesh.visible = false; game.keys.clear();
          const homes = []; g.scene.traverse(o => { if (o.isMesh && o.geometry.getAttribute('nightStart') && o.visible) homes.push(o); });
          const drawn = (x, z) => { ray.set(new Vector3(x, c.pos.y + 40, z), new Vector3(0, -1, 0)); return ray.intersectObjects(homes, false)[0]?.point.y ?? NaN; };
          const wheels = c.wheels.filter(w => w.contact).map(w => w.contactPoint), solid = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([i, j]) => c.world.roofUnder(c.pos.x + i, c.pos.z + j, 1e5) - drawn(c.pos.x + i, c.pos.z + j)); c.mesh.visible = true;
          return { mode: c.mode, onRoof: c.world.onRoof(), kmh: Math.round(c.vel.length() * 3.6), wheels: wheels.map(w => +(w.y - drawn(w.x, w.z)).toFixed(2)), solid: solid.map(v => +v.toFixed(2)) };
        })));
      }
      if (v.flicker) {
        console.log(name, look, JSON.stringify(await page.evaluate(() => {
          const g = game, R = g.renderer, gl = R.getContext(), cam = g.camera, w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, q = g.eyeAt; g.eyeAt = null;
          const home = cam.position.clone(), side = home.clone().set(1, 0, 0).applyQuaternion(cam.quaternion), near = cam.near;
          const take = (step, nearer = 1) => { cam.position.copy(home).addScaledVector(side, step * .01); cam.near = near * nearer; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); R.setRenderTarget(null); R.render(g.scene, cam); const p = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, p); return p; };
          const light = (p, i) => p[i] * .3 + p[i + 1] * .59 + p[i + 2] * .11;
          let fight = 0, jumps = 0; const spots = {}; const A = take(0), B = take(0, 1.0013), S = [-2, -1, 0, 1, 2].map(k => take(k));
          for (let i = 0; i < A.length; i += 4) {
            if (Math.abs(light(A, i) - light(B, i)) > 12) { fight++; const n = i / 4, key = Math.floor(n % w / 40) * 40 + ',' + (h - 40 - Math.floor(Math.floor(n / w) / 40) * 40); spots[key] = (spots[key] || 0) + 1; }
            for (let k = 1; k < 4; k++) { const a = light(S[k - 1], i), b = light(S[k], i), c = light(S[k + 1], i); if (Math.min(Math.abs(b - a), Math.abs(b - c)) > 25 && Math.sign(b - a) === Math.sign(b - c)) { jumps++; break; } }
          }
          cam.near = near; cam.updateProjectionMatrix(); g.eyeAt = q; let lit = 0; for (let i = 0; i < A.length; i += 40) lit += light(A, i); return { fight, where: Object.entries(spots).sort((a, b) => b[1] - a[1]).slice(0, 5).join(' '), jumps, of: w * h, mean: Math.round(lit / (A.length / 40)) };
        })));
        continue;
      }
      await wait(stand ? 200 : 0); await page.screenshot({ path: `${out}/${name}-${look}.jpg`, type: 'jpeg', quality: 90 });
      if (stand) await page.evaluate(() => { game.standing = false; game.vehicles.switchTo('car'); });
      console.log(name, look, await page.evaluate(() => game.renderer.info.render.triangles));
    }
    await page.close();
  }
} catch (e) { errors.push(String(e.stack || e)); }
finally { clearTimeout(stop); await browser.close().catch(() => {}); }
if (errors.length) { console.log('ERRORS', errors.slice(0, 5).join('\n')); process.exitCode = 1; }
