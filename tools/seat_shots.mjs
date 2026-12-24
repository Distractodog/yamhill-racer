// Pictures from the driver's seat of one or more cars or bikes (bike/dirt) in the real game, with the game's own displays on, held on the road at speed:
//   YR_URL=http://127.0.0.1:<port>/ ~/argus-runs/.heavy/heavy node tools/seat_shots.mjs --types race,rally --out <dir> [--tag new] [--only ahead,turn] [--bench]
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { startGame, watchErrors } from './lib/startgame.mjs';
const { values } = parseArgs({ options: { types: { type: 'string', default: 'race,rally,hatch,suv' }, out: { type: 'string', default: '/tmp/yr-seat' }, tag: { type: 'string', default: 'new' }, only: { type: 'string' }, bench: { type: 'boolean' }, paint: { type: 'string' } } });
// yaw + = left, pitch + = up, radians asked of the head; steer + = right
const SHOTS = [{ name: 'ahead' }, { name: 'turn', steer: -.8 }, { name: 'turn-right', steer: .8 }, { name: 'left', yaw: 1.4, pitch: -.15 }, { name: 'right', yaw: -1.4, pitch: -.15 }, { name: 'down', pitch: -1.2 }, { name: 'up', pitch: 1.1 }, { name: 'back', yaw: -3.1 }, { name: 'back-left', yaw: 3.1 },
  { name: 'damaged', damage: true }, { name: 'night', night: true }].filter(s => !values.only || values.only.split(',').includes(s.name));
const wait = ms => new Promise(r => setTimeout(r, ms)), errors = [], SPOT = { x: 387.57, z: 470.58, yaw: -Math.PI / 2 }; await mkdir(values.out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal', ...(values.bench ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])] });
const limit = setTimeout(() => { console.log('TIME LIMIT'); browser.process()?.kill('SIGKILL'); process.exit(1); }, 240000);
try {
  const page = await browser.newPage(); await page.setViewport({ width: 1440, height: 900 }); watchErrors(page, values.tag, errors);
  page.on('console', m => { if (m.type() === 'error' && !/favicon|cloudflareinsights|ERR_/.test((m.location().url || '') + m.text())) { errors.push(m.text()); console.log('CONSOLE', m.text().slice(0, 700)); } });
  await startGame(page, { storage: { 'yr-graphics-2': JSON.stringify({ mode: 'high', auto: null, autoResolution: false }), 'yr-look-1': '{"mode":"hold","speed":3}' }, hold: { ...SPOT, kind: 'car' } });
  await page.evaluate(() => { const g = game; g.atmosphere.set?.({ cycle: false, weather: 'clear' }, false); g.atmosphere.setPreset('midday', false); window.shot = { steer: 0, speed: 24 }; });
  await page.addStyleTag({ content: '#replay-offer, .replay-offer { display: none !important; }' });
  await wait(+(process.env.SETTLE || 2500));                                                       // let the start-up hints go
  for (const type of values.types.split(',')) {
    const [id, kind = 'car'] = type.split('/').reverse();
    await page.evaluate(async (id, S, kind) => {
      const g = game; g.setCam(0); g.vehicles.setType(kind, id); g.vehicles.switchTo(kind, { place: false }); const v = g.vehicles.current; delete v.step; v.reset(S.x, S.z, S.yaw); await new Promise(r => setTimeout(r, 1200));
      const home = v.pos.clone(), flat = v.quat.clone(), f = new v.pos.constructor();
      v.step = () => { v.pos.copy(home); v.quat.copy(flat); f.set(0, 0, 1).applyQuaternion(v.quat); v.vel.copy(f).multiplyScalar(shot.speed); v.steer = shot.steer; if (kind === 'bike') v.lean = shot.steer * .62; v.grounded = true; v.savePrev?.(); }; g.setCam(2);
    }, id, SPOT, kind);
    await wait(700); let night = false;
    for (const s of SHOTS) {
      if (!!s.night !== night) { night = !!s.night; await page.evaluate(n => game.atmosphere.setPreset(n ? 'night' : 'midday', false), night); await wait(1000); }
      await page.evaluate(steer => { shot.steer = steer; }, s.steer || 0);
      if (s.damage) await page.evaluate(() => { const v = game.vehicles.current, V = v.pos.constructor; if (!v.damage?.sites) return; v.damage.sites.push({ point: new V(.6, .3, 1.9), normal: new V(-.35, 0, -.94).normalize(), depth: .42, speed: 30 }, { point: new V(.95, .2, .1), normal: new V(-1, 0, 0), depth: .3, speed: 20 }); v.damage.revision++; });
      if (s.yaw || s.pitch) { await page.mouse.move(720, 450); await page.mouse.down({ button: 'right' }); await page.mouse.move(720 - (s.yaw || 0) / .0135, 450 - (s.pitch || 0) / .0105, { steps: 6 }); }
      await wait(450); await page.screenshot({ path: join(values.out, `${id}-${values.tag}-${s.name}.png`) });
      if (s.yaw || s.pitch) { await page.mouse.up({ button: 'right' }); await wait(450); }
      if (s.damage) await page.evaluate(() => { game.vehicles.current.damage?.repair?.(); });
    }
    if (night) await page.evaluate(() => game.atmosphere.setPreset('midday', false));
    if (values.bench) console.log(id, JSON.stringify(await page.evaluate(async () => {                         // the whole inside view on and off by turns: fair on a busy machine
      const v = game.vehicles.current, I = v.mesh.userData.interior, root = I.group, R = game.renderer, gl = R.getContext(), px = new Uint8Array(4), at = { on: [], off: [] }, sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      for (let k = 0; k < 120; k++) { root.visible = !(k % 2); R.render(game.scene, game.camera); sync(); const from = performance.now(); for (let i = 0; i < 6; i++) { if (root.visible) I.update(v, {}); R.render(game.scene, game.camera); } sync(); at[k % 2 ? 'off' : 'on'].push((performance.now() - from) / 6); if (k % 8 === 7) await new Promise(requestAnimationFrame); }
      root.visible = true; let draws = 0, triangles = 0; root.traverse(o => { if (o.isMesh) { draws++; triangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3; } });
      const low = a => a.sort((x, y) => x - y)[a.length >> 2], on = low(at.on), off = low(at.off); return { with: +on.toFixed(2), without: +off.toFixed(2), inside_ms: +(on - off).toFixed(2), draws, triangles }; })));
  }
  console.log(values.tag, 'page errors', errors.length);
} finally { clearTimeout(limit); await Promise.race([browser.close(), wait(4000)]); browser.process()?.kill('SIGKILL'); }
process.exit(errors.length ? 1 : 0);
