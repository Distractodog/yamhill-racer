// The start screen, loading bar, Continue, first drive, help and keyboard use, in a real browser (server needed: YR_URL).
//   node tools/start_test.mjs <picture directory> [part ...]     parts: new slow offline boot continue keys help (default: all)
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import puppeteer from 'puppeteer-core';
import { GAME_URL, watchErrors, openMenu } from './lib/startgame.mjs';
const [out = '.', ...chosen] = process.argv.slice(2);
await mkdir(out, { recursive: true });
const URL_ = GAME_URL + (GAME_URL.includes('?') ? '&' : '?') + 'nostats';
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const errors = [], wait = ms => new Promise(r => setTimeout(r, ms));
const known = { 'yr-welcome-hidden-1': '1' };             // a returning player
async function open(name, storage = {}, { ready = true, url = URL_ } = {}) {
  const context = await browser.createBrowserContext(), page = await context.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  if (name) watchErrors(page, name, errors);
  await page.evaluateOnNewDocument(s => { if (sessionStorage.seeded) return; sessionStorage.seeded = 1; for (const k in s) localStorage.setItem(k, s[k]); }, storage);
  page.shot = file => page.screenshot({ path: `${out}/${file}.png` });
  if (ready) { await page.goto(url); await started(page); }
  return page;
}
const started = page => page.waitForFunction(() => window.game?.sessionSpawn && !document.getElementById('start-screen').hidden, { timeout: 90000 });
const driving = (page, timeout = 90000) => page.waitForFunction(() => !game.sessionSpawn.blocked, { timeout });
const visible = (page, sel) => page.$eval(sel, el => el.getClientRects().length > 0);
const state = page => page.evaluate(() => { const v = game.vehicles.current; return { x: v.pos.x, z: v.pos.z, yaw: v.heading(), kind: v.kind, time: game.atmosphere.time, speed: v.vel.length() }; });
const angle = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const hold = async (page, key, ms) => { await page.keyboard.down(key); await wait(ms); await page.keyboard.up(key); };

const parts = {
  // empty storage: page open → one click → moving; then the whole first drive by its own prompts, and not again
  async new() {
    const page = await open('new', {}, { ready: false }), t0 = Date.now();
    await page.goto(URL_); await started(page); const t1 = Date.now();
    await wait(700); await page.shot('01-start-new-player');
    assert(await visible(page, '#start-welcome')); assert(!await visible(page, '#start-continue'));
    const t2 = Date.now(); await page.click('#start-drive'); await driving(page); const t3 = Date.now();
    await page.keyboard.down('KeyW'); await page.waitForFunction(() => game.car.vel.length() > 3, { timeout: 20000 }); const t4 = Date.now();
    console.log(`new player: page open → start screen ${t1 - t0} ms; click → placed ${t3 - t2} ms; → moving ${t4 - t2} ms`);
    const at = step => page.waitForFunction(s => game.firstDrive.step === s, { timeout: 15000 }, step).catch(() => { throw Error(`the first drive never reached "${step}"`); }), t5 = Date.now();
    await at('steer'); await page.keyboard.up('KeyW'); await page.shot('04-first-drive-steer');
    await page.keyboard.down('KeyW'); await hold(page, 'KeyA', 900); await page.keyboard.up('KeyW');
    await at('brake'); await hold(page, 'KeyS', 300); await at('reset'); await wait(200); await page.shot('05-first-drive-reset');
    await page.keyboard.press('KeyR'); await at('camera'); await page.keyboard.press('KeyC'); await at('map');
    await page.keyboard.press('KeyM'); await wait(300); assert(!await visible(page, '#first-drive'), 'hidden under the map'); await page.keyboard.press('KeyM');
    await at('end'); await wait(300); await page.shot('06-first-drive-end');
    console.log(`first drive finished in ${((Date.now() - t5) / 1000).toFixed(1)} s`);
    await page.waitForFunction(() => !game.firstDrive.active, { timeout: 15000 }); assert(!await visible(page, '#first-drive'));
    await page.reload(); await started(page);
    assert(!await visible(page, '#start-welcome'), 'the welcome text is shown once');
    await page.click('#start-drive'); await driving(page); await wait(500); assert(!await visible(page, '#first-drive'), 'does not come back');
    // replay from Help, and skip it with the button and with Esc
    for (const how of ['click', 'Escape']) {
      await openMenu(page); await page.click('#help-button'); await page.click('#help-first-drive'); await wait(300);
      assert(await visible(page, '#first-drive')); assert(!await visible(page, '#settings-panel'));
      if (how === 'click') await page.click('#first-drive button'); else await page.keyboard.press('Escape');
      await wait(200); assert(!await visible(page, '#first-drive'), 'skipped by ' + how);
    }
    // a new player can skip at once too
    const second = await open('skip'); await second.click('#start-drive'); await driving(second); await wait(400);
    assert(await visible(second, '#first-drive')); await second.shot('03-first-drive-start'); await second.click('#first-drive button');
    await second.reload(); await started(second); await second.click('#start-drive'); await driving(second); await wait(400); assert(!await visible(second, '#first-drive'));
  },
  // a slow line: the bar follows the real download
  async slow() {
    const page = await open('slow', known), cdp = await page.createCDPSession();
    await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: 700e3, uploadThroughput: 1e5 });
    await page.click('#start-drive'); const seen = []; let shot = false, t0 = Date.now();
    while (await page.evaluate(() => game.sessionSpawn.blocked)) {
      seen.push(await page.evaluate(() => [+document.getElementById('start-bar').getAttribute('aria-valuenow'), document.getElementById('start-detail').textContent]));
      if (!shot && seen.at(-1)[0] > 35) { shot = true; await page.shot('02-loading'); }
      assert(Date.now() - t0 < 60000, 'slow load took over a minute'); await wait(200);
    }
    const values = seen.map(s => s[0]), distinct = new Set(values).size;
    let still = 0, longest = 0; for (let i = 1; i < values.length; i++) { still = values[i] === values[i - 1] ? still + 1 : 0; longest = Math.max(longest, still); }
    console.log(`slow line: ${((Date.now() - t0) / 1000).toFixed(1)} s, ${distinct} different bar values, longest standstill ${(longest * .2).toFixed(1)} s, last ${JSON.stringify(seen.at(-1))}`);
    assert(values.every((v, i) => !i || v >= values[i - 1]), 'never goes back'); assert(distinct > 15); assert(longest * .2 < 4);
    assert(values.filter(v => v === 99).length * .2 < 2, 'not stuck at 99%');
  },
  // the internet drops half way: a message, then Try again; and by itself when it is back
  async offline() {
    for (const how of ['click', 'by itself']) {
      const page = await open('offline', known, { ready: false });
      if (how === 'click') await page.evaluateOnNewDocument(() => addEventListener('online', e => e.stopImmediatePropagation(), true));    // so only the button retries
      await page.goto(URL_); await started(page); const cdp = await page.createCDPSession(), net = (offline, speed) => cdp.send('Network.emulateNetworkConditions', { offline, latency: 40, downloadThroughput: speed, uploadThroughput: 1e5 });
      await cdp.send('Network.enable'); await net(false, 700e3); await page.click('#start-drive'); await wait(1500);
      const t0 = Date.now(); await net(true, 0); await page.waitForSelector('#start-error', { visible: true, timeout: 20000 });
      console.log(`offline (${how}): message after ${((Date.now() - t0) / 1000).toFixed(1)} s: ${await page.$eval('#start-problem', el => el.textContent)}`);
      assert(await page.evaluate(() => game.sessionSpawn.blocked));
      if (how === 'click') {
        await page.shot('07-connection-dropped'); await page.click('#start-retry');               // still offline: the message comes back
        await page.waitForSelector('#start-error', { hidden: true }); await page.waitForSelector('#start-error', { visible: true, timeout: 20000 });
      }
      await net(false, -1); if (how === 'click') await page.click('#start-retry');
      const t1 = Date.now(); await driving(page); console.log(`  driving ${((Date.now() - t1) / 1000).toFixed(1)} s after the internet is back`);
      assert(await page.evaluate(() => game.world.loadedAt(game.car.pos.x, game.car.pos.z)));
    }
  },
  // the internet is gone before the game itself has loaded
  async boot() {
    const page = await open('', known, { ready: false });                                          // its page errors are the point
    await page.setRequestInterception(true); let down = true;
    page.on('request', r => (down && /assets\/world\.json/.test(r.url()) ? r.abort('internetdisconnected') : r.continue()));
    await page.goto(URL_); await page.waitForSelector('#boot-retry', { visible: true, timeout: 30000 }); await page.shot('08-game-could-not-load');
    down = false; await page.click('#boot-retry'); await wait(500); await started(page); assert(!await page.$('#loading'));
    console.log('boot: message and Try again, then the start screen');
  },
  async continue() {
    const page = await open('continue', known); assert(!await visible(page, '#start-continue'));
    await page.click('#start-drive'); await driving(page);
    const go = (kind, x, z, yaw) => page.evaluate(async (kind, x, z, yaw) => { game.vehicles.switchTo(kind); const v = game.vehicles.current; v.reset(x, z, yaw); game.atmosphere.jump(1700); await new Promise(r => setTimeout(r, 700)); }, kind, x, z, yaw);
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('yr-last-place-1')));
    for (const [kind, x, z, yaw] of [['bike', -475, 100, 3.13], ['car', -481, 120, 0], ['jet', -476, 176, 3.12]]) {
      await go(kind, x, z, yaw); const before = await state(page);
      await page.reload(); await started(page); await wait(300); assert(await visible(page, '#start-continue'));
      if (kind === 'bike') await page.shot('09-start-returning-player');
      await page.click('#start-continue'); await driving(page); const now = await state(page);
      console.log(`continue ${kind}: ${Math.hypot(now.x - before.x, now.z - before.z).toFixed(2)} m, ${(angle(now.yaw, before.yaw) * 57.3).toFixed(1)}°, clock ${(now.time - before.time).toFixed(1)} s off`);
      assert.equal(now.kind, kind); assert(Math.hypot(now.x - before.x, now.z - before.z) < 2); assert(angle(now.yaw, before.yaw) < .1); assert(Math.abs(now.time - before.time) < 5);
      assert(!await visible(page, '#first-drive'));
    }
    // in the air and in a race the last safe place stays saved
    const kept = await saved(); await page.evaluate(() => { const v = game.vehicles.current; v.placeInAir(0, 900, 0, 0, 500); }); await wait(3600); assert.deepEqual([(await saved()).x, (await saved()).z], [kept.x, kept.z], 'not in the air');
    await page.evaluate(() => { game.vehicles.switchTo('car'); game.car.reset(-481, 120, 0); }); await wait(3600); const ground = await saved(); assert.equal(ground.kind, 'car');
    await page.evaluate(() => game.challenges.start(0)); await wait(4500); assert.deepEqual((await saved()).time, ground.time, 'not in a race'); await page.evaluate(() => game.challenges.quit());
    // (each page is closed after use: many at once slow each other down)
    // places that are no longer safe: inside the real Main Building and in a real campus pond → the campus, with a line of text
    const spots = await page.evaluate(() => { const w = game.world, out = {};
      for (let x = -900; x < -100; x += 5) for (let z = 0; z < 800; z += 5) { const p = game.lastPlace.problem(x, z); if (p && !out[p]) out[p] = [x, z]; } return out; });
    console.log('real unsafe spots', JSON.stringify(spots)); assert(spots['in a building'] && spots['in water']);
    const place = (x, z) => JSON.stringify({ x, z, yaw: 0, kind: 'bike', time: 700 });
    for (const why of ['in a building', 'in water']) {
      const p = await open(why, { ...known, 'yr-last-place-1': place(...spots[why]) }); await p.click('#start-continue'); await driving(p); await wait(500);
      const s = await state(p); assert(Math.hypot(s.x + 476, s.z - 146) < 3, why + ' → campus'); assert.equal(s.kind, 'car'); assert(await visible(p, '#first-drive'));
      if (why === 'in water') await p.shot('10-continue-moved-to-campus');
      await p.close();
    }
    for (const bad of ['{broken', place(99999, 0), JSON.stringify({ x: 'a' })]) { const p = await open('damaged', { ...known, 'yr-last-place-1': bad }); assert(!await visible(p, '#start-continue'), bad); await p.close(); }
    console.log('continue: unsafe and damaged places fall back');
  },
  // no mouse at all: start, drive, help tabs, first drive's Skip, and starting from the error message
  async keys() {
    const page = await open('keys', known), focus = () => page.evaluate(() => document.activeElement?.id || document.activeElement?.className || document.activeElement?.tagName);
    assert.equal(await focus(), 'start-drive'); await page.keyboard.press('Tab'); assert.notEqual(await focus(), 'start-drive');
    const order = []; for (let i = 0; i < 9; i++) { order.push(await page.evaluate(() => document.activeElement?.textContent.trim().slice(0, 12))); await page.keyboard.press('Tab'); }
    console.log('keys: Tab order after Drive:', JSON.stringify(order)); assert(!order.includes('Menu'), 'nothing hidden is reached'); assert(order.includes('Earth'));
    await page.keyboard.press('KeyW'); assert(await page.evaluate(() => game.sessionSpawn.blocked && game.keys.size === 0));
    await page.focus('#start-drive'); await page.keyboard.press('Space'); await driving(page); await hold(page, 'KeyW', 900); assert((await state(page)).speed > 3, 'W drives straight after');
    await page.keyboard.press('Tab'); assert.equal(await focus(), 'menu-button'); await page.keyboard.press('Enter'); await page.waitForSelector('#menu-panel', { visible: true });
    await page.focus('#help-button'); await page.keyboard.press('Enter'); await page.waitForSelector('#help-driving', { visible: true });
    await page.keyboard.press('Tab'); assert.equal(await focus(), 'help-tab-driving');
    for (const id of ['flying', 'races', 'multiplayer', 'building', 'driving']) { await page.keyboard.press('ArrowRight'); assert.equal(await focus(), 'help-tab-' + id); assert(await visible(page, '#help-' + id)); }
    await page.keyboard.press('Tab'); assert.equal(await focus(), 'help-first-drive'); await page.keyboard.press('Enter'); await wait(300); assert(await visible(page, '#first-drive'));
    for (let i = 0; i < 15 && !await page.evaluate(() => document.activeElement?.matches('#first-drive button')); i++) await page.keyboard.press('Tab');
    await page.keyboard.press('Space'); await wait(200); assert(!await visible(page, '#first-drive'));
    await hold(page, 'KeyW', 700); assert((await state(page)).speed > 2);
  },
  async help() {
    const page = await open('help', known); await page.click('#start-drive'); await driving(page); await openMenu(page); await page.click('#help-button');
    for (const id of ['driving', 'flying', 'races', 'multiplayer', 'building']) {
      await page.click('#help-tab-' + id); await wait(250); await page.shot('11-help-' + id);
      assert.deepEqual(await page.$$eval('#help-content [role=tabpanel]', els => els.filter(el => el.getClientRects().length).map(el => el.id)), ['help-' + id]);
      assert.deepEqual(await page.$$eval(`#help-${id} kbd`, els => els.filter(el => !el.textContent.trim()).length), 0);
    }
    // the other view of the same panel, and keys that do what help says
    await page.keyboard.press('Escape'); assert(!await visible(page, '#settings-panel')); await page.keyboard.press('KeyT'); await page.waitForSelector('#tuning-content', { visible: true });
    assert(!await visible(page, '#help-content')); await page.keyboard.press('KeyT'); assert(!await visible(page, '#settings-panel'));
    const does = async (key, read) => { const a = await page.evaluate(read); await page.keyboard.press(key); await wait(250); assert.notDeepEqual(await page.evaluate(read), a, key + ' does something'); };
    await does('KeyU', () => document.getElementById('speed-unit').textContent); await does('KeyU', () => document.getElementById('speed-unit').textContent);
    await does('KeyM', () => game.minimap.open); await does('KeyM', () => game.minimap.open); await does('KeyV', () => game.vehicles.open); await does('KeyV', () => game.vehicles.open);
    await does('KeyJ', () => game.challenges.menuOpen); await does('KeyJ', () => game.challenges.menuOpen);
  },
};
try {
  for (const name of chosen.length ? chosen : Object.keys(parts)) { const t = Date.now(); await parts[name](); console.log(`ok ${name} (${((Date.now() - t) / 1000).toFixed(0)} s)`); }
  assert.deepEqual(errors, []); console.log('PASS: start screen, no page errors');
} finally { await browser.close(); }
