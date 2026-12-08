// Autoland in the real game (needs the server: YR_URL, default http://127.0.0.1:8173/). Run it through the heavy gate.
//   node tools/autoland_browser_test.mjs [--out /tmp]
// A fighter is put in the air 1,500 m over the farmland west of McMinnville at 600 km/h, the HUD's LAND button must be
// showing; K is pressed and the game runs in real time until autoland lets go. Records the phases and the HUD text once
// a second; screenshots: the button before (yr-autoland-button.png), the final approach (yr-autoland-approach.png) and
// stopped on the road (yr-autoland-landed.png). Fails on page errors, no 'Landed', not stopped on asphalt, a crash.
import puppeteer from 'puppeteer-core';
import { startGame, holdCar, watchErrors } from './lib/startgame.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const OUT = arg('out', '/tmp').replace(/\/$/, '');
const START = { x: 14500, z: -10500, yaw: Math.PI / 2, alt: 1500, kmh: 600 };
const errors = [];
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new', args: ['--window-size=1280,800', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
let ok = false;
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  watchErrors(page, 'game', errors);
  await startGame(page);
  await holdCar(page, { x: START.x, z: START.z, yaw: START.yaw, kind: 'jet' });
  await page.evaluate(S => {
    game.vehicles.setType?.('jet', 'fighter');
    const v = game.vehicles.current;
    v.placeInAir(S.x, game.world.heightAt(S.x, S.z) + S.alt, S.z, S.yaw, S.kmh);
    v.safe = [];
  }, START);
  const state = () => page.evaluate(() => {
    const v = game.vehicles.current, a = game.autoland.pilot, b = document.getElementById('autoland-btn');
    return { t: performance.now() / 1000, active: a.active, phase: a.phase, result: a.result, msg: a.msg, mode: v.mode, type: v.type,
      kmh: Math.round(v.vel.length() * 3.6), agl: Math.round(v.agl ?? 0), dist: Math.round(a.distance), surface: game.world.surfaceAt(v.pos.x, v.pos.z),
      button: b && b.style.display !== 'none' ? b.textContent : null };
  });
  await new Promise(r => setTimeout(r, 2000));
  let s = await state();
  console.log(`start: ${s.type} ${s.mode} ${s.kmh} km/h ${s.agl} m up · button: ${s.button}`);
  if (s.button !== 'LAND') throw Error(`LAND button not showing (${s.button})`);
  await page.screenshot({ path: `${OUT}/yr-autoland-button.png` });
  await page.keyboard.press('KeyK');
  const t0 = s.t, deadline = Date.now() + 15 * 60 * 1000;
  let shotApproach = false, lastLog = '', crashed = false;
  do {
    await new Promise(r => setTimeout(r, 1000));
    s = await state();
    if (s.mode === 'crashed') crashed = true;
    const line = `${s.phase} ${s.button || ''}`;
    if (line !== lastLog || Math.round(s.t - t0) % 30 === 0) console.log(`  ${(s.t - t0).toFixed(0)} s · ${s.phase} · ${s.mode} ${s.kmh} km/h ${s.agl} m · ${s.button || '-'}`);
    lastLog = line;
    if (!shotApproach && s.active && s.phase === 'final' && s.dist < 2500) { await page.screenshot({ path: `${OUT}/yr-autoland-approach.png` }); shotApproach = true; }
  } while ((s.active || s.result === null) && !crashed && Date.now() < deadline);
  await new Promise(r => setTimeout(r, 1000));
  await page.screenshot({ path: `${OUT}/yr-autoland-landed.png` });
  s = await state();
  console.log(`end after ${(s.t - t0).toFixed(0)} s: ${s.result} '${s.msg}' · ${s.mode} ${s.kmh} km/h · surface ${s.surface} · approach shot ${shotApproach}`);
  ok = !crashed && s.result === 'landed' && s.mode === 'ground' && s.kmh < 2 && s.surface === 3 && shotApproach && !errors.length;
} catch (e) { console.log('ERROR', e.message); }
await browser.close();
console.log(ok ? `ok · screenshots ${OUT}/yr-autoland-{button,approach,landed}.png` : `FAILED${errors.length ? ` · page errors: ${errors.join('; ')}` : ''}`);
process.exit(ok ? 0 : 1);
