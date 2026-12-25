// The game played with fingers on phone and tablet screens in headless Chrome (real touch events, several at once).
//   YR_URL=http://127.0.0.1:<port>/ node tools/touch_test.mjs [part ...] [--size 844x390]
// Parts: drive layouts vehicles fly race map panels switch back portrait speed join (join needs YR_MP_RELAY). Each prints its numbers.
import assert from 'node:assert/strict';
import { launch, openPhone, drive, wait } from './lib/touchpage.mjs';
const args = process.argv.slice(2), at = args.indexOf('--size'), [width, height] = (at < 0 ? '844x390' : args.splice(at, 2)[1]).split('x').map(Number);
const parts = args.length ? args : ['drive', 'layouts', 'vehicles', 'fly', 'race', 'map', 'panels', 'switch', 'back', 'portrait', 'speed'];
const seen = { 'yr-first-drive-1': '1', 'yr-welcome-hidden-1': '1' }, errors = [], failed = [], browser = await launch();
const limit = setTimeout(() => { console.log('TIME LIMIT'); browser.process()?.kill('SIGKILL'); process.exit(1); }, 280000);
const speed = p => p.evaluate(() => game.car.vel.length() * 3.6), input = p => p.evaluate(() => ({ t: game.input.throttle, b: game.input.brake, s: +game.input.steer.toFixed(2), h: game.input.handbrake, jet: { ...game.input.jet } }));
const open = (query = '', o = {}) => openPhone(browser, { width, height, query, storage: seen, errors, ...o });
const road = p => p.evaluate(async () => { const c = game.vehicles.current; const [x, z, yaw] = game.world.placeOn(387, 470, 2); c.reset(x, z, yaw); c.vel.set(0, 0, 0); await new Promise(r => setTimeout(r, 500)); });
const TESTS = {
  async drive() {
    const p = await open(); await drive(p); await road(p);
    assert.equal(await p.evaluate(() => game.touch.part.awake || !navigator.wakeLock), true, 'the screen stays awake');
    assert.equal(await p.evaluate(() => game.audio.ctx?.state), 'running', 'sound started on the first tap');
    await p.hold(1, '[data-hold="throttle"]'); await wait(1500);
    const v = await speed(p); assert(v > 30, 'gas moves the car: ' + v);
    const [x, y] = await p.at('.tc-pad'); await p.finger.down(2, x, y); await p.finger.move(2, x + 32, y); await wait(400);
    const half = await input(p); assert(half.t === 1 && half.s > .3 && half.s < .7, 'gas and half steering together: ' + JSON.stringify(half));
    await p.finger.move(2, x + 90, y); await wait(150); assert.equal((await input(p)).s, 1);
    // one thumb slides to the edge between Gas and Drift: both
    const g = await p.$eval('[data-hold="throttle"]', e => e.getBoundingClientRect().toJSON()), d = await p.$eval('[data-hold="handbrake"]', e => e.getBoundingClientRect().toJSON());
    await p.finger.move(1, d.left + d.width / 2, (d.bottom + g.top) / 2); await wait(700);
    const both = await input(p), drifting = await p.evaluate(() => game.car.drifting); assert(both.h && both.t === 1 && both.s === 1, 'gas, drift and steering: ' + JSON.stringify(both));
    await p.finger.move(2, x - 60, y); await wait(150); assert.equal((await input(p)).s, -1);
    await p.finger.allUp(); await wait(200); const off = await input(p); assert(!off.t && !off.s && !off.h, 'let go: ' + JSON.stringify(off));
    const before = await speed(p); await p.hold(1, '[data-hold="brake"]'); await wait(700); const after = await speed(p); await p.finger.allUp(); assert(after < before || after < 20, `brake ${before} → ${after}`);
    // look around with a finger on the view while driving
    await p.hold(1, '[data-hold="throttle"]'); await p.finger.down(2, width * .5, height * .45); await p.finger.move(2, width * .6, height * .45); await wait(120);
    const yaw = await p.evaluate(() => game.look.yaw); assert(Math.abs(yaw) > .1, 'look: ' + yaw); await p.finger.allUp(); await wait(1200); assert(Math.abs(await p.evaluate(() => game.look.yaw)) < .02, 'the view comes back');
    const cam = await p.evaluate(() => game.camera.position.distanceTo(game.car.pos)); await p.tapOn('[data-tap="camera"]'); await wait(600); assert(Math.abs(await p.evaluate(() => game.camera.position.distanceTo(game.car.pos)) - cam) > 1, 'camera');
    const from = await p.evaluate(() => game.car.pos.toArray()); await p.tapOn('[data-tap="reset"]'); await wait(500); assert((await speed(p)) < 5, 'reset'); void from;
    assert.equal(await p.evaluate(() => game.inputState().keys.length), 0);
    return `gas ${v.toFixed(0)} km/h in 1.5 s, half pad steers ${half.s}, drifting ${drifting}, look ${yaw.toFixed(2)} rad`;
  },
  async layouts() {
    const out = [];
    let p = await open('&touch=b'); await drive(p); await road(p);
    await p.hold(1, '[data-hold="throttle"]'); await p.hold(2, '[data-hold="right"]'); await wait(600); let i = await input(p); assert(i.t === 1 && i.s === 1, JSON.stringify(i));
    await p.finger.move(2, ...await p.at('[data-hold="left"]')); await wait(150); assert.equal((await input(p)).s, -1, 'sliding to the other arrow'); await p.finger.allUp(); out.push('b arrows ok');
    await p.browserContext().close();
    let sensor; const angles = gamma => sensor.send('DeviceOrientation.setDeviceOrientationOverride', { alpha: 0, beta: 0, gamma });
    // held sideways (the screen turned 90°), leaning back 40°, then turned like a wheel
    const tilt = turn => { const l = 40 * Math.PI / 180, t = turn * Math.PI / 180, x = -Math.sin(t), y = Math.cos(t) * Math.cos(l), z = Math.cos(t) * Math.sin(l); return sensor.send('DeviceOrientation.setDeviceOrientationOverride', { alpha: 0, beta: Math.asin(-x) / Math.PI * 180, gamma: Math.atan2(-y, z) / Math.PI * 180 }); }; void angles;
    p = await open('&touch=c', { before: async q => { sensor = await q.createCDPSession(); await tilt(0); } }); await drive(p); await road(p);
    await wait(300); if (await p.$eval('#touch-card', e => !e.hidden)) await p.tapOn('#touch-card button'); await wait(700);
    assert.equal(await p.evaluate(() => game.touch.part.tilt.on), true, 'tilt works'); assert.equal((await input(p)).s, 0);
    await p.hold(1, '[data-hold="throttle"]'); for (let k = 0; k < 8; k++) { await tilt(20 + k * .1); await wait(60); } i = await input(p); assert(i.s > .4 && i.s < .9 && i.t === 1, 'tilted right: ' + JSON.stringify(i));
    for (let k = 0; k < 8; k++) { await tilt(-20 - k * .1); await wait(60); } const l = await input(p); assert(l.s < -.4, 'tilted left: ' + JSON.stringify(l)); await p.finger.allUp(); out.push(`c 20° right ${i.s}, left ${l.s}`);
    await p.browserContext().close();
    p = await open('&touch=c', { before: q => q.evaluateOnNewDocument(() => { DeviceOrientationEvent.requestPermission = async () => 'denied'; }) }); await drive(p); await p.tapOn('#touch-card button'); await wait(500);
    assert.equal(await p.evaluate(() => game.touch.part.layout), 'a', 'refused: the thumb pad'); await p.tapOn('#touch-card button'); assert(await p.$eval('.tc-pad', e => e.getClientRects().length > 0)); out.push('c refused → a');
    await p.browserContext().close(); return out.join('; ');
  },
  async vehicles() {
    const p = await open(); await drive(p); const out = [];
    for (const [kind, type, wants] of [['bike', 'dirt', ['lean', 'handbrake', 'throttle', 'brake']], ['bike', 'sport', ['handbrake']], ['car', 'tank', ['cannon']], ['jet', 'prop', ['airBrake', 'powerUp']], ['jet', 'heli', ['rudderLeft', 'cannon', 'missile']], ['jet', 'stealth', ['flares', 'missile', 'cannon']], ['car', 'race', ['handbrake']]]) {
      await p.evaluate((k, t) => { game.vehicles.setType(k, t); game.vehicles.switchTo(k, { place: false }); }, kind, type); await wait(700);
      const has = await p.$$eval('#touch-controls [data-hold]', l => l.filter(e => e.getClientRects().length).map(e => e.dataset.hold)); for (const w of wants) assert(has.includes(w), `${type} has no ${w}: ${has}`);
      if (type === 'dirt') { await road(p); await p.hold(1, '[data-hold="throttle"]'); await p.hold(2, '[data-hold="lean"]'); await wait(900); const pitch = await p.evaluate(() => game.vehicles.current.quat.toArray()); assert.equal(await p.evaluate(() => game.input.lean), true, 'wheelie'); await p.finger.allUp(); await wait(150); assert.equal(await p.evaluate(() => game.input.lean), false); out.push('wheelie held ' + (await speed(p)).toFixed(0) + ' km/h'); void pitch; }
      if (type === 'tank') {
        await p.waitForFunction(() => game.weapons.core); const y0 = await p.evaluate(() => game.vehicles.current.turret?.yaw ?? game.vehicles.current.mesh.userData.turretYaw ?? JSON.stringify(game.vehicles.current.tankGun || null));
        await p.finger.down(1, width * .5, height * .4); await p.finger.move(1, width * .5 + 70, height * .4); await wait(600); assert(await p.evaluate(() => !game.look.active), 'the tank aims instead of looking'); await p.finger.allUp();
        const shots = () => p.evaluate(() => game.weapons.core.pool.filter(s => s.kind === 'shell').length); const n = await shots();   // a shell keeps its kind after it lands
        await p.hold(1, '[data-hold="cannon"]'); await wait(250); const m = await shots(); await p.finger.allUp(); assert(m > n, 'the tank fires'); out.push('tank fired'); void y0;
      }
    }
    // the picker, as a player: Menu → Vehicles → the bike
    await p.tapOn('#menu-button'); await p.tapOn('#vehicles-button'); await wait(900);
    for (let i = 0; i < 3 && await p.evaluate(() => game.vehicles.current.kind) !== 'bike'; i++) { const c = (await p.$$('.vp-card'))[1]; if (!c || !await c.isVisible()) break; const b = await c.boundingBox(); await p.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await wait(500); }
    assert.equal(await p.evaluate(() => game.vehicles.current.kind), 'bike', 'picked by touch'); assert.equal(await p.evaluate(() => game.vehicles.open), false); out.push('picker ok');
    // the glider: pushed forward the nose goes down, like the plane's stick
    await p.evaluate(() => { const v = game.vehicles.current; v.pos.y += 150; v.vel.set(0, 0, 40); v.savePrev?.(); }); await p.tapOn('[data-tap="glider"]'); await wait(500);
    assert.equal(await p.evaluate(() => game.touch.part.kind), 'glide'); const [x, y] = await p.at('.tc-pad'); await p.finger.down(1, x, y); await p.finger.move(1, x + 40, y - 40); await wait(300); const g = await input(p); await p.finger.allUp(); assert(g.t > .4 && g.s > .4, JSON.stringify(g)); out.push('glider ok');
    return out.join('; ');
  },
  async fly() {
    const p = await open(); await drive(p); await p.evaluate(() => { game.vehicles.setType('jet', 'prop'); game.vehicles.switchTo('jet'); }); await wait(1200);
    // a flat place in the air's way: take off along the longest straight road the game itself starts jets on
    await p.waitForFunction(() => game.world.pendingTiles() === 0 && !game.respawnHold.blocked);
    await p.hold(1, '[data-hold="powerUp"]'); const [x, y] = await p.at('.tc-pad'); let up = false, t = 0, top = 0;
    for (; t < 200 && !up; t++) { await wait(100); const s = await p.evaluate(() => { const v = game.vehicles.current; return { mode: v.mode, kmh: v.speedKmh(), agl: v.agl || 0 }; }); top = Math.max(top, s.kmh); if (s.mode === 'crashed') throw Error('crashed on the take-off run at ' + s.kmh); if (s.kmh > 95) { if (!p.pulled) { p.pulled = true; await p.finger.down(2, x, y); await p.finger.move(2, x, y + 36); } } up = s.mode === 'air' && s.agl > 45; }
    const took = t / 10; assert(up, 'took off with fingers: top speed ' + top);
    await p.finger.allUp(); await p.finger.down(2, x, y); await p.finger.move(2, x + 40, y); await wait(300); const roll = await input(p); assert(roll.jet.roll > .5 && roll.jet.manual, JSON.stringify(roll.jet)); await p.finger.allUp(); await wait(400);
    await p.tapOn('#autoland-btn'); await wait(1500);
    let state = await p.evaluate(() => [game.autoland.pilot.active, game.vehicles.current.msg]);
    if (!state[0]) return `took off in ${took} s; autoland found no road here: ${state[1]}`;
    const end = Date.now() + 170000; let last; do { await wait(500); last = await p.evaluate(() => ({ mode: game.vehicles.current.mode, kmh: game.vehicles.current.speedKmh(), on: game.autoland.pilot.active })); } while (Date.now() < end && last.mode === 'air' && last.on);
    assert.equal(last.mode, 'ground', 'landed: ' + JSON.stringify(last)); return `took off in ${took} s, landed with the Land button at ${last.kmh.toFixed(0)} km/h`;
  },
  async race() {
    const p = await open(); await drive(p); await p.tapOn('#menu-button'); await p.tapOn('#races-button'); await wait(900);
    await p.tapOn('.rm-start'); await p.waitForFunction(() => game.challenges.state === 'running', { timeout: 90000 }); await wait(300);
    assert.equal(await p.$('[data-tap="glider"]'), null, 'no glider in races');
    await p.hold(1, '[data-hold="throttle"]'); await wait(1500); const v = await speed(p); await p.finger.allUp(); assert(v > 25, 'racing: ' + v);
    await p.screenshot({ path: process.env.RACE_SHOT || '/dev/null', type: 'jpeg' }).catch(() => {});
    await p.tapOn('[data-tap="more"]'); await p.tapOn('[data-tap="raceLeave"]'); await wait(400); assert.equal(await p.evaluate(() => game.challenges.state), 'idle', 'left the race'); return `race ran at ${v.toFixed(0)} km/h, left by touch`;
  },
  // a processor four times slower than this one, gas held, ten seconds on the open road
  async speed() {
    const p = await open(); await drive(p); await road(p); await p.emulateCPUThrottling(4); await wait(1500); await p.hold(1, '[data-hold="throttle"]');
    const f = await p.evaluate(async () => { const l = [], end = performance.now() + 10000; let last = performance.now(); while (last < end) { await new Promise(requestAnimationFrame); const n = performance.now(); l.push(n - last); last = n; } l.sort((a, b) => a - b); return { fps: l.length / 10, median: l[l.length >> 1], p95: l[Math.floor(l.length * .95)], slow: l.filter(x => x > 50).length, level: game.graphics.level, ratio: game.renderer.getPixelRatio() }; });
    await p.finger.allUp(); await p.emulateCPUThrottling(1);
    return `4x slower CPU: ${f.fps.toFixed(0)} fps, median ${f.median.toFixed(1)} ms, p95 ${f.p95.toFixed(1)} ms, ${f.slow} frames over 50 ms; graphics ${f.level}, ${f.ratio.toFixed(2)} pixels per point`;
  },
  async map() {
    const p = await open(); await drive(p); await p.tapOn('#minimap'); await wait(700); assert.equal(await p.evaluate(() => game.minimap.open), true);
    const state = () => p.evaluate(() => { const v = game.minimap.view; return typeof v === 'function' ? v() : v; }), scale = () => p.$eval('.fm-scale', e => e.textContent + ' ' + e.style.width);
    const a = await scale(), cx = width / 2, cy = height / 2; await p.finger.down(1, cx - 40, cy); await p.finger.down(2, cx + 40, cy);
    for (let k = 1; k <= 6; k++) { await p.finger.move(1, cx - 40 - k * 22, cy); await p.finger.move(2, cx + 40 + k * 22, cy); } await p.finger.allUp(); await wait(900); const b = await scale(); assert.notEqual(a, b, 'pinch zooms'); void state;
    await p.finger.down(1, cx, cy); for (let k = 1; k < 6; k++) await p.finger.move(1, cx + k * 14, cy + k * 5); await p.finger.allUp(); await wait(300); assert(!await p.evaluate(() => game.minimap.pin), 'a drag drops no pin');
    await p.touchscreen.tap(cx, cy); await wait(400); assert(await p.evaluate(() => !!game.minimap.pin), 'a tap drops the pin');
    assert.equal(await p.evaluate(() => visualViewport.scale), 1, 'the page itself does not zoom'); await p.tapOn('.fm-zoom [data-z="close"]'); assert.equal(await p.evaluate(() => game.minimap.open), false); return `pinch ${a} → ${b}, pin by tap`;
  },
  async panels() {
    const p = await open(); await drive(p);
    await p.tapOn('#menu-button'); await p.tapOn('#settings-button'); await p.tapOn('#group-driving'); await p.select('#touch-layout', 'b'); await p.tapOn('#settings-close'); await wait(300);
    assert(await p.$eval('.tc-left.arrows', e => e.getClientRects().length > 0), 'layout from Settings'); assert.equal(await p.evaluate(() => localStorage.getItem('yr-touch-1')), 'b');
    await p.tapOn('#menu-button'); await p.tapOn('#help-button'); const help = await p.$eval('#help-content', e => e.innerText);
    assert.match(help, /Gas\s+Accelerate/); assert.doesNotMatch(help, /Right mouse|Shift|\bW \/|undefined/); assert.doesNotMatch(await p.evaluate(() => document.body.innerText), /spaceship|solar|planet|moon/i);
    // a panel scrolls under the finger
    const box = await p.$eval('#settings-panel', e => e.getBoundingClientRect().toJSON()); const mx = box.x + 200; await p.finger.down(1, mx, box.bottom - 40); for (let k = 1; k <= 8; k++) { await p.finger.move(1, mx, box.bottom - 40 - k * 20); await wait(16); } await p.finger.allUp(); await wait(400);
    const scrolled = await p.$eval('#settings-panel', e => e.scrollTop); assert(scrolled > 40, 'help scrolls: ' + scrolled); await p.evaluate(() => document.getElementById('settings-panel').scrollTop = 0); await p.tapOn('#settings-close');
    // photo mode: the pad flies the camera; replay opens and closes
    await p.tapOn('#menu-button'); await p.tapOn('#photos-button'); await p.tapOn('#photo-button'); await p.waitForFunction(() => game.stage?.kind === 'photo'); await wait(400);
    const c0 = await p.evaluate(() => game.camera.position.toArray()); const [x, y] = await p.at('.tc-pad'); await p.finger.down(1, x, y); await p.finger.move(1, x, y - 50); await p.hold(2, '[data-hold="flyUp"]'); await wait(600); await p.finger.allUp();
    const c1 = await p.evaluate(() => game.camera.position.toArray()), far = Math.hypot(...c1.map((v, i) => v - c0[i])); assert(far > 2 && c1[1] > c0[1], 'photo camera moved ' + far);
    const q0 = await p.evaluate(() => game.camera.quaternion.toArray()); await p.finger.down(1, width / 2, height * .6); for (let k = 1; k < 6; k++) await p.finger.move(1, width / 2 + k * 15, height * .6); await p.finger.allUp(); assert.notDeepEqual(await p.evaluate(() => game.camera.quaternion.toArray()), q0, 'photo: drag looks');
    await p.tapOn('.photo-done'); await wait(1200); await p.tapOn('#menu-button'); await p.tapOn('#photos-button'); await p.tapOn('#replay-button'); await p.waitForFunction(() => game.stage?.kind === 'replay'); await wait(300); await p.tapOn('[data-angle="front"]'); await p.tapOn('.replay-done'); await p.waitForFunction(() => !game.stage);
    // the garage opens, picks and closes
    await p.tapOn('#menu-button'); await p.tapOn('#vehicles-button'); await p.tapOn('#garage-button'); await wait(900); await p.tapOn('.garage-close'); assert.equal(await p.evaluate(() => game.garage.open), false);
    return `help scrolled ${Math.round(scrolled)} px, photo camera flew ${far.toFixed(1)} m`;
  },
  async switch() {
    const p = await open(); await drive(p); const on = () => p.evaluate(() => document.body.classList.contains('touch'));
    assert.equal(await on(), true); await p.hold(1, '[data-hold="throttle"]'); await wait(200); await p.keyboard.down('KeyA'); await wait(200);
    assert.equal(await on(), false, 'a key brings the desktop look back'); assert.equal((await input(p)).t, 0, 'and lets the gas go'); assert.equal((await input(p)).s, -1); await p.keyboard.up('KeyA'); await p.finger.allUp();
    assert.equal(await p.evaluate(() => document.querySelector('#first-drive button').textContent), 'Skip (Esc)'); await wait(100);
    await p.touchscreen.tap(width / 2, height / 2); await wait(300); assert.equal(await on(), true, 'a finger brings the touch controls back');
    return 'keyboard ↔ touch';
  },
  async back() {
    const p = await open(); await drive(p); await road(p); await p.hold(1, '[data-hold="throttle"]'); await wait(500);
    const hide = v => p.evaluate(v => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v ? 'hidden' : 'visible' }); document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); }, v);
    await hide(true); await wait(500); const held = await input(p), sound = await p.evaluate(() => game.audio.ctx.state); assert.equal(held.t, 0, 'nothing stays pressed'); assert.equal(sound, 'suspended');
    await hide(false); await p.finger.allUp(); await wait(500); assert.equal(await p.evaluate(() => game.audio.ctx.state), 'running'); await p.hold(1, '[data-hold="throttle"]'); await wait(900); const v = await speed(p); await p.finger.allUp(); assert(v > 15, 'drives on: ' + v);
    // the phone takes the picture's memory and gives it back
    const errs = errors.length; await p.evaluate(async () => { const x = game.renderer.getContext().getExtension('WEBGL_lose_context'); x.loseContext(); await new Promise(r => setTimeout(r, 600)); x.restoreContext(); }); await wait(2500);
    assert.equal(errors.length, errs); const calls = await p.evaluate(() => game.renderer.info.render.triangles); assert(calls > 1000, 'draws again: ' + calls);
    if (process.env.BACK_SHOT) await p.screenshot({ path: process.env.BACK_SHOT, type: 'jpeg' });
    await p.evaluate(() => game.renderer.getContext().getExtension('WEBGL_lose_context').loseContext()); await wait(3600); assert.match(await p.$eval('#touch-card', e => e.hidden ? '' : e.innerText), /Start again/, 'lost for good: a way back');
    return `drove on at ${v.toFixed(0)} km/h; picture back after a lost context (${calls} triangles)`;
  },
  async portrait() {
    const p = await openPhone(browser, { width: height, height: width, storage: seen, errors }); await drive(p); await wait(300);
    assert(await p.$eval('#touch-turn', e => e.getClientRects().length > 0), 'asks to turn the phone'); assert(!await p.$eval('.tc-right', e => e.getClientRects().length > 0));
    const a = await p.evaluate(() => { game.car.vel.set(0, 0, 10); return game.car.pos.z; }); await wait(500); assert(Math.abs(await p.evaluate(() => game.car.pos.z) - a) < .5, 'the game waits');
    for (const id of ['settings-button', 'help-button']) { await p.tapOn('#menu-button'); await p.tapOn('#' + id); await p.tapOn('#settings-close'); }
    await p.setViewport({ width, height, deviceScaleFactor: 3, isMobile: true, hasTouch: true, isLandscape: true }); await wait(900); assert(await p.$eval('.tc-right', e => e.getClientRects().length > 0), 'turned: the controls are there'); return 'waits upright, menus work, plays when turned';
  },
  async join() {
    const relay = process.env.YR_MP_RELAY, before = q => q.evaluateOnNewDocument(r => { window.YR_MP_RELAY = r; }, relay);
    const h = await open('', { before }), g = await open('', { before }); for (const p of [h, g]) await drive(p);
    for (const [p, name] of [[h, 'Host'], [g, 'Guest']]) { await p.tapOn('#menu-button'); await p.tapOn('#mp-button'); await p.waitForSelector('#mp-panel input', { visible: true }); await p.tapOn('#mp-panel input'); await p.keyboard.type(name); assert(await p.evaluate(() => document.body.classList.contains('touch')), 'typing keeps the touch look'); }
    const press = (p, re) => p.waitForFunction(re => { const b = [...document.querySelectorAll('button')].find(b => !b.disabled && b.getClientRects().length && new RegExp(re, 'i').test(b.textContent)); if (!b) return false; b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, { timeout: 25000 }, re).then(async x => { const q = await x.jsonValue(); await p.touchscreen.tap(...q); await wait(500); });
    await press(h, '^host a game'); await wait(800); if (!await h.evaluate(() => !!game.multiplayer.mp.inGame)) await press(h, '^(start|host|open|create)').catch(() => {});
    await h.waitForFunction(() => game.multiplayer.mp.inGame, { timeout: 25000 }); await press(g, '^(ask to )?join'); await wait(1200);
    if (!await g.evaluate(() => !!game.multiplayer.mp.inGame)) await press(h, '^(accept|let in|allow|yes)'); await g.waitForFunction(() => game.multiplayer.mp.inGame, { timeout: 25000 });
    await g.evaluate(() => game.multiplayer.menu.close?.()); if (await g.$eval('#mp-panel', e => !e.hidden)) await g.tapOn('#mp-close'); await wait(400);
    await g.tapOn('[data-tap="more"]'); await g.tapOn('[data-tap="chat"]'); await g.waitForSelector('#mp-chat-input', { visible: true }); await g.keyboard.type('hello from a phone'); await g.keyboard.press('Enter'); await h.waitForFunction(() => /hello from a phone/.test(document.getElementById('mp-chat-lines').textContent), { timeout: 8000 });
    return 'hosted, joined and wrote by touch';
  },
};
try {
  for (const name of parts) { const t0 = Date.now(); try { const r = await TESTS[name](); console.log('PASS', name, '-', r, `(${((Date.now() - t0) / 1000).toFixed(0)} s)`); } catch (e) { failed.push(name); console.log('FAIL', name, '-', e.message.slice(0, 400)); } for (const c of browser.browserContexts().slice(1)) await c.close().catch(() => {}); }
} finally { clearTimeout(limit); await browser.close(); }
console.log(`${width}x${height}: ${parts.length - failed.length}/${parts.length} parts, page errors ${errors.length}`); if (failed.length || errors.length) process.exitCode = 1;
