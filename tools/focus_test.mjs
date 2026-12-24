// Closing the menu or any panel gives the keys back to the game: each panel is opened and closed with Esc, with ✕ and
// with the Menu button, then W + A + Space is held: the car must drift and nothing may open. Also Enter, Tab to the Menu
// button, the replay button, the finish of photo mode and a replay. Serve game/ at YR_URL, then (about 80 s; name parts for less):
//   node tools/focus_test.mjs [part ...]     settings help races vehicles garage mp share backup menu stage tab
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
import { startGame, openMenu, openItem, openSettings, holdCar, watchErrors } from './lib/startgame.mjs';
import { trackXZ, TRACK } from '../game/src/campustrack.js';
const only = process.argv.slice(2), wants = n => !only.length || only.includes(n), errors = [], failed = [];
const wait = ms => new Promise(r => setTimeout(r, ms)), dir = await mkdtemp(join(tmpdir(), 'yr-focus-')), file = join(dir, 'backup.json');
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', `--use-angle=${process.platform === 'win32' ? 'd3d11' : 'metal'}`] });
const limit = setTimeout(() => { console.log('Too slow: stopped'); browser.close(); }, 4 * 60000);
try {
  const page = await browser.newPage(); await page.setViewport({ width: 1440, height: 900 }); watchErrors(page, 'focus', errors);
  await startGame(page, { storage: { 'yr-first-drive-1': '1' } });
  await writeFile(file, await page.evaluate(async () => { const m = await import('./src/backup.js'); return m.makeBackup(localStorage).text; }));
  const [x, z] = trackXZ(-35, 0), spot = { x, z, yaw: Math.atan2(TRACK.ax[0], TRACK.ax[1]) }; await holdCar(page, spot);
  const open = () => page.evaluate(() => ['menu-panel', 'settings-panel', 'veh-menu', 'ch-menu', 'cosmetic-garage', 'mp-panel', 'share-panel', 'backup-panel'].filter(id => document.getElementById(id)?.getClientRects().length)
    .concat(game.stage ? 'stage' : [], game.minimap.open ? 'map' : [], document.querySelector('dialog[open]') ? 'dialog' : []));
  // what the player does next; the keys are real key presses
  const drives = async what => {
    await page.evaluate(({ x, z, yaw }) => { const c = game.vehicles.current; c.reset(x, z, yaw); c.vel.set(Math.sin(yaw) * 18, 0, Math.cos(yaw) * 18); game.drifted = false; clearInterval(game.watchDrift);
      game.watchDrift = setInterval(() => { if (c.drifting) game.drifted = true; }, 10); }, spot);
    for (const k of ['KeyW', 'KeyA', 'Space']) await page.keyboard.down(k);
    await wait(650); const s = await page.evaluate(() => ({ drifted: game.drifted, brake: game.input.handbrake, keys: [...game.keys].sort().join() })), opened = await open();
    for (const k of ['Space', 'KeyA', 'KeyW']) await page.keyboard.up(k);
    await page.keyboard.press('Enter'); await wait(80);
    const ok = s.drifted && s.brake && s.keys === 'KeyA,KeyW,Space' && !opened.length && !(await open()).length;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`, ok ? '' : JSON.stringify({ ...s, opened, later: await open() })); if (!ok) { failed.push(what); for (let i = 0; i < 3; i++) await page.keyboard.press('Escape'); }
  };
  const PANELS = {
    settings: ['#settings-panel', '#settings-close', () => openSettings(page, 'world')], help: ['#settings-panel', '#settings-close', () => openItem(page, 'help-button')],
    races: ['#ch-menu', '.rm-close', () => openItem(page, 'races-button')], vehicles: ['#veh-menu', '.vp-close', () => openItem(page, 'vehicles-button')],
    garage: ['#cosmetic-garage', '.garage-close', () => openItem(page, 'garage-button')],
    mp: ['#mp-panel', '#mp-close', () => openItem(page, 'mp-button')], share: ['#share-panel', '#share-panel header button', () => openItem(page, 'share-button')],
    backup: ['#backup-panel', '#backup-panel .backup-cancel', async () => { await openSettings(page, 'more'); await page.$eval('#backup-file', el => { el.value = ''; }); await (await page.$('#backup-file')).uploadFile(file); }],
    menu: ['#menu-panel', '#menu-button', () => openMenu(page)],
  };
  for (const [name, [panel, x, show]] of Object.entries(PANELS)) for (const way of wants(name) ? ['Esc', '✕', 'the Menu button'] : []) {
    if (name === 'menu' && way === '✕') continue;
    await show(); await page.waitForSelector(panel, { visible: true, timeout: 10000 });
    if (way === 'Esc') for (let i = 0; i < 3 && (await open()).length; i++) await page.keyboard.press('Escape');       // (the garage goes back to the picker first)
    else if (way === '✕') await page.click(x);
    else {
      // some panels cover the button: then it is pressed as a controller's menu button does it
      const free = await page.evaluate(() => { const b = document.getElementById('menu-button'), r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); });
      const press = () => free ? page.click('#menu-button') : page.evaluate(() => document.getElementById('menu-button').click());
      await press(); if ((await open()).includes('menu-panel')) await press();
    }
    await wait(80); await drives(`${name}, closed with ${way}`);
  }
  if (wants('stage')) {
    // a replay needs a few seconds to show, and every reset above starts it again
    const record = async () => { for (const k of ['KeyW', 'KeyA']) await page.keyboard.down(k); await wait(3000); for (const k of ['KeyA', 'KeyW']) await page.keyboard.up(k); };
    for (const id of ['photo-button', 'replay-button']) { if (id === 'replay-button') await record(); await openItem(page, id); await page.waitForFunction(() => game.stage); await wait(300); await page.keyboard.press('Escape'); await page.waitForFunction(() => !game.stage); await drives(`${id}, closed with Esc`); }
    await record(); await page.evaluate(() => { game.offer = setInterval(() => { document.getElementById('replay-offer').hidden = false; }, 5); }); await page.click('#replay-offer'); await page.waitForFunction(() => game.stage);
    await page.evaluate(() => { clearInterval(game.offer); document.getElementById('replay-offer').hidden = true; }); await page.click('.replay-done'); await page.waitForFunction(() => !game.stage); await drives('the replay button, closed with Done');
    // a button left focused by a click that opened nothing
    await page.evaluate(() => { const b = document.createElement('button'); b.id = 'plain'; b.textContent = 'x'; b.style.cssText = 'position:fixed;left:50%;top:80px;z-index:99'; b.onclick = () => { game.plain = (game.plain || 0) + 1; }; document.body.append(b); });
    await page.click('#plain'); await drives('an on-screen button after a click'); assert.equal(await page.evaluate(() => game.plain), 1, 'pressed once, by the mouse only'); await page.evaluate(() => document.getElementById('plain').remove());
  }
  if (wants('tab')) for (const key of ['Space', 'Enter']) {
    await openSettings(page, 'world'); await page.click('#settings-close');
    await page.keyboard.press('Tab'); assert.equal(await page.evaluate(() => document.activeElement.id), 'menu-button', 'Tab reaches the Menu button');
    await page.keyboard.press(key); await wait(80); assert.deepEqual(await open(), ['menu-panel'], `${key} opens the menu after Tab`); assert.equal(await page.evaluate(() => game.keys.size), 0);
    await page.keyboard.press('Escape'); await drives(`Tab, ${key}, Esc`);
  }
  assert.deepEqual(errors, []); assert.deepEqual(failed, []); console.log('PASS: the game has the keys after every panel');
} catch (e) { console.log(e.stack.split('\n').slice(0, 4).join('\n')); process.exitCode = 1; } finally { clearTimeout(limit); await browser.close(); await rm(dir, { recursive: true, force: true }); }
