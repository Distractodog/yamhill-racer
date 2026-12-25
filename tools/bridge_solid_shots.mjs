// Solid bridges in the real game: a car against a concrete rail, a truss and a pier (pictures and where it stopped),
// four race starts, frame times on two bridges. Needs a server and the heavy gate.
//   node tools/bridge_solid_shots.mjs --url http://127.0.0.1:8173/ --out <dir> [--only shots,races,frames]
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
import { startGame, holdCar, watchErrors } from './lib/startgame.mjs';
import { makeTileData } from '../game/src/data.js';
import { readTileData } from '../game/src/tilepack.js';
import { bridgePlan } from '../game/src/bridgeplan.js';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; };
const url = arg('--url', process.env.YR_URL || 'http://127.0.0.1:8173/'), out = arg('--out', 'bridge-solid-shots'), only = arg('--only', 'shots,races,frames').split(',');
fs.mkdirSync(out, { recursive: true });
const A = new URL('../game/assets/', import.meta.url), W = JSON.parse(fs.readFileSync(new URL('world.json', A)));
const read = f => { const b = fs.readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const plans = async (tx, tz) => { const td = makeTileData(W, tx, tz, await readTileData(async f => read(new URL(`tiles/${tx}_${tz}/${f}`, A)), W.packed)); return { td, plans: bridgePlan(td) }; };

// where the car starts, how it is turned, and where the camera stands (all world metres)
async function sites() {
  const list = [];
  const rail = async (name, tx, tz, n, deg, end) => {
    const p = (await plans(tx, tz)).plans[n], own = p.rails.filter(r => r.edge === p.sides[0]), r = own[own.length >> 1], s = (r.s0 + r.s1) / 2;
    const c = p.at(s), m = p.at(s, p.sides[0]), t = p.at(s + 1), l = Math.hypot(t[0] - c[0], t[2] - c[2]), k = [(t[0] - c[0]) / l, (t[2] - c[2]) / l], w = Math.hypot(m[0] - c[0], m[2] - c[2]), o = [(m[0] - c[0]) / w, (m[2] - c[2]) / w];
    const q = deg * Math.PI / 180, d = [k[0] * Math.cos(q) + o[0] * Math.sin(q), k[1] * Math.cos(q) + o[1] * Math.sin(q)];
    list.push({ name, x: c[0] - k[0] * 6, z: c[2] - k[1] * 6, y: c[1], yaw: Math.atan2(...d), eye: [m[0] - o[0] * end[0] + k[0] * end[1], m[1] + end[2], m[2] - o[1] * end[0] + k[1] * end[1]], line: [m[0], m[2], o[0], o[1]] });
  };
  await rail('concrete rail', 10, -10, 0, 30, [5, 13, 3]);
  const truss = (await plans(2, 1)).plans.findIndex(p => p.r.bridge === 'truss');
  await rail('truss', 2, 1, truss, 30, [6, 15, 3.2]);
  // a pier with open ground in front of it
  const { td, plans: all } = await plans(17, 14);
  pier: for (const p of all) for (const { top, ground } of p.piers) if (top[1] - ground > 4.5 && td.waterLevelAt(top[0], top[2]) < ground) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    let flat = true; for (let d = 2; d < 16; d++) for (const o of [-3, 0, 3]) { const x = top[0] - dx * d + dz * o, z = top[2] - dz * d + dx * o; if (Math.abs(td.terrainAt(x, z) - ground) > .8 || td.waterLevelAt(x, z) > ground) flat = false; td.treesNear(x, z, 3, () => { flat = false; }); }
    if (!flat) continue;
    list.push({ name: 'pier', x: top[0] - dx * 14, z: top[2] - dz * 14, y: ground, yaw: Math.atan2(dx, dz), eye: [top[0] - dx * 8 + dz * 8, ground + 2.6, top[2] - dz * 8 - dx * 8], line: [top[0], top[2], dx, dz] }); break pier;
  }
  return list;
}

const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 120000,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const limit = setTimeout(() => { console.log('TIME LIMIT'); browser.process()?.kill('SIGKILL'); process.exit(1); }, 280000), errors = [];
try {
  const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 760 }); watchErrors(page, 'bridges', errors);
  await startGame(page, { url, storage: { 'yr-first-drive-1': '1' } });
  // a deck is above the ground there: put the car on it by hand, then let the physics run
  const place = async s => { await holdCar(page, { x: s.x, z: s.z, yaw: s.yaw, kind: 'car' }); await page.evaluate(s => { const c = game.vehicles.current; c.pos.y = s.y + .7; c.vel.set(0, 0, 0); c.savePrev(); }, s); await new Promise(r => setTimeout(r, 700)); };
  if (only.includes('shots')) for (const s of await sites()) {
    await place(s);
    await page.evaluate(() => { game.keys.add('KeyW'); }); await new Promise(r => setTimeout(r, 1500)); await page.evaluate(() => game.keys.delete('KeyW'));
    const r = await page.evaluate(s => {
      const c = game.vehicles.current, cam = game.camera, far = cam.position.clone(), turn = cam.quaternion.clone();
      cam.position.set(...s.eye); cam.lookAt(c.pos.x, c.pos.y + .3, c.pos.z); cam.updateMatrixWorld(); game.renderer.render(game.scene, cam);
      const png = game.renderer.domElement.toDataURL('image/png'); cam.position.copy(far); cam.quaternion.copy(turn);
      return { png, past: (c.pos.x - s.line[0]) * s.line[2] + (c.pos.z - s.line[1]) * s.line[3], kmh: c.speedKmh?.() ?? 0, y: c.pos.y - s.y };
    }, s);
    fs.writeFileSync(`${out}/${s.name.replace(' ', '-')}.png`, Buffer.from(r.png.split(',')[1], 'base64'));
    console.log(`${s.name}: the car's middle is ${(-r.past).toFixed(2)} m short of it, ${r.y.toFixed(2)} m over the ground there, ${r.kmh.toFixed(0)} km/h${r.past > 0 ? '  WENT THROUGH' : ''}`);
    if (r.past > 0) process.exitCode = 1;
  }
  if (only.includes('frames')) for (const [name, tx, tz, pick] of [['truss at Sheridan', 2, 1, p => p.r.bridge === 'truss'], ['interchange 16_10', 16, 10, p => p.L > 100]]) {
    const p = (await plans(tx, tz)).plans.find(pick), a = p.at(5), b = p.at(p.L - 5);
    await place({ x: a[0], z: a[2], y: a[1], yaw: Math.atan2(b[0] - a[0], b[2] - a[2]) });
    const r = await page.evaluate((a, b) => new Promise(done => {
      const c = game.vehicles.current, L = Math.hypot(b[0] - a[0], b[2] - a[2]), v = 100 / 3.6, times = []; let t0 = performance.now(), last = t0, step = 0, n = 0;
      const real = c.step; c.step = function (...q) { const t = performance.now(); const r = real.apply(this, q); step += performance.now() - t; n++; return r; };
      const tick = now => {
        times.push(now - last); last = now; const s = (now - t0) / 1000 * v % L, k = s / L;
        c.pos.set(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k + .6, a[2] + (b[2] - a[2]) * k); c.vel.set((b[0] - a[0]) / L * v, 0, (b[2] - a[2]) / L * v);
        if (now - t0 < 9000) return requestAnimationFrame(tick);
        c.step = real; const f = times.slice(60).sort((p, q) => p - q);
        done({ frames: f.length, median: f[f.length >> 1], p95: f[Math.floor(f.length * .95)], worst: f.at(-1), over20: f.filter(q => q > 20).length, stepUs: step / n * 1000 });
      };
      requestAnimationFrame(tick);
    }), a, b);
    console.log(`frames, ${name}: ${JSON.stringify(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, +v.toFixed(2)])))}`);
  }
  if (only.includes('races')) for (const id of ['sheridan', 'sheridan-river-loop', 'bike-south-loop', 'jet-valley-loop']) {
    await page.evaluate(id => { game.challenges.quit?.(); game.challenges.start(game.challenges.list.findIndex(c => c.id === id)); }, id);
    await page.waitForFunction(() => game.challenges.state === 'running', { timeout: 60000 });
    await page.evaluate(() => game.keys.add('KeyW')); await new Promise(r => setTimeout(r, 3000));
    const s = await page.evaluate(() => { game.keys.delete('KeyW'); const c = game.vehicles.current; return { state: game.challenges.state, kind: c.kind, type: c.type, kmh: Math.round(c.vel.length() * 3.6), finite: [...c.pos, ...c.vel].every(Number.isFinite), loaded: game.world.loadedAt(c.pos.x, c.pos.z) }; });
    await page.screenshot({ path: `${out}/race-${id}.png` }); console.log(`race ${id}: ${JSON.stringify(s)}`);
    if (s.state !== 'running' || !s.finite || !s.loaded || s.kmh < 5) process.exitCode = 1;
    await page.evaluate(() => game.challenges.quit());
  }
  console.log(`page errors: ${errors.length}`); if (errors.length) process.exitCode = 1;
} finally { clearTimeout(limit); await Promise.race([browser.close(), new Promise(r => setTimeout(r, 4000))]); browser.process()?.kill('SIGKILL'); }
