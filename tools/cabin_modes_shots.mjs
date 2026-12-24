// The closed cabins next to everything else that shows a vehicle: Settings' "View from inside", photo mode, replay, Garage, builder, wreck.
//   YR_URL=… ~/argus-runs/.heavy/heavy node tools/cabin_modes_shots.mjs --out <dir> [--types car/sports,jet/fighter]
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { startGame, watchErrors } from './lib/startgame.mjs';
const { values } = parseArgs({ options: { out: { type: 'string', default: '/tmp/yr-modes' }, types: { type: 'string', default: 'car/sports,jet/fighter' } } });
const errors = [], bad = [], wait = ms => new Promise(r => setTimeout(r, ms)), S = { x: 387.57, z: 470.58, yaw: -Math.PI / 2 }; await mkdir(values.out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const limit = setTimeout(() => { console.log('TIME LIMIT'); browser.process()?.kill('SIGKILL'); process.exit(1); }, 80000);
const check = (ok, what) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) bad.push(what); };
try {
  const page = await browser.newPage(); await page.setViewport({ width: 1440, height: 900 }); watchErrors(page, 'modes', errors);
  await startGame(page, { storage: { 'yr-builder-1': '{"enabled":true}' }, hold: { ...S, kind: 'car' } });
  const state = () => page.evaluate(() => { const g = game, v = g.vehicles.current, u = v.mesh.userData, C = u.cockpit?.group || v.mesh.getObjectByName('sports-interior'), hull = v.mesh.getObjectByName('cabin-hull'); let inside = false; v.mesh.traverse(o => { if (/^(cabin-hull|driver-hands|lining)$/.test(o.name)) { let on = true; for (let p = o; p; p = p.parent) on &&= p.visible; inside ||= on; } }); return { fov: +g.camera.fov.toFixed(1), inside, built: !!(v.mesh.getObjectByName('driver-hands') || hull), stage: !!g.stage }; });
  const press = id => page.evaluate(id => document.getElementById(id).click(), id);
  for (const type of values.types.split(',')) {
    const [kind, id] = type.split('/'), jet = kind === 'jet', shot = name => page.screenshot({ path: join(values.out, `${id}-${name}.jpg`), type: 'jpeg', quality: 85 });
    await page.evaluate(async (kind, id, S, jet) => { const g = game; g.setCam(0); g.vehicles.setType(kind, id); g.vehicles.switchTo(kind, { place: false }); const v = g.vehicles.current; v.reset(S.x, S.z, S.yaw); await new Promise(r => setTimeout(r, 900));
      if (jet) { v.pos.y += 300; v.mode = 'air'; v.v = 150; v.throttle = .7; v.vel.set(Math.sin(S.yaw), 0, Math.cos(S.yaw)).multiplyScalar(150); v.savePrev?.(); } }, kind, id, S, jet);
    await wait(600); let s = await state(); const chase = s.fov; check(!s.built, `${type}: inside not built before the first look`);
    await page.evaluate(() => game.setCam(2)); await wait(500); s = await state(); const usual = s.fov; check(s.inside && usual >= 55 && usual <= 62, `${type}: inside, ${usual}° (chase ${chase}°)`);
    await press('settings-button'); await wait(300); await page.evaluate(() => { document.getElementById('inside-row').scrollIntoView({ block: 'center' }); const i = document.getElementById('inside-width'); i.value = 80; i.dispatchEvent(new Event('input', { bubbles: true })); }); await wait(300); await shot('settings');
    s = await state(); const saved = await page.evaluate(() => localStorage.getItem('yr-inside-1')); check(s.fov > usual + 15 && /80/.test(saved), `${type}: slider at 80 gives ${s.fov}°, saved ${saved}`);
    await page.evaluate(() => { const i = document.getElementById('inside-width'); i.value = 60; i.dispatchEvent(new Event('input', { bubbles: true })); }); await press('settings-close'); await wait(1500);
    await page.evaluate(() => game.setCam(0)); await wait(400); await page.evaluate(() => game.setCam(2)); await wait(300);
    await press('photo-button'); await wait(1300); s = await state(); check(s.stage && !s.inside, `${type}: photo mode shows the outside`); await shot('photo'); await page.evaluate(() => game.closeStage(true)); await wait(300); check((await state()).inside, `${type}: back inside after photo mode`);
    await wait(1500); await press('replay-button'); for (let i = 0; i < 20 && !(await state()).stage; i++) await wait(100); await wait(500); s = await state(); console.log(type, JSON.stringify(s), await page.evaluate(() => [game.vehicles.current.mode, document.getElementById('replay-offer').textContent].join())); check(s.stage && !s.inside, `${type}: replay from outside`); await shot('replay'); await page.evaluate(() => game.closeStage(true)); await wait(300);
    await press('garage-button'); await wait(900); await shot('garage'); await page.keyboard.press('Escape'); await wait(300);
    if (jet) { await page.evaluate(() => { game.setCam(2); game.vehicles.current.crash('impact'); }); await wait(500); s = await state(); check(!s.inside, `${type}: a wreck is seen from outside`); await shot('wreck'); for (let i = 0; i < 60 && await page.evaluate(() => game.vehicles.current.mode === 'crashed'); i++) await wait(100); await page.evaluate(() => game.setCam(2)); await wait(700); console.log(await page.evaluate(() => game.vehicles.current.mode), JSON.stringify(await state())); check(await page.evaluate(() => game.vehicles.current.mode !== 'crashed') && (await state()).inside, `${type}: inside again after the respawn`); }
  }
  await page.evaluate(() => { game.vehicles.switchTo('car', { place: false }); const v = game.vehicles.current; v.reset(387.57, 470.58, -Math.PI / 2); game.setCam(2); }); await wait(700);
  await page.keyboard.press('KeyB'); await wait(1800); const open = await page.evaluate(() => game.builder?.open); console.log('builder open:', open); if (open) { check(!(await state()).inside, 'builder: your car from outside'); await page.screenshot({ path: join(values.out, 'builder.jpg'), type: 'jpeg', quality: 85 }); }
  console.log('page errors', errors.length, errors.slice(0, 3).join(' | ').slice(0, 500));
} finally { clearTimeout(limit); await Promise.race([browser.close(), wait(4000)]); browser.process()?.kill('SIGKILL'); }
process.exit(errors.length || bad.length ? 1 : 0);
