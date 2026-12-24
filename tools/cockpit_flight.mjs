// One real flight seen from the seat, flown with the keyboard: take-off from the long straight of Highway 18, a hard turn, mph and large text, diving
// at the ground (pull up), a crash, the restart, landing on autopilot and a race start. Every frame each warning lamp must show what the aircraft does.
//   YR_URL=http://127.0.0.1:<port>/ ~/argus-runs/.heavy/heavy node tools/cockpit_flight.mjs --type fighter --out <dir>
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { startGame, watchErrors } from './lib/startgame.mjs';
const { values } = parseArgs({ options: { out: { type: 'string', default: '/tmp/yr-cockpit' }, type: { type: 'string', default: 'fighter' } } });
const wait = ms => new Promise(r => setTimeout(r, ms)), errors = [], fails = []; await mkdir(values.out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const limit = setTimeout(() => { console.log('TIME LIMIT'); browser.process()?.kill('SIGKILL'); process.exit(1); }, 110000);
try {
  const page = await browser.newPage(); await page.setViewport({ width: 1440, height: 900 }); watchErrors(page, values.type, errors);
  await startGame(page, { storage: { 'yr-graphics-2': JSON.stringify({ mode: 'high', auto: null, autoResolution: false }) } });
  // stand on the road until its ground has loaded
  await page.evaluate(() => { window.hold = async (x, z, yaw) => { const v = game.vehicles.current, step = v.step; v.step = () => {}; v.reset(x, z, yaw); const end = performance.now() + 12000; while (performance.now() < end && !(game.world.loadedAt(x, z) && game.world.pendingTiles() === 0)) await new Promise(r => setTimeout(r, 100)); v.step = step; v.reset(x, z, yaw); await new Promise(r => setTimeout(r, 300)); }; });
  await page.evaluate(async type => {
    const g = game; g.atmosphere.set?.({ cycle: false, weather: 'clear' }, false); g.atmosphere.setPreset('midday', false);
    g.vehicles.setType('jet', type); g.vehicles.switchTo('jet', { place: false }); const gate = g.challenges.list.find(c => c.vehicle === 'jet').start, s = window.road = { x: gate.x + Math.sin(gate.yaw) * 200, z: gate.z + Math.cos(gate.yaw) * 200, yaw: gate.yaw };      // past the gate: standing in it opens the race list
    await window.hold(s.x, s.z, s.yaw); g.setCam(2);
    const D = window.lampLog = { frames: 0, wrong: 0, first: '', lit: {} }, late = {};
    const watch = () => {                                                  // a lamp may be one frame behind
      const v = g.vehicles.current, C = v.mesh.userData.cockpit, sheet = C.cabin?.sheet; requestAnimationFrame(watch); if (!sheet || !C.group.visible) return; D.frames++;
      const want = { STALL: v.stall, 'PULL UP': v.pullUp, BRAKE: v.speedBrake > .1 || v.braking, FLAPS: v.flaps > 0, GEAR: v.gear > .5, LOCK: g.weapons?.guided?.lock.locked, MISSILE: g.weapons?.guided?.warning, SINK: v.vel.y < -12 && v.agl < 300, 'OVER G': Math.abs(v.gLoad) > 7 }, col = sheet.mesh.geometry.attributes.color.array;
      for (const [name, [i]] of Object.entries(sheet.lamps)) { const lit = Math.max(col[i * 3], col[i * 3 + 1]) > .2; if (lit) D.lit[name] = (D.lit[name] || 0) + 1; late[name] = lit === !!want[name] ? 0 : (late[name] || 0) + 1; if (late[name] > 2) { D.wrong++; D.first ||= `${name} ${lit}`; } }
    }; watch();
  }, values.type);
  const shot = n => page.screenshot({ path: join(values.out, `${values.type}-flight-${n}.png`) }), key = async (codes, ms) => { for (const c of codes) await page.keyboard.down(c); await wait(ms); for (const c of codes) await page.keyboard.up(c); };
  const until = async (name, f, ms, ...a) => { const ok = await page.waitForFunction(f, { timeout: ms, polling: 50 }, ...a).then(() => true, () => false); if (!ok) { fails.push(name); console.log('FAIL', name); await shot('failed'); throw Error(`never came: ${name}`); } return ok; }, say = async n => console.log(n, await page.evaluate(() => { const v = game.vehicles.current; return `${v.mode} ${Math.round(v.vel.length() * 3.6)} km/h, ${Math.round(v.agl)} m, ${v.gLoad.toFixed(1)} g`; }));
  await page.keyboard.press('KeyZ'); await page.keyboard.down('KeyW'); await until('speed for take-off', () => { const v = game.vehicles.current; return v.vel.length() * 3.6 > v.t.rotateKmh * .8; }, 20000); await shot('1-run'); await page.keyboard.down('ArrowDown');
  await until('lift-off', () => game.vehicles.current.mode === 'air', 10000); await wait(900); await shot('2-liftoff'); await say('lift-off'); if (/airliner|prop|stunt/.test(values.type)) {      // slower aircraft: held nose-up they stall, so climb gently with short pulls
    for (let i = 0; i < 150 && await page.evaluate(() => { const v = game.vehicles.current; window.nose = v.mesh.userData.cockpit.cabin.state.pitch; return v.agl < 150; }); i++) { if (await page.evaluate(() => nose > .20)) await page.keyboard.up('ArrowDown'); else await page.keyboard.down('ArrowDown'); await wait(120); }
  } await until('height', L => game.vehicles.current.agl > L, 12000, /airliner|prop|stunt/.test(values.type) ? 80 : 260); await page.keyboard.up('ArrowDown'); await page.keyboard.up('KeyW');
  await key(['ArrowRight'], 700); await page.keyboard.down('ArrowDown'); await wait(900); await shot('3-turn'); await say('hard turn'); await wait(500); await page.keyboard.up('ArrowDown'); await key(['ArrowLeft'], 700);
  await page.keyboard.press('KeyU'); await page.evaluate(() => { document.body.classList.add('big-text'); document.body.style.setProperty('--text', 1.3); }); await wait(300); await shot('4-mph-large-text'); await page.keyboard.press('KeyU'); await page.evaluate(() => { document.body.classList.remove('big-text'); document.body.style.removeProperty('--text'); });
  await page.keyboard.down('Space'); await wait(400); await page.keyboard.up('Space');
  await page.keyboard.down('ArrowUp'); if (await until('pull-up warning', () => game.vehicles.current.pullUp, 15000)) await shot('5-pull-up');
  await until('crash', () => game.vehicles.current.mode === 'crashed', 12000); await page.keyboard.up('ArrowUp'); await wait(500); await shot('6-crash'); await say('crash');
  await until('restart', () => game.vehicles.current.mode !== 'crashed', 12000); await wait(1500); await shot('7-restart'); await say('restart');
  // landing: a low approach to the same road with the wheels down, slowed by hand
  await page.evaluate(async () => { const v = game.vehicles.current, V = v.pos.constructor; if (v.mode === 'ground') { const yaw = road.yaw; await hold(road.x, road.z, yaw); v.mode = 'air'; v.pos.y += 5; v.vel.set(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(v.t.rotateKmh / 3.6 * 1.05); v.vel.y = -2; v.quat.setFromAxisAngle(new V(0, 1, 0), yaw); v.throttle = .2; v.gear = 1; v.savePrev?.(); } });
  await wait(500); await shot('8-approach'); await page.keyboard.down('KeyS'); if (await until('touchdown', () => game.vehicles.current.mode === 'ground', 15000)) { await page.keyboard.down('Space'); await wait(500); await shot('9-landed'); await page.keyboard.up('Space'); } await page.keyboard.up('KeyS'); await say('landing');
  const race = await page.evaluate(() => { const i = game.challenges.list?.findIndex(c => c.vehicle === 'jet' || c.kind === 'jet') ?? -1; if (i >= 0) game.challenges.start(i); return i; }); console.log('race', race);
  if (race >= 0) { await until('race countdown', () => /countdown|running/.test(game.challenges.state), 25000); await wait(600); await page.evaluate(() => game.setCam(2)); await wait(400); await shot('a-race'); }
  const log = await page.evaluate(() => lampLog); console.log('lamps', JSON.stringify(log)); if (log.wrong || log.frames < 300) fails.push('lamps');
  console.log(fails.length ? 'FAIL ' + fails.join(', ') : 'PASS', 'page errors', errors.length);
} finally { clearTimeout(limit); await Promise.race([browser.close(), wait(4000)]); browser.process()?.kill('SIGKILL'); }
process.exit(errors.length || fails.length ? 1 : 0);
