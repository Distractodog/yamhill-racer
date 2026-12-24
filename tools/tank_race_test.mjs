// The Long Walk is too narrow for the tank: the race menu says so and offers the other cars, and no way of starting it leaves you in a tank.
//   YR_URL=http://127.0.0.1:<port>/ node tools/tank_race_test.mjs <dir for pictures>
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import puppeteer from 'puppeteer-core';
import { startGame, watchErrors } from './lib/startgame.mjs';
const out = process.argv[2] || 'tank-race-shots', errors = []; await mkdir(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 90000,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=' + (process.platform === 'win32' ? 'd3d11' : 'metal')] });
const limit = setTimeout(() => { console.log('TIME LIMIT'); browser.process()?.kill('SIGKILL'); process.exit(1); }, 240000);
try {
  const page = await browser.newPage(); await page.setViewport({ width: 1440, height: 790 }); watchErrors(page, 'tank race', errors);
  await startGame(page, { storage: { 'yr-vtype-1': '{"car":"tank"}', 'yr-first-drive-1': '1', 'yr-best-1': '{"long-walk":{"time":400,"splits":[],"date":"2026-12-01"}}' }, hold: { x: 387.57, z: 470.58, yaw: 0, kind: 'car' } });
  await page.evaluate(() => { window.LW = game.challenges.list.findIndex(c => c.id === 'long-walk'); });
  const now = () => page.evaluate(() => ({ type: game.vehicles.getType('car'), kind: game.vehicles.current.kind, model: game.vehicles.current.type, state: game.challenges.state, race: game.challenges.runInfo()?.id, note: document.getElementById('ch-split').textContent, menu: game.challenges.menuOpen }));
  const until = state => page.waitForFunction(s => game.challenges.state === s, { timeout: 60000 }, state);
  const tank = () => page.evaluate(() => { game.challenges.quit(); game.vehicles.setType('car', 'tank'); game.vehicles.switchTo('car'); });
  const step = (name, s) => console.log('ok', name, JSON.stringify(s));
  // the menu
  await page.evaluate(() => game.challenges.openMenu(LW)); await page.waitForFunction(() => document.querySelectorAll('#ch-menu .rm-other').length); await new Promise(r => setTimeout(r, 1500));
  const menu = await page.evaluate(() => ({ text: document.querySelector('#ch-menu .rm-detail').innerText, others: [...document.querySelectorAll('.rm-other')].map(b => b.textContent), off: document.querySelector('.rm-start').disabled, cards: [...document.querySelectorAll('.rm-card .rm-no')].length }));
  await page.screenshot({ path: `${out}/menu-tank.png` });
  assert.match(menu.text, /Too narrow for the tank/); assert(menu.off && menu.cards === 1 && menu.others.length === 6 && !menu.others.includes('Tank')); step('menu', menu);
  await page.keyboard.press('Enter'); assert.equal(await page.evaluate(() => document.activeElement.dataset.type), 'race'); assert.equal((await now()).state, 'idle');
  await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); await until('countdown');                    // the second one: the sports car
  let s = await now(); assert.equal(s.model, 'sports'); assert.equal(s.race, 'long-walk'); step('picked in the menu', s);
  // any other start (a start ring, "Next race", a time to beat, an old saved choice): the rally car, and the player is told
  await tank(); await page.evaluate(() => { game.challenges.start(LW); }); await until('countdown'); await new Promise(r => setTimeout(r, 500));
  s = await now(); assert.equal(s.model, 'rally'); assert.match(s.note, /Too narrow for the tank\. You drive the rally car/); step('started directly', s); await page.screenshot({ path: `${out}/swapped.png` });
  await page.keyboard.press('Backspace'); await page.waitForFunction(() => game.challenges.state === 'placing'); await until('countdown'); s = await now(); assert.equal(s.model, 'rally'); step('restart', s);
  // sitting on a bike with the tank as the saved car
  await tank(); await page.evaluate(() => { game.vehicles.switchTo('bike'); game.challenges.start(LW); }); await until('countdown'); s = await now(); assert.equal(s.model, 'rally'); assert.equal(s.kind, 'car'); step('from a bike', s);
  // left while it loads: back in the tank, where it was
  await tank(); const back = await page.evaluate(() => { const p = game.car.pos.clone(); game.challenges.start(LW); const inside = game.vehicles.getType('car'); game.challenges.quit(); return { inside, after: game.vehicles.current.type, moved: game.car.pos.distanceTo(p) }; });
  assert.equal(back.inside, 'rally'); assert.equal(back.after, 'tank'); assert(back.moved < .01); step('left while loading', back);
  // a multiplayer start, as mp/racecore.js begins it
  await page.evaluate(() => { const c = game.challenges.list[LW], at = performance.now() + 9000; game.challenges.start(LW, { mp: true, grid: c.start, gridCount: 2, sync: { at, now: () => performance.now() } }); });
  await page.waitForFunction(() => ['countdown', 'running'].includes(game.challenges.state), { timeout: 60000 }); s = await now(); assert.equal(s.model, 'rally'); step('multiplayer start', s);
  // a swap that is refused (wrecked online): no race rather than a stuck tank
  await tank(); await page.evaluate(() => { const v = game.vehicles; v._set = v.setType; v.setType = () => false; game.challenges.start(LW); }); await page.waitForFunction(() => game.challenges.state === 'idle', { timeout: 60000 });
  s = await page.evaluate(() => { const v = game.vehicles; v.setType = v._set; return { type: v.current.type, msg: v.current.msg }; }); assert.equal(s.type, 'tank'); step('swap refused', s);
  // the tank still races elsewhere
  await tank(); await page.evaluate(() => { game.challenges.start(game.challenges.list.findIndex(c => c.id === 'sheridan')); }); await until('countdown'); s = await now(); assert.equal(s.model, 'tank'); step('another race', s);
  await tank(); await page.evaluate(() => { game.vehicles.setType('jet', 'fighter'); game.vehicles.switchTo('jet'); }); await new Promise(r => setTimeout(r, 400));
  assert.match(await page.evaluate(() => document.getElementById('info').textContent), /^Fighter jet/); step('fighter name', await page.evaluate(() => document.getElementById('info').textContent));
  await page.screenshot({ path: `${out}/fighter-name.png` });
  assert.deepEqual(errors, []); console.log('PASS tank kept out of The Long Walk, page errors 0');
} finally { clearTimeout(limit); await Promise.race([browser.close(), new Promise(r => setTimeout(r, 4000))]); browser.process()?.kill('SIGKILL'); }
