// The player's own controls in a real browser: changed keys, controller, photo mode, replay, options.
//   node tools/controls_test.mjs <picture directory> [part ...]     parts: keys pad photo replaycar replaybike replayjet replayrace text colours (default: all); server: YR_URL
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import puppeteer from 'puppeteer-core';
import { GAME_URL, watchErrors, openMenu, openItem, openSettings, openControls } from './lib/startgame.mjs';
const [out = '.', ...chosen] = process.argv.slice(2);
await mkdir(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true, protocolTimeout: 300000, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const errors = [], wait = ms => new Promise(r => setTimeout(r, ms)), SLOW = 180000;
const failed = [];
async function open(name, storage = {}, before = null, start = null) {
  const page = await (await browser.createBrowserContext()).newPage();
  await page.setViewport({ width: 1440, height: 900 }); page.setDefaultTimeout(SLOW); watchErrors(page, name, errors);
  await page.evaluateOnNewDocument(s => { if (sessionStorage.seeded) return; sessionStorage.seeded = 1; for (const k in s) localStorage.setItem(k, s[k]); }, { 'yr-welcome-hidden-1': '1', ...storage });
  if (before) await page.evaluateOnNewDocument(before);
  page.shot = file => page.screenshot({ path: `${out}/${file}.png` });
  await page.goto(GAME_URL + '?nostats', { timeout: SLOW });
  if (start) { await page.waitForFunction(() => window.game?.sessionSpawn && !document.getElementById('start-screen').hidden); await start(page); }
  await drive(page); return page;
}
async function drive(page) {
  await page.waitForFunction(() => window.game?.sessionSpawn && !document.getElementById('start-screen').hidden);
  await page.click('#start-drive'); await page.waitForFunction(() => !game.sessionSpawn.blocked);
}
const text = (page, sel) => page.$eval(sel, el => el.textContent.replace(/\s+/g, ' ').trim());
const shown = (page, sel) => page.$eval(sel, el => el.getClientRects().length > 0);
const speed = page => page.evaluate(() => game.car.vel.length());
const until = (page, fn, what, timeout = 40000) => page.waitForFunction(fn, { timeout }).catch(() => { throw Error('never happened: ' + what); });

// the last seconds again after a jump and a crash, from every angle
async function replay(only) {
    const page = await open('replay ' + only);
    await page.keyboard.press('KeyI'); await wait(300);
    const set = kind => page.evaluate(kind => {
      game.vehicles.switchTo(kind); const v = game.vehicles.current; game.replayBuffer.clear(); game.teleport(-476, 146, 3); const yaw = v.heading();
      if (kind === 'jet') { v.placeInAir(v.pos.x, v.pos.y + 90, v.pos.z, yaw, 380); }
    }, kind);
    for (const what of only === 'jet' ? ['crash'] : ['jump', 'crash']) {
      const kind = only;
      await set(kind); await wait(700);
      if (kind === 'jet') { await page.evaluate(() => { const v = game.vehicles.current, f = v.vel.clone().normalize(); v.vel.copy(f).multiplyScalar(90); v.vel.y = -45; v.quat.setFromUnitVectors(f.set(0, 0, 1), v.vel.clone().normalize()); }); await page.keyboard.down('ArrowUp'); }
      else if (what === 'jump') await page.evaluate(() => { const v = game.vehicles.current, y = v.heading(); v.vel.set(Math.sin(y) * 24, 16, Math.cos(y) * 24); });
      else await page.evaluate(async () => {      // off at speed one way after another until something is in the way
        const v = game.vehicles.current;
        for (let k = 0; k < 16 && game.replayBuffer.event?.kind !== 'crash'; k++) { const y = k * Math.PI / 8; game.teleport(-476, 146, 3); v.quat.setFromAxisAngle({ x: 0, y: 1, z: 0 }, y); if ('yaw' in v) v.yaw = y; v.vel.set(Math.sin(y) * 32, 0, Math.cos(y) * 32); await new Promise(r => setTimeout(r, 1800)); }
      });
      await page.waitForFunction(k => game.replayBuffer.event?.kind === k, { timeout: 40000 }, what); if (kind === 'jet') await page.keyboard.up('ArrowUp');
      await wait(500); if (kind === 'car') { assert(await shown(page, '#replay-offer'), 'the button offers it'); await page.shot(`replay-0-${what}-offer`); }
      await page.evaluate(() => document.getElementById('replay-offer').click()); await until(page, () => game.stage, 'the replay opens'); assert.equal(await page.evaluate(() => game.stage.kind), 'replay');
      const time = await page.evaluate(() => { const [from] = game.replayBuffer.span(); return game.replayBuffer.event.t - from; });
      const look = Math.max(0, time - (what === 'jump' ? .7 : .25));
      for (const angle of ['behind', 'front', 'roadside', 'above']) { assert.equal(await page.evaluate(() => game.stage.angle), angle); await page.evaluate(s => game.stage.seek(s), look); await wait(350); await page.shot(`replay-${kind}-${what}-${angle}`); await page.keyboard.press('KeyC'); }
      await page.keyboard.press('Space'); await wait(400); assert(await page.evaluate(() => game.stage.time) !== look, 'it plays');
      await page.keyboard.press('KeyI'); await until(page, () => !game.stage, 'the replay closed');
    }
  }
const parts = {
  // change keys on the Controls page, drive with them, see them in help and prompts, reload, reset
  async keys() {
    const page = await open('keys', { 'yr-builder-1': '{"enabled":true}' });
    const key = (action, slot) => `[data-action="${action}"] .cp-key:nth-of-type(${slot + 1})`;
    const change = async (action, code, slot = 0) => { await page.click(key(action, slot)); await page.keyboard.press(code); };
    await openControls(page); await page.waitForSelector('.cp-row', { visible: true }); await wait(300); await page.shot('keys-1-page');
    await change('throttle', 'KeyY'); assert.equal(await text(page, key('throttle', 0)), 'Y');
    await page.click(key('camera', 0)); await wait(100); await page.shot('keys-2-press-a-key'); await page.keyboard.press('KeyM');
    assert.match(await text(page, '.cp-status'), /already used for “Open \/ close the map”/); await page.shot('keys-3-clash');
    assert(!await page.evaluate(() => game.minimap.open), 'a key being chosen does nothing in the game');
    await page.evaluate(() => [...document.querySelectorAll('.cp-status button')].find(b => b.textContent === 'Keep it there').click()); assert.equal(await text(page, key('camera', 0)), 'C');
    await change('camera', 'KeyM'); await page.keyboard.press('Enter'); assert.equal(await text(page, key('camera', 0)), 'M'); assert.equal(await text(page, key('map', 0)), 'none');
    await change('map', 'Comma'); await change('reset', 'Escape'); assert.equal(await text(page, key('reset', 0)), 'R');
    await change('reset', 'F5'); assert.match(await text(page, '.cp-status'), /browser/); await page.keyboard.press('Escape'); assert(await shown(page, '#controls-content'), 'Esc only stopped asking');
    await page.shot('keys-4-changed'); await page.click('#settings-close');
    // drive with it
    await page.keyboard.down('KeyY'); await until(page, () => game.car.vel.length() > 5, 'driving with Y'); await page.keyboard.up('KeyY');
    await page.keyboard.down('KeyS'); await until(page, () => game.car.vel.length() < 1, 'braking'); await page.keyboard.up('KeyS'); await wait(1000);
    const still = await speed(page); await page.keyboard.down('KeyW'); await wait(1500); await page.keyboard.up('KeyW'); assert(await speed(page) < still + 1, 'W no longer drives');
    await page.keyboard.press('Comma'); await until(page, () => game.minimap.open, 'the map on ,'); assert.match(await text(page, '#fullmap .fm-hint'), /, or Esc to close/); await page.shot('keys-5-map'); await page.keyboard.press('Comma');
    // help and prompts
    await openMenu(page); await page.click('#help-button'); assert.equal(await text(page, '#help-driving [data-key="throttle"]'), 'Y / ↑'); assert.equal(await text(page, '#help-driving [data-key="map"]'), ',');
    await page.shot('keys-6-help'); await page.click('#help-first-drive'); await until(page, () => /Hold Y/.test(document.querySelector('#first-drive p').textContent), 'the first drive says Y'); await page.shot('keys-7-first-drive'); await page.keyboard.press('Escape');
    await page.keyboard.press('KeyV'); await wait(400); assert.match(await text(page, '.vp-help'), /^Y\/S drive/); await page.keyboard.press('Escape');
    // after a reload, then all back
    await page.reload(); await drive(page); await page.keyboard.down('KeyY'); await until(page, () => game.car.vel.length() > 5, 'Y after a reload'); await page.keyboard.up('KeyY');
    await openControls(page); await page.waitForSelector('.cp-row', { visible: true }); await page.click('.cp-reset-all'); assert.equal(await text(page, key('throttle', 0)), 'W');
    await page.keyboard.press('Escape'); assert(await shown(page, '#driving-content'), 'Esc goes back to Settings'); await page.keyboard.press('Escape'); assert(!await shown(page, '#settings-panel')); assert.equal(await page.evaluate(() => localStorage.getItem('yr-keys-1')), null);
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
    // three frames: a slow frame counts as 0.1 s at most, and a button held 0.38 s repeats
    const tap = async (i, n = 1) => { while (n--) { await down(i); await frames(3); await down(i, 0); await frames(4); } };
    const focus = () => page.evaluate(() => document.activeElement.textContent.trim().slice(0, 40) || document.activeElement.id), axis = (i, v) => page.evaluate((i, v) => { simPad.axes[i] = v; }, i, v);
    await frames(5); await down(7); await until(page, () => game.car.vel.length() > 8, 'driving with the trigger'); await axis(0, .8); await frames(5); assert.equal(await page.evaluate(() => game.input.steer), .8); await axis(0, 0); await down(7, 0);
    await down(6); await until(page, () => game.car.vel.length() < 2, 'braking'); await down(6, 0); await tap(2);
    // ☰ Menu: down the list to Settings, open it, move a slider, back out
    await tap(9); assert(await shown(page, '#menu-panel')); const seen = [await focus()]; for (let i = 0; i < 5; i++) { await tap(13); seen.push(await focus()); } console.log('  menu by d-pad: ' + seen.join(' > '));
    assert(new Set(seen).size === 6, 'every step moves'); await page.shot('pad-1-menu'); await tap(12); assert.equal(await focus(), 'Settings'); await tap(0); await until(page, () => !document.getElementById('settings-panel').hidden, 'Settings opens');
    await tap(15); assert.equal(await focus(), 'Sound'); await tap(0); let steps = 0; while (await focus() !== 'sound-master' && steps++ < 40) await tap(13); assert.equal(await focus(), 'sound-master'); const volume = () => page.$eval('#sound-master', el => +el.value), before = await volume(); await tap(before > 50 ? 14 : 15, 2); assert.notEqual(await volume(), before); await page.shot('pad-2-settings');
    await tap(1); assert(!await shown(page, '#settings-panel'), 'B goes back');
    // vehicle picker, race list, map
    await tap(15); await until(page, () => game.vehicles.open, 'the picker'); await wait(200); await tap(15); await page.shot('pad-3-vehicles'); await tap(0); await until(page, () => game.vehicles.current.kind === 'bike', 'the bike chosen'); assert(!await page.evaluate(() => game.input.handbrake));
    await tap(14); await until(page, () => game.challenges.menuOpen, 'the race list'); await tap(13); await tap(15); await page.shot('pad-4-races'); await tap(1); assert(!await page.evaluate(() => game.challenges.menuOpen));
    await tap(8); assert(await page.evaluate(() => game.minimap.open)); const zoom = await page.evaluate(() => game.minimap.targetZoom); await tap(12, 2); assert(await page.evaluate(() => game.minimap.targetZoom) > zoom); await tap(1); assert(!await page.evaluate(() => game.minimap.open));
    // change a button on the Controls page with the pad itself
    const to = async (name, button) => { for (let i = 0; await focus() !== name; i++) { assert(i < 12, `the pad reaches ${name}`); await tap(button); } await tap(0); };
    await tap(9); await to('Settings', 13); await to('Driving', 15); await to('Change the controls', 13); await page.waitForSelector('#controls-tab-pad', { visible: true }); await page.click('#controls-tab-pad'); await page.focus('[data-pad="camera"] .cp-key'); await tap(0); await page.shot('pad-5-press-a-button'); await tap(11);
    assert.match(await text(page, '.cp-status'), /already used for “Flip upright”/); await tap(0); assert.equal(await text(page, '[data-pad="camera"] .cp-key'), 'Right stick press'); await page.shot('pad-6-changed'); await tap(1); assert(await shown(page, '#driving-content'), 'B goes back one level'); await tap(1); assert(!await shown(page, '#settings-panel'));
    const fov = () => page.evaluate(() => game.camera.position.distanceTo(game.car.renderPos)), near = await fov(); await tap(11); await wait(600); assert(Math.abs(await fov() - near) > 1, 'the new button changes the camera');
    // a crash is felt
    await page.evaluate(() => { simPad.rumbles.length = 0; }); await tap(3); await page.evaluate(() => { const v = game.vehicles.current; v.pos.y += 9; v.vel.set(0, 0, 6); }); await until(page, () => simPad.rumbles.length > 0, 'rumble on a landing', 15000); console.log('  landing rumble', JSON.stringify(await page.evaluate(() => simPad.rumbles[0])));
  },
  // mouse look, then photo mode: fly, zoom, another time of day, the saved PNG, everything back as it was
  async photo() {
    const page = await open('photo', { 'yr-atmosphere-1': '{}' });
    const where = () => page.evaluate(() => { const c = game.camera, v = game.car.renderPos; return { yaw: Math.atan2(c.position.x - v.x, c.position.z - v.z), y: c.position.y - v.y, d: c.position.distanceTo(v) }; });
    const turned = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    await wait(1500); const behind = await where(); await page.mouse.move(700, 400); await page.mouse.down({ button: 'right' }); await page.mouse.move(1050, 380, { steps: 8 }); await wait(300);
    const side = await where(); assert(turned(side.yaw, behind.yaw) > 1, 'the view turned'); assert(Math.abs(side.d - behind.d) < .5); await page.shot('photo-0-look-around'); await page.mouse.up({ button: 'right' }); await wait(1500); assert(turned((await where()).yaw, behind.yaw) < .05, 'and came back');
    await page.evaluate(() => game.look.set({ mode: 'off' })); await page.mouse.down({ button: 'right' }); await page.mouse.move(600, 380, { steps: 4 }); await wait(100); assert(turned((await where()).yaw, behind.yaw) < .05, 'off'); await page.mouse.up({ button: 'right' }); await page.evaluate(() => game.look.set({ mode: 'hold' }));
    // photo mode, moving: the car stands still in the picture
    for (const kind of ['car', 'bike', 'jet']) {
      await page.evaluate(kind => { game.vehicles.switchTo(kind); game.teleport(-476, 146, 3); const v = game.vehicles.current; v.quat.setFromAxisAngle({ x: 0, y: 1, z: 0 }, 3.12); v.vel.set(0, 0, -18); if (kind === 'jet') { v.pos.y += 60; v.placeInAir?.(v.pos.x, v.pos.y, v.pos.z, 3.12, 120); } }, kind);
      await wait(400);
      const state = () => page.evaluate(() => { const v = game.vehicles.current; return JSON.stringify([v.pos, v.quat, v.vel, v.ang, v.msgT, game.atmosphere.time, game.atmosphere.own, game.challenges.time]); });
      await page.keyboard.press('KeyO'); await until(page, () => game.stage?.kind === 'photo', 'photo mode'); const before = await state(), fov = await page.evaluate(() => game.camera.fov);
      assert(!await page.evaluate(() => ['hud', 'minimap', 'menu-bar'].some(id => getComputedStyle(document.getElementById(id)).visibility !== 'hidden')), 'no HUD');
      await page.keyboard.down('KeyD'); await wait(500); await page.keyboard.up('KeyD'); await page.keyboard.down('KeyE'); await wait(150); await page.keyboard.up('KeyE');
      const at = await page.evaluate(() => { const c = game.camera, v = game.car.renderPos, dx = v.x - c.position.x, dy = v.y + .5 - c.position.y, dz = v.z - c.position.z; c.rotation.reorder('YXZ'); const y = Math.atan2(-dx, -dz) - c.rotation.y, p = Math.atan2(dy, Math.hypot(dx, dz)) - c.rotation.x, k = .0045 * c.fov / 70; return [Math.atan2(Math.sin(y), Math.cos(y)) / k, p / k]; });
      await page.mouse.move(720, 300); await page.mouse.down(); await page.mouse.move(720 + at[0], 300 + at[1], { steps: 3 }); await page.mouse.up();
      if (kind === 'bike') await page.$eval('#photo-time', el => { el.value = 1900; el.dispatchEvent(new Event('input')); }); if (kind === 'car') await page.$eval('#photo-fov', el => { el.value = 40; el.dispatchEvent(new Event('input')); });
      await wait(700); await page.shot(`photo-1-${kind}-panel`);
      const png = await page.evaluate(async () => { window.saved = null; const make = URL.createObjectURL; URL.createObjectURL = b => { window.saved = b; return make.call(URL, b); }; const click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { window.savedName = this.download; };
        document.querySelector('.photo-save').click(); for (let i = 0; i < 100 && !window.saved; i++) await new Promise(r => setTimeout(r, 50)); URL.createObjectURL = make; HTMLAnchorElement.prototype.click = click;
        const bytes = new Uint8Array(await window.saved.arrayBuffer()); let s = ''; for (let i = 0; i < bytes.length; i += 30000) s += String.fromCharCode(...bytes.subarray(i, i + 30000)); return [window.savedName, btoa(s)]; });
      const file = Buffer.from(png[1], 'base64'); assert.equal(file.toString('latin1', 1, 4), 'PNG'); assert.match(png[0], /^yamhill-racer-.*\.png$/); await writeFile(`${out}/photo-2-${kind}-saved.png`, file); console.log(`  ${kind}: ${png[0]}, ${file.readUInt32BE(16)} x ${file.readUInt32BE(20)}, ${(file.length / 1e6).toFixed(1)} MB`);
      await page.keyboard.press('Escape'); await until(page, () => !game.stage, 'photo mode closed'); const after = await page.evaluate(() => game.atmosphere.time); assert(Math.abs(after - JSON.parse(before)[5]) < 1, 'the clock is back'); assert.equal(await page.evaluate(() => JSON.stringify(game.atmosphere.own)), JSON.stringify(JSON.parse(before)[6]));
      await page.keyboard.press('KeyO'); await until(page, () => game.stage, 'again'); const one = await state(); await wait(600); assert.equal(await state(), one, 'nothing moves while it is open'); await page.keyboard.press('KeyO'); await until(page, () => !game.stage, 'closed again'); assert(Math.abs(await page.evaluate(() => game.camera.fov) - fov) < 15);
    }
    assert(await shown(page, '#hud'));
  },
  replaycar: () => replay('car'), replaybike: () => replay('bike'), replayjet: () => replay('jet'),
  // the same state bit for bit before and after a replay, in a race with its clock running
  async replayrace() {
    const page = await open('replayrace');
    await page.evaluate(() => { game.teleport(-476, 146, 3); }); await wait(2000); await page.keyboard.press('KeyI'); await until(page, () => game.stage, 'a replay'); await page.keyboard.press('Escape'); await until(page, () => !game.stage, 'closed');
    await page.evaluate(() => { game.challenges.start(game.challenges.list.findIndex(c => (c.vehicle || 'car') === 'car')); });
    await until(page, () => game.challenges.state === 'running', 'a race running', 90000); await page.keyboard.down('KeyW'); await wait(2500); await page.keyboard.up('KeyW');
    // both states are read with no frame of play in between: the moment it opens, and the moment it closes
    const [one, two, clock] = await page.evaluate(read => new Promise(async done => {
      const state = eval(read), one = state(); document.getElementById('replay-button').click(); await new Promise(r => setTimeout(r, 0)); if (!game.stage) return done(['', 'not open at once', 0]);
      await new Promise(r => setTimeout(r, 2500)); const moved = state() !== one; game.closeStage(true); done([one, state(), moved]);
    }), `(() => { const v = game.vehicles.current, parts = []; v.mesh.traverse(o => parts.push(o.uuid, o.position.toArray(), o.quaternion.toArray(), o.rotation.toArray(), o.scale.toArray(), o.visible)); return JSON.stringify([v.pos, v.quat, v.vel, v.ang, v.prevPos, v.prevQuat, v.renderPos, v.renderQuat, v.steer, v.airTime, v.hit, v.landing, v.msgT, v.damage?.sites, v.wheels?.map(w => [w.comp, w.spin, w.contact]), game.atmosphere.time, game.challenges.time, game.challenges.state, parts]); })`);
    assert(clock, 'the model did move in the replay'); assert.equal(two, one, 'bit for bit as before'); assert(JSON.parse(one)[16] > 0, 'the race clock was running: ' + JSON.parse(one)[16]); console.log('  race clock', JSON.parse(one)[16], 'the same after');
  },
  // the largest text on every panel: nothing outside the window, nothing cut off
  async text() {
    const page = await open('text', { 'yr-comfort-1': '{"text":1.5}', 'yr-builder-1': '{"enabled":true}' }, null, async page => { await wait(500); await check(page, 'start'); });
    async function check(page, name) {
      await wait(350); const bad = await page.evaluate(() => {
        const out = [], seen = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && +s.opacity > 0; };
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n; (n = walk.nextNode());) {
          const e = n.parentElement; if (!n.data.trim() || /SCRIPT|STYLE|OPTION/.test(e.tagName) || !seen(e) || e.closest('#debug-readout, .sr-only')) continue;
          const range = document.createRange(); range.selectNodeContents(n); const r = range.getBoundingClientRect(); if (r.width < 2) continue;
          let scrollY = false;                      // inside a part that scrolls, being further down is fine
          for (let p = e; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p), b = p.getBoundingClientRect();
            const sx = /auto|scroll/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1, sy = /auto|scroll/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1;
            if (s.overflowX !== 'visible' && !sx && r.right > b.right + 2) { out.push(['cut right', n.data.trim().slice(0, 40), p.id || p.className]); break; }
            if (s.overflowY !== 'visible' && !sy && !scrollY && r.bottom > b.bottom + 2) { out.push(['cut below', n.data.trim().slice(0, 40), p.id || p.className]); break; } if (sx) out.push(['scrolls sideways', n.data.trim().slice(0, 40), p.id || p.className]); scrollY ||= sy; }
          if (r.left < -1 || r.right > innerWidth + 1 || (!scrollY && (r.top < -1 || r.bottom > innerHeight + 1))) out.push(['outside', n.data.trim().slice(0, 40), e.id || e.className]);
        } return out.slice(0, 8);
      });
      await page.shot('text-' + name); console.log(`  ${name}: ${bad.length ? JSON.stringify(bad) : 'ok'}`); if (bad.length) failed.push(name);
    }
    const esc = () => page.keyboard.press('Escape'); await wait(700); await check(page, 'driving');
    await openMenu(page); await check(page, 'menu'); await page.click('#photos-button'); await check(page, 'menu-photos'); await esc(); await esc();
    for (const group of ['world', 'sound', 'graphics', 'driving', 'more']) { await openSettings(page, group); await check(page, 'settings-' + group); await esc(); }
    for (const [tab, go] of [['controls', openControls], ['help', page => openItem(page, 'help-button')]]) { await go(page); await wait(400); const n = await page.$$eval(`#${tab}-content [role=tab]`, l => l.length); for (let i = 0; i < n; i++) { await page.evaluate((tab, i) => document.querySelectorAll(`#${tab}-content [role=tab]`)[i].click(), tab, i); await check(page, `${tab}-${i}`); } await page.click('#settings-close'); }
    await page.keyboard.press('KeyV'); await wait(600); await check(page, 'vehicles'); await esc(); await openItem(page, 'garage-button'); await until(page, () => game.garage.open, 'the garage'); await check(page, 'garage'); await esc(); await esc();
    await openMenu(page); await page.click('#mp-button'); await wait(800); await check(page, 'multiplayer'); await esc();
    await page.keyboard.press('KeyM'); await wait(500); await check(page, 'map'); await page.keyboard.press('KeyM'); await page.keyboard.press('KeyO'); await until(page, () => game.stage, 'photo mode'); await check(page, 'photo'); await esc(); await wait(1200); await page.keyboard.press('KeyI'); await until(page, () => game.stage, 'the replay'); await check(page, 'replay'); await esc();
    await page.evaluate(() => { game.vehicles.switchTo('jet'); }); await wait(900); await check(page, 'plane'); await openMenu(page); await page.click('#help-button'); await page.click('#help-tab-driving'); await page.click('#help-first-drive'); await wait(300); await check(page, 'first-drive'); await esc();
    await page.keyboard.press('KeyB'); await until(page, () => game.builder.open, 'the builder'); await wait(500); await check(page, 'builder'); await page.keyboard.press('KeyB'); await until(page, () => !game.builder.open, 'the builder closes');
    await page.evaluate(() => { game.vehicles.switchTo('car'); game.challenges.openMenu(); }); await wait(700); await check(page, 'races'); await page.evaluate(() => game.challenges.closeMenu());
    await page.evaluate(() => { game.challenges.start(0); }); await wait(60); await check(page, 'race-loading'); await until(page, () => game.challenges.state === 'running', 'a race', 60000); await check(page, 'race');
    await page.evaluate(() => { const c = game.challenges, v = game.car, r = c.runInfo(); window.pass = setInterval(() => { if (c.state !== 'running') return clearInterval(window.pass); const g = r.gates[c.next], s = Math.sin(g.yaw), k = Math.cos(g.yaw), y = game.world.heightAt(g.x, g.z) + .8; v.pos.set(g.x - s * 3, y, g.z - k * 3); v.savePrev(); v.vel.set(s * 40, 0, k * 40); }, 200); });
    await until(page, () => game.challenges.state === 'finished', 'the finish', 45000); await wait(500); await check(page, 'finish'); assert.deepEqual(failed, []);
  },
  // the clear colours, and the usual ones, as color-blind eyes see them
  async colours() {
    for (const clear of [false, true]) {
      const medals = { 'yr-medals-1': '{"long-walk":"gold","sheridan":"silver","willamina":"bronze"}' }, page = await open('colours', clear ? { 'yr-comfort-1': '{"clear":true}', ...medals } : medals), cdp = await page.createCDPSession(), tag = clear ? 'clear' : 'usual';
      const go = id => page.evaluate(id => game.challenges.start(game.challenges.list.findIndex(c => c.id === id)), id).then(() => until(page, () => game.challenges.state === 'running', 'a race', 60000));
      await go('jet-hwy18-sortie'); await wait(1500); await page.shot(`colours-${tag}-rings`); await page.evaluate(() => game.challenges.quit()); await wait(300);
      await go('mcminnville-downtown'); await page.evaluate(() => { const r = game.challenges.runInfo(), v = game.car, g = r.gates[1], s = Math.sin(g.yaw), k = Math.cos(g.yaw), x = g.x - s * 38, z = g.z - k * 38; v.pos.set(x, game.world.heightAt(x, z) + .8, z); v.savePrev(); }); await wait(2000); assert.equal(await page.evaluate(() => game.challenges.state), 'running');
      for (const type of ['none', 'deuteranopia', 'protanopia', 'tritanopia']) { await cdp.send('Emulation.setEmulatedVisionDeficiency', { type }); await wait(150); await page.shot(`colours-${tag}-${type}`); }
      await cdp.send('Emulation.setEmulatedVisionDeficiency', { type: 'deuteranopia' }); await page.keyboard.press('KeyM'); await wait(500); for (let i = 0; i < 7; i++) { await page.click('#fullmap .fm-zoom button'); await wait(120); } await wait(900); await page.shot(`colours-${tag}-map`); await page.keyboard.press('KeyM');
      await page.evaluate(() => { game.challenges.quit(); game.challenges.openMenu(); }); await wait(900); await page.shot(`colours-${tag}-medals`); await page.close();
    }
  },
};
try {
  for (const name of chosen.length ? chosen : Object.keys(parts)) { const t = Date.now(); await parts[name](); console.log(`ok ${name} ${((Date.now() - t) / 1000).toFixed(0)} s`); }
  assert.deepEqual(errors, []); console.log('PASS');
} finally { await browser.close(); }
