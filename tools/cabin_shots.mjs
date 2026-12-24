// Pictures of one vehicle from the driver's seat, looking round with the real mouse look, and one sheet of them all:
//   YR_URL=http://127.0.0.1:<port>/ ~/argus-runs/.heavy/heavy node tools/cabin_shots.mjs --type jet/fighter --out <dir> [--only ahead,down] [--bench]
// The vehicle is held still on the campus approach (aircraft: 300 m above it). Needs people to look at the pictures.
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { startGame, watchErrors } from './lib/startgame.mjs';
const { values } = parseArgs({ options: { out: { type: 'string', default: '/tmp/yr-cabin' }, type: { type: 'string', default: 'jet/fighter' }, only: { type: 'string' }, bench: { type: 'boolean' }, level: { type: 'string', default: 'high' }, fov: { type: 'string' } } });
const [kind, id] = values.type.split('/'), only = values.only?.split(','), jet = kind === 'jet', SPOT = { x: 387.57, z: 470.58, yaw: -Math.PI / 2 };
// yaw + = left, pitch + = up, radians asked of the head (it stops where the game stops it)
const SHOTS = [
  { name: 'ahead' }, { name: 'down', pitch: -1.2 }, { name: 'left', yaw: 1.4, pitch: -.15 }, { name: 'right', yaw: -1.4, pitch: -.15 }, { name: 'up', pitch: 1.1 },
  { name: 'back-left', yaw: 3.1 }, { name: 'back-right', yaw: -3.1 }, { name: 'down-left', yaw: .9, pitch: -.9 },
  { name: 'turning', turn: true }, { name: 'turning-other', turn: -1 }, { name: 'damaged', damage: true }, { name: 'night', night: true }, { name: 'night-down', night: true, pitch: -.8 }, { name: 'wide-16x9', size: [1600, 900] },
].filter(s => !only || only.includes(s.name));
const out = join(values.out, id), wait = ms => new Promise(r => setTimeout(r, ms)), errors = []; await mkdir(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal', ...(values.bench ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])] });
const limit = setTimeout(() => { console.log('TIME LIMIT'); browser.process()?.kill('SIGKILL'); process.exit(1); }, 100000);
try {
  const page = await browser.newPage(); await page.setViewport({ width: 1440, height: 900 }); watchErrors(page, id, errors);
  page.on('console', m => { if (m.type() === 'error' && !/favicon|cloudflareinsights/.test((m.location().url || '') + m.text())) { errors.push(m.text()); console.log('CONSOLE', m.text().slice(0, 500)); } });
  await startGame(page, { storage: { 'yr-graphics-2': JSON.stringify({ mode: values.level, auto: null, autoResolution: false }), 'yr-look-1': '{"mode":"hold","speed":3}', ...(values.fov ? { 'yr-inside-1': values.fov } : {}) }, hold: { ...SPOT, kind: 'car' } });
  await page.addStyleTag({ content: 'body > *:not(canvas) { visibility: hidden !important; pointer-events: none !important; }' });
  await page.evaluate(async (kind, id, S) => {
    const g = game; g.atmosphere.set?.({ cycle: false, weather: 'clear' }, false); g.atmosphere.setPreset('midday', false);
    g.vehicles.setType(kind, id); g.vehicles.switchTo(kind, { place: false }); const v = g.vehicles.current, V = v.pos.constructor, up = kind === 'jet' ? 300 : 0;
    v.reset(S.x, S.z, S.yaw); await new Promise(r => setTimeout(r, 1200));
    window.shot = { bank: 0, steer: 0, speed: 0 }; const home = v.pos.clone(); home.y += up; const flat = v.quat.clone(), roll = v.quat.clone(), Z = new V(0, 0, 1), f = new V();
    if (up) { v.mode = 'air'; v.throttle = .7; v.gear = 0; v.gearDown = false; v.mesh.userData.setGear?.(0); }
    const still = () => { v.pos.copy(home); v.quat.copy(flat).multiply(roll.setFromAxisAngle(Z, shot.bank)); f.set(0, 0, 1).applyQuaternion(v.quat); v.vel.copy(f).multiplyScalar(shot.speed); v.steer = shot.steer; v.hit = 0; if (up) v.mode = 'air'; };
    v.step = () => { still(); v.savePrev?.(); }; g.setCam(2);
  }, kind, id, SPOT);
  await wait(1500);
  const set = o => page.evaluate(o => Object.assign(shot, o), o); await set({ speed: jet ? 170 : 24 });
  let night = false; const shots = [];
  for (const s of SHOTS) {
    const [w, h] = s.size || [1440, 900]; await page.setViewport({ width: w, height: h });
    if (!!s.night !== night) { night = !!s.night; await page.evaluate(n => game.atmosphere.setPreset(n ? 'night' : 'midday', false), night); await wait(900); }
    await set({ bank: s.turn && jet ? -.7 : 0, steer: s.turn && !jet ? .8 * s.turn : 0 });
    if (s.damage) await page.evaluate(car => {
      const v = game.vehicles.current, V = v.pos.constructor; if (!car || !v.damage) return;
      v.damage.sites.push({ point: new V(.6, .3, 1.9), normal: new V(-.35, 0, -.94).normalize(), depth: .42, speed: 30 }, { point: new V(.95, .2, .1), normal: new V(-1, 0, 0), depth: .3, speed: 20 }); v.damage.revision++;
    }, kind === 'car');
    const button = jet && ['fighter', 'stealth', 'heli'].includes(id) ? 'middle' : 'right', yaw = s.yaw || 0, pitch = s.pitch || 0, x = w / 2, y = h / 2;
    if (yaw || pitch) { await page.mouse.move(x, y); await page.mouse.down({ button }); await page.mouse.move(x - yaw / .0135, y - pitch / .0105, { steps: 6 }); }
    await wait(350); const file = join(out, s.name + '.png'); await page.screenshot({ path: file }); shots.push([s.name, file]);
    if (yaw || pitch) { await page.mouse.up({ button }); await wait(450); }
    if (s.damage) await page.evaluate(() => { game.vehicles.current.damage?.repair?.(); });
  }
  if (values.bench) {
    await page.setViewport({ width: 1440, height: 900 });
    console.log('bench', JSON.stringify(await page.evaluate(async () => { const t = [], frame = () => new Promise(requestAnimationFrame); for (let i = 0; i < 60; i++) await frame(); let last = performance.now(); for (let i = 0; i < 500; i++) { await frame(); const n = performance.now(); t.push(n - last); last = n; } t.sort((a, b) => a - b);
      return { median: +t[250].toFixed(2), p95: +t[475].toFixed(2), calls: game.renderer.info.render.calls, triangles: game.renderer.info.render.triangles }; })));
  }
  if (values.bench) console.log('cabin cost', JSON.stringify(await page.evaluate(async () => {     // the whole inside view on and off by turns: fair on a busy machine
    const v = game.vehicles.current, root = v.mesh.userData.cockpit?.group || (() => { let o = v.mesh.getObjectByName('driver-hands'); while (o.parent && o.parent !== v.mesh && o.parent.name !== 'bodyPivot' && !o.parent.name.startsWith('car-')) o = o.parent; return o; })(), R = game.renderer, gl = R.getContext(), px = new Uint8Array(4), parent = root.parent, at = { on: [], off: [] };
    for (let k = 0; k < 80; k++) { const name = k % 2 ? 'off' : 'on'; if (k % 2) parent.remove(root); else parent.add(root); R.render(game.scene, game.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const from = performance.now(); for (let i = 0; i < 6; i++) R.render(game.scene, game.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); at[name].push((performance.now() - from) / 6); if (k % 8 === 7) await new Promise(requestAnimationFrame); }
    parent.add(root); const low = a => a.sort((x, y) => x - y)[a.length >> 2], on = low(at.on), off = low(at.off); return { on: +on.toFixed(2), off: +off.toFixed(2), ms: +(on - off).toFixed(2) }; })));
  if (shots.length > 1) {                                                // one sheet, names under the pictures
    const cells = await Promise.all(shots.map(async ([n, f]) => `<figure><img src="data:image/png;base64,${(await readFile(f)).toString('base64')}"><figcaption>${n}</figcaption></figure>`));
    const sheet = await browser.newPage(); await sheet.setViewport({ width: 1920, height: 800 });
    await sheet.setContent(`<style>body{margin:0;background:#111;color:#eee;font:16px system-ui;display:grid;grid-template-columns:repeat(3,1fr);gap:6px}figure{margin:0}img{width:100%;display:block}figcaption{padding:3px 6px}</style>${cells.join('')}`);
    await sheet.screenshot({ path: join(values.out, `${id}.jpg`), type: 'jpeg', quality: 84, fullPage: true });
  }
  console.log(id, shots.length, 'pictures, page errors', errors.length);
} finally { clearTimeout(limit); await Promise.race([browser.close(), wait(4000)]); browser.process()?.kill('SIGKILL'); }
process.exit(errors.length ? 1 : 0);
