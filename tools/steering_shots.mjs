// Steering with the real keys, seen from the seat:  YR_URL=… ~/argus-runs/.heavy/heavy node tools/steering_shots.mjs --out <dir> [--types car/sports,jet/fighter] [--keys A,D]
// Rolls each vehicle along the campus approach and presses A (aircraft: left arrow); reports which way it went. car/sports also from behind.
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { startGame, watchErrors } from './lib/startgame.mjs';
const { values } = parseArgs({ options: { out: { type: 'string', default: '/tmp/yr-steer' }, types: { type: 'string', default: 'car/sports' }, keys: { type: 'string', default: 'A' } } });
const errors = [], wait = ms => new Promise(r => setTimeout(r, ms)), S = { x: 387.57, z: 470.58, yaw: -Math.PI / 2 }; await mkdir(values.out, { recursive: true }); let bad = 0;
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const limit = setTimeout(() => { console.log('TIME LIMIT'); browser.process()?.kill('SIGKILL'); process.exit(1); }, 90000);
try {
  const page = await browser.newPage(); await page.setViewport({ width: 1440, height: 900 }); watchErrors(page, 'steer', errors);
  await startGame(page, { hold: { ...S, kind: 'car' } }); await page.addStyleTag({ content: 'body > *:not(canvas) { visibility: hidden !important; }' });
  for (const type of values.types.split(',')) for (const key of values.keys.split(',')) {
    const [kind, id] = type.split('/'), jet = kind === 'jet', code = jet ? (key === 'A' ? 'ArrowLeft' : 'ArrowRight') : `Key${key}`;
    await page.evaluate(async (kind, id, S, jet) => { const g = game; g.setCam(0); g.vehicles.setType(kind, id); g.vehicles.switchTo(kind, { place: false }); const v = g.vehicles.current; v.reset(S.x, S.z, S.yaw); g.setCam(2); await new Promise(r => setTimeout(r, 900));
      if (jet) { v.pos.y += 400; v.mode = 'air'; v.v = 150; v.throttle = .7; v.vel.set(Math.sin(S.yaw), 0, Math.cos(S.yaw)).multiplyScalar(150); v.savePrev?.(); } else v.vel.set(Math.sin(S.yaw), 0, Math.cos(S.yaw)).multiplyScalar(9); }, kind, id, S, jet);
    await page.keyboard.down(code); await wait(jet ? 450 : 1000);
    const state = await page.evaluate(() => { const v = game.vehicles.current, q = v.renderQuat, f = v.pos.clone().set(0, 0, 1).applyQuaternion(q), l = v.pos.clone().set(1, 0, 0).applyQuaternion(q), lamps = []; v.mesh.traverse(o => { if (/^vehicle-signal-(left|right)$/.test(o.name)) lamps.push(o.name.slice(15) + (o.visible ? ' lit' : ' dark')); });
      return { key: game.input.steer, roll: game.input.jet.roll, heading: Math.atan2(f.x, f.z), leftWingUp: l.y, lamps, node: v.mesh.getObjectByName('signal-state')?.position.z }; });
    let turn = state.heading - S.yaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); const left = jet ? state.leftWingUp < 0 : turn > 0, ok = left === (key === 'A'); if (!ok) bad++;
    for (let i = 0; i < 40 && id === 'sports' && !(await page.evaluate(() => Math.abs(game.vehicles.current.mesh.getObjectByName('signal-state').position.z) > .5)); i++) await wait(20);     // the lit half of the flash
    await page.screenshot({ path: join(values.out, `steer-${id}-${key}.jpg`), type: 'jpeg', quality: 85 });
    console.log(type, key, ok ? 'ok' : 'WRONG WAY', JSON.stringify({ steer: state.key, roll: state.roll, turnedLeft: +turn.toFixed(2), leftWingUp: +state.leftWingUp.toFixed(2), lamps: state.lamps }));
    if (id === 'sports') { await page.evaluate(() => game.setCam(0)); await wait(150); for (let i = 0; i < 40 && !(await page.evaluate(() => Math.abs(game.vehicles.current.mesh.getObjectByName('signal-state').position.z) > .5)); i++) await wait(20); await page.screenshot({ path: join(values.out, `steer-${id}-${key}-behind.jpg`), type: 'jpeg', quality: 85 }); }
    await page.keyboard.up(code);
  }
  console.log('page errors', errors.length);
} finally { clearTimeout(limit); await Promise.race([browser.close(), wait(4000)]); browser.process()?.kill('SIGKILL'); }
process.exit(errors.length || bad ? 1 : 0);
