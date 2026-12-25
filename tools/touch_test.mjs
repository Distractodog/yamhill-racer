// The game played with fingers on phone and tablet screens in headless Chrome (real touch events, several at once).
//   YR_URL=http://127.0.0.1:<port>/ node tools/touch_test.mjs [part ...] [--size 844x390] [--lock]
// Parts: drive layouts vehicles fly race map panels switch back turn lists notch tablet speed join (join needs YR_MP_RELAY). Each prints its numbers.
import assert from 'node:assert/strict';
import { launch, openPhone, drive, wait } from './lib/touchpage.mjs';
const args = process.argv.slice(2), at = args.indexOf('--size'), size = (at < 0 ? '844x390' : args.splice(at, 2)[1]).split('x').map(Number);
// --lock: the page stays upright, as with a phone's rotation lock on, and the game turns its own picture. Points stay the game's
const lockAt = args.indexOf('--lock'), lock = lockAt >= 0 && !!args.splice(lockAt, 1), [width, height] = lock ? [Math.max(...size), Math.min(...size)] : size;
const parts = args.length ? args : ['drive', 'layouts', 'vehicles', 'fly', 'race', 'map', 'panels', 'switch', 'back', 'turn', 'lists', 'notch', 'tablet', 'speed'];
const seen = { 'yr-first-drive-1': '1', 'yr-welcome-hidden-1': '1' }, errors = [], failed = [], browser = await launch();
const limit = setTimeout(() => { console.log('TIME LIMIT'); browser.process()?.kill('SIGKILL'); process.exit(1); }, 280000);
const speed = p => p.evaluate(() => game.car.vel.length() * 3.6), input = p => p.evaluate(() => ({ t: game.input.throttle, b: game.input.brake, s: +game.input.steer.toFixed(2), h: game.input.handbrake, jet: { ...game.input.jet } }));
const open = (query = '', o = {}) => openPhone(browser, { width: lock ? height : width, height: lock ? width : height, query, storage: seen, errors, ...o });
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
    let sensor; // the phone's own sensor, so that a frame gets it too: beta then gamma, as one rotation
    const feel = (beta, gamma) => { const [a, b] = [beta / 2, gamma / 2], [sa, ca, sb, cb] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b)]; return sensor.send('Emulation.setSensorOverrideReadings', { type: 'relative-orientation', reading: { quaternion: { x: sa * cb, y: ca * sb, z: sa * sb, w: ca * cb } } }); };
    // held sideways (the screen turned 90°), leaning back 40°, then turned like a wheel
    const tilt = turn => { const l = 40 * Math.PI / 180, t = turn * Math.PI / 180, x = -Math.sin(t), y = Math.cos(t) * Math.cos(l), z = Math.cos(t) * Math.sin(l); return feel(Math.asin(-x), Math.atan2(-y, z)); };
    p = await open('&touch=c', { before: async q => { sensor = await q.createCDPSession(); await sensor.send('Emulation.setSensorOverrideEnabled', { enabled: true, type: 'relative-orientation', metadata: { available: true } }); await tilt(0); } }); await drive(p); await road(p);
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
    for (let i = 0; i < 3 && await p.evaluate(() => game.vehicles.current.kind) !== 'bike'; i++) { const c = (await p.$$('.vp-card'))[1]; if (!c || !await c.isVisible()) break; const b = await c.evaluate(e => e.getBoundingClientRect().toJSON()); await p.tap(b.x + b.width / 2, b.y + b.height / 2); await wait(500); }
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
  // the page upright, then really turned, then upright again; the other way round; readings choose the side
  async turn() {
    const [w, h] = [Math.min(width, height), Math.max(width, height)], size = (a, b) => p.setViewport({ width: a, height: b, deviceScaleFactor: 3, isMobile: true, hasTouch: true, isLandscape: a > b });
    const at = () => p.evaluate(() => ({ on: document.body.classList.contains('sideways'), w: innerWidth, h: innerHeight, pads: document.querySelector('.tc-right').getClientRects().length, held: game.input.throttle, canvas: game.renderer.domElement.clientWidth }));
    const p = await openPhone(browser, { width: w, height: h, storage: seen, errors }); let s = await at(); assert(!s.on && s.w === w, 'the start screen is upright');
    await drive(p); await road(p); s = await at(); assert(s.on && s.w === h && s.h === w && s.canvas === h && s.pads, 'sideways when driving begins: ' + JSON.stringify(s));
    assert.equal(await p.$eval('#touch-hint', e => e.getClientRects().length), 1, 'the hint'); assert.equal(await p.evaluate(() => document.getElementById('touch-turn')), null);
    const flip = await p.$eval('.tc-flip', e => e.getBoundingClientRect().toJSON()); assert(flip.width >= 44 && flip.height >= 44);
    await p.hold(1, '[data-hold="throttle"]'); await wait(900); assert.equal((await at()).held, 1, 'gas'); const v = await speed(p); assert(v > 20, 'drives: ' + v);
    await size(h, w); await wait(500); s = await at(); assert(!s.on && s.w === h && s.held === 0, 'really turned: ordinary layout, gas let go ' + JSON.stringify(s)); assert.equal(await p.look(), null); await p.finger.allUp();
    await p.hold(1, '[data-hold="throttle"]'); await wait(300); assert.equal((await at()).held, 1); await size(w, h); await wait(500); s = await at(); assert(s.on && s.w === h && s.held === 0, 'and back: ' + JSON.stringify(s)); await p.finger.allUp();
    // the top left of the view is at the page's top right, or its bottom left the other way round
    await p.look(); const before = p.onPage(await p.at('.tc-flip')); await p.tapOn('.tc-flip'); await wait(200); await p.look(); const after = p.onPage(await p.at('.tc-flip')); assert(before[0] > w / 2 && before[1] < h / 2 && after[0] < w / 2 && after[1] > h / 2, 'turned round: ' + before + ' → ' + after);
    await p.hold(1, '[data-hold="throttle"]'); await p.finger.down(2, ...await p.at('.tc-pad')); const [x, y] = await p.at('.tc-pad'); await p.finger.move(2, x + 60, y); await wait(300); const i = await input(p); assert(i.t === 1 && i.s > .8, 'and steers: ' + JSON.stringify(i)); await p.finger.allUp();
    assert.equal(await p.evaluate(() => localStorage.getItem('yr-turn-1')), '-1', 'remembered'); await wait(7000); assert.equal(await p.$eval('#touch-hint', e => e.getClientRects().length), 0, 'the hint goes away'); await p.browserContext().close();
    const q = await openPhone(browser, { width: w, height: h, storage: seen, errors }); await drive(q); const side = () => q.outer.evaluate(() => yrView.side), feel = async (beta, gamma) => { for (let k = 0; k < 12; k++) { await q.evaluate((beta, gamma) => dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta, gamma })), beta, gamma); await wait(90); } };
    assert.equal(await side(), 1); await feel(0, 60); assert.equal(await side(), -1, 'its top to the right'); await feel(70, 5); assert.equal(await side(), -1, 'upright says nothing'); await feel(0, -60); assert.equal(await side(), 1, 'its top to the left');
    return `upright start, sideways at ${v.toFixed(0)} km/h, turned and back, other way round, hint gone, readings choose`;
  },
  // what a finger drags or scrolls: a list, a slider, the garage's car; and typing, which is upright
  async lists() {
    const p = await open(), out = [], swipe = async (x, y, dx, dy) => { await p.finger.down(1, x, y); for (let k = 1; k <= 10; k++) { await p.finger.move(1, x + dx * k / 10, y + dy * k / 10); await wait(16); } await p.finger.allUp(); await wait(500); };
    await drive(p); await p.tapOn('#menu-button'); await p.tapOn('#settings-button'); await p.tapOn('#group-sound').catch(() => {});
    const r = await p.evaluate(() => { const e = [...document.querySelectorAll('#settings-panel input[type=range]')].find(e => e.getClientRects().length); if (!e) return null; e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return { x: b.x, y: b.y + b.height / 2, w: b.width, part: (e.value - e.min) / (e.max - e.min), id: e.id }; }); assert(r, 'a slider in Settings');
    const part = () => p.evaluate(id => { const e = id ? document.getElementById(id) : [...document.querySelectorAll('#settings-panel input[type=range]')].find(e => e.getClientRects().length); return (e.value - e.min) / (e.max - e.min); }, r.id);
    await swipe(r.x + 8 + (r.w - 16) * r.part, r.y, r.w * (.25 - r.part), 0); const low = await part(); await swipe(r.x + r.w * .25, r.y, r.w * .5, 0); const high = await part(); assert(Math.abs(low - .25) < .1 && Math.abs(high - .75) < .1, `the slider follows the finger: ${low}, ${high}`); out.push(`slider ${low.toFixed(2)} → ${high.toFixed(2)}`);
    await p.tapOn('#settings-close'); await p.tapOn('#menu-button'); await p.tapOn('#help-button'); const b = await p.$eval('#settings-panel', e => e.getBoundingClientRect().toJSON()), top = () => p.$eval('#settings-panel', e => e.scrollTop);
    await swipe(b.x + 200, b.bottom - 40, 0, -160); const down = await top(); assert(down > 100, 'the list follows the finger up: ' + down); await swipe(b.x + 200, b.y + 80, 0, 120); const up = await top(); assert(up < down - 60, 'and down: ' + up); await swipe(b.x + 100, b.y + 150, 160, 0); assert(Math.abs(await top() - up) < 25, 'not sideways'); out.push(`list ${Math.round(down)} → ${Math.round(up)}`); await p.evaluate(() => { document.getElementById('settings-panel').scrollTop = 0; }); await p.tapOn('#settings-close');
    await p.tapOn('#menu-button'); await p.tapOn('#races-button'); await wait(900); const c = await p.$eval('.rm-cards', e => ({ ...e.getBoundingClientRect().toJSON(), more: e.scrollHeight - e.clientHeight })); if (c.more > 60) { await swipe(c.left + 90, c.bottom - 20, 0, -100); const n = await p.$eval('.rm-cards', e => e.scrollTop); assert(n > 40, 'races scroll: ' + n); out.push('races ' + Math.round(n)); } await p.tapOn('.rm-close');
    await p.tapOn('#menu-button'); await p.tapOn('#vehicles-button'); await p.tapOn('#garage-button'); await wait(900); const g = await p.at('.garage-canvas'), pic = () => p.evaluate(() => { const e = document.querySelector('.garage-canvas canvas'); return new Promise(d => requestAnimationFrame(() => d(e.getBoundingClientRect().width > 0))); }); assert(await pic()); await swipe(g[0] - 50, g[1], 100, 0); await p.tapOn('.garage-close');
    await p.tapOn('#menu-button'); await p.tapOn('#mp-button'); await p.waitForSelector('#mp-panel input', { visible: true }); await p.tapOn('#mp-panel input:not([type=radio], [type=checkbox])'); await wait(300); assert.equal(await p.look(), null, 'typing is upright'); await p.keyboard.type('Dog'); await wait(300);
    assert.match(await p.evaluate(() => document.activeElement.value), /Dog/); assert.equal(await p.look(), null, 'and stays so'); if (process.env.TYPE_SHOT) await p.screenshot({ path: process.env.TYPE_SHOT, type: 'jpeg' }); await p.tapOn('#mp-close'); await wait(400); if (lock) assert(await p.look(), 'then sideways again'); out.push('typed upright');
    return out.join(', ');
  },
  // a notch, a size that arrives late and a page that was scrolled: the picture still fills the screen, the controls stay off the notch
  async notch() {
    const p = await open(), out = []; await drive(p);
    const covers = async why => {
      const s = await p.evaluate(() => { const c = game.renderer.domElement, r = c.getBoundingClientRect(); return { r: [r.left, r.top, r.right, r.bottom], page: [innerWidth, innerHeight], buffer: c.width / c.height, aspect: game.camera.aspect, scroll: [scrollX, scrollY], bg: getComputedStyle(document.body).backgroundColor }; });
      const f = await p.outer.evaluate(() => { const r = document.querySelector('iframe').getBoundingClientRect(); return { r: [r.left, r.top, r.right, r.bottom].map(Math.round), page: [innerWidth, innerHeight], scroll: [scrollX, scrollY] }; });
      assert.deepEqual(s.r, [0, 0, width, height], why + ': canvas ' + JSON.stringify(s)); assert.deepEqual(f.r, [0, 0, ...f.page], why + ': frame ' + JSON.stringify(f)); assert(Math.abs(s.aspect - width / height) < .01 && Math.abs(s.buffer - width / height) < .02, why + ': shape ' + JSON.stringify(s)); assert.deepEqual([...s.scroll, ...f.scroll], [0, 0, 0, 0]); assert.equal(s.bg, 'rgb(18, 43, 38)'); out.push(why);
    };
    await p.look(); const pads = lock ? '59px 0 34px 0' : '0 59px 21px 59px';
    await p.outer.evaluate(pads => { document.querySelector('[style*="safe-area"]').style.padding = pads; yrView.layout(); }, pads); await wait(200); await covers('notch');
    const [l, r] = await p.evaluate(() => [document.querySelector('.tc-pad').getBoundingClientRect().left, innerWidth - document.querySelector('.tc-right').getBoundingClientRect().right]); assert(l >= 59 && r >= (lock ? 34 : 59), `controls off the notch: ${l}, ${r}`);
    if (process.env.NOTCH_SHOT) await p.screenshot({ path: process.env.NOTCH_SHOT, type: 'jpeg' });
    // the browser still reports the size from before it was turned
    await p.evaluate(() => { const w = innerWidth, h = innerHeight; window.real = ['innerWidth', 'innerHeight'].map(k => [k, Object.getOwnPropertyDescriptor(window, k)]); for (const [k, v] of [['innerWidth', h], ['innerHeight', w]]) Object.defineProperty(window, k, { configurable: true, get: () => v }); dispatchEvent(new Event('resize')); }); await wait(200); await p.evaluate(() => { for (const [k, d] of window.real) Object.defineProperty(window, k, d); }); await covers('old size');
    // the holder is told late
    await p.outer.evaluate(() => { const s = document.querySelector('iframe').parentElement; s.style.right = '120px'; setTimeout(() => { s.style.right = 0; }, 700); }); await wait(1100); await covers('late size');
    await p.outer.evaluate(() => { document.documentElement.style.overflow = document.body.style.overflow = 'visible'; const d = document.createElement('div'); d.style.cssText = 'width:10px;height:3000px'; document.body.append(d); scrollTo(0, 200); }); await wait(300); await p.outer.evaluate(() => document.body.lastElementChild.remove()); await covers('scrolled');
    return out.join(', ');
  },
  // a tablet held upright plays as it is
  async tablet() {
    const p = await openPhone(browser, { width: 820, height: 1180, scale: 2, storage: seen, errors }); await drive(p); await road(p); assert.equal(await p.outer.evaluate(() => !!window.yrView), false);
    await p.hold(1, '[data-hold="throttle"]'); await wait(1200); const v = await speed(p); await p.finger.allUp(); assert(v > 20, 'drives upright: ' + v); assert.equal(await p.evaluate(() => innerWidth), 820); return `820x1180 drove ${v.toFixed(0)} km/h`;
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
} finally { await Promise.race([browser.close().catch(() => {}), wait(5000)]); browser.process()?.kill('SIGKILL'); clearTimeout(limit); }
console.log(`${lock ? 'upright page ' : ''}${width}x${height}: ${parts.length - failed.length}/${parts.length} parts, page errors ${errors.length}`);
process.exit(failed.length || errors.length ? 1 : 0);              // a connection left open must not keep it running
