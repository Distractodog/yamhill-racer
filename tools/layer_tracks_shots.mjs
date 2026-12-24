// Tyre tracks in snow and tyre marks in summer on what is drawn a little over the ground: soccer field, goal line, jumps
// runway, tennis court, plaza, painted stalls. Each from the chase camera, low behind, high and far. Serve game/ at YR_URL, then:
//   node tools/layer_tracks_shots.mjs --out <dir> [--only field,goal,runway,court,plaza,lot] [--season winter|summer] [--before]
// --before: as if nothing were drawn over the ground (what the tyre effects assumed before drawnlayers.js). ~10 s a place.
import { mkdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { GAME_URL, startGame, holdCar, watchErrors } from './lib/startgame.mjs';
import { trackXZ, TRACK } from '../game/src/campustrack.js';
import { courtXZ } from '../game/src/campussat.js';
import { ENTRANCE } from '../game/src/campus.js';
const { values: v } = parseArgs({ options: { out: { type: 'string' }, only: { type: 'string' }, season: { type: 'string' }, before: { type: 'boolean' } } });
const out = v.out || '/tmp/yr-layer-tracks', season = v.season || 'winter', only = v.only?.split(',');
await mkdir(out, { recursive: true });
const { at, N, U } = ENTRANCE, yawOf = (dx, dz) => Math.atan2(dx, dz), [ax, az] = TRACK.ax;
const from = ([x, z], yaw) => ({ x, z, yaw });
const PLACES = {
  field: from(trackXZ(-15, -12), yawOf(ax, az)), goal: from(trackXZ(38, 14), yawOf(ax, az)), runway: { x: -622, z: 50, yaw: 0.1 },
  court: from(courtXZ(-32, -5), yawOf(courtXZ(1, 0)[0] - courtXZ(0, 0)[0], courtXZ(1, 0)[1] - courtXZ(0, 0)[1])),
  plaza: from([at[0] + N[0] * 14.5 - U[0] * 13, at[1] + N[1] * 14.5 - U[1] * 13], yawOf(U[0], U[1])),
  lot: from([-607.2 + N[0] * 8.5 + U[0] * 24, 382.3 + N[1] * 8.5 + U[1] * 24], yawOf(-U[0], -U[1])),
};
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', `--use-angle=${process.platform === 'win32' ? 'd3d11' : 'metal'}`] });
const stop = setTimeout(() => { console.log('TIME LIMIT'); browser.close(); }, 4 * 60000), errors = [], wait = ms => new Promise(r => setTimeout(r, ms));
try {
  const page = await browser.newPage(); await page.setViewport({ width: 1440, height: 900 }); watchErrors(page, 'layers', errors);
  await startGame(page, { url: GAME_URL, storage: { 'yr-first-drive-1': '1', 'yr-graphics-2': JSON.stringify({ mode: 'high', auto: null, autoResolution: false }) } });
  if (v.before) await page.evaluate(async () => { const { addDrawnLayer } = await import('./src/drawnlayers.js'); for (const n of ['track', 'courtyard', 'campus-paint', 'entrance-plaza']) addDrawnLayer(n, []); });
  await page.evaluate(season => { const a = game.atmosphere; a.speed = 0; a.set({ cycle: true, season, weather: 'clear' }, false); a.jump(12 * 60); a.settle(); }, season);
  // look from `back` metres behind the car and `up` above it, at the middle of its tracks; null: the game's own camera
  const eye = view => page.evaluate(view => { const r = game.renderer; r._draw ||= r.render; if (!view) { r.render = r._draw; return; }
    r.render = function (s, c) { if (c === game.camera) { const p = game.vehicles.current.pos, [fx, fz, back, up, look] = view;
      c.position.set(p.x - fx * back, p.y + up, p.z - fz * back); c.up.set(0, 1, 0); c.lookAt(p.x - fx * look, p.y - 0.5, p.z - fz * look); c.updateMatrixWorld(true); } return r._draw.call(this, s, c); }; }, view);
  for (const [name, p] of Object.entries(PLACES)) {
    if (only && !only.includes(name)) continue;
    await eye(null); await holdCar(page, { ...p, kind: 'car' }); await wait(500);
    const hold = (...codes) => page.evaluate(c => { game.keys.clear(); c.forEach(k => game.keys.add(k)); }, codes);
    if (season === 'summer') { await page.evaluate(yaw => game.vehicles.current.vel.set(Math.sin(yaw) * 13, 0, Math.cos(yaw) * 13), p.yaw); await hold('Space', 'KeyA'); await wait(900); }
    else { await hold('KeyW'); await wait(850); await hold('KeyA'); await wait(350); }
    await page.evaluate(() => { game.keys.clear(); game.vehicles.current.vel.set(0, 0, 0); game.vehicles.current.ang?.set?.(0, 0, 0); }); await wait(900);
    const f = [Math.sin(p.yaw), Math.cos(p.yaw)], tag = `${name}-${season}-${v.before ? 'before' : 'after'}`;
    for (const [view, look] of [['chase', null], ['low', [...f, 13, 0.7, 5]], ['high', [...f, 13, 13, 5]], ['far', [...f, 70, 7, 0]]]) { await eye(look); await wait(300); await page.screenshot({ path: `${out}/${tag}-${view}.png` }); }
    console.log(tag, JSON.stringify(await page.evaluate(() => { const c = game.vehicles.current, e = game.effects; return { at: [Math.round(c.pos.x), Math.round(c.pos.z)], surface: c.surface, tracks: e.tracksBuf.total, marks: e.marksBuf.total }; })));
  }
  if (errors.length) { console.log('ERRORS', errors); process.exitCode = 1; } else console.log('no page errors');
} finally { clearTimeout(stop); await browser.close(); }
