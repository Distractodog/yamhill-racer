// The player's own controls in a real browser: changed keys, controller, photo mode, replay, options.
//   node tools/controls_test.mjs <picture directory> [part ...]     parts: keys pad (default: all); server: YR_URL
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import puppeteer from 'puppeteer-core';
import { GAME_URL, watchErrors, openMenu } from './lib/startgame.mjs';
const [out = '.', ...chosen] = process.argv.slice(2);
await mkdir(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true, protocolTimeout: 300000, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const errors = [], wait = ms => new Promise(r => setTimeout(r, ms)), SLOW = 180000;
async function open(name, storage = {}, before = null) {
  const page = await (await browser.createBrowserContext()).newPage();
  await page.setViewport({ width: 1440, height: 900 }); page.setDefaultTimeout(SLOW); watchErrors(page, name, errors);
  await page.evaluateOnNewDocument(s => { if (sessionStorage.seeded) return; sessionStorage.seeded = 1; for (const k in s) localStorage.setItem(k, s[k]); }, { 'yr-welcome-hidden-1': '1', ...storage });
  if (before) await page.evaluateOnNewDocument(before);
  page.shot = file => page.screenshot({ path: `${out}/${file}.png` });
  await page.goto(GAME_URL + '?nostats', { timeout: SLOW }); await drive(page);
  return page;
}
async function drive(page) {
  await page.waitForFunction(() => window.game?.sessionSpawn && !document.getElementById('start-screen').hidden);
  await page.click('#start-drive'); await page.waitForFunction(() => !game.sessionSpawn.blocked);
}
const text = (page, sel) => page.$eval(sel, el => el.textContent.replace(/\s+/g, ' ').trim());
const shown = (page, sel) => page.$eval(sel, el => el.getClientRects().length > 0);
const speed = page => page.evaluate(() => game.car.vel.length());
const until = (page, fn, what, timeout = 40000) => page.waitForFunction(fn, { timeout }).catch(() => { throw Error('never happened: ' + what); });

const parts = {
  // change keys on the Controls page, drive with them, see them in help and prompts, reload, reset
  async keys() {
    const page = await open('keys', { 'yr-builder-1': '{"enabled":true}' });
    const key = (action, slot) => `[data-action="${action}"] .cp-key:nth-of-type(${slot + 1})`;
    const change = async (action, code, slot = 0) => { await page.click(key(action, slot)); await page.keyboard.press(code); };
    await openMenu(page); await page.click('#controls-button'); await page.waitForSelector('.cp-row', { visible: true }); await wait(300); await page.shot('keys-1-page');
    await change('throttle', 'KeyI'); assert.equal(await text(page, key('throttle', 0)), 'I');
    await page.click(key('camera', 0)); await wait(100); await page.shot('keys-2-press-a-key'); await page.keyboard.press('KeyM');
    assert.match(await text(page, '.cp-status'), /already used for “Open \/ close the map”/); await page.shot('keys-3-clash');
    assert(!await page.evaluate(() => game.minimap.open), 'a key being chosen does nothing in the game');
    await page.evaluate(() => [...document.querySelectorAll('.cp-status button')].find(b => b.textContent === 'Keep it there').click()); assert.equal(await text(page, key('camera', 0)), 'C');
    await change('camera', 'KeyM'); await page.keyboard.press('Enter'); assert.equal(await text(page, key('camera', 0)), 'M'); assert.equal(await text(page, key('map', 0)), 'none');
    await change('map', 'KeyY'); await change('reset', 'Escape'); assert.equal(await text(page, key('reset', 0)), 'R');
    await change('reset', 'F5'); assert.match(await text(page, '.cp-status'), /browser/); await page.keyboard.press('Escape'); assert(await shown(page, '#controls-content'), 'Esc only stopped asking');
    await page.shot('keys-4-changed'); await page.click('#settings-close');
    // drive with it
    await page.keyboard.down('KeyI'); await until(page, () => game.car.vel.length() > 5, 'driving with I'); await page.keyboard.up('KeyI');
    await page.keyboard.down('KeyS'); await until(page, () => game.car.vel.length() < 1, 'braking'); await page.keyboard.up('KeyS'); await wait(1000);
    const still = await speed(page); await page.keyboard.down('KeyW'); await wait(1500); await page.keyboard.up('KeyW'); assert(await speed(page) < still + 1, 'W no longer drives');
    await page.keyboard.press('KeyY'); await until(page, () => game.minimap.open, 'the map on Y'); assert.match(await text(page, '#fullmap .fm-hint'), /Y or Esc to close/); await page.shot('keys-5-map'); await page.keyboard.press('KeyY');
    // help and prompts
    await openMenu(page); await page.click('#help-button'); assert.equal(await text(page, '#help-driving [data-key="throttle"]'), 'I / ↑'); assert.equal(await text(page, '#help-driving [data-key="map"]'), 'Y');
    await page.shot('keys-6-help'); await page.click('#help-first-drive'); await until(page, () => /Hold I/.test(document.querySelector('#first-drive p').textContent), 'the first drive says I'); await page.shot('keys-7-first-drive'); await page.keyboard.press('Escape');
    await page.keyboard.press('KeyV'); await wait(400); assert.match(await text(page, '.vp-help'), /^I\/S drive/); await page.keyboard.press('Escape');
    // after a reload, then all back
    await page.reload(); await drive(page); await page.keyboard.down('KeyI'); await until(page, () => game.car.vel.length() > 5, 'I after a reload'); await page.keyboard.up('KeyI');
    await openMenu(page); await page.click('#controls-button'); await page.waitForSelector('.cp-row', { visible: true }); await page.click('.cp-reset-all'); assert.equal(await text(page, key('throttle', 0)), 'W');
    await page.keyboard.press('Escape'); assert(!await shown(page, '#settings-panel')); assert.equal(await page.evaluate(() => localStorage.getItem('yr-keys-1')), null);
    // typing and the builder keep their protection
    await page.keyboard.press('KeyB'); await until(page, () => game.builder.open, 'the builder opens'); await page.keyboard.press('KeyM'); await page.keyboard.press('KeyR'); assert(!await page.evaluate(() => game.minimap.open)); await page.keyboard.press('KeyB'); await until(page, () => !game.builder.open, 'the builder closes');
    console.log('keys: changed, driven with, shown in help, first drive, map and vehicle picker, kept over a reload, reset');
  },
  // a simulated controller: wake it, drive, menus, a changed button
  async pad() {
    const page = await open('pad', {}, () => {
      const gp = window.simPad = { index: 0, id: 'Xbox (STANDARD GAMEPAD)', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), rumbles: [],
        vibrationActuator: { playEffect: (type, o) => { simPad.rumbles.push(o); return Promise.resolve(); } } };
      navigator.getGamepads = () => [gp];
    });
    const frames = n => page.evaluate(n => new Promise(done => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : done()); f(); }), n);
    const down = (i, value = 1) => page.evaluate((i, value) => { simPad.buttons[i] = { pressed: value > .5, value }; }, i, value);
    const tap = async (i, n = 1) => { while (n--) { await down(i); await frames(4); await down(i, 0); await frames(4); } };
    const focus = () => page.evaluate(() => document.activeElement.textContent.trim().slice(0, 40) || document.activeElement.id), axis = (i, v) => page.evaluate((i, v) => { simPad.axes[i] = v; }, i, v);
    await frames(5); await down(7); await until(page, () => game.car.vel.length() > 8, 'driving with the trigger'); await axis(0, .8); await frames(5); assert.equal(await page.evaluate(() => game.input.steer), .8); await axis(0, 0); await down(7, 0);
    await down(6); await until(page, () => game.car.vel.length() < 2, 'braking'); await down(6, 0); await tap(2);
    // ☰ Menu: down the list to Settings, open it, move a slider, back out
    await tap(9); assert(await shown(page, '#menu-panel')); const seen = [await focus()]; for (let i = 0; i < 6; i++) { await tap(13); seen.push(await focus()); } console.log('  menu by d-pad: ' + seen.join(' > '));
    assert(new Set(seen).size >= 6, 'every step moves'); await page.shot('pad-1-menu'); while (await focus() !== 'Settings') await tap(12); await tap(0); await until(page, () => !document.getElementById('settings-panel').hidden, 'Settings opens');
    let steps = 0; while (await focus() !== 'sound-master' && steps++ < 40) await tap(13); assert.equal(await focus(), 'sound-master'); const volume = () => page.$eval('#sound-master', el => +el.value), before = await volume(); await tap(before > 50 ? 14 : 15, 2); assert.notEqual(await volume(), before); await page.shot('pad-2-settings');
    await tap(1); assert(!await shown(page, '#settings-panel'), 'B goes back');
    // vehicle picker, race list, map
    await tap(15); await until(page, () => game.vehicles.open, 'the picker'); await wait(200); await tap(15); await page.shot('pad-3-vehicles'); await tap(0); await until(page, () => game.vehicles.current.kind === 'bike', 'the bike chosen'); assert(!await page.evaluate(() => game.input.handbrake));
    await tap(14); await until(page, () => game.challenges.menuOpen, 'the race list'); await tap(13); await tap(15); await page.shot('pad-4-races'); await tap(1); assert(!await page.evaluate(() => game.challenges.menuOpen));
    await tap(8); assert(await page.evaluate(() => game.minimap.open)); const zoom = await page.evaluate(() => game.minimap.targetZoom); await tap(12, 2); assert(await page.evaluate(() => game.minimap.targetZoom) > zoom); await tap(1); assert(!await page.evaluate(() => game.minimap.open));
    // change a button on the Controls page with the pad itself
    await tap(9); while (await focus() !== 'Controls') await tap(13); await tap(0); await page.waitForSelector('#controls-tab-pad', { visible: true }); await page.click('#controls-tab-pad'); await page.focus('[data-pad="camera"] .cp-key'); await tap(0); await page.shot('pad-5-press-a-button'); await tap(11);
    assert.match(await text(page, '.cp-status'), /already used for “Flip upright”/); await tap(0); assert.equal(await text(page, '[data-pad="camera"] .cp-key'), 'Right stick press'); await page.shot('pad-6-changed'); await tap(1);
    const fov = () => page.evaluate(() => game.camera.position.distanceTo(game.car.renderPos)), near = await fov(); await tap(11); await wait(600); assert(Math.abs(await fov() - near) > 1, 'the new button changes the camera');
    // a crash is felt
    await page.evaluate(() => { simPad.rumbles.length = 0; }); await tap(3); await page.evaluate(() => { const v = game.vehicles.current; v.pos.y += 9; v.vel.set(0, 0, 6); }); await until(page, () => simPad.rumbles.length > 0, 'rumble on a landing', 15000); console.log('  landing rumble', JSON.stringify(await page.evaluate(() => simPad.rumbles[0])));
  },
};
try {
  for (const name of chosen.length ? chosen : Object.keys(parts)) { const t = Date.now(); await parts[name](); console.log(`ok ${name} ${((Date.now() - t) / 1000).toFixed(0)} s`); }
  assert.deepEqual(errors, []); console.log('PASS');
} finally { await browser.close(); }
