// Pictures of one vehicle type's fitted parts (inside view, lamps, glass, dirt) in the real game, without the HUD:
//   YR_URL=http://127.0.0.1:<port>/ ~/argus-runs/.heavy/heavy node tools/vehicle_parts_shots.mjs --out <dir> [--type sports] [--only inside,night] [--bench]
// The car is parked on a McMinnville road with physics held; speed, steering and pedals are set for each picture.
// --bench: cost of the mirror (one drawing, and the frame with it on / off) and of the parts, High, inside view.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { startGame, watchErrors } from './lib/startgame.mjs';

const { values } = parseArgs({ options: { out: { type: 'string' }, type: { type: 'string', default: 'sports' }, only: { type: 'string' }, bench: { type: 'boolean' }, size: { type: 'string', default: '1440x900' }, level: { type: 'string', default: 'high' } } });
const out = values.out || '/tmp/yr-vehicle-parts', only = values.only?.split(','), [W, H] = values.size.split('x').map(Number);
const SPOT = { x: 19451, z: -11032, yaw: -1.573 };
// view: name of a camera below, or 'inside'; kmh, steer (+ = right), keys; soil: dust / mud / snow 0..1
const SHOTS = [
  { name: 'front', view: 'front', kmh: 60 }, { name: 'rear-braking', view: 'rear', kmh: 12, keys: ['KeyS'] },
  { name: 'reversing', view: 'rear', kmh: -12, keys: ['KeyS'] }, { name: 'signal-front', view: 'front', kmh: 25, steer: .7, blink: true },
  { name: 'signal-rear', view: 'rear', kmh: 25, steer: -.7, blink: true }, { name: 'side-window', view: 'window' }, { name: 'above', view: 'above' },
  { name: 'dusty', view: 'front', soil: { dust: 1, mud: 0, snow: 0 } }, { name: 'muddy', view: 'front', soil: { dust: .2, mud: 1, snow: 0 } },
  { name: 'snowy', view: 'front', soil: { dust: 0, mud: 0, snow: 1 } }, { name: 'muddy-rear', view: 'rear', soil: { dust: .2, mud: 1, snow: 0 } },
  { name: 'inside', view: 'inside', kmh: 87 }, { name: 'inside-left', view: 'inside', kmh: 32, steer: -1 }, { name: 'inside-right', view: 'inside', kmh: 32, steer: 1 },
  { name: 'inside-look-left', view: 'inside', kmh: 60, look: .75 }, { name: 'inside-look-right', view: 'inside', kmh: 60, look: -.75 }, { name: 'inside-look-back', view: 'inside', look: 2.7 },
  { name: 'mirror', view: 'inside', kmh: 60, zoom: 22, look: -.52, up: .03 },
  { name: 'signal-side', view: 'window', kmh: 25, steer: .7, blink: true },
  { name: 'damaged', view: 'front', damage: true }, { name: 'damaged-inside', view: 'inside', damage: true }, { name: 'damaged-window', view: 'window', damage: true },
  { name: 'night-inside', view: 'inside', kmh: 87, night: true }, { name: 'night-rear-braking', view: 'rear', kmh: 12, keys: ['KeyS'], night: true },
  { name: 'night-reversing', view: 'rear', kmh: -12, keys: ['KeyS'], night: true }, { name: 'night-signal', view: 'front', kmh: 25, steer: .7, blink: true, night: true },
].filter(s => !only || only.includes(s.name));
await mkdir(out, { recursive: true });
const errors = [], report = {};
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
  args: [`--window-size=${W},${H}`, '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal', ...(values.bench ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])] });
const wait = ms => new Promise(r => setTimeout(r, ms));
const limit = setTimeout(() => { console.log('TIME LIMIT'); browser.process()?.kill('SIGKILL'); process.exit(1); }, Number(process.env.LIMIT || 240) * 1000);
try {
  const page = await browser.newPage(); await page.setViewport({ width: W, height: H }); page.setDefaultTimeout(100000);
  watchErrors(page, 'parts', errors);
  page.on('console', m => { if (m.type() === 'error' && !/favicon|cloudflareinsights/.test((m.location().url || '') + m.text())) { errors.push(m.text()); console.log('CONSOLE', m.text().slice(0, 600)); } });
  await startGame(page, { storage: { 'yr-graphics-2': JSON.stringify({ mode: values.level, auto: null, autoResolution: false }) }, spawn: SPOT, hold: { ...SPOT, kind: 'car' } });
  await page.waitForFunction(() => game.warmup.done);
  await page.evaluate((type, spot) => {
    const g = game; g.vehicles.choose('car', type); g.atmosphere.set?.({ cycle: false, weather: 'clear' }, false); g.atmosphere.setPreset('midday', false);
    const v = g.vehicles.current; v.reset(spot.x, spot.z, spot.yaw); g.keys.clear();
    const style = document.createElement('style'); style.textContent = 'body > *:not(canvas) { display: none !important; }'; document.head.append(style);
    window.shot = { view: 'front', kmh: 0, steer: 0, look: 0, up: 0, still: false };
    const step = v.step.bind(v), V = v.pos.constructor, f = new V();
    window.settle = () => { shot.still = false; };
    v.step = (dt, input) => { if (!shot.still) return step(dt, input); v.steer = shot.steer; f.set(0, 0, 1).applyQuaternion(v.quat); v.vel.copy(f).multiplyScalar(shot.kmh / 3.6); };
    const render = g.renderer.render.bind(g.renderer), sun = g.sun || g.scene.children.find(o => o.isDirectionalLight);
    g.renderer.render = (scene, camera) => {
      if (camera === g.camera && !g.renderer.getRenderTarget()) {
        const m = v.mesh, p = m.position.clone(), F = new V(0, 0, 1).applyQuaternion(m.quaternion), L = new V(1, 0, 0).applyQuaternion(m.quaternion);
        const light = sun ? sun.position.clone().sub(sun.target.position) : L, side = light.dot(L) >= 0 ? 1 : -1;
        const from = (a, b, h, at = 0, fov = 34) => { camera.position.copy(p).addScaledVector(F, a).addScaledVector(L, b * side).y += h; camera.up.set(0, 1, 0); camera.lookAt(p.clone().addScaledVector(F, at).add(new V(0, .15, 0))); if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); } };
        if (shot.view === 'front') from(6.2, 4.6, 1.5); else if (shot.view === 'rear') from(-6.4, 3.8, 1.6);
        else if (shot.view === 'window') from(.55, 3.1, .85, -.15, 30); else if (shot.view === 'above') from(3.2, 1.4, 3.2, .1, 34);
        else { if (shot.look) camera.rotateOnWorldAxis(new V(0, 1, 0).applyQuaternion(m.quaternion), shot.look); if (shot.up) camera.rotateX(shot.up); if (shot.zoom) { camera.fov = shot.zoom; camera.updateProjectionMatrix(); } }
        camera.updateMatrixWorld();
      }
      const lit = shot.blink && g.vehicleLights.lenses?.signals?.state; if (lit) lit.clock = 0;      // hold the lit phase for the picture
      render(scene, camera);
    };
  }, values.type, SPOT);
  await wait(1500);
  let night = false, damaged = false;
  for (const s of SHOTS) {
    if (!!s.night !== night) { night = !!s.night; await page.evaluate(n => game.atmosphere.setPreset(n ? 'night' : 'midday', false), night); await wait(900); }
    if (!!s.damage !== damaged) {
      damaged = !!s.damage;
      await page.evaluate(on => {
        const v = game.vehicles.current, V = v.pos.constructor; if (!on) return v.damage.repair();
        v.damage.sites.push({ point: new V(.7, .1, 2.0), normal: new V(-.35, 0, -.94).normalize(), depth: .42, speed: 30 }, { point: new V(.95, .2, .1), normal: new V(-1, 0, 0), depth: .3, speed: 20 }, { point: new V(0, .75, -.4), normal: new V(0, -1, 0), depth: .14, speed: 20 });
        v.damage.revision++;
      }, damaged);
    }
    await page.evaluate(s => {
      Object.assign(shot, { kmh: 0, steer: 0, look: 0, up: 0, zoom: 0, blink: false }, s, { still: true });
      game.setCam(s.view === 'inside' ? 2 : 0); game.keys.clear(); for (const k of s.keys || []) game.keys.add(k);
      game.cosmetics.setSoil?.('car', s.soil || { dust: 0, mud: 0, snow: 0 });
    }, s);
    await wait(s.blink ? 1100 : s.view === 'inside' ? 1900 : 550);
    if (s.blink) await page.waitForFunction(() => { let on = false; game.vehicles.current.mesh.traverse(o => { if (/^vehicle-signal-(left|right)/.test(o.name) && o.visible) on = true; }); return on; }, { timeout: 2500, polling: 'raf' }).catch(() => console.log(s.name, 'no signal lit'));
    await page.screenshot({ path: join(out, `${s.name}.png`) });
  }
  if (!only || only.includes('thumbnail')) {
    const url = await page.evaluate(async type => { const T = game.vehicleThumbs; for (let i = 0; i < 200 && !T.get('car', type); i++) await new Promise(r => setTimeout(r, 100)); return T.get('car', type)?.toDataURL(); }, values.type);
    if (url) await writeFile(join(out, 'thumbnail.png'), Buffer.from(url.split(',')[1], 'base64'));
  }
  report.programs = await page.evaluate(() => game.renderer.info.programs.length);
  if (values.bench) {
    // on and off alternate every 12 frames in one page, so other work on the computer hits both alike; the graphics card
    // is made to finish each frame (readPixels). The first 3 frames after a change don't count.
    report.bench = await page.evaluate(async () => {
      const g = game, gl = g.renderer.getContext(), px = new Uint8Array(4), median = a => [...a].sort((x, y) => x - y)[a.length >> 1], mean = a => a.reduce((s, x) => s + x, 0) / a.length;
      const finish = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px), M = g.mirrors, model = g.vehicles.current.mesh, I = () => model.userData.interior;
      const render = g.renderer.render, cost = { t: 0 }; g.renderer.render = (...a) => { finish(); const t = performance.now(); render(...a); finish(); cost.t += performance.now() - t; };
      const set = o => Object.assign(shot, { view: 'front', kmh: 0, steer: 0, zoom: 0, look: 0, up: 0, blink: false, still: true }, o);
      const ab = async (switchTo, blocks = 24) => {
        const on = [], off = [];
        for (let b = 0; b < blocks; b++) for (const now of b % 2 ? [true, false] : [false, true]) { switchTo(now); for (let i = 0; i < 12; i++) { cost.t = 0; await new Promise(requestAnimationFrame); if (i > 2) (now ? on : off).push(cost.t); } }
        switchTo(true); return { off: +median(off).toFixed(2), on: +median(on).toFixed(2), median: +(median(on) - median(off)).toFixed(2), mean: +(mean(on) - mean(off)).toFixed(2) };
      };
      const res = { level: g.graphics.level }; g.keys.clear(); set({ view: 'inside', kmh: 87 }); g.setCam(2); await new Promise(r => setTimeout(r, 2000));
      if (M && I()?.mirrorAt) {
        res.mirror = await ab(v => { M.enabled = v; });
        // the same page, frame by frame: those that draw a mirror picture against their neighbours that don't
        const pic = [], none = []; for (let i = 0; i < 900; i++) { const n = M.pictures; cost.t = 0; await new Promise(requestAnimationFrame); (M.pictures > n ? pic : none).push(cost.t); }
        res.mirror.frames = { withPicture: +median(pic).toFixed(2), without: +median(none).toFixed(2), share: +(pic.length / 900).toFixed(2), averagePerFrame: +((mean(pic) - mean(none)) * pic.length / 900).toFixed(2) }; await new Promise(r => setTimeout(r, 200));
// one picture: with the world minus with nothing in it, as the wait for the graphics card also holds the frame before
        const each = [[], []]; for (let i = 0; i < 80; i++) { const hide = i % 2 ? g.scene.children.filter(o => o.visible) : []; for (const o of hide) o.visible = false; cost.t = 0; M.draw(); each[i % 2].push(cost.t); for (const o of hide) o.visible = true; await new Promise(requestAnimationFrame); }
        M.draw(); res.mirror.onePicture = +(median(each[0]) - median(each[1])).toFixed(2); res.mirror.draws = M.draws; res.mirror.triangles = M.triangles; M.enabled = false;
      }
      res.insideView = await ab(v => { I().group.visible = v; });
      set({}); g.setCam(0); await new Promise(r => setTimeout(r, 1500)); const cabin = Object.values(model.userData.cabin || {});
      if (cabin.length) res.windowsAndDriver = await ab(v => { for (const o of cabin) o.visible = v; });
      if (g.cosmetics.setSoil) res.dirt = await ab(v => g.cosmetics.setSoil('car', v ? { dust: .6, mud: .8, snow: .3 } : { dust: 0, mud: 0, snow: 0 }));
      if (M) M.enabled = true; return res;
    });
  }
  report.errors = errors; await writeFile(join(out, 'report.json'), JSON.stringify(report, null, 1)); console.log(JSON.stringify(report));
  if (errors.length) process.exitCode = 1;
} finally { clearTimeout(limit); await Promise.race([browser.close(), wait(5000)]); browser.process()?.kill('SIGKILL'); }
