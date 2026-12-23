// Search, fast travel, shared links and backup in a real browser (server needed: YR_URL; relay for mp: YR_MP_RELAY).
//   node tools/travel_browser_test.mjs <picture directory> [part ...]   parts: search travel offline race mp link badlink backup text (default: all)
import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import puppeteer from 'puppeteer-core';
import { GAME_URL, RELAY_URL, startGame, watchErrors, openMenu } from './lib/startgame.mjs';
const [out = '.', ...chosen] = process.argv.slice(2);
await mkdir(out, { recursive: true });
const URL_ = GAME_URL + '?nostats', wait = ms => new Promise(r => setTimeout(r, ms)), errors = [];
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
async function fresh(name) {
  const context = await browser.createBrowserContext(), page = await context.newPage();
  await page.setViewport({ width: 1440, height: 900 }); watchErrors(page, name, errors);
  await page.evaluateOnNewDocument(() => performance.setResourceTimingBufferSize(5000));
  page.shot = file => page.screenshot({ path: `${out}/${file}.png` });
  return page;
}
const play = async (name, options = {}) => startGame(await fresh(name), { url: URL_, ...options });
const visible = (page, sel) => page.$eval(sel, el => el.getClientRects().length > 0).catch(() => false);
const note = page => page.$eval('.fp-note', el => el.textContent);
const BIG = { 'yr-comfort-1': '{"text":1.5}' };
// keyboard only: the search key, the words, and the first result is there
async function type(page, text) {
  await page.keyboard.press('Slash'); await page.waitForSelector('.fp input', { visible: true, timeout: 20000 });
  await page.waitForFunction(() => document.activeElement?.matches('.fp input'), { timeout: 5000 });
  await page.keyboard.type(text);
  return page.$$eval('#fp-list li', rows => rows.map(r => [r.firstChild.textContent, r.querySelector('span').textContent]));
}
const openLink = async (url, name) => { const p = await fresh(name); await p.goto(url); await p.waitForFunction(() => window.game?.sessionSpawn && !document.getElementById('start-screen').hidden, { timeout: 90000 }); await wait(700); return p; };
const arrived = page => page.waitForFunction(() => !game.sessionSpawn.blocked && !game.minimap.open, { timeout: 60000 });
// the vehicle against the road under it: metres from the middle line, degrees off its direction, how level and how still
const standing = page => page.evaluate(async () => {
  const v = game.vehicles.current; await new Promise(r => setTimeout(r, 1200));
  let best = { off: Infinity }; const { x, z } = v.pos, yaw = v.heading();
  for (const t of game.world.tiles.values()) for (const p of t.sourcePaths) for (let i = 1; i < p.pts.length; i++) {
    const [ax, az] = p.pts[i - 1], dx = p.pts[i][0] - ax, dz = p.pts[i][1] - az, l = dx * dx + dz * dz; if (!l) continue;
    const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)), off = Math.hypot(ax + u * dx - x, az + u * dz - z);
    if (off < best.off) best = { off, w: p.w, kind: p.kind, turned: Math.asin(Math.min(1, Math.abs(Math.sin(yaw) * dz - Math.cos(yaw) * dx) / Math.sqrt(l))) * 57.3 };
  }
  return { ...best, x, z, vehicle: v.kind, surface: game.world.surfaceAt(x, z), up: 1 - 2 * (v.quat.x ** 2 + v.quat.z ** 2), kmh: v.vel.length() * 3.6, grounded: v.kind === 'jet' ? v.mode === 'ground' : v.grounded, gap: v.pos.y - game.world.heightAt(x, z) };
});
function onRoad(s, what) {
  assert(s.off <= s.w / 2 && [2, 3, 4].includes(s.surface), `${what}: on the road ${JSON.stringify(s)}`); assert(s.turned < 8, `${what}: along the road ${JSON.stringify(s)}`);
  assert(s.up > .95 && s.grounded && s.gap < 4 && s.kmh < 15, `${what}: standing ${JSON.stringify(s)}`);
}
const parts = {
  async search() {
    const page = await play('search');
    assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').filter(r => /places\.json|placepanel|placeindex/.test(r.name)).length), 0, 'nothing of the search is loaded before it is used');
    const t = Date.now(), rows = await type(page, 'v main street sheridan');
    console.log(`search: open and typed in ${Date.now() - t} ms; list ${await page.evaluate(() => { const r = performance.getEntriesByType('resource').find(r => r.name.endsWith('places.json')); return `${r.decodedBodySize} bytes in ${r.duration.toFixed(0)} ms`; })}`);
    assert.equal(rows.length, 0, 'an extra letter that fits nothing'); assert.match(await note(page), /Nothing found/); await page.shot('search-nothing');
    assert(!await page.evaluate(() => game.vehicles.open || game.garage.open), 'typed letters are not game keys');
    await page.keyboard.press('Escape'); assert(!await visible(page, '.fp')); assert(await page.evaluate(() => game.minimap.open), 'Esc closes the search first');
    await type(page, ''); await wait(900); await page.shot('search-empty'); await page.keyboard.press('Escape');
    const found = await type(page, 'main street sheridan'); await wait(1500); await page.shot('search-street');
    assert.match(found[0].join(' '), /Main Street.*Sheridan/);
    await page.keyboard.press('ArrowDown'); assert.equal(await page.$eval('#fp-list [aria-selected=true]', el => el.id), 'fp-1'); await page.keyboard.press('ArrowUp');
    await page.keyboard.down('Shift'); await page.keyboard.press('Enter'); await page.keyboard.up('Shift');
    const pin = await page.evaluate(() => game.minimap.pin), place = await page.evaluate(() => game.placePanel.index.find('main street sheridan', { from: game.car.pos })[0]);
    assert.deepEqual([pin.x, pin.z], [place.x, place.z]); await wait(900); await page.shot('search-pin-set');
    await page.keyboard.press('Escape'); assert(!await page.evaluate(() => game.minimap.open));
    // from the start screen as well, with the keyboard
    const start = await fresh('search at start'); await start.goto(URL_); await start.waitForFunction(() => window.game?.sessionSpawn && !document.getElementById('start-screen').hidden, { timeout: 90000 });
    await type(start, 'amity'); await wait(1200); await start.shot('search-start-screen');
    await start.keyboard.press('Enter'); await arrived(start); const s = await standing(start); onRoad(s, 'start in Amity');
    assert(Math.hypot(s.x - 18620, s.z + 560) < 400); await wait(800); await start.shot('travel-start-amity');
  },
  // keyboard only: a street, a town, a landmark, a race start; by bike and by plane; the pin's own button
  async travel() {
    const page = await play('travel');
    const go = async (text, file, kind = null) => {
      if (kind) await page.evaluate(k => game.vehicles.switchTo(k), kind);
      await type(page, text); const place = await page.evaluate(t => game.placePanel.index.find(t, { from: game.vehicles.current.pos })[0], text), t = Date.now();
      await page.keyboard.press('Enter'); await wait(120); const card = await page.$eval('.fp-trip', el => !el.hidden && el.firstChild.textContent);
      if (file === 'town') await page.shot('travel-loading');
      await arrived(page); const took = Date.now() - t, s = await standing(page); onRoad(s, text);
      const far = Math.hypot(s.x - place.x, s.z - place.z);
      console.log(`${text} (${s.vehicle}): ${place.name} ${place.where} in ${took} ms, ${far.toFixed(0)} m from it, ${s.off.toFixed(1)} m off the middle of a ${s.w} m ${s.kind} road, ${s.turned.toFixed(1)}° off; card "${card}"`);
      if (place.type === 'street') assert(far < 25); else assert(far < 500);
      assert(await page.$eval('.fp-trip', el => el.hidden)); await wait(600); await page.shot('travel-' + file); return place;
    };
    await go('ne 3rd street mcminnville', 'street'); await go('carlton', 'town'); await go('hotel oregon', 'landmark'); await go('willamina main', 'street2');
    const race = await go('long walk climb', 'race-start', 'bike'); assert.equal(race.type, 'race'); await page.keyboard.press('Escape');
    await go('sheridan', 'plane', 'jet');
    await page.evaluate(() => { game.vehicles.switchTo('car'); game.minimap.setPin({ x: 12000, z: -3000 }); }); await page.keyboard.press('KeyM'); await page.waitForSelector('[data-pin]', { visible: true }); await wait(400); await page.shot('travel-pin-button');
    await page.click('[data-pin]'); await arrived(page); onRoad(await standing(page), 'pin');
  },
  // the internet is gone on the way: it says so, and goes back to where it was as soon as that ground is there again
  async offline() {
    const page = await play('offline'), at = () => page.evaluate(() => ({ x: game.car.pos.x, z: game.car.pos.z }));
    const before = await at(); await page.setOfflineMode(true); await type(page, 'lafayette').catch(() => {});
    assert(!await visible(page, '.fp'), 'the list itself needs the internet once'); await page.setOfflineMode(false); await page.keyboard.press('Escape');
    await type(page, 'lafayette'); await page.setOfflineMode(true); await page.keyboard.press('Enter');
    await page.waitForFunction(() => !game.sessionSpawn.loading && !document.getElementById('first-drive').hidden, { timeout: 45000 });
    const said = await page.$eval('#first-drive p', el => el.textContent); await page.shot('travel-offline'); assert.match(said, /internet/);
    const held = await page.evaluate(() => game.respawnHold.blocked); await page.setOfflineMode(false);
    await page.waitForFunction(() => !game.respawnHold.blocked, { timeout: 60000 }); await wait(500); const after = await at(), off = Math.hypot(after.x - before.x, after.z - before.z);
    console.log(`offline: "${said}" ${held ? 'waited for the ground, then ' : ''}${off.toFixed(1)} m from before`); assert(off < 5); assert(await page.evaluate(() => game.world.loadedAt(game.car.pos.x, game.car.pos.z)));
  },
  async race() {
    const page = await play('race'); await page.evaluate(() => game.challenges.start(0)); await page.waitForFunction(() => game.challenges.state === 'running', { timeout: 60000 });
    await type(page, 'sheridan'); assert.match(await note(page), /race/); assert(await page.$eval('.fp-go', el => el.disabled)); await wait(500); await page.shot('travel-refused-race');
    const x = await page.evaluate(() => game.car.pos.x); await page.keyboard.press('Enter'); await wait(500);
    assert(await page.evaluate(() => game.minimap.open && !game.sessionSpawn.blocked && game.challenges.state === 'running')); assert(Math.abs(await page.evaluate(() => game.car.pos.x) - x) < 60);
  },
  // a host and a guest: allowed, then switched off by the host for both, then on again
  async mp() {
    const [host, guest] = await Promise.all([play('host', { relay: RELAY_URL, storage: { 'yr-mp-name-1': 'Hosty' } }), play('guest', { relay: RELAY_URL, storage: { 'yr-mp-name-1': 'Guesty' } })]);
    for (const p of [host, guest]) await p.waitForFunction(() => game.multiplayer.mp?.host, { timeout: 30000 });
    await openMenu(host); await host.click('#mp-button'); await host.waitForSelector('#mp-host:not(:disabled)', { visible: true }); await host.click('#mp-host'); await host.waitForSelector('#mp-travel', { visible: true, timeout: 20000 });
    assert(await host.$eval('#mp-travel', el => el.checked), 'on by default'); await host.click('#mp-anyone'); await wait(300);
    await openMenu(guest); await guest.click('#mp-button'); await guest.waitForSelector('#mp-games button:not(:disabled)', { visible: true, timeout: 20000 }); await guest.click('#mp-games button'); await guest.waitForFunction(() => game.multiplayer.mp.inGame, { timeout: 20000 });
    await wait(500); await host.click('#mp-travel'); await wait(500); await host.shot('mp-host-switch'); assert.equal(await guest.$eval('#mp-travel', el => el.checked), false); await guest.shot('mp-guest-view');
    for (const p of [host, guest]) { await p.keyboard.press('Escape'); await type(p, 'sheridan'); assert.match(await note(p), /host/); await p.keyboard.press('Enter'); await wait(300); assert(await p.evaluate(() => game.minimap.open && !game.sessionSpawn.blocked)); }
    await wait(500); await guest.shot('travel-refused-host'); await guest.keyboard.press('Escape'); await guest.keyboard.press('Escape');
    await host.evaluate(() => { game.minimap.toggle(false); game.multiplayer.menu.world.setTravel(true); }); await wait(500);
    await type(guest, 'sheridan'); await guest.keyboard.press('Enter'); await arrived(guest); onRoad(await standing(guest), 'guest, allowed again');
  },
  // share, then open the link in a new profile: the same place, heading and vehicle, only after a click; and bad links
  async link() {
    const page = await play('share'), where = p => p.evaluate(() => { const v = game.vehicles.current; return { x: v.pos.x, z: v.pos.z, yaw: v.heading(), kind: v.kind, type: game.vehicles.getType(v.kind) }; });
    const share = async p => { await openMenu(p); await p.click('#share-button'); await p.waitForSelector('#share-panel', { visible: true, timeout: 20000 }); const link = await p.$eval('#share-panel input', el => el.value); return link; };
    assert(!await page.evaluate(() => performance.getEntriesByType('resource').some(r => /sharelink|sharepanel/.test(r.name))), 'not loaded before it is used');
    await page.evaluate(async () => { game.vehicles.setType('bike', 'sport'); game.vehicles.switchTo('bike'); game.vehicles.current.reset(-476, 146, 2.2); await new Promise(r => setTimeout(r, 1500)); });
    const from = await where(page), link = await share(page); console.log('link:', link); await page.shot('share-panel');
    await page.click('#share-panel .start-main'); await wait(300); assert.match(await page.$eval('#share-panel [role=status]', el => el.textContent), /Copied|copy it/);
    await page.keyboard.press('Escape'); assert(!await visible(page, '#share-panel'));
    await page.evaluate(() => game.vehicles.switchTo('jet')); await page.evaluate(() => game.vehicles.current.placeInAir(-400, 900, 300, 0, 500)); const air = await share(page); assert.match(await page.$eval('#share-panel p', el => el.textContent), /nearest road/); console.log('from the air:', air); await page.keyboard.press('Escape');
    const guest = await openLink(link, 'link');
    assert(await guest.evaluate(() => game.sessionSpawn.blocked), 'nothing starts by itself'); assert(await visible(guest, '#start-shared')); assert.equal(await guest.evaluate(() => document.activeElement.id), 'start-shared'); await guest.shot('link-start-screen');
    await wait(1500); assert(await guest.evaluate(() => game.sessionSpawn.blocked)); await guest.keyboard.press('Enter'); await guest.waitForFunction(() => !game.sessionSpawn.blocked, { timeout: 60000 }); await wait(1000);
    const now = await where(guest), turned = Math.abs(Math.atan2(Math.sin(now.yaw - from.yaw), Math.cos(now.yaw - from.yaw))) * 57.3;
    console.log(`opened: ${Math.hypot(now.x - from.x, now.z - from.z).toFixed(2)} m and ${turned.toFixed(1)}° from the shared spot, ${now.kind} ${now.type}`); await guest.shot('link-started');
    assert(Math.hypot(now.x - from.x, now.z - from.z) < 1.5 && turned < 3 && now.kind === 'bike' && now.type === 'sport'); assert.equal(await guest.evaluate(() => location.hash), '', 'a reload is a normal start');
  },
  async badlink() {
    const open = openLink, where = p => p.evaluate(() => { const v = game.vehicles.current; return { x: v.pos.x, z: v.pos.z, type: game.vehicles.getType(v.kind) }; });
    // no sense: the normal start screen, and Drive works; unsafe once loaded (the real Main Building, a real pond): the campus
    const bad = await open(URL_ + '#spot=999999,abc,1,boat-race', 'bad link'); assert(!await visible(bad, '#start-shared')); assert(await visible(bad, '#start-bad-link')); await bad.shot('link-bad');
    await bad.click('#start-drive'); await bad.waitForFunction(() => !game.sessionSpawn.blocked, { timeout: 60000 });
    const spots = await bad.evaluate(() => { const out = {}; for (let x = -900; x < -100; x += 5) for (let z = 0; z < 800; z += 5) { const p = game.lastPlace.problem(x, z); if (p && !out[p]) out[p] = [x, z]; } return out; }); await bad.browserContext().close();
    for (const why of ['in a building', 'in water']) {
      const p = await open(`${URL_}#spot=${spots[why].join()},0,car-tank`, why); await p.click('#start-shared'); await p.waitForFunction(() => !game.sessionSpawn.blocked, { timeout: 60000 }); await wait(400); const s = await where(p);
      const said = await p.$eval('#first-drive p', el => el.textContent); console.log(`${why} ${spots[why]}: ${said}`); assert(Math.hypot(s.x + 476, s.z - 146) < 5); assert.equal(s.type, 'race'); assert.match(said, /not safe/); await p.browserContext().close();
    }
  },
  // saved from Settings, everything cleared, loaded back in: the same; a damaged file and Cancel change nothing
  async backup() {
    const { SAMPLE } = await import('./backup_test.mjs'), dir = resolve(out, 'backup-files-' + process.pid); await mkdir(dir, { recursive: true });
    const kept = { 'yr-mp-name-1': 'Private', 'yr-pin-1': '{"x":1,"z":2}' };
    const page = await play('backup'), cdp = await page.createCDPSession();
    const restart = async () => { await page.reload(); await page.waitForFunction(() => window.game?.sessionSpawn && !document.getElementById('start-screen').hidden, { timeout: 90000 }); await page.click('#start-drive'); await page.waitForFunction(() => !game.sessionSpawn.blocked, { timeout: 60000 }); };
    await page.evaluate(all => { localStorage.clear(); for (const k in all) localStorage.setItem(k, all[k]); }, { ...SAMPLE, ...kept }); await restart();
    await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir, browserContextId: page.browserContext().id });
    const stored = () => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map(k => [k, localStorage.getItem(k)])));
    const mine = all => Object.fromEntries(Object.keys(SAMPLE).map(k => [k, all[k]]));
    const said = () => page.waitForFunction(() => document.querySelector('#backup-content [role=status]').textContent, { timeout: 20000 }).then(h => h.jsonValue());
    const openSettings = async () => { await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Backquote'); if (!await visible(page, '#backup-save')) { await openMenu(page); await page.click('#settings-button'); } await page.$eval('#backup-content', el => el.scrollIntoView({ block: 'end' })); await wait(300); };
    const choose = async file => { const [chooser] = await Promise.all([page.waitForFileChooser(), page.click('#backup-load')]); await chooser.accept([file]); };
    assert(!await page.evaluate(() => performance.getEntriesByType('resource').some(r => /backup/.test(r.name))), 'not loaded before it is used');
    const before = await stored(); await openSettings(); await page.shot('backup-settings');
    for (const f of await readdir(dir)) await rm(`${dir}/${f}`);
    await page.click('#backup-save'); console.log('backup:', await said()); let files = []; for (let i = 0; i < 50 && !(files = (await readdir(dir)).filter(f => f.endsWith('.json'))).length; i++) await wait(100);
    const file = `${dir}/${files[0]}`, text = await readFile(file, 'utf8'); console.log(`file ${files[0]}: ${text.length} bytes`); assert(!/Private|yr-mp|yr-visitor|yr-pin|space/.test(text)); await page.shot('backup-saved');
    await writeFile(`${dir}/damaged.txt`, text.slice(0, -400)); await choose(`${dir}/damaged.txt`); assert.match(await said(), /damaged.*Nothing was changed/); await wait(200); await page.shot('backup-damaged'); { const now = await stored(), differ = Object.keys({ ...now, ...before }).filter(k => now[k] !== before[k]); console.log('changed meanwhile:', differ); assert(differ.every(k => ['yr-last-place-1', 'yr-graphics-2'].includes(k)), 'only what the game saves by itself while it runs: ' + differ); }
    // cleared, as on another computer
    await page.evaluate(() => localStorage.clear()); await restart();
    const empty = await stored(); assert(!empty['yr-best-1'] && !empty['yr-builder-1']); await openSettings(); await choose(file); await page.waitForSelector('#backup-panel', { visible: true, timeout: 20000 }); await wait(300);
    console.log('summary:', await page.$$eval('#backup-panel tr', rows => rows.map(r => [...r.children].map(c => c.textContent).join(' | ')))); assert(!/space|extra|unlock/i.test(await page.$eval('#backup-panel', el => el.textContent))); await page.shot('backup-summary');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Cancel'); await page.keyboard.press('Enter'); assert(!await visible(page, '#backup-panel')); assert.deepEqual(mine(await stored()), mine(empty), 'Cancel changes nothing');
    await openSettings(); await choose(file); await page.waitForSelector('#backup-panel', { visible: true }); await page.keyboard.press('Tab');
    await Promise.all([page.waitForNavigation({ timeout: 60000 }), page.keyboard.press('Enter')]); await page.waitForFunction(() => window.game?.sessionSpawn && !document.getElementById('start-screen').hidden, { timeout: 90000 });
    const after = await stored(); for (const k of Object.keys(SAMPLE)) assert.deepEqual(JSON.parse(/^[[{]/.test(after[k]) ? after[k] : JSON.stringify(after[k])), JSON.parse(/^[[{]/.test(before[k]) ? before[k] : JSON.stringify(before[k])), k);
    assert(!after['yr-mp-name-1']);
    const live = await page.evaluate(() => ({ best: Object.keys(game.challenges.best()).length, medals: game.challenges.medals.all(), big: document.documentElement.classList.contains('big-text') || document.body.classList.contains('big-text'), speed: document.getElementById('units-select').value, tuned: game.tuning?.topSpeed })); console.log('in the game:', JSON.stringify(live));
    assert(live.best === 2 && live.medals['long-walk'] === 'gold' && live.big && live.speed === 'imperial'); await rm(dir, { recursive: true });
  },
  // every new screen with the largest text, and the backup with normal text; nothing may hang over the edge of the window
  async text() {
    const { SAMPLE } = await import('./backup_test.mjs'), { makeBackup } = await import('../game/src/backup.js'), dir = resolve(out, 'text-files-' + process.pid); await mkdir(dir, { recursive: true });
    const { 'yr-comfort-1': _, ...sample } = SAMPLE; await writeFile(`${dir}/b.json`, makeBackup({ getItem: k => SAMPLE[k] ?? null }).text); await writeFile(`${dir}/bad.json`, 'x');
    const inside = async (page, sel, what) => { const r = await page.$eval(sel, el => { const b = el.getBoundingClientRect(); return [b.left, b.top, innerWidth - b.right, innerHeight - b.bottom, el.clientWidth - el.scrollWidth].map(Math.round); }); console.log(`${what}: room left ${r}`); assert(r.every(v => v >= -1), `${what} fits: ${r}`); };
    const backup = async (page, end) => {
      await openMenu(page); await page.click('#settings-button'); await page.$eval('#backup-content', el => el.scrollIntoView({ block: 'end' })); await wait(300); await page.shot('backup-settings' + end);
      const choose = async f => { const [c] = await Promise.all([page.waitForFileChooser(), page.click('#backup-load')]); await c.accept([f]); };
      await choose(`${dir}/bad.json`); await page.waitForFunction(() => /not a Yamhill/.test(document.querySelector('#backup-content [role=status]').textContent), { timeout: 20000 }); await wait(200); await page.shot('backup-refused' + end);
      await choose(`${dir}/b.json`); await page.waitForSelector('#backup-panel', { visible: true, timeout: 20000 }); await wait(300); await page.shot('backup-summary' + end); await inside(page, '#backup-panel', 'summary' + end); await page.keyboard.press('Escape');
    };
    const usual = await play('normal text', { storage: sample }); await backup(usual, ''); await usual.browserContext().close();
    const page = await play('big text', { storage: BIG, relay: RELAY_URL }); await backup(page, '-big');
    await type(page, 'main street'); await wait(1200); await page.shot('search-street-big'); await inside(page, '.fp', 'search'); await page.keyboard.press('Escape');
    await type(page, 'qqqq'); await page.shot('search-nothing-big'); await page.keyboard.press('Escape');
    await type(page, 'main street sheridan'); await page.keyboard.down('Shift'); await page.keyboard.press('Enter'); await page.keyboard.up('Shift'); await wait(900); await page.shot('search-pin-set-big');
    await type(page, 'mcminnville'); await page.keyboard.press('Enter'); await wait(120); await page.shot('travelling-big'); await arrived(page); await wait(1000); await page.shot('travel-arrived-big');
    await openMenu(page); await page.shot('menu-big'); await page.click('#share-button'); await page.waitForSelector('#share-panel', { visible: true, timeout: 20000 }); await page.shot('share-panel-big'); await inside(page, '#share-panel', 'share'); await page.keyboard.press('Escape');
    await page.evaluate(() => game.challenges.start(0)); await page.waitForFunction(() => game.challenges.state === 'running', { timeout: 60000 }); await type(page, 'sheridan'); await wait(400); await page.shot('travel-refused-race-big'); await page.browserContext().close();
    const host = await play('big host', { relay: RELAY_URL, storage: { ...BIG, 'yr-mp-name-1': 'Hosty' } }); await host.waitForFunction(() => game.multiplayer.mp?.host, { timeout: 30000 });
    await openMenu(host); await host.click('#mp-button'); await host.waitForSelector('#mp-host:not(:disabled)', { visible: true }); await host.click('#mp-host'); await host.waitForSelector('#mp-travel', { visible: true, timeout: 20000 }); await host.$eval('#mp-travel', el => el.scrollIntoView({ block: 'center' })); await wait(400); await host.shot('mp-host-switch-big'); await host.browserContext().close();
    for (const [file, hash] of [['link-start-screen-big', '#spot=-476,146,54,bike-sport'], ['link-bad-big', '#spot=1']]) {
      const p = await fresh(file); await p.evaluateOnNewDocument(b => { for (const k in b) localStorage.setItem(k, b[k]); }, BIG); await p.goto(URL_ + hash); await p.waitForFunction(() => window.game?.sessionSpawn && !document.getElementById('start-screen').hidden, { timeout: 90000 }); await wait(900); await p.shot(file);
      if (file.startsWith('link-bad')) { await type(p, 'amity'); await wait(1000); await p.shot('search-start-screen-big'); await inside(p, '.fp', 'search at start'); }
      await p.browserContext().close();
    }
    await rm(dir, { recursive: true });
  },
};
const failed = [];
try {
  for (const part of chosen.length ? chosen : Object.keys(parts)) {
    const t = Date.now();
    try { await Promise.race([parts[part](), wait(240000).then(() => { throw Error('took over 4 minutes'); })]); console.log(`PASS ${part} (${((Date.now() - t) / 1000).toFixed(0)} s)`); }
    catch (e) { failed.push(part); console.log(`FAIL ${part}: ${e.stack.split('\n').slice(0, 6).join('\n')}`); }
  }
} finally { await browser.close(); }
if (errors.length) console.log('page errors:', errors);
process.exit(failed.length || errors.length ? 1 : 0);
