// Pictures of aircraft cockpits in the real game, in flight over land, with the game's own displays on:
//   YR_URL=http://127.0.0.1:<port>/ ~/argus-runs/.heavy/heavy node tools/cockpit_shots.mjs --out <dir> [--types fighter,stealth,blackbird] [--name new] [--only ahead,turn] [--bench]
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { GAME_URL, startGame, watchErrors } from './lib/startgame.mjs';
const { values } = parseArgs({ options: { out: { type: 'string', default: '/tmp/yr-cockpit' }, types: { type: 'string', default: 'fighter,stealth,blackbird,airliner,prop,stunt,heli' }, name: { type: 'string', default: 'new' }, only: { type: 'string' }, bench: { type: 'boolean' } } });
// yaw + = left, pitch + = up; roll / pull / thr move the stick and throttle
const SHOTS = [{ name: 'turn', bank: .75, roll: 1, pull: .8, thr: 1 }, { name: 'left', yaw: 1.35, pitch: -.15 }, { name: 'right', yaw: -1.35, pitch: -.15 }, { name: 'down', pitch: -1.2 }, { name: 'up', pitch: 1.1 },
  { name: 'back', yaw: 3.1 }, { name: 'dusk', sky: 'dusk' }, { name: 'night', sky: 'night' }, { name: 'fast', speed: 520, used: true, roll: -1 }, { name: 'outside', cam: 0, yaw: 2.7, pitch: -.55 }, { name: 'ahead' }].filter(s => !values.only || values.only.split(',').includes(s.name));
const CRUISE = { airliner: 220, prop: 55, stunt: 85, heli: 50 }, looks = type => /blackbird|airliner|prop|stunt/.test(type) ? 'right' : 'middle';      // the mouse button that turns the head: right unless it fires
const wait = ms => new Promise(r => setTimeout(r, ms)), errors = [], SPOT = { x: -542, z: 440 }; await mkdir(values.out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal', ...(values.bench ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])] });
const limit = setTimeout(() => { console.log('TIME LIMIT'); browser.process()?.kill('SIGKILL'); process.exit(1); }, 280000);
try {
  const page = await browser.newPage(); await page.setViewport({ width: 1440, height: 900 }); let version = '', first = true; watchErrors(page, 'cockpits', errors);
  page.on('console', m => { if (m.type() === 'error' && !/favicon|cloudflareinsights|ERR_/.test((m.location().url || '') + m.text())) { errors.push(m.text()); console.log('CONSOLE', version, m.text().slice(0, 700)); } });
  await startGame(page, { url: GAME_URL + '?nostats', storage: { 'yr-graphics-2': JSON.stringify({ mode: 'high', auto: null, autoResolution: false }), 'yr-look-1': '{"mode":"hold","speed":3}' } });
  for (const type of values.types.split(',')) {
    version = `${type}-${values.name}`;
    await page.evaluate(async S => {
      const g = game; g.atmosphere.set?.({ cycle: false, weather: 'clear' }, false); g.atmosphere.setPreset('midday', false);
      g.vehicles.setType('jet', S.type); g.vehicles.switchTo('jet', { place: false }); const v = g.vehicles.current, V = v.pos.constructor; v.reset(S.x, S.z, -Math.PI / 2); await new Promise(r => setTimeout(r, 1200));
      window.shot = { bank: 0, roll: 0, pull: 0, thr: .7, speed: S.speed }; const home = v.pos.clone(); home.y = g.world.heightAt(S.x, S.z) + 420; const flat = v.quat.clone().setFromAxisAngle(new V(0, 1, 0), -Math.PI / 2), roll = v.quat.clone(), Z = new V(0, 0, 1), f = new V();
      const still = () => { v.mode = 'air'; v.throttle = shot.thr; v.gear = 0; v.gearDown = false; v.pos.copy(home); v.quat.copy(flat).multiply(roll.setFromAxisAngle(Z, shot.bank)); f.set(0, 0, 1).applyQuaternion(v.quat); v.vel.copy(f).multiplyScalar(shot.speed); v.agl = v.pos.y - g.world.heightAt(v.pos.x, v.pos.z); v.gLoad = shot.pull ? 4.6 : 1; v.hit = 0; if (S.type === 'heli') { v.rotor = 1; v.grounded = false; v.input = { jet: { thr: shot.thr > .9 ? 1 : 0, roll: shot.roll, pitch: shot.pull, yaw: shot.roll } }; } };
      v.step = () => { still(); v.savePrev?.(); };
      Object.assign(v, { flaps: 0 }); const sync = v.syncMesh.bind(v); v.syncMesh = dt => { sync(dt); const u = v.mesh.userData; if (!u.aileronL) return; u.aileronL.rotation.x = shot.roll * .35; u.aileronR.rotation.x = -shot.roll * .35; u.elevator.rotation.x = -shot.pull * .35; }; g.setCam(2);
    }, { ...SPOT, type, speed: CRUISE[type] || 160 });
    await wait(700); await page.waitForFunction(() => game.world.pendingTiles() === 0, { timeout: 60000 }).catch(() => {}); const armed = Date.now();
    let sky = 'midday'; const hint = first ? 8300 : 0; first = false;
    for (const s of SHOTS) {
      if ((s.sky || 'midday') !== sky) { sky = s.sky || 'midday'; await page.evaluate(n => game.atmosphere.setPreset(n, false), sky); await wait(1200); }
      await page.evaluate(o => Object.assign(shot, o), { bank: s.bank || 0, roll: s.roll || 0, pull: s.pull || 0, thr: s.thr ?? .7, speed: s.speed && !CRUISE[type] ? s.speed : CRUISE[type] || 160 });
      await page.evaluate(c => game.setCam(c), s.cam ?? 2);
      if (s.yaw || s.pitch) { await page.mouse.move(720, 450); await page.mouse.down({ button: looks(type) }); await page.mouse.move(720 - (s.yaw || 0) / .0135, 450 - (s.pitch || 0) / .0105, { steps: 6 }); }
      await page.evaluate(used => { const w = game.weapons?.guided?.stores; if (w) { w.guided = used ? 1 : 4; w.flares = used ? 2 : 6; } }, !!s.used);
      await wait(s.name === 'ahead' ? Math.max(700, hint - (Date.now() - armed)) : 700); await page.screenshot({ path: join(values.out, `${version}-${s.name}.png`) }); if (s.yaw || s.pitch) { await page.mouse.up({ button: looks(type) }); await wait(500); }
    }
    if (values.bench) console.log(version, JSON.stringify(await page.evaluate(async () => {                        // the inside view on and off by turns: fair on a busy machine
      const v = game.vehicles.current, C = v.mesh.userData.cockpit, root = C.group, R = game.renderer, gl = R.getContext(), px = new Uint8Array(4), on = [], off = [], draw = () => R.render(game.scene, game.camera), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      for (let k = 0; k < 120; k++) { root.visible = !(k % 2); draw(); sync(); const t = performance.now(); for (let i = 0; i < 6; i++) { if (root.visible) C.update(v, null); draw(); } sync(); (k % 2 ? off : on).push((performance.now() - t) / 6); if (k % 8 === 7) await new Promise(requestAnimationFrame); }
      root.visible = true; const low = a => a.sort((x, y) => x - y)[a.length >> 2], calls = R.info.render.calls; return { with: +low(on).toFixed(2), without: +low(off).toFixed(2), cockpit_ms: +(low(on) - low(off)).toFixed(2), calls }; })));
  }
  console.log('page errors', errors.length);
} finally { clearTimeout(limit); await Promise.race([browser.close(), wait(4000)]); browser.process()?.kill('SIGKILL'); }
process.exit(errors.length ? 1 : 0);
